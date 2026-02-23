import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";

const USER_A_ID = 1;
const USER_B_ID = 2;
const ORG_ID = 10;
const PROJECT_ID_PERSONAL = 1;
const PROJECT_ID_ORG = 2;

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

const projectFindManyMock = vi.fn();
const projectFindFirstMock = vi.fn();
const projectFindUniqueMock = vi.fn();
const projectCreateMock = vi.fn();
const projectUpdateMock = vi.fn();
const projectDeleteMock = vi.fn();
const orgMemberFindManyMock = vi.fn();
const orgMemberFindFirstMock = vi.fn();

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    project: {
      findMany: (...args: unknown[]) => projectFindManyMock(...args),
      findFirst: (...args: unknown[]) => projectFindFirstMock(...args),
      findUnique: (...args: unknown[]) => projectFindUniqueMock(...args),
      create: (...args: unknown[]) => projectCreateMock(...args),
      update: (...args: unknown[]) => projectUpdateMock(...args),
      delete: (...args: unknown[]) => projectDeleteMock(...args),
    },
    organizationMember: {
      findMany: (...args: unknown[]) => orgMemberFindManyMock(...args),
      findFirst: (...args: unknown[]) => orgMemberFindFirstMock(...args),
    },
  },
}));

describe("projects integration", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/projects without auth returns 401", async () => {
    const res = await request(app).get("/api/projects");
    expect(res.status).toBe(401);
  });

  it("POST /api/projects without auth returns 401", async () => {
    const res = await request(app)
      .post("/api/projects")
      .send({ name: "My Project", slug: "my-project" });
    expect(res.status).toBe(401);
  });

  it("create personal project, list and get only as owner", async () => {
    const personalProject = {
      id: PROJECT_ID_PERSONAL,
      name: "My Project",
      slug: "my-project",
      userId: USER_A_ID,
      organizationId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    projectFindFirstMock.mockResolvedValue(null);
    projectCreateMock.mockResolvedValue(personalProject);

    const createRes = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "My Project", slug: "my-project" });
    expect(createRes.status).toBe(201);
    expect(createRes.body).toMatchObject({
      id: PROJECT_ID_PERSONAL,
      name: "My Project",
      slug: "my-project",
      userId: USER_A_ID,
      organizationId: null,
    });

    orgMemberFindManyMock.mockResolvedValue([]);
    projectFindManyMock.mockResolvedValue([personalProject]);
    const listRes = await request(app)
      .get("/api/projects")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0]).toMatchObject({ id: PROJECT_ID_PERSONAL, slug: "my-project" });

    projectFindUniqueMock.mockResolvedValue(personalProject);
    orgMemberFindFirstMock.mockResolvedValue(null);
    const getRes = await request(app)
      .get(`/api/projects/${PROJECT_ID_PERSONAL}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body).toMatchObject({ id: PROJECT_ID_PERSONAL, name: "My Project" });
  });

  it("user B list does not include user A personal project", async () => {
    orgMemberFindManyMock.mockResolvedValue([]);
    projectFindManyMock.mockResolvedValue([]);
    const listRes = await request(app)
      .get("/api/projects")
      .set("Authorization", `Bearer ${tokenB()}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body).toEqual([]);
  });

  it("create org project as member A, list and get as same user", async () => {
    orgMemberFindFirstMock.mockResolvedValue({ organizationId: ORG_ID, userId: USER_A_ID });
    projectFindFirstMock.mockResolvedValue(null);
    const orgProject = {
      id: PROJECT_ID_ORG,
      name: "Org Project",
      slug: "org-project",
      userId: USER_A_ID,
      organizationId: ORG_ID,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    projectCreateMock.mockResolvedValue(orgProject);

    const createRes = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Org Project", slug: "org-project", organizationId: ORG_ID });
    expect(createRes.status).toBe(201);
    expect(createRes.body).toMatchObject({
      id: PROJECT_ID_ORG,
      organizationId: ORG_ID,
      slug: "org-project",
    });

    orgMemberFindManyMock.mockResolvedValue([{ organizationId: ORG_ID }]);
    projectFindManyMock.mockResolvedValue([orgProject]);
    const listRes = await request(app)
      .get("/api/projects")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0].organizationId).toBe(ORG_ID);

    projectFindUniqueMock.mockResolvedValue(orgProject);
    orgMemberFindFirstMock.mockResolvedValue({ organizationId: ORG_ID, userId: USER_A_ID });
    const getRes = await request(app)
      .get(`/api/projects/${PROJECT_ID_ORG}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body).toMatchObject({ id: PROJECT_ID_ORG, name: "Org Project" });
  });

  it("other user (non-member) cannot get org project", async () => {
    const orgProject = {
      id: PROJECT_ID_ORG,
      name: "Org Project",
      slug: "org-project",
      userId: USER_A_ID,
      organizationId: ORG_ID,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    projectFindUniqueMock.mockResolvedValue(orgProject);
    orgMemberFindFirstMock.mockResolvedValue(null);

    const getRes = await request(app)
      .get(`/api/projects/${PROJECT_ID_ORG}`)
      .set("Authorization", `Bearer ${tokenB()}`);
    expect(getRes.status).toBe(404);
    expect(getRes.body.error).toBeDefined();
  });

  it("slug uniqueness personal returns 409", async () => {
    projectFindFirstMock.mockResolvedValue({
      id: 99,
      userId: USER_A_ID,
      slug: "my-project",
      organizationId: null,
    });

    const res = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "My Project", slug: "my-project" });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/slug|taken/i);
    expect(projectCreateMock).not.toHaveBeenCalled();
  });

  it("slug uniqueness org returns 409", async () => {
    orgMemberFindFirstMock.mockResolvedValue({ organizationId: ORG_ID, userId: USER_A_ID });
    projectFindFirstMock.mockResolvedValue({
      id: 99,
      organizationId: ORG_ID,
      slug: "org-project",
    });

    const res = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Org Project", slug: "org-project", organizationId: ORG_ID });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/slug|taken/i);
    expect(projectCreateMock).not.toHaveBeenCalled();
  });

  it("GET /api/projects?scope=personal returns only personal", async () => {
    const personal = {
      id: PROJECT_ID_PERSONAL,
      name: "Personal",
      slug: "personal",
      userId: USER_A_ID,
      organizationId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    projectFindManyMock.mockResolvedValue([personal]);
    orgMemberFindManyMock.mockResolvedValue([]);

    const res = await request(app)
      .get("/api/projects?scope=personal")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].organizationId).toBeNull();
    expect(projectFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER_A_ID, organizationId: null },
      })
    );
  });

  it("GET /api/projects/:id with invalid id returns 404", async () => {
    const res = await request(app)
      .get("/api/projects/not-a-number")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(404);
  });

  it("PATCH /api/projects/:id as owner succeeds", async () => {
    const personal = {
      id: PROJECT_ID_PERSONAL,
      name: "My Project",
      slug: "my-project",
      userId: USER_A_ID,
      organizationId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const updated = { ...personal, name: "Updated Name", updatedAt: new Date() };
    projectFindUniqueMock
      .mockResolvedValueOnce(personal)
      .mockResolvedValueOnce(updated);
    projectFindFirstMock.mockResolvedValue(null);
    projectUpdateMock.mockResolvedValue(updated);

    const res = await request(app)
      .patch(`/api/projects/${PROJECT_ID_PERSONAL}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Updated Name" });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Updated Name");
  });

  it("DELETE /api/projects/:id as owner returns 204", async () => {
    const personal = {
      id: PROJECT_ID_PERSONAL,
      userId: USER_A_ID,
      organizationId: null,
    };
    projectFindUniqueMock.mockResolvedValue(personal);
    orgMemberFindFirstMock.mockResolvedValue(null);
    projectDeleteMock.mockResolvedValue(undefined);

    const res = await request(app)
      .delete(`/api/projects/${PROJECT_ID_PERSONAL}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(204);
    expect(projectDeleteMock).toHaveBeenCalledWith({ where: { id: PROJECT_ID_PERSONAL } });
  });

  it("PATCH with duplicate slug in same scope returns 409", async () => {
    const personal = {
      id: PROJECT_ID_PERSONAL,
      name: "My Project",
      slug: "my-project",
      userId: USER_A_ID,
      organizationId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    projectFindUniqueMock.mockResolvedValue(personal);
    orgMemberFindFirstMock.mockResolvedValue(null);
    projectFindFirstMock.mockResolvedValue({
      id: 99,
      userId: USER_A_ID,
      slug: "new-slug",
      organizationId: null,
    });

    const res = await request(app)
      .patch(`/api/projects/${PROJECT_ID_PERSONAL}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ slug: "new-slug" });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/slug|taken/i);
    expect(projectUpdateMock).not.toHaveBeenCalled();
  });
});
