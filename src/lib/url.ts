// Pure URL helpers, safe to import from client components.

const TRACKING = /^(utm_\w+|gclid|gbraid|wbraid|fbclid|msclkid|mc_cid|mc_eid|igshid)$/i;

/** Drop the fragment and ad-tracking params so one product is one URL. */
export function normalizeUrl(raw: string): string {
  const input = raw.trim();
  try {
    const u = new URL(input);
    const junk = [...u.searchParams.keys()].filter((k) => TRACKING.test(k));
    if (junk.length === 0 && !u.hash) return input;
    for (const k of junk) u.searchParams.delete(k);
    u.hash = "";
    return u.toString();
  } catch {
    return input;
  }
}

/**
 * Readable label for a page we couldn't scrape, from its URL slug:
 * ".../103826/washed-duck-bartlett-jacket" -> "Washed Duck Bartlett Jacket".
 * Null when no path segment looks like words.
 */
export function titleFromUrl(raw: string): string | null {
  try {
    const segments = new URL(raw).pathname.split("/").filter(Boolean).reverse();
    for (const s of segments) {
      const words = decodeURIComponent(s)
        .replace(/\.\w{2,5}$/, "")
        .split(/[-_+\s]+/)
        .filter(Boolean);
      if (words.filter((w) => /^[a-z]{2,}$/i.test(w)).length < 2) continue;
      return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
    }
  } catch {
    /* not a URL, or malformed escapes */
  }
  return null;
}

/** What to call an item: its scraped title, else its slug, else the raw link. */
export function itemLabel(item: { title: string | null; url: string }): string {
  return item.title ?? titleFromUrl(item.url) ?? item.url;
}