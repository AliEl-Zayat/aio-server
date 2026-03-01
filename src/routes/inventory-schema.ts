import { z } from "zod";

export const createProductSchema = z
  .object({
    name: z.string().min(1).max(200),
    sku: z.string().max(100).optional().nullable(),
    description: z.string().max(2000).optional().nullable(),
    imageUrl: z.string().max(2000).optional().nullable(),
    unit: z.string().min(1).max(50),
    unitPrice: z.number().min(0).optional().nullable(),
    densityGPerCm3: z.number().min(0).max(50).optional().nullable(),
    currency: z.string().length(3).optional().nullable(),
    lowStockThreshold: z.number().int().min(0).optional().nullable(),
  })
  .strict();

export const updateProductSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    sku: z.string().max(100).optional().nullable(),
    description: z.string().max(2000).optional().nullable(),
    imageUrl: z.string().max(2000).optional().nullable(),
    unit: z.string().min(1).max(50).optional(),
    unitPrice: z.number().min(0).optional().nullable(),
    densityGPerCm3: z.number().min(0).max(50).optional().nullable(),
    currency: z.string().length(3).optional().nullable(),
    lowStockThreshold: z.number().int().min(0).optional().nullable(),
  })
  .strict();

export const createMovementSchema = z
  .object({
    quantityDelta: z.number().refine((n) => n !== 0, {
      message: "quantityDelta must not be zero",
    }),
    type: z.enum(["PURCHASE", "SALE", "ADJUSTMENT", "RETURN"]),
    note: z.string().max(500).optional().nullable(),
  })
  .strict();

export const listProductsQuerySchema = z.object({
  search: z.string().max(200).optional(),
  lowStock: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export const listMovementsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

export type CreateProductBody = z.infer<typeof createProductSchema>;
export type UpdateProductBody = z.infer<typeof updateProductSchema>;
export type CreateMovementBody = z.infer<typeof createMovementSchema>;
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;
export type ListMovementsQuery = z.infer<typeof listMovementsQuerySchema>;
