import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";

const USER_A_ID = 1;
const USER_B_ID = 2;
const ORG_ID = 10;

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
const findUniqueOrgMock = vi.fn();
const createOrgMock = vi.fn();
const createMemberMock = vi.fn();
const updateOrgMock = vi.fn();
const deleteOrgMock = vi.fn();
const countMemberMock = vi.fn();
const updateMemberMock = vi.fn();
const deleteMemberMock = vi.fn();
const findUniqueUserMock = vi.fn();

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    organizationMember: {
      findMany: (...args: unknown[]) => findManyMock(...args),
      findFirst: (...args: unknown[]) => findFirstMock(...args),
      create: (...args: unknown[]) => createMemberMock(...args),
      count: (...args: unknown[]) => countMemberMock(...args),
      update: (...args: unknown[]) => updateMemberMock(...args),
      delete: (...args: unknown[]) => deleteMemberMock(...args),
    },
    organization: {
      findUnique: (...args: unknown[]) => findUniqueOrgMock(...args),
      findFirst: (...args: unknown[]) => findUniqueOrgMock(...args),
      create: (...args: unknown[]) => createOrgMock(...args),
      update: (...args: unknown[]) => updateOrgMock(...args),
      delete: (...args: unknown[]) => deleteOrgMock(...args),
    },
    user: {
      findUnique: (...args: unknown[]) => findUniqueUserMock(...args),
    },
  },
}));

