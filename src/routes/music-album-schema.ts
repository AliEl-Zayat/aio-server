import { z } from "zod";
import { streamingLinksSchema } from "./music-link-schema.js";

export const createMusicAlbumSchema = z
  .object({
    title: z.string().min(1),
    artist: z.string().optional().nullable(),
    coverUrl: z.string().url().optional().nullable().or(z.literal("").transform(() => null)),
    releaseYear: z.number().int().optional().nullable(),
    links: streamingLinksSchema,
  })
  .strict();

export const updateMusicAlbumSchema = z
  .object({
    title: z.string().min(1).optional(),
    artist: z.string().optional().nullable(),
    coverUrl: z.string().url().optional().nullable().or(z.literal("").transform(() => null)),
    releaseYear: z.number().int().optional().nullable(),
    links: streamingLinksSchema.optional(),
  })
  .strict();

export type CreateMusicAlbumBody = z.infer<typeof createMusicAlbumSchema>;
export type UpdateMusicAlbumBody = z.infer<typeof updateMusicAlbumSchema>;
