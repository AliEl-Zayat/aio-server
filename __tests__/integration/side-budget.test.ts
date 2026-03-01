import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";

const USER_A_ID = 1;
const USER_B_ID = 2;
const ENTRY_ID = 10;

const tokenA = () =>
  signToken(
    { userId: USER_A_ID, email: "a@test.com", role: "USER" },
    config.jwtSecret
  );
const tokenB = () =>
  signToken(
    { userId: USER_B_ID, email: "b@test.com", role: "USER" },
    config.jwtSecret
  );

const findManyMock = vi.fn();
const findFirstMock = vi.fn();
const createMock = vi.fn();
const updateMock = vi.fn();
const deleteMock = vi.fn();

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    sideBudgetEntry: {
      findMany: (...args: unknown[]) => findManyMock(...args),
      findFirst: (...args: unknown[]) => findFirstMock(...args),
      create: (...args: unknown[]) => createMock(...args),
      update: (...args: unknown[]) => updateMock(...args),
      delete: (...args: unknown[]) => deleteMock(...args),
    },
  },
}));

const uploadFileMock = vi.fn();
vi.mock("../../src/lib/upload-service.js", () => ({
  uploadFile: (...args: unknown[]) => uploadFileMock(...args),
}));
vi.mock("../../src/lib/r2-config.js", () => ({
  getR2Config: () => ({
    accountId: "test",
    accessKeyId: "key",
    secretAccessKey: "secret",
    bucketName: "bucket",
    endpoint: "https://test.r2.cloudflarestorage.com",
  }),
}));
vi.mock("../../src/lib/r2-client.js", () => ({
  uploadBuffer: vi.fn(),
  deleteObject: vi.fn().mockResolvedValue(undefined),
}));

