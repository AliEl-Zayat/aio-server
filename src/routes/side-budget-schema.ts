import { z } from "zod";

const currencySchema = z.string().length(3).regex(/^[A-Za-z]{3}$/).transform((s) => s.toUpperCase()).optional();

export const createSideBudgetEntrySchema = z
  .object({
    amount: z.number().positive(),
    currency: currencySchema.default("USD"),
    date: z.coerce.date(),
    type: z.enum(["INCOME", "EXPENSE"]),
    description: z.string().max(1000).optional().nullable(),
    proofUrl: z.string().url().optional().nullable(),
    proofNote: z.string().max(500).optional().nullable(),
  })
  .strict()
  .refine(
    (data) => data.proofUrl != null || data.proofNote != null,
    { message: "At least one of proofUrl or proofNote required" }
  );

export const updateSideBudgetEntrySchema = z
  .object({
    amount: z.number().positive().optional(),
    currency: currencySchema,
    date: z.coerce.date().optional(),
    type: z.enum(["INCOME", "EXPENSE"]).optional(),
    description: z.string().max(1000).optional().nullable(),
    proofUrl: z.string().url().optional().nullable(),
    proofNote: z.string().max(500).optional().nullable(),
  })
  .strict();

export const listEntriesQuerySchema = z.object({
  type: z.enum(["INCOME", "EXPENSE"]).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export const summaryQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export type CreateSideBudgetEntryBody = z.infer<
  typeof createSideBudgetEntrySchema
>;
export type UpdateSideBudgetEntryBody = z.infer<
  typeof updateSideBudgetEntrySchema
>;
export type ListEntriesQuery = z.infer<typeof listEntriesQuerySchema>;
export type SummaryQuery = z.infer<typeof summaryQuerySchema>;
