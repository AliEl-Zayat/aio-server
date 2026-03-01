import { z } from "zod";

export const createSecretKeySchema = z
  .object({
    name: z.string().min(1).max(200),
    kind: z.enum(["API_KEY", "ENCRYPTION_KEY"]),
    value: z.string().min(1),
    hint: z.string().max(500).optional().nullable(),
    organizationId: z.number().int().positive().optional().nullable(),
    projectId: z.number().int().positive().optional().nullable(),
  })
  .strict()
  .refine(
    (data) => !(data.projectId != null && data.organizationId == null),
    { message: "projectId requires organizationId", path: ["projectId"] }
  );

export const updateSecretKeySchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    kind: z.enum(["API_KEY", "ENCRYPTION_KEY"]).optional(),
    value: z.string().min(1).optional(),
    hint: z.string().max(500).optional().nullable(),
  })
  .strict();

export type CreateSecretKeyBody = z.infer<typeof createSecretKeySchema>;
export type UpdateSecretKeyBody = z.infer<typeof updateSecretKeySchema>;
