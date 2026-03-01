import { z } from "zod";

const optionalContextId = z.number().int().positive().optional().nullable();

export const knowledgeTaskStatusSchema = z.enum(["TODO", "IN_PROGRESS", "DONE", "BLOCKED"]);
const optionalOrder = z.number().int().min(0).optional();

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

const optionalBlockageReason = z.string().max(2000).optional().nullable();

export const createKnowledgeTaskSchema = z
  .object({
    title: z.string().min(1).max(500),
    body: z.string().max(5000).optional(),
    companyId: optionalContextId,
    organizationId: optionalContextId,
    projectId: optionalContextId,
    status: knowledgeTaskStatusSchema.optional(),
    order: optionalOrder,
    blockageReason: optionalBlockageReason,
  })
  .strict()
  .superRefine(atMostOneContext);

export const updateKnowledgeTaskSchema = z
  .object({
    title: z.string().min(1).max(500).optional(),
    body: z.string().max(5000).optional().nullable(),
    companyId: optionalContextId,
    organizationId: optionalContextId,
    projectId: optionalContextId,
    status: knowledgeTaskStatusSchema.optional(),
    order: optionalOrder,
    blockageReason: optionalBlockageReason,
  })
  .strict()
  .superRefine(atMostOneContext);

export const reorderKnowledgeTasksSchema = z
  .object({
    taskIds: z.array(z.number().int().positive()).min(1),
  })
  .strict();

export type CreateKnowledgeTaskBody = z.infer<typeof createKnowledgeTaskSchema>;
export type UpdateKnowledgeTaskBody = z.infer<typeof updateKnowledgeTaskSchema>;
export type ReorderKnowledgeTasksBody = z.infer<typeof reorderKnowledgeTasksSchema>;
