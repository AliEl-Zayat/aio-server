import { z } from "zod";
import { streamingLinksSchema } from "./music-link-schema.js";

export const createMusicTrackSchema = z
  .object({
    title: z.string().min(1),
    artist: z.string().min(1),
    album: z.string().optional().nullable(),
    coverUrl: z.string().url().optional().nullable().or(z.literal("").transform(() => null)),
    links: streamingLinksSchema,
  })
  .strict();

export const updateMusicTrackSchema = z
  .object({
    title: z.string().min(1).optional(),
    artist: z.string().min(1).optional(),
    album: z.string().optional().nullable(),
    coverUrl: z.string().url().optional().nullable().or(z.literal("").transform(() => null)),
    links: streamingLinksSchema.optional(),
  })
  .strict();

export type CreateMusicTrackBody = z.infer<typeof createMusicTrackSchema>;
export type UpdateMusicTrackBody = z.infer<typeof updateMusicTrackSchema>;
