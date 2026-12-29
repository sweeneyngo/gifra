"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { enrich } from "@/lib/enrich";
import { saveWishlistItem } from "@/lib/wishlist";
import {
  setStatus,
  deleteItem,
  updateItemMeta,
  type ItemStatus,
} from "@/lib/db";

/**
 * Add a wishlist item by URL, or refresh it if it's already listed but bare. Unlike games we keep thin results
 * — a hostile store (Amazon) still saves as a bare link, per the wishlist design.
 */
export async function addItem(url: string): Promise<void> {
  await requireAdmin();
  if (!/^https?:\/\//i.test(url)) throw new Error("Invalid URL");

  await saveWishlistItem(url);
  revalidatePath("/");
}

export async function updateStatus(id: string, status: ItemStatus): Promise<void> {
  await requireAdmin();
  await setStatus(id, status);
  revalidatePath("/");
}

/** Re-scrape the page and refresh title/image/focal. */
export async function reenrichItem(id: string, url: string): Promise<void> {
  await requireAdmin();
  const d = await enrich(url);
  await updateItemMeta(id, d.title, d.image_url, d.focal_x, d.focal_y);
  revalidatePath("/");
}

export async function removeItem(id: string): Promise<void> {
  await requireAdmin();
  await deleteItem(id);
  revalidatePath("/");
}
