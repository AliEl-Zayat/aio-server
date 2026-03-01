import { z } from "zod";
import { slugSchema } from "./slug.js";

export const createProjectSchema = z
  .object({
    name: z.string().min(1).max(200),
    slug: slugSchema,
    organizationId: z.number().int().positive().optional(),
    logoUrl: z.string().max(2000).optional().nullable(),
    previewImageUrl: z.string().max(2000).optional().nullable(),
  })
  .strict();

export const updateProjectSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    slug: slugSchema.optional(),
    logoUrl: z.string().max(2000).optional().nullable(),
    previewImageUrl: z.string().max(2000).optional().nullable(),
  })
  .strict();

export type CreateProjectBody = z.infer<typeof createProjectSchema>;
export type UpdateProjectBody = z.infer<typeof updateProjectSchema>;
