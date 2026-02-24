import { Router, Request, Response } from "express";
import { authMiddleware } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import type { EmailTemplate } from "@prisma/client";
import {
  createEmailTemplateSchema,
  updateEmailTemplateSchema,
} from "./email-template-schema.js";

export const emailTemplatesRouter = Router();

emailTemplatesRouter.use(authMiddleware);

function parseId(param: string | string[] | undefined): number | null {
  if (param === undefined) return null;
  const s = Array.isArray(param) ? param[0] : param;
  if (s === undefined) return null;
  const id = Number(s);
  return Number.isInteger(id) && id >= 1 ? id : null;
}

const templateInclude = {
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

async function canAccessEmailTemplate(
  template: EmailTemplate,
  userId: number
): Promise<boolean> {
  if (template.userId === userId) return true;
  if (template.organizationId != null) {
    return canAccessOrganization(template.organizationId, userId);
  }
  if (template.projectId != null) {
    return canAccessProject(template.projectId, userId);
  }
  return false;
}

/** Where clause shapes we pass to prisma.emailTemplate.findMany (avoids depending on Prisma client export structure). */
type EmailTemplateListWhere =
  | { userId: number; organizationId: null; projectId: null }
  | { organizationId: number }
  | { projectId: number }
  | {
      OR: Array<
        | { userId: number; organizationId: null; projectId: null }
        | { organizationId: { in: number[] } }
        | { projectId: { in: number[] } }
      >;
    };

type ListWhereResult =
  | { ok: true; where: EmailTemplateListWhere }
  | { ok: false; status: number; body: { error: string } };

async function buildListWhere(
  userId: number,
  scopeRaw: string | undefined,
  organizationIdRaw: string | undefined,
  projectIdRaw: string | undefined
): Promise<ListWhereResult> {
  const hasScopePersonal = scopeRaw === "personal";
  const hasOrg = organizationIdRaw !== undefined && organizationIdRaw !== "";
  const hasProject = projectIdRaw !== undefined && projectIdRaw !== "";
  const filterCount = [hasScopePersonal, hasOrg, hasProject].filter(Boolean).length;
  if (filterCount > 1) {
    return {
      ok: false,
      status: 400,
      body: { error: "Use at most one of scope=personal, organizationId, projectId" },
    };
  }

  if (hasScopePersonal) {
    return { ok: true, where: { userId, organizationId: null, projectId: null } };
  }
  if (hasOrg) {
    const organizationId = parseId(organizationIdRaw);
    if (organizationId === null) {
      return { ok: false, status: 400, body: { error: "Invalid organizationId" } };
    }
    const ok = await canAccessOrganization(organizationId, userId);
    if (!ok) return { ok: false, status: 404, body: { error: "Organization not found" } };
    return { ok: true, where: { organizationId } };
  }
  if (hasProject) {
    const projectId = parseId(projectIdRaw);
    if (projectId === null) {
      return { ok: false, status: 400, body: { error: "Invalid projectId" } };
    }
    const ok = await canAccessProject(projectId, userId);
    if (!ok) return { ok: false, status: 404, body: { error: "Project not found" } };
    return { ok: true, where: { projectId } };
  }

  const memberships = await prisma.organizationMember.findMany({
    where: { userId },
    select: { organizationId: true },
  });
  const orgIds = memberships.map((m) => m.organizationId);
  const projects = await prisma.project.findMany({
    where: {
      OR: [{ userId }, { organizationId: { in: orgIds } }],
    },
    select: { id: true },
  });
  const projectIds = projects.map((p) => p.id);
  return {
    ok: true,
    where: {
      OR: [
        { userId, organizationId: null, projectId: null },
        { organizationId: { in: orgIds } },
        { projectId: { in: projectIds } },
      ],
    },
  };
}

/** GET /api/email-templates — list; ?scope=personal | ?organizationId= | ?projectId= (at most one); omit = all accessible */
emailTemplatesRouter.get("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const scopeRaw = req.query.scope as string | undefined;
  const organizationIdRaw = req.query.organizationId as string | undefined;
  const projectIdRaw = req.query.projectId as string | undefined;

  const result = await buildListWhere(
    req.user.userId,
    scopeRaw,
    organizationIdRaw,
    projectIdRaw
  );
  if (!result.ok) {
    res.status(result.status).json(result.body);
    return;
  }

  const templates = await prisma.emailTemplate.findMany({
    where: result.where,
    orderBy: { updatedAt: "desc" },
    include: templateInclude,
  });
  res.status(200).json(templates);
});

/** POST /api/email-templates — create */
emailTemplatesRouter.post("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = createEmailTemplateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data;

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
    if (body.organizationId != null) {
      const project = await prisma.project.findUnique({
        where: { id: body.projectId },
        select: { organizationId: true },
      });
      if (project?.organizationId !== body.organizationId) {
        res.status(400).json({
          error: "Project does not belong to the given organization",
        });
        return;
      }
    }
  }

  const template = await prisma.emailTemplate.create({
    data: {
      name: body.name,
      subject: body.subject,
      body: body.body,
      userId: req.user.userId,
      organizationId: body.organizationId ?? null,
      projectId: body.projectId ?? null,
    },
    include: templateInclude,
  });
  res.status(201).json(template);
});

/** GET /api/email-templates/:id — get one (if accessible) */
emailTemplatesRouter.get("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const template = await prisma.emailTemplate.findUnique({
    where: { id },
    include: templateInclude,
  });
  if (!template) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const ok = await canAccessEmailTemplate(template, req.user.userId);
  if (!ok) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(200).json(template);
});

/** PATCH /api/email-templates/:id — update (if accessible) */
emailTemplatesRouter.patch("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const template = await prisma.emailTemplate.findUnique({ where: { id } });
  if (!template) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const ok = await canAccessEmailTemplate(template, req.user.userId);
  if (!ok) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const parsed = updateEmailTemplateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data;

  const updated = await prisma.emailTemplate.update({
    where: { id },
    data: {
      ...(body.name !== undefined && { name: body.name }),
      ...(body.subject !== undefined && { subject: body.subject }),
      ...(body.body !== undefined && { body: body.body }),
    },
    include: templateInclude,
  });
  res.status(200).json(updated);
});

/** DELETE /api/email-templates/:id — delete (if accessible) */
emailTemplatesRouter.delete("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const template = await prisma.emailTemplate.findUnique({ where: { id } });
  if (!template) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const ok = await canAccessEmailTemplate(template, req.user.userId);
  if (!ok) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await prisma.emailTemplate.delete({ where: { id } });
  res.status(204).send();
});
