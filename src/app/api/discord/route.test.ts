import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const h = vi.hoisted(() => ({
  background: [] as (() => Promise<void>)[],
  addOrFindItem: vi.fn(),
  updateItemMeta: vi.fn(),
  enrich: vi.fn(),
}));
vi.mock("discord-interactions", () => ({ verifyKey: async () => true }));
vi.mock("next/server", () => ({ after: (fn: () => Promise<void>) => h.background.push(fn) }));
vi.mock("@/lib/db", () => ({
  addOrFindItem: h.addOrFindItem,
  updateItemMeta: h.updateItemMeta,
  findItemsByQuery: vi.fn(),
  listItems: vi.fn(),
  setStatus: vi.fn(),
  deleteItem: vi.fn(),
}));
vi.mock("@/lib/enrich", () => ({ enrich: h.enrich, storeName: () => "Carhartt" }));

import { POST } from "./route";

const URL_ = "https://www.carhartt.com/product/103826/washed-duck-bartlett-jacket";
const row = { id: "1", url: URL_, title: null, image_url: null, store: "Carhartt" };
const blocked = { title: null, image_url: null, focal_x: 50, focal_y: 50 };

const send = (url: string) =>
  POST(
    new Request("https://gifra.test/api/discord", {
      method: "POST",
      headers: { "x-signature-ed25519": "s", "x-signature-timestamp": "t" },
      body: JSON.stringify({
        type: 2,
        application_id: "app",
        token: "tok",
        data: { name: "wishlist", options: [{ name: "url", value: url }] },
      }),
    }),
  );

const discord = vi.fn();
const lastReply = () =>
  JSON.parse(discord.mock.calls.filter(([, o]) => o?.method === "PATCH").at(-1)![1].body).content;

beforeEach(() => {
  h.background.length = 0;
  vi.clearAllMocks();
  vi.useFakeTimers();
  discord.mockImplementation(async () => Response.json({ embeds: [] }));
  vi.stubGlobal("fetch", discord);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const finish = async () => {
  const done = h.background[0]();
  await vi.runAllTimersAsync();
  await done;
};

describe("/wishlist", () => {
  it("acknowledges before touching the database", async () => {
    const res = await send(URL_);
    expect(await res.json()).toEqual({ type: 5 });
    expect(h.addOrFindItem).not.toHaveBeenCalled();
  });

  it("saves scraped details and reports the title", async () => {
    h.addOrFindItem.mockResolvedValue({ item: row, created: true });
    h.enrich.mockResolvedValue({ title: "Jacket", image_url: "https://i/x.jpg", focal_x: 40, focal_y: 60 });
    await send(URL_);
    await finish();
    expect(h.updateItemMeta).toHaveBeenCalledWith("1", "Jacket", "https://i/x.jpg", 40, 60);
    expect(lastReply()).toContain("✅ Added from **Carhartt**: **Jacket**");
  });

  it("borrows Discord's link preview when the store blocks us", async () => {
    h.addOrFindItem.mockResolvedValue({ item: row, created: true });
    h.enrich.mockResolvedValue(blocked);
    discord.mockImplementation(async (_u, o) =>
      Response.json(o?.method === "PATCH" ? {} : { embeds: [{ title: "Jacket", thumbnail: { url: "https://i/y.jpg" } }] }),
    );
    await send(URL_);
    await finish();
    expect(h.updateItemMeta).toHaveBeenCalledWith("1", "Jacket", "https://i/y.jpg", 50, 50);
  });

  it("does not rescrape or duplicate a complete item", async () => {
    h.addOrFindItem.mockResolvedValue({
      item: { ...row, title: "Jacket", image_url: "https://i/x.jpg" },
      created: false,
    });
    await send(URL_);
    await finish();
    expect(h.enrich).not.toHaveBeenCalled();
    expect(lastReply()).toContain("Already on the list: **Jacket**");
  });

  it("still answers when the database is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.addOrFindItem.mockRejectedValue(new Error("down"));
    await send(URL_);
    await finish();
    expect(lastReply()).toContain("Something went wrong");
  });
});