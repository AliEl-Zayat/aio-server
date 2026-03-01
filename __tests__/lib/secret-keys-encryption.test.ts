import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { encrypt, decrypt, getEncryptionKey } from "../../src/lib/secret-keys-encryption.js";

const VALID_KEY_64 =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const OTHER_KEY_64 =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

describe("secret-keys-encryption", () => {
  beforeAll(() => {
    process.env.SECRET_KEYS_ENCRYPTION_KEY = VALID_KEY_64;
  });

  afterAll(() => {
    delete process.env.SECRET_KEYS_ENCRYPTION_KEY;
  });

  it("encrypt then decrypt returns original", () => {
    const plaintext = "my-api-key-secret";
    const ciphertext = encrypt(plaintext);
    expect(ciphertext).not.toBe(plaintext);
    expect(decrypt(ciphertext)).toBe(plaintext);
  });

  it("decrypt with wrong key throws", () => {
    process.env.SECRET_KEYS_ENCRYPTION_KEY = VALID_KEY_64;
    const ciphertext = encrypt("secret");
    process.env.SECRET_KEYS_ENCRYPTION_KEY = OTHER_KEY_64;
    expect(() => decrypt(ciphertext)).toThrow();
    process.env.SECRET_KEYS_ENCRYPTION_KEY = VALID_KEY_64;
  });

  it("getEncryptionKey throws when env missing or invalid length", () => {
    const orig = process.env.SECRET_KEYS_ENCRYPTION_KEY;
    delete process.env.SECRET_KEYS_ENCRYPTION_KEY;
    expect(() => getEncryptionKey()).toThrow();
    process.env.SECRET_KEYS_ENCRYPTION_KEY = "short";
    expect(() => getEncryptionKey()).toThrow();
    process.env.SECRET_KEYS_ENCRYPTION_KEY = orig;
  });
});
