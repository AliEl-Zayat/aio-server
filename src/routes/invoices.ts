import { Router, Request, Response } from "express";
import type { InvoiceStatus } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import { authMiddleware } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import {
  createInvoiceSchema,
  updateInvoiceSchema,
  addPaymentSchema,
  listInvoicesQuerySchema,
} from "./invoice-schema.js";

export const invoicesRouter = Router();
invoicesRouter.use(authMiddleware);

function parseId(param: string | string[] | undefined): number | null {
  if (param === undefined) return null;
  const s = Array.isArray(param) ? param[0] : param;
  if (s === undefined) return null;
  const id = Number(s);
  return Number.isInteger(id) && id >= 1 ? id : null;
}

function lineSubtotal(quantity: unknown, unitPrice: unknown): number {
  return Number(quantity) * Number(unitPrice);
}

function lineTotal(
  quantity: unknown,
  unitPrice: unknown,
  discountAmount: unknown
): number {
  const sub = lineSubtotal(quantity, unitPrice);
  const discount = Number(discountAmount) || 0;
  return Math.max(0, sub - discount);
}

function invoiceTotal(
  lineItems: { quantity: unknown; unitPrice: unknown; discountAmount?: unknown }[],
  invoiceDiscountAmount: unknown
): number {
  const subtotal = lineItems.reduce(
    (sum, item) =>
      sum + lineTotal(item.quantity, item.unitPrice, item.discountAmount ?? 0),
    0
  );
  const discount = Number(invoiceDiscountAmount) || 0;
  return Math.max(0, subtotal - discount);
}

function paymentsTotal(payments: { amount: unknown }[]): number {
  return payments.reduce((sum, p) => sum + Number(p.amount), 0);
}

function isOverdue(invoice: { status: string; dueDate: Date | null }): boolean {
  if (invoice.status !== "SENT" || !invoice.dueDate) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(invoice.dueDate);
  due.setHours(0, 0, 0, 0);
  return due < today;
}

function toLineItemJson(item: {
  id: number;
  invoiceId: number;
  description: string;
  quantity: unknown;
  unitPrice: unknown;
  discountAmount?: unknown;
  productId: number | null;
}) {
  const subtotal = lineSubtotal(item.quantity, item.unitPrice);
  const discount = Number(item.discountAmount) || 0;
  const total = Math.max(0, subtotal - discount);
  return {
    id: item.id,
    invoiceId: item.invoiceId,
    description: item.description,
    quantity: Number(item.quantity),
    unitPrice: Number(item.unitPrice),
    discountAmount: discount,
    lineTotal: total,
    productId: item.productId,
  };
}

function toPaymentJson(payment: {
  id: number;
  invoiceId: number;
  amount: unknown;
  paidAt: Date;
  note: string | null;
  createdAt: Date;
}) {
  return {
    id: payment.id,
    invoiceId: payment.invoiceId,
    amount: Number(payment.amount),
    paidAt: payment.paidAt.toISOString(),
    note: payment.note,
    createdAt: payment.createdAt.toISOString(),
  };
}

function toInvoiceJson(
  invoice: {
    id: number;
    userId: number;
    direction?: string;
    clientName: string;
    clientEmail: string | null;
    clientAddress: string | null;
    status: string;
    issueDate: Date | null;
    dueDate: Date | null;
    currency: string;
    notes: string | null;
    discountAmount?: unknown;
    createdAt: Date;
    updatedAt: Date;
    lineItems: { quantity: unknown; unitPrice: unknown; discountAmount?: unknown }[];
    payments: { amount: unknown }[];
  },
  options?: { includeOverdue?: boolean }
) {
  const total = invoiceTotal(invoice.lineItems, invoice.discountAmount ?? 0);
  const paidTotal = paymentsTotal(invoice.payments);
  const overdue = options?.includeOverdue !== false && isOverdue(invoice);
  const direction = invoice.direction === "INCOMING" ? "INCOMING" : "OUTGOING";
  return {
    id: invoice.id,
    userId: invoice.userId,
    direction,
    clientName: invoice.clientName,
    clientEmail: invoice.clientEmail,
    clientAddress: invoice.clientAddress,
    status: invoice.status,
    issueDate: invoice.issueDate?.toISOString() ?? null,
    dueDate: invoice.dueDate?.toISOString() ?? null,
    currency: invoice.currency,
    notes: invoice.notes,
    discountAmount: Number(invoice.discountAmount) || 0,
    createdAt: invoice.createdAt.toISOString(),
    updatedAt: invoice.updatedAt.toISOString(),
    total,
    paidTotal,
    amountDue: Math.max(0, total - paidTotal),
    overdue,
  };
}

