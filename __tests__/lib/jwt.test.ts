import { describe, it, expect } from "vitest";
import { signToken, verifyToken } from "../../src/lib/jwt.js";

const secret = "test-secret-at-least-32-characters-long";

describe("jwt", () => {
  it("signs and verifies token", () => {
    const payload = { userId: 1, email: "a@b.com", role: "USER" };
    const token = signToken(payload, secret);
    expect(token).toBeDefined();
    expect(typeof token).toBe("string");
    const decoded = verifyToken(token, secret);
    expect(decoded.userId).toBe(1);
    expect(decoded.email).toBe("a@b.com");
    expect(decoded.role).toBe("USER");
  });

  it("throws on invalid token", () => {
    expect(() => verifyToken("invalid", secret)).toThrow();
  });

  it("throws on wrong secret", () => {
    const token = signToken({ userId: 1, email: "a@b.com", role: "USER" }, secret);
    expect(() => verifyToken(token, "other-secret")).toThrow();
  });
});
