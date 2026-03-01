import { z } from "zod";

const optionalContextId = z.number().int().positive().optional().nullable();

function atMostOneContext<T extends { companyId?: number | null; organizationId?: number | null; projectId?: number | null }>(
  data: T,
  ctx: z.RefinementCtx
) {
  const set = [data.companyId, data.organizationId, data.projectId].filter(
    (v) => v != null
  );
  if (set.length > 1) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "At most one of companyId, organizationId, projectId can be set",
    });
  }
}

export const createPersonSchema = z
  .object({
    name: z.string().min(1).max(200),
    email: z.string().max(255).optional().nullable(),
    phone: z.string().max(50).optional().nullable(),
    address: z.string().max(500).optional().nullable(),
    notes: z.string().max(5000).optional().nullable(),
    fcmToken: z.string().max(500).optional().nullable(),
    companyId: optionalContextId,
    organizationId: optionalContextId,
    projectId: optionalContextId,
  })
  .strict()
  .superRefine(atMostOneContext);

export const updatePersonSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    email: z.string().max(255).optional().nullable(),
    phone: z.string().max(50).optional().nullable(),
    address: z.string().max(500).optional().nullable(),
    notes: z.string().max(5000).optional().nullable(),
    fcmToken: z.string().max(500).optional().nullable(),
    companyId: optionalContextId,
    organizationId: optionalContextId,
    projectId: optionalContextId,
  })
  .strict()
  .superRefine(atMostOneContext);

export type CreatePersonBody = z.infer<typeof createPersonSchema>;
export type UpdatePersonBody = z.infer<typeof updatePersonSchema>;
