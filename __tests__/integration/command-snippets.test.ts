import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";

const USER_A_ID = 1;
const USER_B_ID = 2;
const ORG_ID = 1;
const PROJECT_ID = 1;
const SNIPPET_ID = 1;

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

const commandSnippetFindManyMock = vi.fn();
const commandSnippetFindUniqueMock = vi.fn();
const commandSnippetCreateMock = vi.fn();
const commandSnippetUpdateMock = vi.fn();
const commandSnippetDeleteMock = vi.fn();
const orgMemberFindFirstMock = vi.fn();
const orgMemberFindManyMock = vi.fn();
const projectFindUniqueMock = vi.fn();
const projectFindManyMock = vi.fn();

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    commandSnippet: {
      findMany: (...args: unknown[]) => commandSnippetFindManyMock(...args),
      findUnique: (...args: unknown[]) => commandSnippetFindUniqueMock(...args),
      create: (...args: unknown[]) => commandSnippetCreateMock(...args),
      update: (...args: unknown[]) => commandSnippetUpdateMock(...args),
      delete: (...args: unknown[]) => commandSnippetDeleteMock(...args),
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

const snippetInclude = {
  organization: { select: { id: true, name: true, slug: true } },
  project: { select: { id: true, name: true, slug: true } },
} as const;

function baseSnippet(overrides: Record<string, unknown> = {}) {
  return {
    id: SNIPPET_ID,
    name: "Snippet",
    content: "echo hello",
    type: "COMMAND" as const,
    userId: USER_A_ID,
    organizationId: null,
    projectId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    organization: null,
    project: null,
    ...overrides,
  };
}

describe("command-snippets integration", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/command-snippets without auth returns 401", async () => {
    const res = await request(app).get("/api/command-snippets");
    expect(res.status).toBe(401);
  });

  it("list empty (200 [])", async () => {
    orgMemberFindManyMock.mockResolvedValue([]);
    projectFindManyMock.mockResolvedValue([]);
    commandSnippetFindManyMock.mockResolvedValue([]);

    const res = await request(app)
      .get("/api/command-snippets")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("create personal snippet COMMAND (201)", async () => {
    const snippet = baseSnippet({ type: "COMMAND" });
    commandSnippetCreateMock.mockResolvedValue(snippet);

    const res = await request(app)
      .post("/api/command-snippets")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Snippet", content: "echo hello", type: "COMMAND" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: SNIPPET_ID,
      name: "Snippet",
      content: "echo hello",
      type: "COMMAND",
      organizationId: null,
      projectId: null,
    });
  });

  it("create TEXT (201)", async () => {
    const snippet = baseSnippet({ type: "TEXT", content: "Some text" });
    commandSnippetCreateMock.mockResolvedValue(snippet);

    const res = await request(app)
      .post("/api/command-snippets")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Text snippet", content: "Some text", type: "TEXT" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ type: "TEXT", content: "Some text" });
  });

  it("create with organizationId returns 201 when member", async () => {
    orgMemberFindFirstMock.mockResolvedValue({
      userId: USER_A_ID,
      organizationId: ORG_ID,
    });
    const snippet = baseSnippet({
      organizationId: ORG_ID,
      organization: { id: ORG_ID, name: "Org", slug: "org" },
    });
    commandSnippetCreateMock.mockResolvedValue(snippet);

    const res = await request(app)
      .post("/api/command-snippets")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "Org snippet",
        content: "cmd",
        type: "COMMAND",
        organizationId: ORG_ID,
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ organizationId: ORG_ID });
  });

  it("create with organizationId returns 404 when not member", async () => {
    orgMemberFindFirstMock.mockResolvedValue(null);

    const res = await request(app)
      .post("/api/command-snippets")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "Org snippet",
        content: "cmd",
        type: "COMMAND",
        organizationId: ORG_ID,
      });
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/organization|not found/i);
    expect(commandSnippetCreateMock).not.toHaveBeenCalled();
  });

  it("create with projectId returns 201 when has access", async () => {
    projectFindUniqueMock.mockResolvedValue({
      id: PROJECT_ID,
      userId: USER_A_ID,
      organizationId: null,
    });
    const snippet = baseSnippet({
      projectId: PROJECT_ID,
      project: { id: PROJECT_ID, name: "Proj", slug: "proj" },
    });
    commandSnippetCreateMock.mockResolvedValue(snippet);

    const res = await request(app)
      .post("/api/command-snippets")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "Project snippet",
        content: "cmd",
        type: "COMMAND",
        projectId: PROJECT_ID,
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ projectId: PROJECT_ID });
  });

  it("create with projectId returns 404 when no access", async () => {
    projectFindUniqueMock.mockResolvedValue(null);

    const res = await request(app)
      .post("/api/command-snippets")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "Project snippet",
        content: "cmd",
        type: "COMMAND",
        projectId: PROJECT_ID,
      });
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/project|not found/i);
    expect(commandSnippetCreateMock).not.toHaveBeenCalled();
  });

  it("list ?type=COMMAND returns only commands", async () => {
    orgMemberFindManyMock.mockResolvedValue([]);
    projectFindManyMock.mockResolvedValue([]);
    const cmdSnippet = baseSnippet({ type: "COMMAND" });
    commandSnippetFindManyMock.mockResolvedValue([cmdSnippet]);

    const res = await request(app)
      .get("/api/command-snippets?type=COMMAND")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].type).toBe("COMMAND");
    expect(commandSnippetFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([expect.anything(), { type: "COMMAND" }]),
        }),
        include: snippetInclude,
      })
    );
  });

  it("list ?scope=personal", async () => {
    const snippet = baseSnippet();
    commandSnippetFindManyMock.mockResolvedValue([snippet]);

    const res = await request(app)
      .get("/api/command-snippets?scope=personal")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(commandSnippetFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: USER_A_ID,
          organizationId: null,
          projectId: null,
        },
        include: snippetInclude,
      })
    );
  });

  it("list with both type and scope", async () => {
    const snippet = baseSnippet({ type: "TEXT" });
    commandSnippetFindManyMock.mockResolvedValue([snippet]);

    const res = await request(app)
      .get("/api/command-snippets?scope=personal&type=TEXT")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].type).toBe("TEXT");
    expect(commandSnippetFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            { userId: USER_A_ID, organizationId: null, projectId: null },
            { type: "TEXT" },
          ],
        },
        include: snippetInclude,
      })
    );
  });

  it("get by id returns 200 when found and accessible", async () => {
    const snippet = baseSnippet();
    commandSnippetFindUniqueMock.mockResolvedValue(snippet);

    const res = await request(app)
      .get(`/api/command-snippets/${SNIPPET_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: SNIPPET_ID, name: "Snippet" });
  });

  it("get by id returns 404 when not found", async () => {
    commandSnippetFindUniqueMock.mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/command-snippets/${SNIPPET_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(404);
  });

  it("get other user's personal returns 404", async () => {
    const snippet = baseSnippet({
      userId: USER_B_ID,
      organizationId: null,
      projectId: null,
    });
    commandSnippetFindUniqueMock.mockResolvedValue(snippet);

    const res = await request(app)
      .get(`/api/command-snippets/${SNIPPET_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(404);
  });

  it("update returns 200", async () => {
    const snippet = baseSnippet();
    const updated = baseSnippet({
      name: "Updated",
      content: "echo world",
      type: "TEXT",
    });
    commandSnippetFindUniqueMock.mockResolvedValue(snippet);
    commandSnippetUpdateMock.mockResolvedValue(updated);

    const res = await request(app)
      .patch(`/api/command-snippets/${SNIPPET_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Updated", content: "echo world", type: "TEXT" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      name: "Updated",
      content: "echo world",
      type: "TEXT",
    });
  });

  it("delete returns 204", async () => {
    const snippet = baseSnippet();
    commandSnippetFindUniqueMock.mockResolvedValue(snippet);
    commandSnippetDeleteMock.mockResolvedValue(snippet);

    const res = await request(app)
      .delete(`/api/command-snippets/${SNIPPET_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(204);
    expect(commandSnippetDeleteMock).toHaveBeenCalledWith({
      where: { id: SNIPPET_ID },
    });
  });

  it("404 for invalid id", async () => {
    const res = await request(app)
      .get("/api/command-snippets/0")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(404);
    expect(commandSnippetFindUniqueMock).not.toHaveBeenCalled();
  });

  it("400 for list with both organizationId and projectId", async () => {
    const res = await request(app)
      .get("/api/command-snippets?organizationId=1&projectId=2")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/at most one/i);
    expect(commandSnippetFindManyMock).not.toHaveBeenCalled();
  });

  it("400 for create when both org and project but project not in org", async () => {
    orgMemberFindFirstMock.mockResolvedValue({
      userId: USER_A_ID,
      organizationId: ORG_ID,
    });
    projectFindUniqueMock
      .mockResolvedValueOnce({ id: PROJECT_ID, userId: USER_A_ID })
      .mockResolvedValueOnce({ id: PROJECT_ID, organizationId: 999 });

    const res = await request(app)
      .post("/api/command-snippets")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "Both",
        content: "cmd",
        type: "COMMAND",
        organizationId: ORG_ID,
        projectId: PROJECT_ID,
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/does not belong|organization/i);
    expect(commandSnippetCreateMock).not.toHaveBeenCalled();
  });

  it("201 for create with both when project in org", async () => {
    orgMemberFindFirstMock.mockResolvedValue({
      userId: USER_A_ID,
      organizationId: ORG_ID,
    });
    projectFindUniqueMock.mockResolvedValue({
      id: PROJECT_ID,
      organizationId: ORG_ID,
    });
    const snippet = baseSnippet({
      organizationId: ORG_ID,
      projectId: PROJECT_ID,
      organization: { id: ORG_ID, name: "Org", slug: "org" },
      project: { id: PROJECT_ID, name: "Proj", slug: "proj" },
    });
    commandSnippetCreateMock.mockResolvedValue(snippet);

    const res = await request(app)
      .post("/api/command-snippets")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "Both",
        content: "cmd",
        type: "COMMAND",
        organizationId: ORG_ID,
        projectId: PROJECT_ID,
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      organizationId: ORG_ID,
      projectId: PROJECT_ID,
    });
  });
});
