import { Router, Request, Response } from "express";
import { prisma } from "../prisma.js";
import { addMemberSchema, updateMemberRoleSchema } from "./organization-schema.js";

/** mergeParams: true so req.params.organizationId from parent mount is available */
export const organizationMembersRouter = Router({ mergeParams: true });

function parseId(param: string | string[] | undefined): number | null {
  if (param === undefined) return null;
  const s = Array.isArray(param) ? param[0] : param;
  if (s === undefined) return null;
  const id = Number(s);
  return Number.isInteger(id) && id >= 1 ? id : null;
}

/** Ensure requester is member; returns member or null (caller sends 404). */
async function getRequesterMembership(
  organizationId: number,
  userId: number
): Promise<{ role: string } | null> {
  const member = await prisma.organizationMember.findFirst({
    where: { organizationId, userId },
  });
  return member;
}

/** Count ADMINs in org. */
async function countAdmins(organizationId: number): Promise<number> {
  return prisma.organizationMember.count({
    where: { organizationId, role: "ADMIN" },
  });
}

/** GET /api/organizations/:organizationId/members — list members (org member only) */
organizationMembersRouter.get("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const organizationId = parseId(req.params.organizationId);
  if (organizationId === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const requesterMember = await getRequesterMembership(organizationId, req.user.userId);
  if (!requesterMember) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const members = await prisma.organizationMember.findMany({
    where: { organizationId },
    include: {
      user: { select: { id: true, email: true, name: true } },
    },
  });
  const list = members.map((m) => ({
    userId: m.userId,
    role: m.role,
    user: m.user,
  }));
  res.status(200).json(list);
});

/** POST /api/organizations/:organizationId/members — add member (ADMIN only) */
organizationMembersRouter.post("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const organizationId = parseId(req.params.organizationId);
  if (organizationId === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const requesterMember = await getRequesterMembership(organizationId, req.user.userId);
  if (requesterMember?.role !== "ADMIN") {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const parsed = addMemberSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data;

  let userId: number;
  if (body.userId !== undefined) {
    userId = body.userId;
  } else if (body.email !== undefined) {
    const user = await prisma.user.findUnique({ where: { email: body.email } });
    if (user) {
      userId = user.id;
    } else {
      res.status(404).json({ error: "User not found" });
      return;
    }
  } else {
    res.status(400).json({ error: "userId or email required" });
    return;
  }

  const existing = await prisma.organizationMember.findFirst({
    where: { organizationId, userId },
  });
  if (existing) {
    res.status(409).json({ error: "User is already a member" });
    return;
  }

  await prisma.organizationMember.create({
    data: {
      organizationId,
      userId,
      role: body.role,
    },
  });
  res.status(201).json({ userId, role: body.role });
});

/** PATCH /api/organizations/:organizationId/members/:userId — update role (ADMIN only); last-admin guard */
organizationMembersRouter.patch(
  "/:userId",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const organizationId = parseId(req.params.organizationId);
    const userId = parseId(req.params.userId);
    if (organizationId === null || userId === null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const requesterMember = await getRequesterMembership(organizationId, req.user.userId);
    if (requesterMember?.role !== "ADMIN") {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const parsed = updateMemberRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
      return;
    }
    const body = parsed.data;

    const targetMember = await prisma.organizationMember.findFirst({
      where: { organizationId, userId },
    });
    if (!targetMember) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    const adminCount = await countAdmins(organizationId);
    const isDemotingAdmin = targetMember.role === "ADMIN" && body.role === "MEMBER";
    if (isDemotingAdmin && adminCount <= 1) {
      res.status(400).json({ error: "Cannot demote or remove the last admin" });
      return;
    }

    await prisma.organizationMember.update({
      where: {
        userId_organizationId: { userId, organizationId },
      },
      data: { role: body.role },
    });
    res.status(200).json({ userId, role: body.role });
  }
);

/** DELETE /api/organizations/:organizationId/members/:userId — remove member (ADMIN or self); last-admin guard */
organizationMembersRouter.delete(
  "/:userId",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const organizationId = parseId(req.params.organizationId);
    const userId = parseId(req.params.userId);
    if (organizationId === null || userId === null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const requesterMember = await getRequesterMembership(organizationId, req.user.userId);
    if (!requesterMember) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const isAdmin = requesterMember.role === "ADMIN";
    const isSelf = userId === req.user.userId;
    if (!isAdmin && !isSelf) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    const targetMember = await prisma.organizationMember.findFirst({
      where: { organizationId, userId },
    });
    if (!targetMember) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    if (targetMember.role === "ADMIN") {
      const adminCount = await countAdmins(organizationId);
      if (adminCount <= 1) {
        res.status(400).json({ error: "Cannot remove the last admin" });
        return;
      }
    }

    await prisma.organizationMember.delete({
      where: {
        userId_organizationId: { userId, organizationId },
      },
    });
    res.status(204).send();
  }
);