// GET /
invoicesRouter.get(
  "/",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const queryResult = listInvoicesQuerySchema.safeParse(req.query);
    if (!queryResult.success) {
      res.status(400).json({
        error: "Invalid query",
        details: queryResult.error.flatten(),
      });
      return;
    }
    const { status, from, to } = queryResult.data;
    const where: {
      userId: number;
      status?: InvoiceStatus;
      createdAt?: { gte?: Date; lte?: Date };
      dueDate?: { gte?: Date; lte?: Date };
    } = { userId: req.user.userId };
    if (status) where.status = status;
    if (from ?? to) {
      where.dueDate = {};
      if (from) where.dueDate.gte = from;
      if (to) where.dueDate.lte = to;
    }
    const invoices = await prisma.invoice.findMany({
      where,
      include: { lineItems: true, payments: true },
      orderBy: { createdAt: "desc" },
    });
    const list = invoices.map((inv) => ({
      ...toInvoiceJson(inv),
      lineItems: inv.lineItems.map(toLineItemJson),
      payments: inv.payments.map(toPaymentJson),
    }));
    res.status(200).json(list);
  }
);

// POST /
invoicesRouter.post(
  "/",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const parseResult = createInvoiceSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        error: "Validation failed",
        details: parseResult.error.flatten(),
      });
      return;
    }
    const body = parseResult.data;
    const invoice = await prisma.invoice.create({
      data: {
        userId: req.user.userId,
        direction: body.direction ?? "OUTGOING",
        clientName: body.clientName,
        clientEmail: body.clientEmail ?? null,
        clientAddress: body.clientAddress ?? null,
        status: "DRAFT",
        currency: body.currency,
        notes: body.notes ?? null,
        dueDate: body.dueDate ?? null,
        discountAmount: body.discountAmount ?? 0,
        lineItems: {
          create: body.lineItems.map((li) => ({
            description: li.description,
            quantity: li.quantity,
            unitPrice: li.unitPrice,
            discountAmount: li.discountAmount ?? 0,
            productId: li.productId ?? null,
          })),
        },
      },
      include: { lineItems: true, payments: true },
    });
    res.status(201).json({
      ...toInvoiceJson(invoice),
      lineItems: invoice.lineItems.map(toLineItemJson),
      payments: invoice.payments.map(toPaymentJson),
    });
  }
);

// GET /client-suggestions?q= — suggest people and companies by name (for invoice client field)
invoicesRouter.get(
  "/client-suggestions",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const userId = req.user.userId;
    const limit = 15;

    const [people, companies] = await Promise.all([
      q.length >= 1
        ? prisma.person.findMany({
            where: {
              userId,
              name: { contains: q, mode: "insensitive" },
            },
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              address: true,
            },
            take: limit,
            orderBy: { name: "asc" },
          })
        : [],
      q.length >= 1
        ? prisma.company.findMany({
            where: {
              userId,
              name: { contains: q, mode: "insensitive" },
            },
            select: { id: true, name: true },
            take: limit,
            orderBy: { name: "asc" },
          })
        : [],
    ]);

    const suggestions = [
      ...people.map((p) => ({
        type: "person" as const,
        id: p.id,
        name: p.name,
        email: p.email ?? undefined,
        phone: p.phone ?? undefined,
        address: p.address ?? undefined,
      })),
      ...companies.map((c) => ({
        type: "company" as const,
        id: c.id,
        name: c.name,
      })),
    ];
    res.status(200).json({ suggestions });
  }
);

// GET /:id
invoicesRouter.get(
  "/:id",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const id = parseId(req.params.id);
    if (id == null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: { lineItems: true, payments: true },
    });
    if (invoice?.userId !== req.user.userId) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.status(200).json({
      ...toInvoiceJson(invoice),
      lineItems: invoice.lineItems.map(toLineItemJson),
      payments: invoice.payments.map(toPaymentJson),
    });
  }
);

