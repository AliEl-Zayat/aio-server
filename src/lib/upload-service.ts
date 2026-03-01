import { uploadBuffer } from "./r2-client.js";

const DEFAULT_MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5MB
const DEFAULT_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "application/pdf",
];

export interface UploadFileParams {
  context: string;
  entityId: string;
  buffer: Buffer;
  contentType: string;
  originalFilename: string;
  maxSizeBytes?: number;
  allowedMimeTypes?: string[];
}

export interface UploadFileResult {
  key: string;
  url?: string;
}

function sanitizeFilename(name: string): string {
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
  const base = name.includes(".") ? name.slice(0, name.lastIndexOf(".")) : name;
  const sanitized = base
    .replaceAll(/[^a-zA-Z0-9.-]/g, "_")
    .slice(0, 50);
  return `${sanitized}${ext}` || "file";
}

export async function uploadFile(params: UploadFileParams): Promise<UploadFileResult> {
  const {
    context,
    entityId,
    buffer,
    contentType,
    originalFilename,
    maxSizeBytes = DEFAULT_MAX_SIZE_BYTES,
    allowedMimeTypes = DEFAULT_ALLOWED_MIME_TYPES,
  } = params;

  if (buffer.length > maxSizeBytes) {
    throw new Error(`File size exceeds maximum allowed (${maxSizeBytes} bytes)`);
  }
  if (!allowedMimeTypes.includes(contentType)) {
    throw new Error(
      `Invalid file type. Allowed: ${allowedMimeTypes.join(", ")}`
    );
  }

  const safeName = sanitizeFilename(originalFilename || "file");
  const key = `${context}/${entityId}/${Date.now()}-${safeName}`;

  return uploadBuffer({
    key,
    buffer,
    contentType,
  });
}
