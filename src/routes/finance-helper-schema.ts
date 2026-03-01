import { z } from "zod";

const currencySchema = z.string().length(3).regex(/^[A-Z]{3}$/).transform((s) => s.toUpperCase());

export const upsertFinanceSnapshotSchema = z
  .object({
    savings: z.number().min(0).optional(),
    availableMoney: z.number().min(0).optional(),
    funds: z.number().min(0).optional(),
    incomes: z.number().min(0).optional(),
    currency: currencySchema.optional(),
    notes: z.string().max(2000).optional().nullable(),
  })
  .strict();

export type UpsertFinanceSnapshotBody = z.infer<
  typeof upsertFinanceSnapshotSchema
>;
