import { z } from "zod";

export const createCommandSnippetSchema = z
  .object({
    name: z.string().min(1).max(200),
    content: z.string().min(1).max(50_000),
    type: z.enum(["COMMAND", "TEXT"]),
    organizationId: z.number().int().positive().optional().nullable(),
    projectId: z.number().int().positive().optional().nullable(),
  })
  .strict();

export const updateCommandSnippetSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    content: z.string().min(1).max(50_000).optional(),
    type: z.enum(["COMMAND", "TEXT"]).optional(),
  })
  .strict();

export type CreateCommandSnippetBody = z.infer<typeof createCommandSnippetSchema>;
export type UpdateCommandSnippetBody = z.infer<typeof updateCommandSnippetSchema>;
