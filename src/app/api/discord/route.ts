import { verifyKey } from "discord-interactions";
import { after } from "next/server";
import {
  findItemsByQuery,
  listItems,
  setStatus,
  deleteItem,
} from "@/lib/db";
import { editReply, getOption, readLinkPreview } from "@/lib/discord";
import { itemLabel } from "@/lib/url";
import { saveWishlistItem } from "@/lib/wishlist";

// Give the background work (scrape + Discord preview fallback) room to finish.
export const maxDuration = 60;

// Discord interaction & response type constants.
const PING = 1;
const APPLICATION_COMMAND = 2;
const PONG = 1;
const CHANNEL_MESSAGE = 4;
const DEFERRED_MESSAGE = 5;
const EPHEMERAL = 64;

interface Interaction {
  type: number;
  application_id: string;
  token: string;
  data?: { name?: string; options?: { name: string; value: unknown }[] };
  member?: { user?: { id?: string } };
  user?: { id?: string };
}

function reply(content: string, ephemeral = false): Response {
  return Response.json({
    type: CHANNEL_MESSAGE,
    data: { content, ...(ephemeral ? { flags: EPHEMERAL } : {}) },
  });
}

/**
 * Acknowledge now, answer later. Discord drops an interaction that isn't
 * answered within 3s, which a cold database alone can exceed, so commands do
 * all their I/O in `work` and its text replaces the "thinking…" placeholder.
 */
function defer(
  body: Interaction,
  work: () => Promise<string>,
  ephemeral = false,
): Response {
  after(async () => {
    let content: string;
    try {
      content = await work();
    } catch (err) {
      console.error("[discord] command failed:", err);
      content = "⚠️ Something went wrong. Please try again.";
    }
    await editReply(body, content);
  });
  return Response.json({
    type: DEFERRED_MESSAGE,
    ...(ephemeral ? { data: { flags: EPHEMERAL } } : {}),
  });
}

export async function POST(req: Request): Promise<Response> {
  // Verify the Ed25519 signature over the RAW body.
  const signature = req.headers.get("x-signature-ed25519");
  const timestamp = req.headers.get("x-signature-timestamp");
  const rawBody = await req.text();
  if (!signature || !timestamp) {
    return new Response("Bad request", { status: 401 });
  }
  const valid = await verifyKey(
    rawBody,
    signature,
    timestamp,
    process.env.DISCORD_PUBLIC_KEY!,
  );
  if (!valid) return new Response("Invalid signature", { status: 401 });

  const body = JSON.parse(rawBody) as Interaction;

  if (body.type === PING) return Response.json({ type: PONG });

  if (body.type === APPLICATION_COMMAND) {
    const name = body.data?.name;
    if (name === "wishlist") return handleWishlist(body);
    if (name === "list") return handleList(body);
    if (name === "received" || name === "remove") {
      return handleManage(body, name);
    }
  }
  return new Response("Unhandled interaction", { status: 400 });
}

/** Returns a denial response if the caller isn't the configured owner. */
function ownerGate(body: Interaction): Response | null {
  const uid = body.member?.user?.id ?? body.user?.id;
  const owner = process.env.DISCORD_OWNER_ID;
  if (owner && uid !== owner) {
    return reply("⛔ Only the list owner can do that.", true);
  }
  return null;
}

const STATUS_EMOJI: Record<string, string> = {
  wanted: "🛒",
  ordered: "📦",
  received: "✅",
};

function handleList(body: Interaction): Response {
  const denied = ownerGate(body);
  if (denied) return denied;

  return defer(
    body,
    async () => {
      const items = await listItems();
      if (items.length === 0) return "The wishlist is empty.";

      const lines = items.map((i) => {
        const where = i.store ? ` _(${i.store})_` : "";
        return `${STATUS_EMOJI[i.status] ?? "•"} ${itemLabel(i)}${where}`;
      });

      let listText = lines.join("\n");
      if (listText.length > 1900) listText = listText.slice(0, 1900) + "\n… (truncated)";
      return `**Wishlist — ${items.length} item(s)**\n${listText}`;
    },
    true,
  );
}

function handleWishlist(body: Interaction): Response {
  const url = body.data ? getOption(body.data, "url")?.trim() : null;
  if (!url || !/^https?:\/\//i.test(url)) {
    return reply("⚠️ That doesn't look like a link.", true);
  }

  return defer(body, async () => {
    const { item, created } = await saveWishlistItem(url, async () => {
      // Post the link so Discord previews it, then borrow that preview.
      await editReply(body, `⏳ Saved, fetching details: ${url}`);
      return readLinkPreview(body);
    });
    const from = item.store ? ` from **${item.store}**` : "";
    return created
      ? `✅ Added${from}: **${itemLabel(item)}**\n${item.url}`
      : `📌 Already on the list: **${itemLabel(item)}**\n${item.url}`;
  });
}

function handleManage(
  body: Interaction,
  name: "received" | "remove",
): Response {
  // Owner gate (defense-in-depth alongside the command's default permissions).
  const denied = ownerGate(body);
  if (denied) return denied;

  const query = body.data ? getOption(body.data, "query") : null;
  if (!query) return reply("Give me a search term.", true);

  return defer(
    body,
    async () => {
      const matches = await findItemsByQuery(query, 5);
      if (matches.length === 0) return `No item matches “${query}”.`;

      const item = matches[0];
      const label = itemLabel(item);
      const extra =
        matches.length > 1
          ? ` _(${matches.length} matched — picked the newest)_`
          : "";

      if (name === "received") {
        await setStatus(item.id, "received");
        return `✅ Marked received: **${label}**${extra}`;
      }

      await deleteItem(item.id);
      return `🗑️ Removed: **${label}**${extra}`;
    },
    true,
  );
}
