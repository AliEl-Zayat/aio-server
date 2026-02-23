import { z } from "zod";

export const createKnowledgeTaskSchema = z
  .object({
    title: z.string().min(1).max(500),
    body: z.string().max(5000).optional(),
    companyId: z.number().int().positive().optional().nullable(),
  })
  .strict();

export const updateKnowledgeTaskSchema = z
  .object({
    title: z.string().min(1).max(500).optional(),
    body: z.string().max(5000).optional().nullable(),
    companyId: z.number().int().positive().optional().nullable(),
  })
  .strict();

export type CreateKnowledgeTaskBody = z.infer<typeof createKnowledgeTaskSchema>;
export type UpdateKnowledgeTaskBody = z.infer<typeof updateKnowledgeTaskSchema>;