// PATCH /:id
invoicesRouter.patch(
  "/:id",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const id = parseId(req.params.id);
    if (id == null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: { lineItems: true },
    });
    if (invoice?.userId !== req.user.userId) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (invoice.status === "PAID") {
      res.status(400).json({ error: "Cannot update a paid invoice" });
      return;
    }
    const parseResult = updateInvoiceSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        error: "Validation failed",
        details: parseResult.error.flatten(),
      });
      return;
    }
    const body = parseResult.data;
    const updateData: {
      direction?: "OUTGOING" | "INCOMING";
      clientName?: string;
      clientEmail?: string | null;
      clientAddress?: string | null;
      dueDate?: Date | null;
      currency?: string;
      notes?: string | null;
      discountAmount?: number;
    } = {};
    if (body.direction != null) updateData.direction = body.direction;
    if (body.clientName != null) updateData.clientName = body.clientName;
    if (body.clientEmail !== undefined) updateData.clientEmail = body.clientEmail ?? null;
    if (body.clientAddress !== undefined) updateData.clientAddress = body.clientAddress ?? null;
    if (body.dueDate !== undefined) updateData.dueDate = body.dueDate ?? null;
    if (body.currency != null) updateData.currency = body.currency;
    if (body.notes !== undefined) updateData.notes = body.notes ?? null;
    if (body.discountAmount !== undefined) updateData.discountAmount = body.discountAmount;

    if (body.lineItems != null) {
      await prisma.invoiceLineItem.deleteMany({ where: { invoiceId: id } });
      await prisma.invoiceLineItem.createMany({
        data: body.lineItems.map((li) => ({
          invoiceId: id,
          description: li.description,
          quantity: li.quantity,
          unitPrice: li.unitPrice,
          discountAmount: li.discountAmount ?? 0,
          productId: li.productId ?? null,
        })),
      });
    }

    const updated = await prisma.invoice.update({
      where: { id },
      data: updateData,
      include: { lineItems: true, payments: true },
    });
    res.status(200).json({
      ...toInvoiceJson(updated),
      lineItems: updated.lineItems.map(toLineItemJson),
      payments: updated.payments.map(toPaymentJson),
    });
  }
);

// DELETE /:id
invoicesRouter.delete(
  "/:id",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const id = parseId(req.params.id);
    if (id == null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const invoice = await prisma.invoice.findUnique({ where: { id } });
    if (invoice?.userId !== req.user.userId) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (invoice.status !== "DRAFT") {
      res.status(400).json({ error: "Can only delete draft invoices" });
      return;
    }
    await prisma.invoice.delete({ where: { id } });
    res.status(204).send();
  }
);

// POST /:id/actions/mark-sent (must be before /:id so "actions" is not :id)
invoicesRouter.post(
  "/:id/actions/mark-sent",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const id = parseId(req.params.id);
    if (id == null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: { lineItems: true, payments: true },
    });
    if (invoice?.userId !== req.user.userId) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (invoice.status !== "DRAFT") {
      res.status(400).json({ error: "Invoice is not draft" });
      return;
    }
    const updated = await prisma.invoice.update({
      where: { id },
      data: {
        status: "SENT",
        issueDate: invoice.issueDate ?? new Date(),
      },
      include: { lineItems: true, payments: true },
    });
    res.status(200).json({
      ...toInvoiceJson(updated),
      lineItems: updated.lineItems.map(toLineItemJson),
      payments: updated.payments.map(toPaymentJson),
    });
  }
);

function checkStockForInvoice(invoice: {
  userId: number;
  lineItems: { quantity: unknown; productId: number | null; product: { name: string; stockLevel: { quantity: unknown } | null } | null }[];
}): { ok: false; productName: string } | { ok: true } {
  for (const item of invoice.lineItems) {
    if (item.productId == null || item.product == null) continue;
    const qty = Number(item.quantity);
    const level = item.product.stockLevel;
    const current = level ? Number(level.quantity) : 0;
    if (current < qty) {
      return { ok: false, productName: item.product.name };
    }
  }
  return { ok: true };
}

type PrismaTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function deductStockForInvoiceInTx(
  tx: PrismaTx,
  invoiceId: number,
  userId: number
): Promise<void> {
  const invoice = await tx.invoice.findUnique({
    where: { id: invoiceId },
    include: { lineItems: { where: { productId: { not: null } }, include: { product: { include: { stockLevel: true } } } } },
  });
  if (!invoice) return;
  for (const item of invoice.lineItems) {
    if (item.productId == null || item.product == null) continue;
    const qty = Number(item.quantity);
    const productId = item.productId;
    const level = item.product.stockLevel;
    const current = level ? Number(level.quantity) : 0;
    const newQty = current - qty;
    await tx.stockMovement.create({
      data: {
        productId,
        quantityDelta: -qty,
        type: "SALE",
        referenceType: "INVOICE",
        referenceId: invoiceId,
        userId,
      },
    });
    if (level) {
      await tx.stockLevel.update({
        where: { productId },
        data: { quantity: new Decimal(newQty) },
      });
    } else {
      await tx.stockLevel.create({
        data: { productId, quantity: new Decimal(-qty) },
      });
    }
  }
}

