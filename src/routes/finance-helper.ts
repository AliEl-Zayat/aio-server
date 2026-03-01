import { Router, Request, Response } from "express";
import { authMiddleware } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import { upsertFinanceSnapshotSchema } from "./finance-helper-schema.js";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function toSnapshotJson(snapshot: {
  id: number;
  userId: number;
  savings: unknown;
  availableMoney: unknown;
  funds: unknown;
  incomes: unknown;
  currency: string;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: snapshot.id,
    userId: snapshot.userId,
    savings: Number(snapshot.savings),
    availableMoney: Number(snapshot.availableMoney),
    funds: Number(snapshot.funds),
    incomes: Number(snapshot.incomes),
    currency: snapshot.currency,
    notes: snapshot.notes,
    lastUpdatedAt: snapshot.updatedAt.toISOString(),
    createdAt: snapshot.createdAt.toISOString(),
    updatedAt: snapshot.updatedAt.toISOString(),
  };
}

export const financeHelperRouter = Router();

financeHelperRouter.get(
  "/snapshot",
  authMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const snapshot = await prisma.financeSnapshot.findUnique({
      where: { userId: req.user.userId },
    });
    if (!snapshot) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.status(200).json(toSnapshotJson(snapshot));
  }
);

financeHelperRouter.put(
  "/snapshot",
  authMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const parseResult = upsertFinanceSnapshotSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: "Validation failed", details: parseResult.error.flatten() });
      return;
    }
    const body = parseResult.data;
    const userId = req.user.userId;
    const snapshot = await prisma.financeSnapshot.upsert({
      where: { userId },
      create: {
        userId,
        savings: body.savings ?? 0,
        availableMoney: body.availableMoney ?? 0,
        funds: body.funds ?? 0,
        incomes: body.incomes ?? 0,
        currency: body.currency ?? "USD",
        notes: body.notes ?? null,
      },
      update: {
        ...(body.savings !== undefined && { savings: body.savings }),
        ...(body.availableMoney !== undefined && { availableMoney: body.availableMoney }),
        ...(body.funds !== undefined && { funds: body.funds }),
        ...(body.incomes !== undefined && { incomes: body.incomes }),
        ...(body.currency !== undefined && { currency: body.currency }),
        ...(body.notes !== undefined && { notes: body.notes }),
      },
    });
    res.status(200).json(toSnapshotJson(snapshot));
  }
);

financeHelperRouter.get(
  "/reminder-status",
  authMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const snapshot = await prisma.financeSnapshot.findUnique({
      where: { userId: req.user.userId },
    });
    const lastUpdatedAt = snapshot?.updatedAt ?? null;
    const overdue =
      !snapshot ||
      Date.now() - snapshot.updatedAt.getTime() > SEVEN_DAYS_MS;
    res.status(200).json({
      overdue,
      lastUpdatedAt: lastUpdatedAt?.toISOString() ?? null,
    });
  }
);
