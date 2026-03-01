import { Router, Request, Response } from "express";
import { authMiddleware } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import type { SecretAccount } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import { encrypt, decrypt } from "../lib/secret-keys-encryption.js";
import {
  createSecretAccountSchema,
  updateSecretAccountSchema,
} from "./secret-account-schema.js";

export const secretAccountsRouter = Router();

secretAccountsRouter.use(authMiddleware);

function parseId(param: string | string[] | undefined): number | null {
  if (param === undefined) return null;
  const s = Array.isArray(param) ? param[0] : param;
  if (s === undefined) return null;
  const id = Number(s);
  return Number.isInteger(id) && id >= 1 ? id : null;
}

const secretAccountSelect = {
  id: true,
  name: true,
  service: true,
  loginUrl: true,
  username: true,
  userId: true,
  organizationId: true,
  projectId: true,
  createdAt: true,
  updatedAt: true,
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

async function canAccessSecretAccount(
  account: SecretAccount,
  userId: number
): Promise<boolean> {
  if (account.userId === userId) return true;
  if (account.organizationId != null) {
    return canAccessOrganization(account.organizationId, userId);
  }
  if (account.projectId != null) {
    return canAccessProject(account.projectId, userId);
  }
  return false;
}

type SecretAccountListWhere =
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
  | { ok: true; where: SecretAccountListWhere }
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
      body: {
        error: "Use at most one of scope=personal, organizationId, projectId",
      },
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
    if (!ok)
      return { ok: false, status: 404, body: { error: "Organization not found" } };
    return { ok: true, where: { organizationId } };
  }
  if (hasProject) {
    const projectId = parseId(projectIdRaw);
    if (projectId === null) {
      return { ok: false, status: 400, body: { error: "Invalid projectId" } };
    }
    const ok = await canAccessProject(projectId, userId);
    if (!ok)
      return { ok: false, status: 404, body: { error: "Project not found" } };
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

/** GET /api/secret-accounts — list; ?scope=personal | ?organizationId= | ?projectId=; ?service= */
secretAccountsRouter.get("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const scopeRaw = req.query.scope as string | undefined;
  const organizationIdRaw = req.query.organizationId as string | undefined;
  const projectIdRaw = req.query.projectId as string | undefined;
  const serviceRaw = req.query.service as string | undefined;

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

  const serviceFilter =
    serviceRaw !== undefined && serviceRaw !== ""
      ? serviceRaw.trim()
      : undefined;
  const where: Prisma.SecretAccountWhereInput = serviceFilter
    ? { AND: [result.where, { service: serviceFilter }] }
    : result.where;

  const list = await prisma.secretAccount.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    select: secretAccountSelect,
  });
  res.status(200).json(list);
});

/** POST /api/secret-accounts — create */
secretAccountsRouter.post("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = createSecretAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    res
      .status(400)
      .json({ error: "Validation failed", details: parsed.error.flatten() });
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

  let encryptedPassword: string;
  try {
    encryptedPassword = encrypt(body.password);
  } catch (err) {
    res.status(503).json({
      error: "Encryption unavailable",
      message: err instanceof Error ? err.message : "Unknown error",
    });
    return;
  }

  const created = await prisma.secretAccount.create({
    data: {
      name: body.name,
      service: body.service ?? null,
      loginUrl: body.loginUrl ?? null,
      username: body.username,
      encryptedPassword,
      userId: req.user.userId,
      organizationId: body.organizationId ?? null,
      projectId: body.projectId ?? null,
    },
    select: secretAccountSelect,
  });
  res.status(201).json(created);
});

/** GET /api/secret-accounts/:id/reveal — get decrypted password (must be before GET /:id) */
secretAccountsRouter.get(
  "/:id/reveal",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const id = parseId(req.params.id);
    if (id === null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const account = await prisma.secretAccount.findUnique({ where: { id } });
    if (!account) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const ok = await canAccessSecretAccount(account, req.user.userId);
    if (!ok) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    try {
      const password = decrypt(account.encryptedPassword);
      res.status(200).json({ password });
    } catch {
      res.status(500).json({ error: "Failed to decrypt" });
    }
  }
);

/** GET /api/secret-accounts/:id — get one (metadata only) */
secretAccountsRouter.get("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const full = await prisma.secretAccount.findUnique({
    where: { id },
    include: {
      organization: { select: { id: true, name: true, slug: true } },
      project: { select: { id: true, name: true, slug: true } },
    },
  });
  if (!full) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const ok = await canAccessSecretAccount(full, req.user.userId);
  if (!ok) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const { encryptedPassword: _omit, ...meta } = full;
  res.status(200).json(meta);
});

/** PATCH /api/secret-accounts/:id — update */
secretAccountsRouter.patch("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const account = await prisma.secretAccount.findUnique({ where: { id } });
  if (!account) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const ok = await canAccessSecretAccount(account, req.user.userId);
  if (!ok) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const parsed = updateSecretAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    res
      .status(400)
      .json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data;

  let encryptedPassword: string | undefined;
  if (body.password !== undefined) {
    try {
      encryptedPassword = encrypt(body.password);
    } catch (err) {
      res.status(503).json({
        error: "Encryption unavailable",
        message: err instanceof Error ? err.message : "Unknown error",
      });
      return;
    }
  }

  const updated = await prisma.secretAccount.update({
    where: { id },
    data: {
      ...(body.name !== undefined && { name: body.name }),
      ...(body.service !== undefined && { service: body.service }),
      ...(body.loginUrl !== undefined && { loginUrl: body.loginUrl }),
      ...(body.username !== undefined && { username: body.username }),
      ...(encryptedPassword !== undefined && { encryptedPassword }),
    },
    select: secretAccountSelect,
  });
  res.status(200).json(updated);
});

/** DELETE /api/secret-accounts/:id */
secretAccountsRouter.delete("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const account = await prisma.secretAccount.findUnique({ where: { id } });
  if (!account) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const ok = await canAccessSecretAccount(account, req.user.userId);
  if (!ok) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await prisma.secretAccount.delete({ where: { id } });
  res.status(204).send();
});
