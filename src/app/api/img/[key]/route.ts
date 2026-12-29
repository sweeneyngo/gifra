import { fetchAndStoreImage, findImageSource, readCachedImage } from "@/lib/images";

// First view of a large animated GIF has to download and re-encode it.
export const maxDuration = 60;

// Keys are content addresses, so a hit never goes stale.
const FOREVER = "public, max-age=31536000, s-maxage=31536000, immutable";

/** A listed cover, shrunk and served from our own store. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ key: string }> },
): Promise<Response> {
  const { key } = await params;
  if (!/^[0-9a-f]{64}$/.test(key)) return new Response("Not found", { status: 404 });

  let data = await readCachedImage(key);
  if (!data) {
    const source = await findImageSource(key);
    if (!source) return new Response("Not found", { status: 404 });
    data = await fetchAndStoreImage(key, source);
    // Couldn't process it: let the browser try the original, and retry later.
    if (!data) {
      return new Response(null, {
        status: 302,
        headers: {
          Location: source,
          "Cache-Control": "public, max-age=3600, s-maxage=3600",
        },
      });
    }
  }
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": "image/webp", "Cache-Control": FOREVER },
  });
}