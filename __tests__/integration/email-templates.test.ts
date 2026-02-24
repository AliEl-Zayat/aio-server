import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";

const USER_A_ID = 1;
const USER_B_ID = 2;
const ORG_ID = 1;
const PROJECT_ID = 1;
const TEMPLATE_ID = 1;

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

const emailTemplateFindManyMock = vi.fn();
const emailTemplateFindUniqueMock = vi.fn();
const emailTemplateCreateMock = vi.fn();
const emailTemplateUpdateMock = vi.fn();
const emailTemplateDeleteMock = vi.fn();
const orgMemberFindFirstMock = vi.fn();
const orgMemberFindManyMock = vi.fn();
const projectFindUniqueMock = vi.fn();
const projectFindManyMock = vi.fn();

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    emailTemplate: {
      findMany: (...args: unknown[]) => emailTemplateFindManyMock(...args),
      findUnique: (...args: unknown[]) => emailTemplateFindUniqueMock(...args),
      create: (...args: unknown[]) => emailTemplateCreateMock(...args),
      update: (...args: unknown[]) => emailTemplateUpdateMock(...args),
      delete: (...args: unknown[]) => emailTemplateDeleteMock(...args),
    },
    organizationMember: {
      findFirst: (...args: unknown[]) => orgMemberFindFirstMock(...args),
      findMany: (...args: unknown[]) => orgMemberFindManyMock(...args),
    },
    project: {
      findUnique: (...args: unknown[]) => projectFindUniqueMock(...args),
      findMany: (...args: unknown[]) => projectFindManyMock(...args),
    },
  },
}));

