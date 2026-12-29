import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { coverSrc, shrinkImage } from "./images";

describe("coverSrc", () => {
  it("maps remote covers to a stable local address", () => {
    const a = coverSrc("https://cdn.example.com/a.png");
    expect(a).toMatch(/^\/api\/img\/[0-9a-f]{64}$/);
    expect(coverSrc("https://cdn.example.com/a.png")).toBe(a);
    expect(coverSrc("https://cdn.example.com/b.png")).not.toBe(a);
  });
  it("passes through empty and local values", () => {
    expect(coverSrc(null)).toBeNull();
    expect(coverSrc("/banner.jpg")).toBe("/banner.jpg");
  });
});

describe("shrinkImage", () => {
  const solid = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background: "red" } });

  it("caps width as WebP and never enlarges", async () => {
    const big = await sharp(await shrinkImage(await solid(2000, 1000).png().toBuffer())).metadata();
    expect([big.format, big.width, big.height]).toEqual(["webp", 800, 400]);
    const small = await sharp(await shrinkImage(await solid(100, 50).png().toBuffer())).metadata();
    expect(small.width).toBe(100);
  });
  it("keeps GIFs animated", async () => {
    // Two 1×1 frames.
    const gif = Buffer.from(
      "47494638396101000100800000ff00000000ff21ff0b4e45545343415045322e30030100000021f904000a0000002c000000000100010000020244010021f904000a0000002c00000000010001000002024c01003b",
      "hex",
    );
    const out = await sharp(await shrinkImage(gif), { animated: true }).metadata();
    expect(out.pages).toBe(2);
  });
});