/**
 * R2 client via S3-compatible API.
 * Integration follows Cloudflare R2 docs (see Cloudflare MCP / developers.cloudflare.com/r2):
 * - Upload: https://developers.cloudflare.com/r2/objects/upload-objects/
 * - S3 API: https://developers.cloudflare.com/r2/api/s3/api/
 * - Auth: https://developers.cloudflare.com/r2/api/tokens/
 */
import { S3Client, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getR2Config } from "./r2-config.js";

export interface UploadBufferParams {
  key: string;
  buffer: Buffer;
  contentType: string;
  metadata?: Record<string, string>;
}

export interface UploadBufferResult {
  key: string;
  url?: string;
}

/** S3Client for R2: region "auto" and endpoint per Cloudflare R2 S3 API docs. */
function getClient(): S3Client {
  const config = getR2Config();
  return new S3Client({
    region: "auto", // Required by SDK; not used by R2 (per Cloudflare docs)
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

export async function uploadBuffer(params: UploadBufferParams): Promise<UploadBufferResult> {
  const { key, buffer, contentType, metadata } = params;
  const config = getR2Config();
  const client = getClient();

  await client.send(
    new PutObjectCommand({
      Bucket: config.bucketName,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      ...(metadata && Object.keys(metadata).length > 0 ? { Metadata: metadata } : {}),
    })
  );

  const result: UploadBufferResult = { key };
  if (config.publicUrl) {
    const base = config.publicUrl.replace(/\/$/, "");
    result.url = `${base}/${key}`;
  }
  return result;
}

export async function deleteObject(key: string): Promise<void> {
  const config = getR2Config();
  const client = getClient();
  await client.send(
    new DeleteObjectCommand({
      Bucket: config.bucketName,
      Key: key,
    })
  );
}
