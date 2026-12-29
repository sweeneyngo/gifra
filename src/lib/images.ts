import { createHash } from "node:crypto";
import { sql } from "./db";

// Cover images live on dozens of storefronts at full size (some are 4 MB GIFs).
// We download each one once, shrink it, and keep the copy in Postgres; the CDN
// then serves it. Keys are a hash of the source URL, so a changed cover gets a
// new key and responses can be cached forever.

const WIDTH = 800; // cards are far narrower; leaves room for hi-dpi screens
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
const MAX_STORED_BYTES = 4 * 1024 * 1024; // stay under Vercel's response limit

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/125.0 Safari/537.36";

export const imageKey = (url: string): string =>
  createHash("sha256").update(url, "utf8").digest("hex");

/** Our cached copy's address for a remote cover. Server-side only. */
export function coverSrc(url: string | null): string | null {
  return url && /^https?:\/\//i.test(url) ? `/api/img/${imageKey(url)}` : url;
}

/** Stored copy, or null on a miss (including before `db:init` adds the table). */
export async function readCachedImage(key: string): Promise<Buffer | null> {
  try {
    const rows = (await sql`
      select data from image_cache where key = ${key}
    `) as { data: Buffer }[];
    return rows[0]?.data ?? null;
  } catch (err) {
    console.warn("[images] cache read failed (run db:init?):", err);
    return null;
  }
}

/**
 * Resolve a key back to its URL, only among covers we actually list. This is
 * what keeps the route from being an open proxy.
 */
export async function findImageSource(key: string): Promise<string | null> {
  const rows = (await sql`
    select image_url from (
      select image_url from items
      union select image_url from games
      union select image_url from anime
    ) covers
    where image_url is not null
      and encode(sha256(convert_to(image_url, 'UTF8')), 'hex') = ${key}
    limit 1
  `) as { image_url: string }[];
  return rows[0]?.image_url ?? null;
}

/** Shrink to a WebP no wider than WIDTH, keeping GIF animation. */
export async function shrinkImage(source: Buffer): Promise<Buffer> {
  const { default: sharp } = await import("sharp");
  return sharp(source, { animated: true })
    .rotate() // bake in EXIF orientation before metadata is dropped
    .resize({ width: WIDTH, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
}

/** Download, shrink and store a cover. Null if the source can't be used. */
export async function fetchAndStoreImage(
  key: string,
  url: string,
): Promise<Buffer | null> {
  let data: Buffer;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "image/*" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (Number(res.headers.get("content-length")) > MAX_SOURCE_BYTES) {
      throw new Error("source too large");
    }
    data = await shrinkImage(Buffer.from(await res.arrayBuffer()));
    if (data.length > MAX_STORED_BYTES) throw new Error("result too large");
  } catch (err) {
    console.warn(`[images] couldn't cache ${url}:`, err);
    return null;
  }
  try {
    await sql`
      insert into image_cache (key, data)
      values (${key}, decode(${data.toString("base64")}, 'base64'))
      on conflict (key) do nothing
    `;
  } catch (err) {
    console.warn("[images] cache write failed (run db:init?):", err);
  }
  return data;
}