describe("side-budget integration", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/side-budget/entries without auth returns 401", async () => {
    const res = await request(app).get("/api/side-budget/entries");
    expect(res.status).toBe(401);
  });

  it("GET /api/side-budget/entries returns empty list", async () => {
    findManyMock.mockResolvedValue([]);
    const res = await request(app)
      .get("/api/side-budget/entries")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("POST /api/side-budget/entries with proofUrl returns 201", async () => {
    const entry = {
      id: ENTRY_ID,
      userId: USER_A_ID,
      amount: 100,
      date: new Date("2025-01-15"),
      type: "INCOME",
      description: "Freelance",
      proofFileUrl: null,
      proofUrl: "https://example.com/invoice",
      proofNote: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    createMock.mockResolvedValue(entry);
    const res = await request(app)
      .post("/api/side-budget/entries")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        amount: 100,
        date: "2025-01-15",
        type: "INCOME",
        description: "Freelance",
        proofUrl: "https://example.com/invoice",
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: ENTRY_ID,
      amount: 100,
      type: "INCOME",
      proofUrl: "https://example.com/invoice",
    });
  });

  it("POST /api/side-budget/entries with proofNote only returns 201", async () => {
    const entry = {
      id: ENTRY_ID,
      userId: USER_A_ID,
      amount: 50,
      date: new Date(),
      type: "EXPENSE",
      description: null,
      proofFileUrl: null,
      proofUrl: null,
      proofNote: "Receipt #123",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    createMock.mockResolvedValue(entry);
    const res = await request(app)
      .post("/api/side-budget/entries")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        amount: 50,
        date: new Date().toISOString(),
        type: "EXPENSE",
        proofNote: "Receipt #123",
      });
    expect(res.status).toBe(201);
    expect(res.body.proofNote).toBe("Receipt #123");
  });

  it("POST /api/side-budget/entries without proof returns 400", async () => {
    const res = await request(app)
      .post("/api/side-budget/entries")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        amount: 100,
        date: "2025-01-15",
        type: "INCOME",
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
    expect(createMock).not.toHaveBeenCalled();
  });

  it("GET /api/side-budget/entries/:id returns 200 when owner", async () => {
    const entry = {
      id: ENTRY_ID,
      userId: USER_A_ID,
      amount: 100,
      date: new Date(),
      type: "INCOME",
      description: null,
      proofFileUrl: null,
      proofUrl: "https://example.com",
      proofNote: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    findFirstMock.mockResolvedValue(entry);
    const res = await request(app)
      .get(`/api/side-budget/entries/${ENTRY_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(ENTRY_ID);
  });

  it("GET /api/side-budget/entries/:id returns 404 when not owner", async () => {
    findFirstMock.mockResolvedValue(null);
    const res = await request(app)
      .get(`/api/side-budget/entries/${ENTRY_ID}`)
      .set("Authorization", `Bearer ${tokenB()}`);
    expect(res.status).toBe(404);
  });

  it("DELETE /api/side-budget/entries/:id returns 204 when owner", async () => {
    findFirstMock.mockResolvedValue({
      id: ENTRY_ID,
      userId: USER_A_ID,
      proofFileUrl: null,
    });
    deleteMock.mockResolvedValue({});
    const res = await request(app)
      .delete(`/api/side-budget/entries/${ENTRY_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(204);
    expect(deleteMock).toHaveBeenCalledWith({ where: { id: ENTRY_ID } });
  });

  it("DELETE /api/side-budget/entries/:id returns 404 when not owner", async () => {
    findFirstMock.mockResolvedValue(null);
    const res = await request(app)
      .delete(`/api/side-budget/entries/${ENTRY_ID}`)
      .set("Authorization", `Bearer ${tokenB()}`);
    expect(res.status).toBe(404);
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it("GET /api/side-budget/summary returns incomeTotal and expenseTotal", async () => {
    findManyMock.mockResolvedValue([
      { type: "INCOME", amount: 100 },
      { type: "INCOME", amount: 50 },
      { type: "EXPENSE", amount: 30 },
    ]);
    const res = await request(app)
      .get("/api/side-budget/summary")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ incomeTotal: 150, expenseTotal: 30 });
  });

  it("GET /api/side-budget/summary without auth returns 401", async () => {
    const res = await request(app).get("/api/side-budget/summary");
    expect(res.status).toBe(401);
  });

  it("POST /api/side-budget/entries/:id/upload-proof with file returns 200 and proofFileUrl", async () => {
    const entry = {
      id: ENTRY_ID,
      userId: USER_A_ID,
      amount: 100,
      date: new Date(),
      type: "INCOME",
      description: null,
      proofFileUrl: null,
      proofUrl: null,
      proofNote: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    findFirstMock.mockResolvedValue(entry);
    const updatedEntry = {
      ...entry,
      proofFileUrl: "https://pub.r2.dev/side-budget/10/proof.pdf",
    };
    updateMock.mockResolvedValue(updatedEntry);
    uploadFileMock.mockResolvedValue({
      key: "side-budget/10/proof.pdf",
      url: "https://pub.r2.dev/side-budget/10/proof.pdf",
    });

    const buffer = Buffer.from("%PDF-1.4 fake pdf content");
    const res = await request(app)
      .post(`/api/side-budget/entries/${ENTRY_ID}/upload-proof`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .attach("file", buffer, "proof.pdf");

    expect(res.status).toBe(200);
    expect(res.body.proofFileUrl).toBe("https://pub.r2.dev/side-budget/10/proof.pdf");
    expect(uploadFileMock).toHaveBeenCalledTimes(1);
    expect(updateMock).toHaveBeenCalledWith({
      where: { id: ENTRY_ID },
      data: { proofFileUrl: "https://pub.r2.dev/side-budget/10/proof.pdf" },
    });
  });

  it("POST /api/side-budget/entries/:id/upload-proof without file returns 400", async () => {
    findFirstMock.mockResolvedValue({
      id: ENTRY_ID,
      userId: USER_A_ID,
    });
    const res = await request(app)
      .post(`/api/side-budget/entries/${ENTRY_ID}/upload-proof`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/no file|uploaded/i);
    expect(uploadFileMock).not.toHaveBeenCalled();
  });
});
