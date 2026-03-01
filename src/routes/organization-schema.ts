import { z } from "zod";
import { slugSchema } from "./slug.js";

export { slugSchema, type Slug } from "./slug.js";

export const createOrganizationSchema = z
  .object({
    name: z.string().min(1).max(200),
    slug: slugSchema,
    logoUrl: z.string().max(2000).optional().nullable(),
  })
  .strict();

export const updateOrganizationSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    slug: slugSchema.optional(),
    logoUrl: z.string().max(2000).optional().nullable(),
  })
  .strict();

export const organizationRoleSchema = z.enum(["MEMBER", "ADMIN"]);

export const addMemberSchema = z
  .object({
    userId: z.number().int().positive().optional(),
    email: z.string().email().optional(),
    role: organizationRoleSchema.default("MEMBER"),
  })
  .strict()
  .refine(
    (data) => data.userId != null || data.email != null,
    "userId or email required"
  );

export const updateMemberRoleSchema = z
  .object({
    role: organizationRoleSchema,
  })
  .strict();

export type CreateOrganizationBody = z.infer<typeof createOrganizationSchema>;
export type UpdateOrganizationBody = z.infer<typeof updateOrganizationSchema>;
export type OrganizationRoleValue = z.infer<typeof organizationRoleSchema>;
export type AddMemberBody = z.infer<typeof addMemberSchema>;
export type UpdateMemberRoleBody = z.infer<typeof updateMemberRoleSchema>;
