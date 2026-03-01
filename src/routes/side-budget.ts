import { Router, Request, Response } from "express";
import path from "path";
import fs from "fs";
import multer from "multer";
import type { SideBudgetEntryType } from "@prisma/client";
import { authMiddleware } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import { uploadFile } from "../lib/upload-service.js";
import { getR2Config } from "../lib/r2-config.js";
import { deleteObject } from "../lib/r2-client.js";
import {
  createSideBudgetEntrySchema,
  updateSideBudgetEntrySchema,
  listEntriesQuerySchema,
  summaryQuerySchema,
} from "./side-budget-schema.js";

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_MIMES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "application/pdf",
];

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIMES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Invalid file type. Allowed: images and PDF"));
    }
  },
}).single("file");

export const sideBudgetRouter = Router();

sideBudgetRouter.use(authMiddleware);

function parseId(param: string | string[] | undefined): number | null {
  if (param === undefined) return null;
  const s = Array.isArray(param) ? param[0] : param;
  if (s === undefined) return null;
  const id = Number(s);
  return Number.isInteger(id) && id >= 1 ? id : null;
}

function toEntryJson(entry: {
  id: number;
  userId: number;
  amount: unknown;
  currency: string;
  date: Date;
  type: string;
  description: string | null;
  proofFileUrl: string | null;
  proofUrl: string | null;
  proofNote: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: entry.id,
    userId: entry.userId,
    amount: Number(entry.amount),
    currency: entry.currency,
    date: entry.date.toISOString(),
    type: entry.type,
    description: entry.description,
    proofFileUrl: entry.proofFileUrl,
    proofUrl: entry.proofUrl,
    proofNote: entry.proofNote,
    createdAt: entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
  };
}

// GET /entries
sideBudgetRouter.get(
  "/entries",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const queryResult = listEntriesQuerySchema.safeParse(req.query);
    if (!queryResult.success) {
      res.status(400).json({ error: "Invalid query", details: queryResult.error.flatten() });
      return;
    }
    const { type, from, to } = queryResult.data;
    const where: {
      userId: number;
      type?: SideBudgetEntryType;
      date?: { gte?: Date; lte?: Date };
    } = {
      userId: req.user.userId,
    };
    if (type) where.type = type as SideBudgetEntryType;
    if (from ?? to) {
      where.date = {};
      if (from) where.date.gte = from;
      if (to) where.date.lte = to;
    }
    const entries = await prisma.sideBudgetEntry.findMany({
      where,
      orderBy: { date: "desc" },
    });
    res.status(200).json(entries.map(toEntryJson));
  }
);

// POST /entries
sideBudgetRouter.post(
  "/entries",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const parseResult = createSideBudgetEntrySchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: "Validation failed", details: parseResult.error.flatten() });
      return;
    }
    const body = parseResult.data;
    const entry = await prisma.sideBudgetEntry.create({
      data: {
        userId: req.user.userId,
        amount: body.amount,
        currency: body.currency ?? "USD",
        date: body.date,
        type: body.type,
        description: body.description ?? null,
        proofFileUrl: null,
        proofUrl: body.proofUrl ?? null,
        proofNote: body.proofNote ?? null,
      },
    });
    res.status(201).json(toEntryJson(entry));
  }
);

// GET /summary (must be before /entries/:id so "summary" is not captured as id)
sideBudgetRouter.get(
  "/summary",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const queryResult = summaryQuerySchema.safeParse(req.query);
    if (!queryResult.success) {
      res.status(400).json({ error: "Invalid query", details: queryResult.error.flatten() });
      return;
    }
    let { from, to } = queryResult.data;
    if (!to) to = new Date();
    if (!from) {
      const d = new Date(to);
      d.setDate(d.getDate() - 30);
      from = d;
    }
    const entries = await prisma.sideBudgetEntry.findMany({
      where: {
        userId: req.user.userId,
        date: { gte: from, lte: to },
      },
    });
    let incomeTotal = 0;
    let expenseTotal = 0;
    for (const e of entries) {
      const n = Number(e.amount);
      if (e.type === "INCOME") incomeTotal += n;
      else expenseTotal += n;
    }
    res.status(200).json({ incomeTotal, expenseTotal });
  }
);

