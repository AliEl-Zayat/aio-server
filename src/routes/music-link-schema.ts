import { z } from "zod";

export const streamingLinkSchema = z.object({
  provider: z.string().min(1),
  url: z.string().url(),
});

export const streamingLinksSchema = z
  .array(streamingLinkSchema)
  .optional()
  .default([]);

export type StreamingLink = z.infer<typeof streamingLinkSchema>;
