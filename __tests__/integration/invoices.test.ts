import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";

const USER_A_ID = 1;
const USER_B_ID = 2;
const INVOICE_ID = 20;

const tokenA = () =>
  signToken(
    { userId: USER_A_ID, email: "a@test.com", role: "USER" },
    config.jwtSecret
  );

const invoiceFindManyMock = vi.fn();
const invoiceFindUniqueMock = vi.fn();
const invoiceCreateMock = vi.fn();
const invoiceUpdateMock = vi.fn();
const invoiceDeleteMock = vi.fn();
const invoiceLineItemDeleteManyMock = vi.fn();
const invoiceLineItemCreateManyMock = vi.fn();
const invoicePaymentCreateMock = vi.fn();
const invoicePaymentDeleteMock = vi.fn();
const stockMovementCreateMock = vi.fn();
const stockLevelUpdateMock = vi.fn();
const transactionMock = vi.fn();

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    invoice: {
      findMany: (...args: unknown[]) => invoiceFindManyMock(...args),
      findUnique: (...args: unknown[]) => invoiceFindUniqueMock(...args),
      create: (...args: unknown[]) => invoiceCreateMock(...args),
      update: (...args: unknown[]) => invoiceUpdateMock(...args),
      delete: (...args: unknown[]) => invoiceDeleteMock(...args),
    },
    invoiceLineItem: {
      deleteMany: (...args: unknown[]) => invoiceLineItemDeleteManyMock(...args),
      createMany: (...args: unknown[]) => invoiceLineItemCreateManyMock(...args),
    },
    invoicePayment: {
      create: (...args: unknown[]) => invoicePaymentCreateMock(...args),
      delete: (...args: unknown[]) => invoicePaymentDeleteMock(...args),
    },
    stockMovement: {
      create: (...args: unknown[]) => stockMovementCreateMock(...args),
    },
    stockLevel: {
      update: (...args: unknown[]) => stockLevelUpdateMock(...args),
      create: (...args: unknown[]) => ({ then: (fn: () => void) => fn() }),
    },
    $transaction: (fn: (tx: unknown) => Promise<unknown>) => transactionMock(fn),
  },
}));

describe("invoices integration", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    transactionMock.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        invoice: { update: invoiceUpdateMock, findUnique: invoiceFindUniqueMock },
        invoicePayment: { create: invoicePaymentCreateMock },
        stockMovement: { create: stockMovementCreateMock },
        stockLevel: { update: stockLevelUpdateMock, create: () => Promise.resolve({}) },
      };
      return fn(tx);
    });
  });

  it("GET /api/invoices without auth returns 401", async () => {
    const res = await request(app).get("/api/invoices");
    expect(res.status).toBe(401);
  });

  it("GET /api/invoices returns empty list", async () => {
    invoiceFindManyMock.mockResolvedValue([]);
    const res = await request(app)
      .get("/api/invoices")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("POST /api/invoices creates draft invoice with line items", async () => {
    const invoice = {
      id: INVOICE_ID,
      userId: USER_A_ID,
      clientName: "Acme",
      clientEmail: "acme@example.com",
      clientAddress: null,
      status: "DRAFT",
      issueDate: null,
      dueDate: null,
      currency: "USD",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      lineItems: [
        {
          id: 1,
          invoiceId: INVOICE_ID,
          description: "Widget",
          quantity: 2,
          unitPrice: 10,
          productId: null,
        },
      ],
      payments: [],
    };
    invoiceCreateMock.mockResolvedValue(invoice);

    const res = await request(app)
      .post("/api/invoices")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        clientName: "Acme",
        clientEmail: "acme@example.com",
        currency: "USD",
        lineItems: [{ description: "Widget", quantity: 2, unitPrice: 10 }],
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: INVOICE_ID,
      clientName: "Acme",
      status: "DRAFT",
      total: 20,
    });
  });

  it("GET /api/invoices/:id returns 200 with invoice", async () => {
    const invoice = {
      id: INVOICE_ID,
      userId: USER_A_ID,
      clientName: "Acme",
      clientEmail: null,
      clientAddress: null,
      status: "SENT",
      issueDate: new Date(),
      dueDate: new Date("2025-03-01"),
      currency: "USD",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      lineItems: [{ id: 1, invoiceId: INVOICE_ID, description: "Item", quantity: 1, unitPrice: 100, productId: null }],
      payments: [],
    };
    invoiceFindUniqueMock.mockResolvedValue(invoice);

    const res = await request(app)
      .get(`/api/invoices/${INVOICE_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: INVOICE_ID,
      clientName: "Acme",
      status: "SENT",
      total: 100,
    });
  });

  it("GET /api/invoices/:id for other user returns 404", async () => {
    invoiceFindUniqueMock.mockResolvedValue({
      id: INVOICE_ID,
      userId: USER_B_ID,
      clientName: "Other",
      clientEmail: null,
      clientAddress: null,
      status: "DRAFT",
      issueDate: null,
      dueDate: null,
      currency: "USD",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      lineItems: [],
      payments: [],
    });

    const res = await request(app)
      .get(`/api/invoices/${INVOICE_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(404);
  });

  it("DELETE /api/invoices/:id when draft returns 204", async () => {
    invoiceFindUniqueMock.mockResolvedValue({
      id: INVOICE_ID,
      userId: USER_A_ID,
      status: "DRAFT",
    });
    invoiceDeleteMock.mockResolvedValue({});

    const res = await request(app)
      .delete(`/api/invoices/${INVOICE_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(204);
    expect(invoiceDeleteMock).toHaveBeenCalled();
  });

  it("DELETE /api/invoices/:id when SENT returns 400", async () => {
    invoiceFindUniqueMock.mockResolvedValue({
      id: INVOICE_ID,
      userId: USER_A_ID,
      status: "SENT",
    });

    const res = await request(app)
      .delete(`/api/invoices/${INVOICE_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/draft/);
    expect(invoiceDeleteMock).not.toHaveBeenCalled();
  });

  it("POST /api/invoices/:id/actions/mark-sent sets status SENT", async () => {
    const invoice = {
      id: INVOICE_ID,
      userId: USER_A_ID,
      clientName: "Acme",
      clientEmail: null,
      clientAddress: null,
      status: "DRAFT",
      issueDate: null,
      dueDate: null,
      currency: "USD",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      lineItems: [],
      payments: [],
    };
    invoiceFindUniqueMock.mockResolvedValue(invoice);
    invoiceUpdateMock.mockResolvedValue({
      ...invoice,
      status: "SENT",
      issueDate: new Date(),
    });

    const res = await request(app)
      .post(`/api/invoices/${INVOICE_ID}/actions/mark-sent`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("SENT");
    expect(res.body.issueDate).toBeDefined();
  });

  it("POST /api/invoices/:id/actions/mark-paid with insufficient stock returns 400", async () => {
    const invoice = {
      id: INVOICE_ID,
      userId: USER_A_ID,
      clientName: "Acme",
      lineItems: [
        {
          id: 1,
          invoiceId: INVOICE_ID,
          description: "Widget",
          quantity: 10,
          unitPrice: 1,
          productId: 5,
          product: {
            name: "Widget",
            stockLevel: { quantity: 2 },
          },
        },
      ],
      payments: [],
    };
    invoiceFindUniqueMock.mockResolvedValue(invoice);

    const res = await request(app)
      .post(`/api/invoices/${INVOICE_ID}/actions/mark-paid`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/[Ii]nsufficient stock/);
    expect(res.body.message).toMatch(/Widget/);
  });
});