describe("organizations integration", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/organizations without auth returns 401", async () => {
    const res = await request(app).get("/api/organizations");
    expect(res.status).toBe(401);
  });

  it("POST /api/organizations without auth returns 401", async () => {
    const res = await request(app)
      .post("/api/organizations")
      .send({ name: "Acme", slug: "acme" });
    expect(res.status).toBe(401);
  });

  it("create org as user A, list returns it", async () => {
    const org = {
      id: ORG_ID,
      name: "Acme",
      slug: "acme",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    findUniqueOrgMock.mockResolvedValue(null);
    createOrgMock.mockResolvedValue(org);
    createMemberMock.mockResolvedValue({});

    const createRes = await request(app)
      .post("/api/organizations")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Acme", slug: "acme" });
    expect(createRes.status).toBe(201);
    expect(createRes.body).toMatchObject({ id: ORG_ID, name: "Acme", slug: "acme" });

    findManyMock.mockResolvedValue([
      {
        role: "ADMIN",
        organization: { id: org.id, name: org.name, slug: org.slug },
      },
    ]);
    const listRes = await request(app)
      .get("/api/organizations")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0]).toEqual({
      id: ORG_ID,
      name: "Acme",
      slug: "acme",
      role: "ADMIN",
    });
  });

  it("user B list does not include org they are not member of", async () => {
    findManyMock.mockResolvedValue([]);
    const listRes = await request(app)
      .get("/api/organizations")
      .set("Authorization", `Bearer ${tokenB()}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body).toEqual([]);
  });

  it("GET /api/organizations/:id as member A works", async () => {
    const org = {
      id: ORG_ID,
      name: "Acme",
      slug: "acme",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    findFirstMock.mockResolvedValue({ organizationId: ORG_ID, userId: USER_A_ID });
    findUniqueOrgMock.mockResolvedValue(org);

    const res = await request(app)
      .get(`/api/organizations/${ORG_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: ORG_ID, name: "Acme", slug: "acme" });
  });

  it("GET /api/organizations/:id as non-member B returns 404", async () => {
    findFirstMock.mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/organizations/${ORG_ID}`)
      .set("Authorization", `Bearer ${tokenB()}`);
    expect(res.status).toBe(404);
    expect(res.body.error).toBeDefined();
  });

  it("PATCH /api/organizations/:id as ADMIN succeeds", async () => {
    const updated = {
      id: ORG_ID,
      name: "Acme Inc",
      slug: "acme",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    findFirstMock.mockResolvedValue({ role: "ADMIN", organizationId: ORG_ID, userId: USER_A_ID });
    findUniqueOrgMock.mockResolvedValue(null); // slug not taken by another
    updateOrgMock.mockResolvedValue(updated);

    const res = await request(app)
      .patch(`/api/organizations/${ORG_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Acme Inc" });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Acme Inc");
  });

  it("DELETE /api/organizations/:id as ADMIN returns 204", async () => {
    findFirstMock.mockResolvedValue({ role: "ADMIN", organizationId: ORG_ID, userId: USER_A_ID });
    deleteOrgMock.mockResolvedValue(undefined);

    const res = await request(app)
      .delete(`/api/organizations/${ORG_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(204);
  });

  it("POST /api/organizations with duplicate slug returns 409", async () => {
    findUniqueOrgMock.mockResolvedValue({
      id: 99,
      name: "Other",
      slug: "acme",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await request(app)
      .post("/api/organizations")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Acme", slug: "acme" });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/slug|taken/i);
    expect(createOrgMock).not.toHaveBeenCalled();
  });

  it("GET /api/organizations/:id with invalid id returns 404", async () => {
    const res = await request(app)
      .get("/api/organizations/not-a-number")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(404);
  });

  describe("organization members", () => {
    it("GET /api/organizations/:organizationId/members without auth returns 401", async () => {
      const res = await request(app).get(`/api/organizations/${ORG_ID}/members`);
      expect(res.status).toBe(401);
    });

    it("GET .../members as non-member returns 404", async () => {
      findFirstMock.mockResolvedValue(null);
      const res = await request(app)
        .get(`/api/organizations/${ORG_ID}/members`)
        .set("Authorization", `Bearer ${tokenB()}`);
      expect(res.status).toBe(404);
    });

    it("GET .../members as member returns list with roles", async () => {
      findFirstMock.mockResolvedValueOnce({ role: "ADMIN", organizationId: ORG_ID, userId: USER_A_ID });
      findManyMock.mockResolvedValue([
        {
          userId: USER_A_ID,
          role: "ADMIN",
          user: { id: USER_A_ID, email: "a@test.com", name: "User A" },
        },
        {
          userId: USER_B_ID,
          role: "MEMBER",
          user: { id: USER_B_ID, email: "b@test.com", name: "User B" },
        },
      ]);
      const res = await request(app)
        .get(`/api/organizations/${ORG_ID}/members`)
        .set("Authorization", `Bearer ${tokenA()}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
      expect(res.body[0]).toMatchObject({ userId: USER_A_ID, role: "ADMIN", user: { id: USER_A_ID, email: "a@test.com" } });
      expect(res.body[1]).toMatchObject({ userId: USER_B_ID, role: "MEMBER", user: { id: USER_B_ID, email: "b@test.com" } });
    });

    it("POST .../members as non-ADMIN returns 404", async () => {
      findFirstMock.mockResolvedValue({ role: "MEMBER", organizationId: ORG_ID, userId: USER_B_ID });
      const res = await request(app)
        .post(`/api/organizations/${ORG_ID}/members`)
        .set("Authorization", `Bearer ${tokenB()}`)
        .send({ email: "c@test.com", role: "MEMBER" });
      expect(res.status).toBe(404);
      expect(createMemberMock).not.toHaveBeenCalled();
    });

    it("POST .../members as ADMIN with email adds member and list includes new member", async () => {
      const USER_C_ID = 3;
      findFirstMock
        .mockResolvedValueOnce({ role: "ADMIN", organizationId: ORG_ID, userId: USER_A_ID })
        .mockResolvedValueOnce(null);
      findUniqueUserMock.mockResolvedValue({ id: USER_C_ID, email: "c@test.com", name: "User C" });
      createMemberMock.mockResolvedValue({ userId: USER_C_ID, organizationId: ORG_ID, role: "MEMBER" });

      const addRes = await request(app)
        .post(`/api/organizations/${ORG_ID}/members`)
        .set("Authorization", `Bearer ${tokenA()}`)
        .send({ email: "c@test.com", role: "MEMBER" });
      expect(addRes.status).toBe(201);
      expect(addRes.body).toMatchObject({ userId: USER_C_ID, role: "MEMBER" });
      expect(createMemberMock).toHaveBeenCalledWith({
        data: { organizationId: ORG_ID, userId: USER_C_ID, role: "MEMBER" },
      });

      findFirstMock.mockResolvedValueOnce({ role: "ADMIN", organizationId: ORG_ID, userId: USER_A_ID });
      findManyMock.mockResolvedValue([
        { userId: USER_A_ID, role: "ADMIN", user: { id: USER_A_ID, email: "a@test.com", name: "User A" } },
        { userId: USER_C_ID, role: "MEMBER", user: { id: USER_C_ID, email: "c@test.com", name: "User C" } },
      ]);
      const listRes = await request(app)
        .get(`/api/organizations/${ORG_ID}/members`)
        .set("Authorization", `Bearer ${tokenA()}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body).toHaveLength(2);
      expect(listRes.body.some((m: { userId: number }) => m.userId === USER_C_ID)).toBe(true);
    });

    it("POST .../members when user already member returns 409", async () => {
      findFirstMock
        .mockResolvedValueOnce({ role: "ADMIN", organizationId: ORG_ID, userId: USER_A_ID })
        .mockResolvedValueOnce({ userId: USER_B_ID, organizationId: ORG_ID });
      findUniqueUserMock.mockResolvedValue({ id: USER_B_ID, email: "b@test.com", name: "User B" });

      const res = await request(app)
        .post(`/api/organizations/${ORG_ID}/members`)
        .set("Authorization", `Bearer ${tokenA()}`)
        .send({ email: "b@test.com", role: "MEMBER" });
      expect(res.status).toBe(409);
      expect(res.body.error).toMatch(/already a member/i);
      expect(createMemberMock).not.toHaveBeenCalled();
    });

    it("PATCH .../members/:userId as ADMIN updates role", async () => {
      findFirstMock
        .mockResolvedValueOnce({ role: "ADMIN", organizationId: ORG_ID, userId: USER_A_ID })
        .mockResolvedValueOnce({ userId: USER_B_ID, organizationId: ORG_ID, role: "MEMBER" });
      countMemberMock.mockResolvedValue(2);
      updateMemberMock.mockResolvedValue({ userId: USER_B_ID, organizationId: ORG_ID, role: "ADMIN" });

      const res = await request(app)
        .patch(`/api/organizations/${ORG_ID}/members/${USER_B_ID}`)
        .set("Authorization", `Bearer ${tokenA()}`)
        .send({ role: "ADMIN" });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ userId: USER_B_ID, role: "ADMIN" });
      expect(updateMemberMock).toHaveBeenCalled();
    });

    it("PATCH demote last admin returns 400", async () => {
      findFirstMock
        .mockResolvedValueOnce({ role: "ADMIN", organizationId: ORG_ID, userId: USER_A_ID })
        .mockResolvedValueOnce({ userId: USER_A_ID, organizationId: ORG_ID, role: "ADMIN" });
      countMemberMock.mockResolvedValue(1);

      const res = await request(app)
        .patch(`/api/organizations/${ORG_ID}/members/${USER_A_ID}`)
        .set("Authorization", `Bearer ${tokenA()}`)
        .send({ role: "MEMBER" });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/last admin/i);
      expect(updateMemberMock).not.toHaveBeenCalled();
    });

    it("DELETE .../members/:userId as ADMIN removes member", async () => {
      findFirstMock
        .mockResolvedValueOnce({ role: "ADMIN", organizationId: ORG_ID, userId: USER_A_ID })
        .mockResolvedValueOnce({ userId: USER_B_ID, organizationId: ORG_ID, role: "MEMBER" });
      countMemberMock.mockResolvedValue(1);
      deleteMemberMock.mockResolvedValue(undefined);

      const res = await request(app)
        .delete(`/api/organizations/${ORG_ID}/members/${USER_B_ID}`)
        .set("Authorization", `Bearer ${tokenA()}`);
      expect(res.status).toBe(204);
      expect(deleteMemberMock).toHaveBeenCalled();
    });

    it("DELETE last admin returns 400", async () => {
      findFirstMock
        .mockResolvedValueOnce({ role: "ADMIN", organizationId: ORG_ID, userId: USER_A_ID })
        .mockResolvedValueOnce({ userId: USER_A_ID, organizationId: ORG_ID, role: "ADMIN" });
      countMemberMock.mockResolvedValue(1);

      const res = await request(app)
        .delete(`/api/organizations/${ORG_ID}/members/${USER_A_ID}`)
        .set("Authorization", `Bearer ${tokenA()}`);
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/last admin/i);
      expect(deleteMemberMock).not.toHaveBeenCalled();
    });

    it("DELETE .../members/:userId as self (leave org) returns 204", async () => {
      findFirstMock
        .mockResolvedValueOnce({ role: "MEMBER", organizationId: ORG_ID, userId: USER_B_ID })
        .mockResolvedValueOnce({ userId: USER_B_ID, organizationId: ORG_ID, role: "MEMBER" });
      countMemberMock.mockResolvedValue(1);
      deleteMemberMock.mockResolvedValue(undefined);

      const res = await request(app)
        .delete(`/api/organizations/${ORG_ID}/members/${USER_B_ID}`)
        .set("Authorization", `Bearer ${tokenB()}`);
      expect(res.status).toBe(204);
      expect(deleteMemberMock).toHaveBeenCalled();
    });
  });
});
