import { describe, it, expect, vi, beforeEach } from "vitest";
import { uploadBuffer, deleteObject } from "../../src/lib/r2-client.js";

const mockSend = vi.fn();

vi.mock("../../src/lib/r2-config.js", () => ({
  getR2Config: () => ({
    accountId: "acc",
    accessKeyId: "key",
    secretAccessKey: "secret",
    bucketName: "bucket",
    endpoint: "https://acc.r2.cloudflarestorage.com",
    publicUrl: "https://pub.r2.dev",
  }),
}));

vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: vi.fn(() => ({ send: mockSend })),
  PutObjectCommand: vi.fn((params: unknown) => ({ __params: params })),
  DeleteObjectCommand: vi.fn((params: unknown) => ({ __params: params })),
}));

describe("r2-client", () => {
  beforeEach(() => {
    mockSend.mockReset();
    mockSend.mockResolvedValue(undefined);
  });

  it("uploadBuffer calls PutObject with key, body, contentType and returns key and url", async () => {
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    const buffer = Buffer.from("test");
    const result = await uploadBuffer({
      key: "side-budget/1/123-receipt.pdf",
      buffer,
      contentType: "application/pdf",
    });

    expect(result.key).toBe("side-budget/1/123-receipt.pdf");
    expect(result.url).toBe("https://pub.r2.dev/side-budget/1/123-receipt.pdf");
    expect(mockSend).toHaveBeenCalledTimes(1);
    const sent = (PutObjectCommand as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(sent.Bucket).toBe("bucket");
    expect(sent.Key).toBe("side-budget/1/123-receipt.pdf");
    expect(sent.Body).toBe(buffer);
    expect(sent.ContentType).toBe("application/pdf");
  });

  it("deleteObject calls DeleteObject with key", async () => {
    const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
    await deleteObject("side-budget/1/123-receipt.pdf");

    expect(mockSend).toHaveBeenCalledTimes(1);
    const sent = (DeleteObjectCommand as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(sent.Bucket).toBe("bucket");
    expect(sent.Key).toBe("side-budget/1/123-receipt.pdf");
  });
});