describe("email-templates integration", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/email-templates without auth returns 401", async () => {
    const res = await request(app).get("/api/email-templates");
    expect(res.status).toBe(401);
  });

  it("GET /api/email-templates returns empty list", async () => {
    orgMemberFindManyMock.mockResolvedValue([]);
    projectFindManyMock.mockResolvedValue([]);
    emailTemplateFindManyMock.mockResolvedValue([]);
    const res = await request(app)
      .get("/api/email-templates")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("create personal template returns 201", async () => {
    const template = {
      id: TEMPLATE_ID,
      name: "Intro",
      subject: "Hi {{name}}",
      body: "Hello!",
      userId: USER_A_ID,
      organizationId: null,
      projectId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      organization: null,
      project: null,
    };
    emailTemplateCreateMock.mockResolvedValue(template);

    const res = await request(app)
      .post("/api/email-templates")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Intro", subject: "Hi {{name}}", body: "Hello!" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: TEMPLATE_ID,
      name: "Intro",
      subject: "Hi {{name}}",
      body: "Hello!",
      organizationId: null,
      projectId: null,
    });
  });

  it("create with organizationId returns 201 when org member", async () => {
    orgMemberFindFirstMock.mockResolvedValue({ userId: USER_A_ID, organizationId: ORG_ID });
    const template = {
      id: TEMPLATE_ID,
      name: "Org template",
      subject: "Subject",
      body: "Body",
      userId: USER_A_ID,
      organizationId: ORG_ID,
      projectId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      organization: { id: ORG_ID, name: "Org", slug: "org" },
      project: null,
    };
    emailTemplateCreateMock.mockResolvedValue(template);

    const res = await request(app)
      .post("/api/email-templates")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "Org template",
        subject: "Subject",
        body: "Body",
        organizationId: ORG_ID,
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ organizationId: ORG_ID });
  });

  it("create with organizationId returns 404 when not org member", async () => {
    orgMemberFindFirstMock.mockResolvedValue(null);

    const res = await request(app)
      .post("/api/email-templates")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "Org template",
        subject: "Subject",
        body: "Body",
        organizationId: ORG_ID,
      });
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/organization|not found/i);
    expect(emailTemplateCreateMock).not.toHaveBeenCalled();
  });

  it("create with projectId returns 201 when has access", async () => {
    projectFindUniqueMock.mockResolvedValue({
      id: PROJECT_ID,
      userId: USER_A_ID,
      organizationId: null,
    });
    const template = {
      id: TEMPLATE_ID,
      name: "Project template",
      subject: "S",
      body: "B",
      userId: USER_A_ID,
      organizationId: null,
      projectId: PROJECT_ID,
      createdAt: new Date(),
      updatedAt: new Date(),
      organization: null,
      project: { id: PROJECT_ID, name: "Proj", slug: "proj" },
    };
    emailTemplateCreateMock.mockResolvedValue(template);

    const res = await request(app)
      .post("/api/email-templates")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "Project template",
        subject: "S",
        body: "B",
        projectId: PROJECT_ID,
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ projectId: PROJECT_ID });
  });

  it("create with projectId returns 404 when no access", async () => {
    projectFindUniqueMock.mockResolvedValue(null);

    const res = await request(app)
      .post("/api/email-templates")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "Project template",
        subject: "S",
        body: "B",
        projectId: PROJECT_ID,
      });
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/project|not found/i);
    expect(emailTemplateCreateMock).not.toHaveBeenCalled();
  });

  it("list with scope=personal returns only personal templates", async () => {
    const template = {
      id: TEMPLATE_ID,
      name: "Intro",
      subject: "Hi",
      body: "Body",
      userId: USER_A_ID,
      organizationId: null,
      projectId: null,
      organization: null,
      project: null,
    };
    emailTemplateFindManyMock.mockResolvedValue([template]);

    const res = await request(app)
      .get("/api/email-templates?scope=personal")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(emailTemplateFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER_A_ID, organizationId: null, projectId: null },
      })
    );
  });

  it("list with organizationId and org member returns org templates", async () => {
    orgMemberFindFirstMock.mockResolvedValue({ userId: USER_A_ID, organizationId: ORG_ID });
    emailTemplateFindManyMock.mockResolvedValue([]);

    const res = await request(app)
      .get(`/api/email-templates?organizationId=${ORG_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(emailTemplateFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: ORG_ID } })
    );
  });

  it("list with both organizationId and projectId returns 400", async () => {
    const res = await request(app)
      .get("/api/email-templates?organizationId=1&projectId=2")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/at most one/i);
    expect(emailTemplateFindManyMock).not.toHaveBeenCalled();
  });

  it("get by id returns template when accessible", async () => {
    const template = {
      id: TEMPLATE_ID,
      name: "Intro",
      subject: "Hi",
      body: "Body",
      userId: USER_A_ID,
      organizationId: null,
      projectId: null,
      organization: null,
      project: null,
    };
    emailTemplateFindUniqueMock.mockResolvedValue(template);

    const res = await request(app)
      .get(`/api/email-templates/${TEMPLATE_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: TEMPLATE_ID, name: "Intro" });
  });

  it("get by id returns 404 when template not found", async () => {
    emailTemplateFindUniqueMock.mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/email-templates/${TEMPLATE_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(404);
  });

  it("get by id returns 404 for other user personal template", async () => {
    const template = {
      id: TEMPLATE_ID,
      userId: USER_B_ID,
      organizationId: null,
      projectId: null,
    };
    emailTemplateFindUniqueMock.mockResolvedValue(template);

    const res = await request(app)
      .get(`/api/email-templates/${TEMPLATE_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(404);
  });

  it("PATCH returns 200", async () => {
    const template = {
      id: TEMPLATE_ID,
      name: "Intro",
      subject: "Hi",
      body: "Body",
      userId: USER_A_ID,
      organizationId: null,
      projectId: null,
    };
    const updated = {
      ...template,
      name: "Intro updated",
      subject: "Hi there",
      body: "New body",
      organization: null,
      project: null,
    };
    emailTemplateFindUniqueMock.mockResolvedValue(template);
    emailTemplateUpdateMock.mockResolvedValue(updated);

    const res = await request(app)
      .patch(`/api/email-templates/${TEMPLATE_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Intro updated", subject: "Hi there", body: "New body" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      name: "Intro updated",
      subject: "Hi there",
      body: "New body",
    });
  });

  it("DELETE returns 204", async () => {
    const template = {
      id: TEMPLATE_ID,
      userId: USER_A_ID,
      organizationId: null,
      projectId: null,
    };
    emailTemplateFindUniqueMock.mockResolvedValue(template);
    emailTemplateDeleteMock.mockResolvedValue(template);

    const res = await request(app)
      .delete(`/api/email-templates/${TEMPLATE_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(204);
    expect(emailTemplateDeleteMock).toHaveBeenCalledWith({ where: { id: TEMPLATE_ID } });
  });

  it("create with invalid body returns 400", async () => {
    const res = await request(app)
      .post("/api/email-templates")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "", subject: "S", body: "B" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/validation/i);
    expect(emailTemplateCreateMock).not.toHaveBeenCalled();
  });

  it("create with both organizationId and projectId when project belongs to org returns 201", async () => {
    orgMemberFindFirstMock.mockResolvedValue({ userId: USER_A_ID, organizationId: ORG_ID });
    projectFindUniqueMock.mockResolvedValue({
      id: PROJECT_ID,
      organizationId: ORG_ID,
    });
    const template = {
      id: TEMPLATE_ID,
      name: "Both",
      subject: "S",
      body: "B",
      userId: USER_A_ID,
      organizationId: ORG_ID,
      projectId: PROJECT_ID,
      organization: { id: ORG_ID, name: "Org", slug: "org" },
      project: { id: PROJECT_ID, name: "Proj", slug: "proj" },
    };
    emailTemplateCreateMock.mockResolvedValue(template);

    const res = await request(app)
      .post("/api/email-templates")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "Both",
        subject: "S",
        body: "B",
        organizationId: ORG_ID,
        projectId: PROJECT_ID,
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ organizationId: ORG_ID, projectId: PROJECT_ID });
  });

  it("create with both organizationId and projectId when project does not belong to org returns 400", async () => {
    orgMemberFindFirstMock.mockResolvedValue({ userId: USER_A_ID, organizationId: ORG_ID });
    projectFindUniqueMock.mockResolvedValue({
      id: PROJECT_ID,
      organizationId: 999,
    });

    const res = await request(app)
      .post("/api/email-templates")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "Both",
        subject: "S",
        body: "B",
        organizationId: ORG_ID,
        projectId: PROJECT_ID,
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/does not belong|organization/i);
    expect(emailTemplateCreateMock).not.toHaveBeenCalled();
  });
});