// POST /entries/:id/upload-proof (must be before GET /entries/:id)
sideBudgetRouter.post(
  "/entries/:id/upload-proof",
  (req: Request, res: Response, next: (err?: unknown) => void) => {
    uploadMiddleware(req, res, (err: unknown) => {
      if (err) {
        const code = (err as { code?: string }).code;
        if (code === "LIMIT_FILE_SIZE") {
          res.status(413).json({ error: "File too large. Max 5MB." });
          return;
        }
        res.status(400).json({ error: err instanceof Error ? err.message : "Upload failed" });
        return;
      }
      next();
    });
  },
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
    const entry = await prisma.sideBudgetEntry.findFirst({
      where: { id, userId: req.user.userId },
    });
    if (!entry) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const file = (req as Request & { file?: { buffer: Buffer; mimetype: string; originalname: string } }).file;
    if (!file?.buffer) {
      res.status(400).json({ error: "No file uploaded" });
      return;
    }
    try {
      getR2Config();
    } catch {
      res.status(503).json({ error: "Upload not configured" });
      return;
    }
    try {
      const result = await uploadFile({
        context: "side-budget",
        entityId: String(id),
        buffer: file.buffer,
        contentType: file.mimetype,
        originalFilename: file.originalname || "file",
        maxSizeBytes: MAX_FILE_SIZE,
        allowedMimeTypes: ALLOWED_MIMES,
      });
      const proofFileUrl = result.url ?? result.key;
      const updated = await prisma.sideBudgetEntry.update({
        where: { id },
        data: { proofFileUrl },
      });
      res.status(200).json(toEntryJson(updated));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed";
      if (msg.includes("size") || msg.includes("exceeds")) {
        res.status(413).json({ error: "File too large. Max 5MB." });
        return;
      }
      if (msg.includes("type") || msg.includes("Allowed")) {
        res.status(400).json({ error: msg });
        return;
      }
      res.status(503).json({ error: "Upload failed" });
    }
  }
);

// GET /entries/:id
sideBudgetRouter.get(
  "/entries/:id",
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
    const entry = await prisma.sideBudgetEntry.findFirst({
      where: { id, userId: req.user.userId },
    });
    if (!entry) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.status(200).json(toEntryJson(entry));
  }
);

// PATCH /entries/:id
sideBudgetRouter.patch(
  "/entries/:id",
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
    const entry = await prisma.sideBudgetEntry.findFirst({
      where: { id, userId: req.user.userId },
    });
    if (!entry) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const parseResult = updateSideBudgetEntrySchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: "Validation failed", details: parseResult.error.flatten() });
      return;
    }
    const body = parseResult.data;
    const merged = {
      amount: body.amount ?? Number(entry.amount),
      currency: body.currency ?? entry.currency,
      date: body.date ?? entry.date,
      type: (body.type ?? entry.type) as "INCOME" | "EXPENSE",
      description: body.description !== undefined ? body.description : entry.description,
      proofUrl: body.proofUrl !== undefined ? body.proofUrl : entry.proofUrl,
      proofNote: body.proofNote !== undefined ? body.proofNote : entry.proofNote,
      proofFileUrl: entry.proofFileUrl,
    };
    const hasProof =
      (merged.proofFileUrl != null && merged.proofFileUrl !== "") ||
      (merged.proofUrl != null && merged.proofUrl !== "") ||
      (merged.proofNote != null && merged.proofNote !== "");
    if (!hasProof) {
      res.status(400).json({ error: "At least one proof field (proofUrl, proofNote, or proofFile) required" });
      return;
    }
    const updated = await prisma.sideBudgetEntry.update({
      where: { id },
      data: {
        amount: merged.amount,
        currency: merged.currency,
        date: merged.date,
        type: merged.type,
        description: merged.description,
        proofUrl: merged.proofUrl,
        proofNote: merged.proofNote,
      },
    });
    res.status(200).json(toEntryJson(updated));
  }
);

// DELETE /entries/:id
sideBudgetRouter.delete(
  "/entries/:id",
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
    const entry = await prisma.sideBudgetEntry.findFirst({
      where: { id, userId: req.user.userId },
    });
    if (!entry) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (entry.proofFileUrl) {
      const urlOrKey = entry.proofFileUrl;
      if (urlOrKey.startsWith("side-budget/")) {
        try {
          await deleteObject(urlOrKey);
        } catch (err) {
          console.error("R2 deleteObject failed for key", urlOrKey, err);
        }
      } else if (urlOrKey.includes("/side-budget/") && (urlOrKey.startsWith("http") || urlOrKey.startsWith("https://"))) {
        try {
          const key = urlOrKey.replace(/^https?:\/\/[^/]+\//, "");
          if (key.startsWith("side-budget/")) await deleteObject(key);
        } catch (err) {
          console.error("R2 deleteObject failed for url", urlOrKey, err);
        }
      } else {
        const filePath = path.join(process.cwd(), urlOrKey);
        try {
          fs.unlinkSync(filePath);
        } catch {
          // Ignore if file already missing
        }
      }
    }
    await prisma.sideBudgetEntry.delete({ where: { id } });
    res.status(204).send();
  }
);
