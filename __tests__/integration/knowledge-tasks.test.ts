import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";

const USER_A_ID = 1;
const USER_B_ID = 2;
const COMPANY_ID = 5;
const TASK_ID_COMMON = 10;
const TASK_ID_COMPANY = 11;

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

const taskFindManyMock = vi.fn();
const taskFindFirstMock = vi.fn();
const taskCreateMock = vi.fn();
const taskUpdateMock = vi.fn();
const taskDeleteMock = vi.fn();
const transactionMock = vi.fn();
const companyFindFirstMock = vi.fn();
const orgMemberFindFirstMock = vi.fn();
const projectFindUniqueMock = vi.fn();

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    knowledgeTask: {
      findMany: (...args: unknown[]) => taskFindManyMock(...args),
      findFirst: (...args: unknown[]) => taskFindFirstMock(...args),
      create: (...args: unknown[]) => taskCreateMock(...args),
      update: (...args: unknown[]) => taskUpdateMock(...args),
      delete: (...args: unknown[]) => taskDeleteMock(...args),
    },
    $transaction: (...args: unknown[]) => transactionMock(...args),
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

describe("knowledge-tasks integration", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/knowledge/tasks without auth returns 401", async () => {
    const res = await request(app).get("/api/knowledge/tasks");
    expect(res.status).toBe(401);
  });

  it("GET /api/knowledge/tasks returns empty list", async () => {
    taskFindManyMock.mockResolvedValue([]);
    const res = await request(app)
      .get("/api/knowledge/tasks")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("create common task (no companyId) returns 201", async () => {
    const task = {
      id: TASK_ID_COMMON,
      title: "Learn Next.js",
      body: null,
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
    taskCreateMock.mockResolvedValue(task);

    const res = await request(app)
      .post("/api/knowledge/tasks")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ title: "Learn Next.js" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: TASK_ID_COMMON,
      title: "Learn Next.js",
      companyId: null,
    });
    expect(companyFindFirstMock).not.toHaveBeenCalled();
  });

  it("create per-company task returns 201 when company owned", async () => {
    const company = { id: COMPANY_ID, name: "Acme", slug: "acme" };
    const task = {
      id: TASK_ID_COMPANY,
      title: "Onboard at Acme",
      body: "Read handbook",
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
    taskCreateMock.mockResolvedValue(task);

    const res = await request(app)
      .post("/api/knowledge/tasks")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ title: "Onboard at Acme", body: "Read handbook", companyId: COMPANY_ID });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: TASK_ID_COMPANY,
      title: "Onboard at Acme",
      companyId: COMPANY_ID,
    });
    expect(res.body.company).toMatchObject({ id: COMPANY_ID, slug: "acme" });
  });

  it("create task with non-owned companyId returns 404", async () => {
    companyFindFirstMock.mockResolvedValue(null);

    const res = await request(app)
      .post("/api/knowledge/tasks")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ title: "Task", companyId: COMPANY_ID });
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/company|not found/i);
    expect(taskCreateMock).not.toHaveBeenCalled();
  });

  it("GET with both companyId and organizationId returns 400", async () => {
    const res = await request(app)
      .get("/api/knowledge/tasks?companyId=1&organizationId=2")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/at most one/i);
    expect(taskFindManyMock).not.toHaveBeenCalled();
  });

  it("list with companyId filter returns only that company tasks", async () => {
    const task = {
      id: TASK_ID_COMPANY,
      title: "Acme task",
      userId: USER_A_ID,
      companyId: COMPANY_ID,
      organizationId: null,
      projectId: null,
      company: { id: COMPANY_ID, name: "Acme", slug: "acme" },
      organization: null,
      project: null,
    };
    taskFindManyMock.mockResolvedValue([task]);

    const res = await request(app)
      .get(`/api/knowledge/tasks?companyId=${COMPANY_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].companyId).toBe(COMPANY_ID);
    expect(taskFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER_A_ID, companyId: COMPANY_ID },
        orderBy: [{ order: "asc" }, { updatedAt: "desc" }],
      })
    );
  });

  it("create task with status and order returns 201", async () => {
    const task = {
      id: TASK_ID_COMMON,
      title: "Task",
      body: null,
      userId: USER_A_ID,
      companyId: null,
      organizationId: null,
      projectId: null,
      status: "IN_PROGRESS",
      order: 2,
      createdAt: new Date(),
      updatedAt: new Date(),
      company: null,
      organization: null,
      project: null,
    };
    taskCreateMock.mockResolvedValue(task);

    const res = await request(app)
      .post("/api/knowledge/tasks")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ title: "Task", status: "IN_PROGRESS", order: 2 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: "IN_PROGRESS", order: 2 });
    expect(taskCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "IN_PROGRESS", order: 2 }),
      })
    );
  });

  it("PUT /reorder updates order and returns 204", async () => {
    taskFindManyMock.mockResolvedValue([{ id: TASK_ID_COMMON }, { id: TASK_ID_COMPANY }]);
    transactionMock.mockResolvedValue(undefined);

    const res = await request(app)
      .put("/api/knowledge/tasks/reorder")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ taskIds: [TASK_ID_COMPANY, TASK_ID_COMMON] });
    expect(res.status).toBe(204);
    expect(transactionMock).toHaveBeenCalled();
    const txCalls = transactionMock.mock.calls[0][0] as Array<() => Promise<unknown>>;
    expect(Array.isArray(txCalls)).toBe(true);
    expect(txCalls).toHaveLength(2);
  });

  it("PUT /reorder with invalid task id returns 400", async () => {
    taskFindManyMock.mockResolvedValue([{ id: TASK_ID_COMMON }]);

    const res = await request(app)
      .put("/api/knowledge/tasks/reorder")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ taskIds: [TASK_ID_COMMON, 999] });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/not owned|invalid/i);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("PUT /reorder without auth returns 401", async () => {
    const res = await request(app)
      .put("/api/knowledge/tasks/reorder")
      .send({ taskIds: [TASK_ID_COMMON] });
    expect(res.status).toBe(401);
  });

  it("get by id returns task when owner", async () => {
    const task = {
      id: TASK_ID_COMMON,
      title: "Learn Next.js",
      body: null,
      userId: USER_A_ID,
      companyId: null,
      organizationId: null,
      projectId: null,
      company: null,
      organization: null,
      project: null,
    };
    taskFindFirstMock.mockResolvedValue(task);

    const res = await request(app)
      .get(`/api/knowledge/tasks/${TASK_ID_COMMON}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: TASK_ID_COMMON, title: "Learn Next.js" });
  });

  it("get by id returns 404 for other user task", async () => {
    taskFindFirstMock.mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/knowledge/tasks/${TASK_ID_COMMON}`)
      .set("Authorization", `Bearer ${tokenB()}`);
    expect(res.status).toBe(404);
    expect(res.body.error).toBeDefined();
  });

  it("update returns 200", async () => {
    const task = {
      id: TASK_ID_COMMON,
      title: "Learn Next.js",
      body: null,
      userId: USER_A_ID,
      companyId: null,
      organizationId: null,
      projectId: null,
    };
    const updated = {
      ...task,
      title: "Learn Next.js 15",
      body: "App Router",
      company: null,
      organization: null,
      project: null,
    };
    taskFindFirstMock.mockResolvedValue(task);
    taskUpdateMock.mockResolvedValue(updated);

    const res = await request(app)
      .patch(`/api/knowledge/tasks/${TASK_ID_COMMON}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ title: "Learn Next.js 15", body: "App Router" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: "Learn Next.js 15", body: "App Router" });
  });

  it("delete returns 204 and get after returns 404", async () => {
    const task = {
      id: TASK_ID_COMMON,
      title: "Learn Next.js",
      userId: USER_A_ID,
      companyId: null,
    };
    taskFindFirstMock.mockResolvedValue(task);
    taskDeleteMock.mockResolvedValue(task);

    const deleteRes = await request(app)
      .delete(`/api/knowledge/tasks/${TASK_ID_COMMON}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(deleteRes.status).toBe(204);

    taskFindFirstMock.mockResolvedValue(null);
    const getRes = await request(app)
      .get(`/api/knowledge/tasks/${TASK_ID_COMMON}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(getRes.status).toBe(404);
  });
});
