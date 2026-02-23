import { z } from "zod";
import { slugSchema } from "./slug.js";

export const createCompanySchema = z
  .object({
    name: z.string().min(1).max(200),
    slug: slugSchema,
  })
  .strict();

export const updateCompanySchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    slug: slugSchema.optional(),
  })
  .strict();

export type CreateCompanyBody = z.infer<typeof createCompanySchema>;
export type UpdateCompanyBody = z.infer<typeof updateCompanySchema>;
