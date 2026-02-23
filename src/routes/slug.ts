import { z } from "zod";

/** Lowercase, hyphenated slug: e.g. acme-corp */
export const slugSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export type Slug = z.infer<typeof slugSchema>;
