import { z } from "zod";

const optionalUrl = z
  .string()
  .url()
  .optional()
  .nullable()
  .or(z.literal("").transform(() => null));

export const createSecretAccountSchema = z
  .object({
    name: z.string().min(1).max(200),
    service: z.string().max(100).optional().nullable(),
    loginUrl: optionalUrl,
    username: z.string().min(1).max(500),
    password: z.string().min(1),
    organizationId: z.number().int().positive().optional().nullable(),
    projectId: z.number().int().positive().optional().nullable(),
  })
  .strict()
  .refine(
    (data) => !(data.projectId != null && data.organizationId == null),
    { message: "projectId requires organizationId", path: ["projectId"] }
  );

export const updateSecretAccountSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    service: z.string().max(100).optional().nullable(),
    loginUrl: optionalUrl,
    username: z.string().min(1).max(500).optional(),
    password: z.string().min(1).optional(),
  })
  .strict();

export type CreateSecretAccountBody = z.infer<typeof createSecretAccountSchema>;
export type UpdateSecretAccountBody = z.infer<typeof updateSecretAccountSchema>;
