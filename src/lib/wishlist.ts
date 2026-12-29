import { addOrFindItem, updateItemMeta, type Item } from "./db";
import { enrich, storeName } from "./enrich";
import { normalizeUrl } from "./url";

export interface PageMeta {
  title: string | null;
  image_url: string | null;
}

export interface SavedItem {
  item: Item;
  created: boolean; // false when the link was already on the list
}

/**
 * Save a link, then fill in its title/image. The row is written before any
 * scraping so a slow or hostile store can never lose it. A link that's already
 * on the list is reused, and only re-scraped if an earlier attempt came up short.
 *
 * `fallback` is a second source of page metadata, tried when the scrape fails.
 */
export async function saveWishlistItem(
  rawUrl: string,
  fallback?: () => Promise<PageMeta | null>,
): Promise<SavedItem> {
  const url = normalizeUrl(rawUrl);
  const { item, created } = await addOrFindItem(url, storeName(url));
  if (item.title && item.image_url) return { item, created };

  // Metadata is a bonus: once the row exists, nothing below may fail the save.
  try {
    const data = await enrich(url);
    let { title, image_url } = data;
    if ((!title || !image_url) && fallback) {
      const extra = await fallback();
      title ??= extra?.title ?? null;
      image_url ??= extra?.image_url ?? null;
    }
    title ??= item.title;
    image_url ??= item.image_url;
    if (title !== item.title || image_url !== item.image_url) {
      await updateItemMeta(item.id, title, image_url, data.focal_x, data.focal_y);
    }
    return { item: { ...item, title, image_url }, created };
  } catch (err) {
    console.warn(`[wishlist] metadata failed for ${url}:`, err);
    return { item, created };
  }
}