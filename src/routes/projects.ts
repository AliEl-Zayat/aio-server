import { Router, Request, Response } from "express";
import { authMiddleware } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import { createProjectSchema, updateProjectSchema } from "./project-schema.js";

const SCOPE_VALUES = ["personal", "organization", "all"] as const;
type Scope = (typeof SCOPE_VALUES)[number];

function parseScope(value: string | undefined): Scope {
  if (value === "personal" || value === "organization" || value === "all") return value;
  return "all";
}

function parseId(param: string | string[] | undefined): number | null {
  if (param === undefined) return null;
  const s = Array.isArray(param) ? param[0] : param;
  if (s === undefined) return null;
  const id = Number(s);
  return Number.isInteger(id) && id >= 1 ? id : null;
}

/** Check if current user can access project: owner for personal, member of org for org project */
async function canAccessProject(projectId: number, userId: number): Promise<boolean> {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) return false;
  if (project.organizationId === null) return project.userId === userId;
  const member = await prisma.organizationMember.findFirst({
    where: { organizationId: project.organizationId, userId },
  });
  return member != null;
}

/** Returns true if newSlug is taken in same scope (personal or org), excluding project id. */
async function isSlugTakenOnUpdate(
  projectId: number,
  project: { userId: number; organizationId: number | null; slug: string },
  newSlug: string | undefined
): Promise<boolean> {
  if (newSlug === undefined || newSlug === project.slug) return false;
  if (project.organizationId === null) {
    const existing = await prisma.project.findFirst({
      where: { userId: project.userId, slug: newSlug, organizationId: null, id: { not: projectId } },
    });
    return existing != null;
  }
  const existing = await prisma.project.findFirst({
    where: { organizationId: project.organizationId, slug: newSlug, id: { not: projectId } },
  });
  return existing != null;
}

export const projectsRouter = Router();
projectsRouter.use(authMiddleware);

/** GET /api/projects — list projects; scope=personal|organization|all (default all) */
projectsRouter.get("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const scope = parseScope(req.query.scope as string | undefined);
  const userId = req.user.userId;

  let where: { userId?: number; organizationId?: null | { in: number[] }; OR?: Array<{ userId: number; organizationId: null } | { organizationId: { in: number[] } }> };

  if (scope === "personal") {
    where = { userId, organizationId: null };
  } else if (scope === "organization") {
    const memberships = await prisma.organizationMember.findMany({
      where: { userId },
      select: { organizationId: true },
    });
    const orgIds = memberships.map((m) => m.organizationId);
    where = { organizationId: { in: orgIds } };
  } else {
    const memberships = await prisma.organizationMember.findMany({
      where: { userId },
      select: { organizationId: true },
    });
    const orgIds = memberships.map((m) => m.organizationId);
    where = {
      OR: [
        { userId, organizationId: null },
        { organizationId: { in: orgIds } },
      ],
    };
  }

  const projects = await prisma.project.findMany({
    where,
    orderBy: { updatedAt: "desc" },
  });
  res.status(200).json(projects);
});

/** POST /api/projects — create project; personal or org (verify membership); slug uniqueness */
projectsRouter.post("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = createProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data;
  const userId = req.user.userId;

  const organizationId = body.organizationId ?? null;
  if (organizationId !== null) {
    const member = await prisma.organizationMember.findFirst({
      where: { organizationId, userId },
    });
    if (!member) {
      res.status(404).json({ error: "Not found" });
      return;
    }
  }

  if (organizationId === null) {
    const existing = await prisma.project.findFirst({
      where: { userId, slug: body.slug, organizationId: null },
    });
    if (existing) {
      res.status(409).json({ error: "Project slug already taken" });
      return;
    }
  } else {
    const existing = await prisma.project.findFirst({
      where: { organizationId, slug: body.slug },
    });
    if (existing) {
      res.status(409).json({ error: "Project slug already taken" });
      return;
    }
  }

  const project = await prisma.project.create({
    data: {
      name: body.name,
      slug: body.slug,
      userId,
      organizationId,
      logoUrl: body.logoUrl ?? null,
      previewImageUrl: body.previewImageUrl ?? null,
    },
  });
  res.status(201).json(project);
});

/** GET /api/projects/:id — get one project (owner or org member) */
projectsRouter.get("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const allowed = await canAccessProject(id, req.user.userId);
  if (!allowed) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(200).json(project);
});

/** PATCH /api/projects/:id — update project; same access; re-check slug uniqueness if slug changed */
projectsRouter.patch("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const allowed =
    project.organizationId === null
      ? project.userId === req.user.userId
      : (await prisma.organizationMember.findFirst({
          where: { organizationId: project.organizationId, userId: req.user.userId },
        })) != null;
  if (!allowed) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const parsed = updateProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data;

  const slugTaken = await isSlugTakenOnUpdate(id, project, body.slug);
  if (slugTaken) {
    res.status(409).json({ error: "Project slug already taken" });
    return;
  }

  const updated = await prisma.project.update({
    where: { id },
    data: {
      ...(body.name !== undefined && { name: body.name }),
      ...(body.slug !== undefined && { slug: body.slug }),
      ...(body.logoUrl !== undefined && { logoUrl: body.logoUrl ?? null }),
      ...(body.previewImageUrl !== undefined && {
        previewImageUrl: body.previewImageUrl ?? null,
      }),
    },
  });
  res.status(200).json(updated);
});

/** DELETE /api/projects/:id — delete project (same access check) */
projectsRouter.delete("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const allowed = await canAccessProject(id, req.user.userId);
  if (!allowed) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await prisma.project.delete({ where: { id } });
  res.status(204).send();
});
