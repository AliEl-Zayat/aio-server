import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { getR2Config } from "../../src/lib/r2-config.js";

const VALID = {
  R2_ACCOUNT_ID: "acc123",
  R2_ACCESS_KEY_ID: "key456",
  R2_SECRET_ACCESS_KEY: "secret789",
  R2_BUCKET_NAME: "my-bucket",
};

describe("r2-config", () => {
  const orig: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const k of Object.keys(VALID)) {
      orig[k] = process.env[k];
      process.env[k] = (VALID as Record<string, string>)[k];
    }
    orig.R2_PUBLIC_URL = process.env.R2_PUBLIC_URL;
    delete process.env.R2_PUBLIC_URL;
  });

  afterEach(() => {
    for (const k of Object.keys(orig)) {
      if (orig[k] !== undefined) process.env[k] = orig[k];
      else delete process.env[k];
    }
  });

  it("getR2Config returns config when all env set", () => {
    const config = getR2Config();
    expect(config.accountId).toBe("acc123");
    expect(config.accessKeyId).toBe("key456");
    expect(config.secretAccessKey).toBe("secret789");
    expect(config.bucketName).toBe("my-bucket");
    expect(config.endpoint).toBe("https://acc123.r2.cloudflarestorage.com");
    expect(config.publicUrl).toBeUndefined();
  });

  it("getR2Config includes publicUrl when R2_PUBLIC_URL set", () => {
    process.env.R2_PUBLIC_URL = "https://pub-xxx.r2.dev";
    const config = getR2Config();
    expect(config.publicUrl).toBe("https://pub-xxx.r2.dev");
  });

  it("getR2Config throws when R2_ACCOUNT_ID missing", () => {
    delete process.env.R2_ACCOUNT_ID;
    expect(() => getR2Config()).toThrow(/R2_ACCOUNT_ID|Missing required env/);
  });

  it("getR2Config throws when R2_BUCKET_NAME missing", () => {
    delete process.env.R2_BUCKET_NAME;
    expect(() => getR2Config()).toThrow(/R2_BUCKET_NAME|Missing required env/);
  });
});
