import { Router, Request, Response } from "express";
import { authMiddleware } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import {
  createCompanySchema,
  updateCompanySchema,
  type CreateCompanyBody,
  type UpdateCompanyBody,
} from "./company-schema.js";

export const companiesRouter = Router();

companiesRouter.use(authMiddleware);

function parseId(param: string | string[] | undefined): number | null {
  if (param === undefined) return null;
  const s = Array.isArray(param) ? param[0] : param;
  if (s === undefined) return null;
  const id = Number(s);
  return Number.isInteger(id) && id >= 1 ? id : null;
}

/** GET /api/companies — list current user's companies */
companiesRouter.get("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const companies = await prisma.company.findMany({
    where: { userId: req.user.userId },
  });
  res.status(200).json(companies);
});

/** POST /api/companies — create company */
companiesRouter.post("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = createCompanySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const { name, slug, logoUrl } = parsed.data as CreateCompanyBody;

  const existing = await prisma.company.findFirst({
    where: { userId: req.user.userId, slug },
  });
  if (existing) {
    res.status(409).json({ error: "Company slug already taken for this user" });
    return;
  }

  const company = await prisma.company.create({
    data: { name, slug, logoUrl: logoUrl ?? null, userId: req.user.userId },
  });
  res.status(201).json(company);
});

/** GET /api/companies/:id — get one (if owner) */
companiesRouter.get("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const company = await prisma.company.findFirst({
    where: { id, userId: req.user.userId },
  });
  if (!company) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(200).json(company);
});

/** PATCH /api/companies/:id — update (if owner) */
companiesRouter.patch("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const company = await prisma.company.findFirst({
    where: { id, userId: req.user.userId },
  });
  if (!company) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const parsed = updateCompanySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data as UpdateCompanyBody;

  if (body.slug !== undefined) {
    const taken = await prisma.company.findFirst({
      where: { userId: req.user.userId, slug: body.slug, id: { not: id } },
    });
    if (taken) {
      res.status(409).json({ error: "Company slug already taken for this user" });
      return;
    }
  }

  const updated = await prisma.company.update({
    where: { id },
    data: {
      ...(body.name !== undefined && { name: body.name }),
      ...(body.slug !== undefined && { slug: body.slug }),
      ...(body.logoUrl !== undefined && { logoUrl: body.logoUrl ?? null }),
    },
  });
  res.status(200).json(updated);
});

/** DELETE /api/companies/:id — delete (if owner) */
companiesRouter.delete("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const company = await prisma.company.findFirst({
    where: { id, userId: req.user.userId },
  });
  if (!company) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await prisma.company.delete({ where: { id } });
  res.status(204).send();
});
