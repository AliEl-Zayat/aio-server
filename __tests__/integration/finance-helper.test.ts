import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";

const USER_ID = 1;
const token = () =>
  signToken(
    { userId: USER_ID, email: "u@test.com", role: "USER" },
    config.jwtSecret
  );

const findUniqueMock = vi.fn();
const upsertMock = vi.fn();

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    financeSnapshot: {
      findUnique: (...args: unknown[]) => findUniqueMock(...args),
      upsert: (...args: unknown[]) => upsertMock(...args),
    },
  },
}));

describe("finance-helper integration", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/finance-helper/snapshot without auth returns 401", async () => {
    const res = await request(app).get("/api/finance-helper/snapshot");
    expect(res.status).toBe(401);
  });

  it("GET /api/finance-helper/snapshot returns 404 when no snapshot", async () => {
    findUniqueMock.mockResolvedValue(null);
    const res = await request(app)
      .get("/api/finance-helper/snapshot")
      .set("Authorization", `Bearer ${token()}`);
    expect(res.status).toBe(404);
    expect(res.body.error).toBeDefined();
  });

  it("GET /api/finance-helper/snapshot returns 200 with data when snapshot exists", async () => {
    const snapshot = {
      id: 1,
      userId: USER_ID,
      savings: 1000,
      availableMoney: 500,
      funds: 200,
      incomes: 3000,
      notes: "ok",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    findUniqueMock.mockResolvedValue(snapshot);
    const res = await request(app)
      .get("/api/finance-helper/snapshot")
      .set("Authorization", `Bearer ${token()}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: 1,
      userId: USER_ID,
      savings: 1000,
      availableMoney: 500,
      funds: 200,
      incomes: 3000,
      notes: "ok",
    });
    expect(res.body.lastUpdatedAt).toBeDefined();
  });

  it("PUT /api/finance-helper/snapshot creates snapshot and returns 200", async () => {
    const created = {
      id: 1,
      userId: USER_ID,
      savings: 100,
      availableMoney: 50,
      funds: 0,
      incomes: 200,
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    upsertMock.mockResolvedValue(created);
    const res = await request(app)
      .put("/api/finance-helper/snapshot")
      .set("Authorization", `Bearer ${token()}`)
      .send({ savings: 100, availableMoney: 50, incomes: 200 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ savings: 100, incomes: 200 });
    expect(res.body.lastUpdatedAt).toBeDefined();
  });

  it("GET /api/finance-helper/reminder-status without auth returns 401", async () => {
    const res = await request(app).get("/api/finance-helper/reminder-status");
    expect(res.status).toBe(401);
  });

  it("GET /api/finance-helper/reminder-status returns overdue when no snapshot", async () => {
    findUniqueMock.mockResolvedValue(null);
    const res = await request(app)
      .get("/api/finance-helper/reminder-status")
      .set("Authorization", `Bearer ${token()}`);
    expect(res.status).toBe(200);
    expect(res.body.overdue).toBe(true);
    expect(res.body.lastUpdatedAt).toBeNull();
  });

  it("GET /api/finance-helper/reminder-status returns not overdue when updated within 7 days", async () => {
    const recent = new Date();
    recent.setDate(recent.getDate() - 1);
    findUniqueMock.mockResolvedValue({
      id: 1,
      userId: USER_ID,
      savings: 0,
      availableMoney: 0,
      funds: 0,
      incomes: 0,
      notes: null,
      createdAt: recent,
      updatedAt: recent,
    });
    const res = await request(app)
      .get("/api/finance-helper/reminder-status")
      .set("Authorization", `Bearer ${token()}`);
    expect(res.status).toBe(200);
    expect(res.body.overdue).toBe(false);
    expect(res.body.lastUpdatedAt).toBeDefined();
  });

  it("GET /api/finance-helper/reminder-status returns overdue when updated more than 7 days ago", async () => {
    const old = new Date();
    old.setDate(old.getDate() - 8);
    findUniqueMock.mockResolvedValue({
      id: 1,
      userId: USER_ID,
      savings: 0,
      availableMoney: 0,
      funds: 0,
      incomes: 0,
      notes: null,
      createdAt: old,
      updatedAt: old,
    });
    const res = await request(app)
      .get("/api/finance-helper/reminder-status")
      .set("Authorization", `Bearer ${token()}`);
    expect(res.status).toBe(200);
    expect(res.body.overdue).toBe(true);
  });
});
