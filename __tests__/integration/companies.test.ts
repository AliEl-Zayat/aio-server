import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";

const USER_A_ID = 1;
const USER_B_ID = 2;
const COMPANY_ID = 5;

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

const companyFindManyMock = vi.fn();
const companyFindFirstMock = vi.fn();
const companyCreateMock = vi.fn();
const companyUpdateMock = vi.fn();
const companyDeleteMock = vi.fn();

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    company: {
      findMany: (...args: unknown[]) => companyFindManyMock(...args),
      findFirst: (...args: unknown[]) => companyFindFirstMock(...args),
      create: (...args: unknown[]) => companyCreateMock(...args),
      update: (...args: unknown[]) => companyUpdateMock(...args),
      delete: (...args: unknown[]) => companyDeleteMock(...args),
    },
  },
}));

describe("companies integration", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/companies without auth returns 401", async () => {
    const res = await request(app).get("/api/companies");
    expect(res.status).toBe(401);
  });

  it("GET /api/companies returns empty list", async () => {
    companyFindManyMock.mockResolvedValue([]);
    const res = await request(app)
      .get("/api/companies")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("create company returns 201 and list returns it", async () => {
    const company = {
      id: COMPANY_ID,
      name: "Acme Corp",
      slug: "acme-corp",
      userId: USER_A_ID,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    companyFindFirstMock.mockResolvedValue(null);
    companyCreateMock.mockResolvedValue(company);

    const createRes = await request(app)
      .post("/api/companies")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Acme Corp", slug: "acme-corp" });
    expect(createRes.status).toBe(201);
    expect(createRes.body).toMatchObject({
      id: COMPANY_ID,
      name: "Acme Corp",
      slug: "acme-corp",
    });

    companyFindManyMock.mockResolvedValue([company]);
    const listRes = await request(app)
      .get("/api/companies")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0]).toMatchObject({ id: COMPANY_ID, slug: "acme-corp" });
  });

  it("create duplicate slug for same user returns 409", async () => {
    companyFindFirstMock.mockResolvedValue({
      id: 99,
      userId: USER_A_ID,
      slug: "acme-corp",
    });

    const res = await request(app)
      .post("/api/companies")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Acme Corp", slug: "acme-corp" });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/slug|taken/i);
    expect(companyCreateMock).not.toHaveBeenCalled();
  });

  it("get by id returns company when owner", async () => {
    const company = {
      id: COMPANY_ID,
      name: "Acme Corp",
      slug: "acme-corp",
      userId: USER_A_ID,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    companyFindFirstMock.mockResolvedValue(company);

    const res = await request(app)
      .get(`/api/companies/${COMPANY_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: COMPANY_ID, name: "Acme Corp" });
  });

  it("get by id returns 404 for other user company", async () => {
    companyFindFirstMock.mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/companies/${COMPANY_ID}`)
      .set("Authorization", `Bearer ${tokenB()}`);
    expect(res.status).toBe(404);
    expect(res.body.error).toBeDefined();
  });

  it("update returns 200", async () => {
    const company = {
      id: COMPANY_ID,
      name: "Acme Corp",
      slug: "acme-corp",
      userId: USER_A_ID,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    companyFindFirstMock
      .mockResolvedValueOnce(company)
      .mockResolvedValueOnce(null);
    const updated = { ...company, name: "Acme Inc", slug: "acme-inc" };
    companyUpdateMock.mockResolvedValue(updated);

    const res = await request(app)
      .patch(`/api/companies/${COMPANY_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Acme Inc", slug: "acme-inc" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "Acme Inc", slug: "acme-inc" });
  });

  it("update slug to taken returns 409", async () => {
    const company = {
      id: COMPANY_ID,
      name: "Acme Corp",
      slug: "acme-corp",
      userId: USER_A_ID,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    companyFindFirstMock
      .mockResolvedValueOnce(company)
      .mockResolvedValueOnce({ id: 99, userId: USER_A_ID, slug: "other-corp" });

    const res = await request(app)
      .patch(`/api/companies/${COMPANY_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ slug: "other-corp" });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/slug|taken/i);
    expect(companyUpdateMock).not.toHaveBeenCalled();
  });

  it("delete returns 204 and get after returns 404", async () => {
    const company = {
      id: COMPANY_ID,
      name: "Acme Corp",
      slug: "acme-corp",
      userId: USER_A_ID,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    companyFindFirstMock.mockResolvedValue(company);
    companyDeleteMock.mockResolvedValue(company);

    const deleteRes = await request(app)
      .delete(`/api/companies/${COMPANY_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(deleteRes.status).toBe(204);

    companyFindFirstMock.mockResolvedValue(null);
    const getRes = await request(app)
      .get(`/api/companies/${COMPANY_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(getRes.status).toBe(404);
  });
});
