import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";

const USER_A_ID = 1;
const USER_B_ID = 2;
const COMPANY_ID = 5;
const PERSON_ID_COMMON = 20;
const PERSON_ID_COMPANY = 21;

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

const personFindManyMock = vi.fn();
const personFindFirstMock = vi.fn();
const personCreateMock = vi.fn();
const personUpdateMock = vi.fn();
const personDeleteMock = vi.fn();
const companyFindFirstMock = vi.fn();
const orgMemberFindFirstMock = vi.fn();
const projectFindUniqueMock = vi.fn();

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    person: {
      findMany: (...args: unknown[]) => personFindManyMock(...args),
      findFirst: (...args: unknown[]) => personFindFirstMock(...args),
      create: (...args: unknown[]) => personCreateMock(...args),
      update: (...args: unknown[]) => personUpdateMock(...args),
      delete: (...args: unknown[]) => personDeleteMock(...args),
    },
    company: {
      findFirst: (...args: unknown[]) => companyFindFirstMock(...args),
    },
    organizationMember: {
      findFirst: (...args: unknown[]) => orgMemberFindFirstMock(...args),
    },
    project: {
      findUnique: (...args: unknown[]) => projectFindUniqueMock(...args),
    },
  },
}));

describe("knowledge-people integration", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/knowledge/people without auth returns 401", async () => {
    const res = await request(app).get("/api/knowledge/people");
    expect(res.status).toBe(401);
  });

  it("GET /api/knowledge/people returns empty list", async () => {
    personFindManyMock.mockResolvedValue([]);
    const res = await request(app)
      .get("/api/knowledge/people")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("create person (name only) returns 201", async () => {
    const person = {
      id: PERSON_ID_COMMON,
      name: "Jane Doe",
      email: null,
      phone: null,
      notes: null,
      fcmToken: null,
      userId: USER_A_ID,
      companyId: null,
      organizationId: null,
      projectId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      company: null,
      organization: null,
      project: null,
    };
    personCreateMock.mockResolvedValue(person);

    const res = await request(app)
      .post("/api/knowledge/people")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Jane Doe" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: PERSON_ID_COMMON,
      name: "Jane Doe",
      companyId: null,
    });
    expect(companyFindFirstMock).not.toHaveBeenCalled();
  });

  it("create person with companyId returns 201 when company owned", async () => {
    const company = { id: COMPANY_ID, name: "Acme", slug: "acme" };
    const person = {
      id: PERSON_ID_COMPANY,
      name: "John at Acme",
      email: "john@acme.com",
      phone: null,
      notes: null,
      fcmToken: null,
      userId: USER_A_ID,
      companyId: COMPANY_ID,
      organizationId: null,
      projectId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      company,
      organization: null,
      project: null,
    };
    companyFindFirstMock.mockResolvedValue(company);
    personCreateMock.mockResolvedValue(person);

    const res = await request(app)
      .post("/api/knowledge/people")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "John at Acme", email: "john@acme.com", companyId: COMPANY_ID });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: PERSON_ID_COMPANY,
      name: "John at Acme",
      companyId: COMPANY_ID,
    });
    expect(res.body.company).toMatchObject({ id: COMPANY_ID, slug: "acme" });
  });

  it("create person with non-owned companyId returns 404", async () => {
    companyFindFirstMock.mockResolvedValue(null);

    const res = await request(app)
      .post("/api/knowledge/people")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Someone", companyId: COMPANY_ID });
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/company|not found/i);
    expect(personCreateMock).not.toHaveBeenCalled();
  });

  it("GET with both companyId and organizationId returns 400", async () => {
    const res = await request(app)
      .get("/api/knowledge/people?companyId=1&organizationId=2")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/at most one/i);
    expect(personFindManyMock).not.toHaveBeenCalled();
  });

  it("list with companyId filter returns only that company people", async () => {
    const person = {
      id: PERSON_ID_COMPANY,
      name: "John",
      userId: USER_A_ID,
      companyId: COMPANY_ID,
      organizationId: null,
      projectId: null,
      company: { id: COMPANY_ID, name: "Acme", slug: "acme" },
      organization: null,
      project: null,
    };
    personFindManyMock.mockResolvedValue([person]);

    const res = await request(app)
      .get(`/api/knowledge/people?companyId=${COMPANY_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].companyId).toBe(COMPANY_ID);
    expect(personFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER_A_ID, companyId: COMPANY_ID },
      })
    );
  });

  it("get by id returns person when owner", async () => {
    const person = {
      id: PERSON_ID_COMMON,
      name: "Jane Doe",
      email: null,
      phone: null,
      notes: null,
      fcmToken: null,
      userId: USER_A_ID,
      companyId: null,
      organizationId: null,
      projectId: null,
      company: null,
      organization: null,
      project: null,
    };
    personFindFirstMock.mockResolvedValue(person);

    const res = await request(app)
      .get(`/api/knowledge/people/${PERSON_ID_COMMON}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: PERSON_ID_COMMON, name: "Jane Doe" });
  });

  it("get by id returns 404 for other user person", async () => {
    personFindFirstMock.mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/knowledge/people/${PERSON_ID_COMMON}`)
      .set("Authorization", `Bearer ${tokenB()}`);
    expect(res.status).toBe(404);
    expect(res.body.error).toBeDefined();
  });

  it("update returns 200", async () => {
    const person = {
      id: PERSON_ID_COMMON,
      name: "Jane Doe",
      email: null,
      phone: null,
      notes: null,
      fcmToken: null,
      userId: USER_A_ID,
      companyId: null,
      organizationId: null,
      projectId: null,
    };
    const updated = {
      ...person,
      name: "Jane Smith",
      email: "jane@example.com",
      company: null,
      organization: null,
      project: null,
    };
    personFindFirstMock.mockResolvedValue(person);
    personUpdateMock.mockResolvedValue(updated);

    const res = await request(app)
      .patch(`/api/knowledge/people/${PERSON_ID_COMMON}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Jane Smith", email: "jane@example.com" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "Jane Smith", email: "jane@example.com" });
  });

  it("delete returns 204", async () => {
    const person = {
      id: PERSON_ID_COMMON,
      name: "Jane Doe",
      userId: USER_A_ID,
      companyId: null,
    };
    personFindFirstMock.mockResolvedValue(person);
    personDeleteMock.mockResolvedValue(person);

    const deleteRes = await request(app)
      .delete(`/api/knowledge/people/${PERSON_ID_COMMON}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(deleteRes.status).toBe(204);

    personFindFirstMock.mockResolvedValue(null);
    const getRes = await request(app)
      .get(`/api/knowledge/people/${PERSON_ID_COMMON}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(getRes.status).toBe(404);
  });
});
