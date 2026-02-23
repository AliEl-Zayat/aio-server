import { Router, Request, Response } from "express";
import { authMiddleware } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import {
  createKnowledgeTaskSchema,
  updateKnowledgeTaskSchema,
  type CreateKnowledgeTaskBody,
  type UpdateKnowledgeTaskBody,
} from "./knowledge-task-schema.js";

export const knowledgeTasksRouter = Router();

knowledgeTasksRouter.use(authMiddleware);

function parseId(param: string | undefined): number | null {
  if (param === undefined) return null;
  const id = Number(param);
  return Number.isInteger(id) && id >= 1 ? id : null;
}

/** GET /api/knowledge/tasks — list tasks; optional ?companyId= to filter */
knowledgeTasksRouter.get("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const userId = req.user.userId;
  const companyIdRaw = req.query.companyId as string | undefined;
  const companyId = parseId(companyIdRaw);

  const where: { userId: number; companyId?: number | null } = { userId };
  if (companyIdRaw !== undefined && companyIdRaw !== "") {
    if (companyId === null) {
      res.status(400).json({ error: "Invalid companyId" });
      return;
    }
    where.companyId = companyId;
  }

  const tasks = await prisma.knowledgeTask.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    include: { company: { select: { id: true, name: true, slug: true } } },
  });
  res.status(200).json(tasks);
});

/** POST /api/knowledge/tasks — create task */
knowledgeTasksRouter.post("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = createKnowledgeTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data as CreateKnowledgeTaskBody;

  if (body.companyId != null) {
    const company = await prisma.company.findFirst({
      where: { id: body.companyId, userId: req.user.userId },
    });
    if (!company) {
      res.status(404).json({ error: "Company not found" });
      return;
    }
  }

  const task = await prisma.knowledgeTask.create({
    data: {
      title: body.title,
      body: body.body ?? null,
      companyId: body.companyId ?? null,
      userId: req.user.userId,
    },
    include: { company: { select: { id: true, name: true, slug: true } } },
  });
  res.status(201).json(task);
});

/** GET /api/knowledge/tasks/:id — get one (if owner) */
knowledgeTasksRouter.get("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const task = await prisma.knowledgeTask.findFirst({
    where: { id, userId: req.user.userId },
    include: { company: { select: { id: true, name: true, slug: true } } },
  });
  if (!task) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(200).json(task);
});

/** PATCH /api/knowledge/tasks/:id — update (if owner) */
knowledgeTasksRouter.patch("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const task = await prisma.knowledgeTask.findFirst({
    where: { id, userId: req.user.userId },
  });
  if (!task) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const parsed = updateKnowledgeTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data as UpdateKnowledgeTaskBody;

  if (body.companyId !== undefined && body.companyId !== null) {
    const company = await prisma.company.findFirst({
      where: { id: body.companyId, userId: req.user.userId },
    });
    if (!company) {
      res.status(404).json({ error: "Company not found" });
      return;
    }
  }

  const updated = await prisma.knowledgeTask.update({
    where: { id },
    data: {
      ...(body.title !== undefined && { title: body.title }),
      ...(body.body !== undefined && { body: body.body }),
      ...(body.companyId !== undefined && { companyId: body.companyId }),
    },
    include: { company: { select: { id: true, name: true, slug: true } } },
  });
  res.status(200).json(updated);
});

/** DELETE /api/knowledge/tasks/:id — delete (if owner) */
knowledgeTasksRouter.delete("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const task = await prisma.knowledgeTask.findFirst({
    where: { id, userId: req.user.userId },
  });
  if (!task) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await prisma.knowledgeTask.delete({ where: { id } });
  res.status(204).send();
});
