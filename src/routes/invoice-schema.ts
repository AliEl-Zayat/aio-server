import { z } from "zod";

const lineItemSchema = z.object({
  description: z.string().min(1).max(500),
  quantity: z.number().positive(),
  unitPrice: z.number().min(0),
  discountAmount: z.number().min(0).optional().default(0),
  productId: z.number().int().positive().optional().nullable(),
});

const directionSchema = z.enum(["OUTGOING", "INCOMING"]);

export const createInvoiceSchema = z
  .object({
    direction: directionSchema.optional().default("OUTGOING"),
    clientName: z.string().min(1).max(200),
    clientEmail: z.string().email().max(200).optional().nullable(),
    clientAddress: z.string().max(500).optional().nullable(),
    dueDate: z.coerce.date().optional().nullable(),
    currency: z.string().length(3),
    notes: z.string().max(2000).optional().nullable(),
    discountAmount: z.number().min(0).optional().default(0),
    lineItems: z.array(lineItemSchema).min(1),
  })
  .strict();

export const updateInvoiceSchema = z
  .object({
    direction: directionSchema.optional(),
    clientName: z.string().min(1).max(200).optional(),
    clientEmail: z.string().email().max(200).optional().nullable(),
    clientAddress: z.string().max(500).optional().nullable(),
    dueDate: z.coerce.date().optional().nullable(),
    currency: z.string().length(3).optional(),
    notes: z.string().max(2000).optional().nullable(),
    discountAmount: z.number().min(0).optional(),
    lineItems: z.array(lineItemSchema).min(1).optional(),
  })
  .strict();

export const addPaymentSchema = z
  .object({
    amount: z.number().positive(),
    paidAt: z.coerce.date(),
    note: z.string().max(500).optional().nullable(),
  })
  .strict();

export const listInvoicesQuerySchema = z.object({
  status: z.enum(["DRAFT", "SENT", "PAID"]).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export type CreateInvoiceBody = z.infer<typeof createInvoiceSchema>;
export type UpdateInvoiceBody = z.infer<typeof updateInvoiceSchema>;
export type AddPaymentBody = z.infer<typeof addPaymentSchema>;
export type ListInvoicesQuery = z.infer<typeof listInvoicesQuerySchema>;
