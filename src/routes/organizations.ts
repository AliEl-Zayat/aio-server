import { Router, Request, Response } from "express";
import { authMiddleware } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import {
  createOrganizationSchema,
  updateOrganizationSchema,
  type CreateOrganizationBody,
  type UpdateOrganizationBody,
} from "./organization-schema.js";
import { organizationMembersRouter } from "./organization-members.js";

export const organizationsRouter = Router();

organizationsRouter.use(authMiddleware);

/** GET /api/organizations — list organizations the current user is a member of */
organizationsRouter.get("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const memberships = await prisma.organizationMember.findMany({
    where: { userId: req.user.userId },
    include: { organization: true },
  });
  const organizations = memberships.map((m) => ({
    id: m.organization.id,
    name: m.organization.name,
    slug: m.organization.slug,
    role: m.role,
  }));
  res.status(200).json(organizations);
});

/** POST /api/organizations — create organization and add current user as ADMIN */
organizationsRouter.post("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = createOrganizationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const { name, slug, logoUrl } = parsed.data as CreateOrganizationBody;

  const existing = await prisma.organization.findUnique({ where: { slug } });
  if (existing) {
    res.status(409).json({ error: "Organization slug already taken" });
    return;
  }

  const org = await prisma.organization.create({
    data: { name, slug, logoUrl: logoUrl ?? null },
  });
  await prisma.organizationMember.create({
    data: {
      userId: req.user.userId,
      organizationId: org.id,
      role: "ADMIN",
    },
  });
  res.status(201).json(org);
});

function parseId(param: string | string[] | undefined): number | null {
  if (param === undefined) return null;
  const s = Array.isArray(param) ? param[0] : param;
  if (s === undefined) return null;
  const id = Number(s);
  return Number.isInteger(id) && id >= 1 ? id : null;
}

/** Nested member routes — must be before /:id so "members" is not captured as id */
organizationsRouter.use("/:organizationId/members", organizationMembersRouter);

/** GET /api/organizations/:id — get one organization (member only) */
organizationsRouter.get("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const member = await prisma.organizationMember.findFirst({
    where: { organizationId: id, userId: req.user.userId },
  });
  if (!member) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const org = await prisma.organization.findUnique({ where: { id } });
  if (!org) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(200).json(org);
});

/** PATCH /api/organizations/:id — update organization (ADMIN only) */
organizationsRouter.patch("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const member = await prisma.organizationMember.findFirst({
    where: { organizationId: id, userId: req.user.userId },
  });
  if (!member || member.role !== "ADMIN") {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const parsed = updateOrganizationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data as UpdateOrganizationBody;

  if (body.slug !== undefined) {
    const taken = await prisma.organization.findFirst({
      where: { slug: body.slug, id: { not: id } },
    });
    if (taken) {
      res.status(409).json({ error: "Organization slug already taken" });
      return;
    }
  }

  const org = await prisma.organization.update({
    where: { id },
    data: {
      ...(body.name !== undefined && { name: body.name }),
      ...(body.slug !== undefined && { slug: body.slug }),
      ...(body.logoUrl !== undefined && { logoUrl: body.logoUrl ?? null }),
    },
  });
  res.status(200).json(org);
});

/** DELETE /api/organizations/:id — delete organization (ADMIN only) */
organizationsRouter.delete("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const member = await prisma.organizationMember.findFirst({
    where: { organizationId: id, userId: req.user.userId },
  });
  if (!member || member.role !== "ADMIN") {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await prisma.organization.delete({ where: { id } });
  res.status(204).send();
});
