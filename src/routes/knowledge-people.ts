import { Router, Request, Response } from "express";
import { authMiddleware } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import {
  createPersonSchema,
  updatePersonSchema,
  type CreatePersonBody,
  type UpdatePersonBody,
} from "./person-schema.js";

export const knowledgePeopleRouter = Router();

knowledgePeopleRouter.use(authMiddleware);

function parseId(param: string | string[] | undefined): number | null {
  if (param === undefined) return null;
  const s = Array.isArray(param) ? param[0] : param;
  if (s === undefined) return null;
  const id = Number(s);
  return Number.isInteger(id) && id >= 1 ? id : null;
}

const personInclude = {
  company: { select: { id: true, name: true, slug: true } },
  organization: { select: { id: true, name: true, slug: true } },
  project: { select: { id: true, name: true, slug: true } },
} as const;

async function canAccessOrganization(
  organizationId: number,
  userId: number
): Promise<boolean> {
  const member = await prisma.organizationMember.findFirst({
    where: { organizationId, userId },
  });
  return member != null;
}

async function canAccessProject(
  projectId: number,
  userId: number
): Promise<boolean> {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) return false;
  if (project.organizationId === null) return project.userId === userId;
  return canAccessOrganization(project.organizationId, userId);
}

/** GET /api/knowledge/people — list; optional ?companyId= | ?organizationId= | ?projectId= (one at a time) */
knowledgePeopleRouter.get("/", async (req: Request, res: Response): Promise<void> => {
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

  const people = await prisma.person.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    include: personInclude,
  });
  res.status(200).json(people);
});

/** POST /api/knowledge/people — create */
knowledgePeopleRouter.post("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = createPersonSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data as CreatePersonBody;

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

  const person = await prisma.person.create({
    data: {
      name: body.name,
      email: body.email ?? null,
      phone: body.phone ?? null,
      address: body.address ?? null,
      notes: body.notes ?? null,
      fcmToken: body.fcmToken ?? null,
      companyId: body.companyId ?? null,
      organizationId: body.organizationId ?? null,
      projectId: body.projectId ?? null,
      userId: req.user.userId,
    },
    include: personInclude,
  });
  res.status(201).json(person);
});

/** GET /api/knowledge/people/:id — get one (if owner) */
knowledgePeopleRouter.get("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const person = await prisma.person.findFirst({
    where: { id, userId: req.user.userId },
    include: personInclude,
  });
  if (!person) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(200).json(person);
});

/** PATCH /api/knowledge/people/:id — update (if owner) */
knowledgePeopleRouter.patch("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const person = await prisma.person.findFirst({
    where: { id, userId: req.user.userId },
  });
  if (!person) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const parsed = updatePersonSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data as UpdatePersonBody;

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

  const updated = await prisma.person.update({
    where: { id },
    data: {
      ...(body.name !== undefined && { name: body.name }),
      ...(body.email !== undefined && { email: body.email }),
      ...(body.phone !== undefined && { phone: body.phone }),
      ...(body.address !== undefined && { address: body.address }),
      ...(body.notes !== undefined && { notes: body.notes }),
      ...(body.fcmToken !== undefined && { fcmToken: body.fcmToken }),
      ...(body.companyId !== undefined && { companyId: body.companyId }),
      ...(body.organizationId !== undefined && { organizationId: body.organizationId }),
      ...(body.projectId !== undefined && { projectId: body.projectId }),
    },
    include: personInclude,
  });
  res.status(200).json(updated);
});

/** DELETE /api/knowledge/people/:id — delete (if owner) */
knowledgePeopleRouter.delete("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const person = await prisma.person.findFirst({
    where: { id, userId: req.user.userId },
  });
  if (!person) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await prisma.person.delete({ where: { id } });
  res.status(204).send();
});
