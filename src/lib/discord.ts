/** Pull a string option value out of a command interaction. */
export function getOption(
  data: { options?: { name: string; value: unknown }[] },
  name: string,
): string | null {
  const opt = data.options?.find((o) => o.name === name);
  return typeof opt?.value === "string" ? opt.value : null;
}

export interface InteractionRef {
  application_id: string;
  token: string;
}

// The interaction token in the path is the credential; no bot token needed.
const originalUrl = (i: InteractionRef) =>
  `https://discord.com/api/v10/webhooks/${i.application_id}/${i.token}/messages/@original`;

/** Replace a deferred "thinking…" reply with its final text. */
export async function editReply(i: InteractionRef, content: string): Promise<void> {
  const res = await fetch(originalUrl(i), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) console.error(`[discord] editing reply failed: ${res.status}`);
}

interface Embed {
  title?: string;
  image?: { url?: string };
  thumbnail?: { url?: string };
}

/**
 * Discord builds its own preview of any link in a message. Once our reply
 * contains the link, read that preview back: it covers stores that refuse
 * requests from our server.
 */
export async function readLinkPreview(
  i: InteractionRef,
  delays = [1500, 2500, 4000],
): Promise<{ title: string | null; image_url: string | null } | null> {
  for (const ms of delays) {
    await new Promise((r) => setTimeout(r, ms));
    const res = await fetch(originalUrl(i), { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const embed = ((await res.json()) as { embeds?: Embed[] }).embeds?.[0];
    if (embed) {
      return {
        title: embed.title ?? null,
        image_url: embed.image?.url ?? embed.thumbnail?.url ?? null,
      };
    }
  }
  return null;
}