async function addStockForInvoiceInTx(
  tx: PrismaTx,
  invoiceId: number,
  userId: number
): Promise<void> {
  const invoice = await tx.invoice.findUnique({
    where: { id: invoiceId },
    include: { lineItems: { where: { productId: { not: null } }, include: { product: { include: { stockLevel: true } } } } },
  });
  if (!invoice) return;
  for (const item of invoice.lineItems) {
    if (item.productId == null || item.product == null) continue;
    const qty = Number(item.quantity);
    const productId = item.productId;
    const level = item.product.stockLevel;
    const current = level ? Number(level.quantity) : 0;
    const newQty = current + qty;
    await tx.stockMovement.create({
      data: {
        productId,
        quantityDelta: qty,
        type: "PURCHASE",
        referenceType: "INVOICE",
        referenceId: invoiceId,
        userId,
      },
    });
    if (level) {
      await tx.stockLevel.update({
        where: { productId },
        data: { quantity: new Decimal(newQty) },
      });
    } else {
      await tx.stockLevel.create({
        data: { productId, quantity: new Decimal(qty) },
      });
    }
  }
}

// POST /:id/actions/mark-paid
invoicesRouter.post(
  "/:id/actions/mark-paid",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const id = parseId(req.params.id);
    if (id == null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: { lineItems: { include: { product: { include: { stockLevel: true } } } }, payments: true },
    });
    if (invoice?.userId !== req.user.userId) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (invoice.status === "PAID") {
      res.status(200).json({ message: "Already paid" });
      return;
    }
    const total = invoiceTotal(invoice.lineItems, invoice.discountAmount ?? 0);
    const paidSoFar = paymentsTotal(invoice.payments);
    const remainder = total - paidSoFar;
    const isIncoming = invoice.direction === "INCOMING";
    if (!isIncoming) {
      const stockCheck = checkStockForInvoice(invoice);
      if (!stockCheck.ok) {
        res.status(400).json({
          error: "Insufficient stock",
          message: `Insufficient stock for product: ${stockCheck.productName}`,
        });
        return;
      }
    }
    await prisma.$transaction(async (tx) => {
      if (remainder > 0) {
        await tx.invoicePayment.create({
          data: {
            invoiceId: id,
            amount: remainder,
            paidAt: new Date(),
          },
        });
      }
      await tx.invoice.update({
        where: { id },
        data: { status: "PAID" },
      });
      if (isIncoming) {
        await addStockForInvoiceInTx(tx, id, invoice.userId);
      } else {
        await deductStockForInvoiceInTx(tx, id, invoice.userId);
      }
    });
    const updated = await prisma.invoice.findUnique({
      where: { id },
      include: { lineItems: true, payments: true },
    });
    res.status(200).json({
      ...toInvoiceJson(updated!),
      lineItems: updated!.lineItems.map(toLineItemJson),
      payments: updated!.payments.map(toPaymentJson),
    });
  }
);

// GET /:id/payments — must be after /:id/actions/mark-paid so "payments" is not captured by :id
invoicesRouter.get(
  "/:id/payments",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const id = parseId(req.params.id);
    if (id == null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: { payments: true },
    });
    if (invoice?.userId !== req.user.userId) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.status(200).json(invoice.payments.map(toPaymentJson));
  }
);

// POST /:id/payments
invoicesRouter.post(
  "/:id/payments",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const id = parseId(req.params.id);
    if (id == null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: { lineItems: true, payments: true },
    });
    if (invoice?.userId !== req.user.userId) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (invoice.status === "PAID") {
      res.status(400).json({ error: "Invoice is already paid" });
      return;
    }
    const parseResult = addPaymentSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        error: "Validation failed",
        details: parseResult.error.flatten(),
      });
      return;
    }
    const body = parseResult.data;
    const payment = await prisma.invoicePayment.create({
      data: {
        invoiceId: id,
        amount: body.amount,
        paidAt: body.paidAt,
        note: body.note ?? null,
      },
    });
    const updatedPayments = [...invoice.payments, payment];
    const total = invoiceTotal(invoice.lineItems, invoice.discountAmount ?? 0);
    const newPaidTotal = paymentsTotal(updatedPayments);
    if (newPaidTotal >= total - 1e-6) {
      const invoiceWithProducts = await prisma.invoice.findUnique({
        where: { id },
        include: { lineItems: { include: { product: { include: { stockLevel: true } } } } },
      });
      if (invoiceWithProducts) {
        const isIncoming = invoiceWithProducts.direction === "INCOMING";
        if (!isIncoming) {
          const stockCheck = checkStockForInvoice(invoiceWithProducts);
          if (!stockCheck.ok) {
            await prisma.invoicePayment.delete({ where: { id: payment.id } });
            res.status(400).json({
              error: "Insufficient stock",
              message: `Insufficient stock for product: ${stockCheck.productName}`,
            });
            return;
          }
        }
        await prisma.$transaction(async (tx) => {
          await tx.invoice.update({
            where: { id },
            data: { status: "PAID" },
          });
          if (isIncoming) {
            await addStockForInvoiceInTx(tx, id, invoice.userId);
          } else {
            await deductStockForInvoiceInTx(tx, id, invoice.userId);
          }
        });
      }
    }
    res.status(201).json(toPaymentJson(payment));
  }
);
