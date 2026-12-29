# gifra

My public page. First surface is a dead-simple, cross-storefront **wishlist**:
post a product link with `/wishlist` in Discord and it appears as a card
(image · name · link). Click **✓ received** to gray it out.

Works with any storefront that exposes Open Graph tags (Etsy, Big Cartel,
Shopify stores, most of the web). Amazon/eBay often serve thin or blocked HTML
to bots — those links still save, just with less rich data.

## Stack

- **Next.js 15** (App Router) — hosts both the web UI and the Discord endpoint
- **Neon serverless Postgres** — via `@neondatabase/serverless`
- **Discord slash command** (`/wishlist <url>`) — the "add item" doorway

## How the Discord flow works

```
/wishlist <url>
   → POST /api/discord     (Ed25519 signature verified)
   → reply "type 5" deferred ack   (beats Discord's 3s deadline)
   → after(): insert row (or reuse the existing one) → scrape OG tags
              → PATCH reply "✅ Added: <title>"
```

If the store blocks our server, the title and image come from Discord's own link
preview instead. Adding a link that's already listed never duplicates it; it
retries the scrape if the first one came up empty.

## Stored copies

Anything fetched from another site is kept in Postgres and reused:

- **Covers** — `/api/img/<key>` downloads each image once, shrinks it to WebP and
  stores it in `image_cache`; the CDN serves it from then on.
- **Canvas tiles** — the cron's latest download lives in `wplace_live` and backs
  every dashboard view.
- **Page and AniList data** — columns on `items`, `games` and `anime`.

Run `db:init` after pulling to create these tables. Until then the site still
works, but refetches.

## Setup

### 1. Install

```bash
npm install
cp .env.example .env.local   # then fill in the values
```

### 2. Database (Neon)

Create a project at [neon.tech](https://neon.tech), copy the **pooled**
connection string into `DATABASE_URL`, then:

```bash
node --env-file=.env.local scripts/db-init.mjs
```

### 3. Discord app

1. [Developer Portal](https://discord.com/developers/applications) → **New Application**.
2. Copy **Application ID** and **Public Key** into `.env.local`.
3. **Bot** tab → reset token → copy into `DISCORD_BOT_TOKEN`.
4. **OAuth2 → URL Generator** → scope `applications.commands` → invite to your server.
5. Register the command:

   ```bash
   # instant in one server: also set DISCORD_GUILD_ID in .env.local
   node --env-file=.env.local scripts/register-command.mjs
   ```

### 4. Run & expose

```bash
npm run dev          # http://localhost:3000
```

Discord must reach your endpoint over HTTPS. For local testing, tunnel it:

```bash
npx localtunnel --port 3000     # or ngrok, cloudflared
```

Then in the Developer Portal set **Interactions Endpoint URL** to
`https://<your-tunnel>/api/discord`. Discord sends a PING to verify it — the
route answers automatically. In production this is just
`https://<your-vercel-app>/api/discord`.

## Deploy (Vercel)

```bash
vercel
```

Add the same env vars in the Vercel dashboard, set the Interactions Endpoint URL
to your deployed `/api/discord`, and you're done.

## Games (itch.io)

A second surface at `/games` tracks itch.io games. itch pages are clean Open
Graph sites, so enrichment pulls the cover art for free; a small itch-only
parser in [`src/lib/enrich.ts`](src/lib/enrich.ts) adds the **dev status**
(Released / In development), **platforms** (from the download-button icons), and
the **last-updated** timestamp. Your **personal score** is yours to set — it
comes from the import file, never scraped.

Import a batch from a JSON or CSV list of the games you own:

```jsonc
// games.json
[
  { "url": "https://dev.itch.io/some-game", "score": 8.5 },
  { "url": "https://dev.itch.io/another",   "score": 7 }
]
```

```bash
# CSV works too: one "url,score" per line
node --env-file=.env.local --experimental-strip-types scripts/games-import.ts games.json
```

Each row is enriched live and upserted by URL, so re-running refreshes the
scraped fields (status/platforms/updated) while keeping the score already saved.

## wplace canvas tracking (`/wplace`)

A third surface at `/wplace` ("Canvas Watch") tracks pixel-art drawings pinned to
the [wplace.live](https://wplace.live) world canvas and charts their **completion
over time** — it's a read-only dashboard, not a drawing tool.

wplace serves the canvas as a fixed grid of static PNG tiles
(`backend.wplace.live/files/s0/tiles/{x}/{y}.png` — 2048×2048 tiles, each
1000×1000 px). [`src/lib/wplace.ts`](src/lib/wplace.ts) fetches the tile(s) a
drawing spans, stitches across tile boundaries, and diffs the live canvas against
a stored **template** (your palette-quantized target image), counting each
tracked pixel as *correct*, *wrong* (griefed), or *unpainted*. Transparent and
`#deface` template pixels are ignored, matching the Blue Marble convention.

**Register a drawing.** First quantize your image to the wplace palette (e.g.
[wplacetool.com](https://wplacetool.com)) at exactly one image-pixel per canvas
pixel, then pin it with the [Blue Marble](https://github.com/SwingTheVine/Wplace-BlueMarble)
overlay to read off the top-left tile + in-tile offset:

```bash
node --env-file=.env.local scripts/wplace-add.ts \
  --slug=kitty --title="Pixel Kitty" \
  --tile=1100,670 --offset=512,240 --image=./kitty.png
```

Re-running with a new `--image` swaps the template but keeps the snapshot history.

**Snapshots.** A Vercel Cron (`vercel.json`, every 15 min) hits
`/api/wplace/cron`, which samples every project and records one numeric row in
`wplace_snapshots`. The endpoint requires `Authorization: Bearer $CRON_SECRET`,
so set `CRON_SECRET` in the environment (Vercel injects it into cron requests
automatically). The page renders the target vs. a live diff image
(`/api/wplace/[slug]/render?view=template|live|diff`) plus a hand-rolled SVG
progress chart.

## Adding more storefronts

Enrichment is generic (Open Graph), so new stores work with zero code. To add a
friendly name, extend the `known` map in [`src/lib/enrich.ts`](src/lib/enrich.ts).
For hostile stores (Amazon), swap the `enrich()` fetch for that store's official
API (PA-API, eBay Browse, Etsy API) keyed off `storeName()`.
