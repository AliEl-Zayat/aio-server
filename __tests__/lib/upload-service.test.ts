import { describe, it, expect, vi, beforeEach } from "vitest";
import { uploadFile } from "../../src/lib/upload-service.js";

const mockUploadBuffer = vi.fn();

vi.mock("../../src/lib/r2-client.js", () => ({
  uploadBuffer: (params: unknown) => mockUploadBuffer(params),
}));

const DEFAULT_ALLOWED = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "application/pdf",
];

describe("upload-service", () => {
  beforeEach(() => {
    mockUploadBuffer.mockReset();
    mockUploadBuffer.mockResolvedValue({
      key: "side-budget/42/1730123456789-receipt.pdf",
      url: "https://pub.r2.dev/side-budget/42/1730123456789-receipt.pdf",
    });
  });

  it("uploadFile generates key with context and entityId and calls r2 client", async () => {
    const buffer = Buffer.from("pdf content");
    const result = await uploadFile({
      context: "side-budget",
      entityId: "42",
      buffer,
      contentType: "application/pdf",
      originalFilename: "receipt.pdf",
    });

    expect(result.key).toMatch(/^side-budget\/42\/\d+-receipt\.pdf$/);
    expect(result.url).toBeDefined();
    expect(mockUploadBuffer).toHaveBeenCalledTimes(1);
    const call = mockUploadBuffer.mock.calls[0][0];
    expect(call.key).toMatch(/^side-budget\/42\/\d+-receipt\.pdf$/);
    expect(call.buffer).toBe(buffer);
    expect(call.contentType).toBe("application/pdf");
  });

  it("uploadFile rejects when file size exceeds maxSize", async () => {
    const buffer = Buffer.alloc(101);
    await expect(
      uploadFile({
        context: "ctx",
        entityId: "1",
        buffer,
        contentType: "image/png",
        originalFilename: "x.png",
        maxSizeBytes: 100,
        allowedMimeTypes: DEFAULT_ALLOWED,
      })
    ).rejects.toThrow(/size|too large|exceeds/i);
    expect(mockUploadBuffer).not.toHaveBeenCalled();
  });

  it("uploadFile rejects when contentType not in allowed list", async () => {
    const buffer = Buffer.from("zip");
    await expect(
      uploadFile({
        context: "ctx",
        entityId: "1",
        buffer,
        contentType: "application/zip",
        originalFilename: "x.zip",
        allowedMimeTypes: DEFAULT_ALLOWED,
      })
    ).rejects.toThrow(/type|allowed|invalid/i);
    expect(mockUploadBuffer).not.toHaveBeenCalled();
  });

  it("uploadFile sanitizes originalFilename in key", async () => {
    const buffer = Buffer.from("x");
    await uploadFile({
      context: "side-budget",
      entityId: "1",
      buffer,
      contentType: "image/jpeg",
      originalFilename: "my file (1).jpg",
    });
    const call = mockUploadBuffer.mock.calls[0][0];
    expect(call.key).toMatch(/side-budget\/1\/\d+-.+\.jpg$/);
    expect(call.key).not.toContain(" ");
    expect(call.key).not.toContain("(");
  });
});
