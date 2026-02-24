import { z } from "zod";

export const createEmailTemplateSchema = z
  .object({
    name: z.string().min(1).max(200),
    subject: z.string().min(1).max(500),
    body: z.string().max(50_000),
    organizationId: z.number().int().positive().optional().nullable(),
    projectId: z.number().int().positive().optional().nullable(),
  })
  .strict();

export const updateEmailTemplateSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    subject: z.string().min(1).max(500).optional(),
    body: z.string().max(50_000).optional(),
  })
  .strict();

export type CreateEmailTemplateBody = z.infer<typeof createEmailTemplateSchema>;
export type UpdateEmailTemplateBody = z.infer<typeof updateEmailTemplateSchema>;
