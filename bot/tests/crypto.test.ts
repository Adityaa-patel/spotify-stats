import { describe, expect, it } from "vitest";
import { createSealer } from "../src/crypto";

describe("createSealer", () => {
  it("round-trips with a key", () => {
    const sealer = createSealer("test-key");
    const sealed = sealer.seal({ accessToken: "abc", refreshToken: "def", expiresAt: 123 });
    expect(sealed.startsWith("enc1:")).toBe(true);
    expect(sealer.open<{ accessToken: string }>(sealed)?.accessToken).toBe("abc");
  });

  it("round-trips without a key", () => {
    const sealer = createSealer(null);
    const sealed = sealer.seal({ ok: true });
    expect(sealed.startsWith("plain:")).toBe(true);
    expect(sealer.open<{ ok: boolean }>(sealed)).toEqual({ ok: true });
  });

  it("returns null for the wrong key or corrupt payload", () => {
    const sealed = createSealer("one").seal({ secret: 1 });
    expect(createSealer("two").open(sealed)).toBeNull();
    expect(createSealer("one").open("enc1:bad")).toBeNull();
  });

  it("refuses plain payloads once a key is configured", () => {
    const plain = createSealer(null).seal({ secret: 1 });
    expect(createSealer("key").open(plain)).toBeNull();
  });

  it("reseals plain payloads into enc1 form", () => {
    const plain = createSealer(null).seal({ secret: 42 });
    const sealer = createSealer("key");
    const resealed = sealer.reseal(plain);
    expect(resealed?.startsWith("enc1:")).toBe(true);
    expect(sealer.open<{ secret: number }>(resealed as string)?.secret).toBe(42);
    // Already-sealed payloads pass through; garbage does not.
    expect(sealer.reseal(resealed as string)).toBe(resealed);
    expect(sealer.reseal("nonsense")).toBeNull();
  });
});
