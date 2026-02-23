import { describe, it, expect } from "vitest";
import { hashPassword, comparePassword } from "../../src/lib/password.js";

describe("password", () => {
  it("hashes and compares correctly", async () => {
    const plain = "secret123";
    const hash = await hashPassword(plain);
    expect(hash).not.toBe(plain);
    expect(await comparePassword(plain, hash)).toBe(true);
    expect(await comparePassword("wrong", hash)).toBe(false);
  });

  it("produces different hashes for same input (salt)", async () => {
    const a = await hashPassword("same");
    const b = await hashPassword("same");
    expect(a).not.toBe(b);
    expect(await comparePassword("same", a)).toBe(true);
    expect(await comparePassword("same", b)).toBe(true);
  });
});
