import { Router, Request, Response } from "express";
import { authMiddleware } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import {
  createKnowledgeTaskSchema,
  updateKnowledgeTaskSchema,
  reorderKnowledgeTasksSchema,
  type CreateKnowledgeTaskBody,
  type UpdateKnowledgeTaskBody,
  type ReorderKnowledgeTasksBody,
} from "./knowledge-task-schema.js";

export const knowledgeTasksRouter = Router();

knowledgeTasksRouter.use(authMiddleware);

function parseId(param: string | string[] | undefined): number | null {
  if (param === undefined) return null;
  const s = Array.isArray(param) ? param[0] : param;
  if (s === undefined) return null;
  const id = Number(s);
  return Number.isInteger(id) && id >= 1 ? id : null;
}

const taskInclude = {
  company: { select: { id: true, name: true, slug: true } },
  organization: { select: { id: true, name: true, slug: true } },
  project: { select: { id: true, name: true, slug: true } },
} as const;

/** Check if user is member of organization */
async function canAccessOrganization(
  organizationId: number,
  userId: number
): Promise<boolean> {
  const member = await prisma.organizationMember.findFirst({
    where: { organizationId, userId },
  });
  return member != null;
}

/** Check if user can access project: owner for personal, member of org for org project */
async function canAccessProject(
  projectId: number,
  userId: number
): Promise<boolean> {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) return false;
  if (project.organizationId === null) return project.userId === userId;
  return canAccessOrganization(project.organizationId, userId);
}

/** GET /api/knowledge/tasks — list tasks; optional ?companyId= | ?organizationId= | ?projectId= (one at a time) */
knowledgeTasksRouter.get("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const userId = req.user.userId;
  const companyIdRaw = req.query.companyId as string | undefined;
  const organizationIdRaw = req.query.organizationId as string | undefined;
  const projectIdRaw = req.query.projectId as string | undefined;

  const hasCompany = companyIdRaw !== undefined && companyIdRaw !== "";
  const hasOrg = organizationIdRaw !== undefined && organizationIdRaw !== "";
  const hasProject = projectIdRaw !== undefined && projectIdRaw !== "";
  const filterCount = [hasCompany, hasOrg, hasProject].filter(Boolean).length;
  if (filterCount > 1) {
    res.status(400).json({ error: "Use at most one of companyId, organizationId, projectId" });
    return;
  }

  const where: {
    userId: number;
    companyId?: number | null;
    organizationId?: number | null;
    projectId?: number | null;
  } = { userId };

  if (hasCompany) {
    const companyId = parseId(companyIdRaw);
    if (companyId === null) {
      res.status(400).json({ error: "Invalid companyId" });
      return;
    }
    where.companyId = companyId;
  } else if (hasOrg) {
    const organizationId = parseId(organizationIdRaw);
    if (organizationId === null) {
      res.status(400).json({ error: "Invalid organizationId" });
      return;
    }
    where.organizationId = organizationId;
  } else if (hasProject) {
    const projectId = parseId(projectIdRaw);
    if (projectId === null) {
      res.status(400).json({ error: "Invalid projectId" });
      return;
    }
    where.projectId = projectId;
  }

  const tasks = await prisma.knowledgeTask.findMany({
    where,
    orderBy: [{ order: "asc" }, { updatedAt: "desc" }],
    include: taskInclude,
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
  if (body.organizationId != null) {
    const ok = await canAccessOrganization(body.organizationId, req.user.userId);
    if (!ok) {
      res.status(404).json({ error: "Organization not found" });
      return;
    }
  }
  if (body.projectId != null) {
    const ok = await canAccessProject(body.projectId, req.user.userId);
    if (!ok) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
  }

  const task = await prisma.knowledgeTask.create({
    data: {
      title: body.title,
      body: body.body ?? null,
      companyId: body.companyId ?? null,
      organizationId: body.organizationId ?? null,
      projectId: body.projectId ?? null,
      status: body.status ?? "TODO",
      order: body.order ?? 0,
      blockageReason: body.blockageReason ?? null,
      userId: req.user.userId,
    },
    include: taskInclude,
  });
  res.status(201).json(task);
});

/** PUT /api/knowledge/tasks/reorder — set order by task ids (owner only) */
knowledgeTasksRouter.put("/reorder", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = reorderKnowledgeTasksSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const { taskIds } = parsed.data as ReorderKnowledgeTasksBody;
  const userId = req.user.userId;

  const owned = await prisma.knowledgeTask.findMany({
    where: { id: { in: taskIds }, userId },
    select: { id: true },
  });
  const ownedIds = new Set(owned.map((t) => t.id));
  const invalid = taskIds.filter((id) => !ownedIds.has(id));
  if (invalid.length > 0) {
    res.status(400).json({ error: "Some task ids are not owned by you", invalidIds: invalid });
    return;
  }

  await prisma.$transaction(
    taskIds.map((id, index) =>
      prisma.knowledgeTask.update({
        where: { id, userId },
        data: { order: index },
      })
    )
  );
  res.status(204).send();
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
    include: taskInclude,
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
  if (body.organizationId !== undefined && body.organizationId !== null) {
    const ok = await canAccessOrganization(body.organizationId, req.user.userId);
    if (!ok) {
      res.status(404).json({ error: "Organization not found" });
      return;
    }
  }
  if (body.projectId !== undefined && body.projectId !== null) {
    const ok = await canAccessProject(body.projectId, req.user.userId);
    if (!ok) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
  }

  const updated = await prisma.knowledgeTask.update({
    where: { id },
    data: {
      ...(body.title !== undefined && { title: body.title }),
      ...(body.body !== undefined && { body: body.body }),
      ...(body.companyId !== undefined && { companyId: body.companyId }),
      ...(body.organizationId !== undefined && { organizationId: body.organizationId }),
      ...(body.projectId !== undefined && { projectId: body.projectId }),
      ...(body.status !== undefined && { status: body.status }),
      ...(body.order !== undefined && { order: body.order }),
      ...(body.blockageReason !== undefined && { blockageReason: body.blockageReason }),
    },
    include: taskInclude,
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
