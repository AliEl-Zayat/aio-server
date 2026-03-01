import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH_BYTES = 32;
const KEY_LENGTH_HEX = KEY_LENGTH_BYTES * 2; // 64 hex chars

/**
 * Returns the encryption key from env. Throws if missing or invalid.
 * Key must be 64 hex characters (32 bytes).
 */
export function getEncryptionKey(): Buffer {
  const raw = process.env.SECRET_KEYS_ENCRYPTION_KEY;
  if (!raw || typeof raw !== "string") {
    throw new Error("SECRET_KEYS_ENCRYPTION_KEY is not set");
  }
  if (raw.length !== KEY_LENGTH_HEX || !/^[0-9a-fA-F]+$/.test(raw)) {
    throw new Error(
      "SECRET_KEYS_ENCRYPTION_KEY must be 64 hexadecimal characters"
    );
  }
  return Buffer.from(raw, "hex");
}

/**
 * Encrypts plaintext with AES-256-GCM. Returns a string that can be passed to decrypt.
 * Format: base64(iv) + "." + base64(ciphertext+tag).
 */
export function encrypt(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  const enc = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  const ivB64 = iv.toString("base64url");
  const bodyB64 = Buffer.concat([enc, tag]).toString("base64url");
  return `${ivB64}.${bodyB64}`;
}

/**
 * Decrypts a value produced by encrypt(). Throws on invalid or tampered data.
 */
export function decrypt(encoded: string): string {
  const key = getEncryptionKey();
  const parts = encoded.split(".");
  if (parts.length !== 2) {
    throw new Error("Invalid encrypted value format");
  }
  const [ivB64, bodyB64] = parts;
  const iv = Buffer.from(ivB64, "base64url");
  const body = Buffer.from(bodyB64, "base64url");
  if (iv.length !== IV_LENGTH || body.length < AUTH_TAG_LENGTH) {
    throw new Error("Invalid encrypted value format");
  }
  const ciphertext = body.subarray(0, body.length - AUTH_TAG_LENGTH);
  const tag = body.subarray(body.length - AUTH_TAG_LENGTH);
  const decipher = createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}
