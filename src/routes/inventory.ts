import { Router, Request, Response } from "express";
import multer from "multer";
import type { StockMovementType } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import { authMiddleware } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import { uploadFile } from "../lib/upload-service.js";
import { getR2Config } from "../lib/r2-config.js";
import { deleteObject } from "../lib/r2-client.js";
import {
  createProductSchema,
  updateProductSchema,
  createMovementSchema,
  listProductsQuerySchema,
  listMovementsQuerySchema,
} from "./inventory-schema.js";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_IMAGE_MIMES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
];

const uploadImageMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_SIZE },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIMES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Invalid file type. Allowed: JPEG, PNG, GIF, WebP"));
    }
  },
}).single("file");

export const inventoryRouter = Router();
inventoryRouter.use(authMiddleware);

function parseId(param: string | string[] | undefined): number | null {
  if (param === undefined) return null;
  const s = Array.isArray(param) ? param[0] : param;
  if (s === undefined) return null;
  const id = Number(s);
  return Number.isInteger(id) && id >= 1 ? id : null;
}

function toProductJson(product: {
  id: number;
  userId: number;
  name: string;
  sku: string | null;
  description: string | null;
  imageUrl?: string | null;
  unit: string;
  unitPrice?: unknown;
  densityGPerCm3?: unknown;
  currency: string | null;
  lowStockThreshold: number | null;
  createdAt: Date;
  updatedAt: Date;
  stockLevel?: { quantity: unknown } | null;
}) {
  return {
    id: product.id,
    userId: product.userId,
    name: product.name,
    sku: product.sku,
    description: product.description,
    imageUrl: product.imageUrl ?? null,
    unit: product.unit,
    unitPrice:
      product.unitPrice != null ? Number(product.unitPrice) : null,
    densityGPerCm3:
      product.densityGPerCm3 != null ? Number(product.densityGPerCm3) : null,
    currency: product.currency,
    lowStockThreshold: product.lowStockThreshold,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
    quantity:
      product.stockLevel == null ? 0 : Number(product.stockLevel.quantity),
  };
}

function toMovementJson(movement: {
  id: number;
  productId: number;
  quantityDelta: unknown;
  type: string;
  referenceType: string | null;
  referenceId: number | null;
  note: string | null;
  createdAt: Date;
  userId: number;
}) {
  return {
    id: movement.id,
    productId: movement.productId,
    quantityDelta: Number(movement.quantityDelta),
    type: movement.type,
    referenceType: movement.referenceType,
    referenceId: movement.referenceId,
    note: movement.note,
    createdAt: movement.createdAt.toISOString(),
    userId: movement.userId,
  };
}

// GET /products
inventoryRouter.get(
  "/products",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const queryResult = listProductsQuerySchema.safeParse(req.query);
    if (!queryResult.success) {
      res.status(400).json({
        error: "Invalid query",
        details: queryResult.error.flatten(),
      });
      return;
    }
    const { search, lowStock } = queryResult.data;
    const where: { userId: number; name?: { contains: string; mode: "insensitive" }; lowStockThreshold?: { not: null } } = {
      userId: req.user.userId,
    };
    if (search?.trim()) {
      where.name = { contains: search.trim(), mode: "insensitive" };
    }
    if (lowStock) {
      where.lowStockThreshold = { not: null };
    }
    const products = await prisma.product.findMany({
      where,
      include: { stockLevel: true },
      orderBy: { name: "asc" },
    });
    let list = products.map(toProductJson);
    if (lowStock) {
      list = list.filter(
        (p) =>
          p.lowStockThreshold != null &&
          p.quantity <= (p.lowStockThreshold ?? 0)
      );
    }
    res.status(200).json(list);
  }
);

// POST /products
inventoryRouter.post(
  "/products",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const parseResult = createProductSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        error: "Validation failed",
        details: parseResult.error.flatten(),
      });
      return;
    }
    const body = parseResult.data;
    if (body.sku != null && body.sku !== "") {
      const existing = await prisma.product.findFirst({
        where: { userId: req.user.userId, sku: body.sku },
      });
      if (existing) {
        res.status(400).json({ error: "SKU already in use for this user" });
        return;
      }
    }
    const product = await prisma.product.create({
      data: {
        userId: req.user.userId,
        name: body.name,
        sku: body.sku ?? null,
        description: body.description ?? null,
        imageUrl: body.imageUrl ?? null,
        unit: body.unit,
        unitPrice: body.unitPrice != null ? new Decimal(body.unitPrice) : null,
        densityGPerCm3:
          body.densityGPerCm3 != null
            ? new Decimal(body.densityGPerCm3)
            : null,
        currency: body.currency ?? null,
        lowStockThreshold: body.lowStockThreshold ?? null,
      },
      include: { stockLevel: true },
    });
    await prisma.stockLevel.create({
      data: { productId: product.id, quantity: 0 },
    });
    const withLevel = await prisma.product.findUnique({
      where: { id: product.id },
      include: { stockLevel: true },
    });
    if (!withLevel) {
      res.status(500).json({ error: "Failed to load created product" });
      return;
    }
    res.status(201).json(toProductJson(withLevel));
  }
);

// POST /products/:id/upload-image (must be before GET /products/:id)
inventoryRouter.post(
  "/products/:id/upload-image",
  (req: Request, res: Response, next: (err?: unknown) => void) => {
    uploadImageMiddleware(req, res, (err: unknown) => {
      if (err) {
        const code = (err as { code?: string }).code;
        if (code === "LIMIT_FILE_SIZE") {
          res.status(413).json({ error: "File too large. Max 5MB." });
          return;
        }
        res.status(400).json({
          error: err instanceof Error ? err.message : "Upload failed",
        });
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
    const product = await prisma.product.findUnique({
      where: { id },
      include: { stockLevel: true },
    });
    if (product?.userId !== req.user.userId) {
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
        context: "inventory",
        entityId: String(id),
        buffer: file.buffer,
        contentType: file.mimetype,
        originalFilename: file.originalname || "image",
        maxSizeBytes: MAX_IMAGE_SIZE,
        allowedMimeTypes: ALLOWED_IMAGE_MIMES,
      });
      const imageUrl = result.url ?? result.key;
      const updated = await prisma.product.update({
        where: { id },
        data: { imageUrl },
        include: { stockLevel: true },
      });
      res.status(200).json(toProductJson(updated));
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

// GET /products/:id
inventoryRouter.get(
  "/products/:id",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const id = parseId(req.params.id);
    if (id == null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const product = await prisma.product.findUnique({
      where: { id },
      include: { stockLevel: true },
    });
    if (product?.userId !== req.user.userId) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.status(200).json(toProductJson(product));
  }
);

// PATCH /products/:id
inventoryRouter.patch(
  "/products/:id",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const id = parseId(req.params.id);
    if (id == null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const product = await prisma.product.findUnique({ where: { id } });
    if (product?.userId !== req.user.userId) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const parseResult = updateProductSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        error: "Validation failed",
        details: parseResult.error.flatten(),
      });
      return;
    }
    const body = parseResult.data;
    if (body.sku !== undefined && body.sku != null && body.sku !== "") {
      const existing = await prisma.product.findFirst({
        where: { userId: req.user.userId, sku: body.sku, id: { not: id } },
      });
      if (existing) {
        res.status(400).json({ error: "SKU already in use for this user" });
        return;
      }
    }
    const updated = await prisma.product.update({
      where: { id },
      data: {
        ...(body.name != null && { name: body.name }),
        ...(body.sku !== undefined && { sku: body.sku ?? null }),
        ...(body.description !== undefined && { description: body.description ?? null }),
        ...(body.imageUrl !== undefined && { imageUrl: body.imageUrl ?? null }),
        ...(body.unit != null && { unit: body.unit }),
        ...(body.unitPrice !== undefined && {
          unitPrice: body.unitPrice != null ? new Decimal(body.unitPrice) : null,
        }),
        ...(body.densityGPerCm3 !== undefined && {
          densityGPerCm3:
            body.densityGPerCm3 != null
              ? new Decimal(body.densityGPerCm3)
              : null,
        }),
        ...(body.currency !== undefined && { currency: body.currency ?? null }),
        ...(body.lowStockThreshold !== undefined && {
          lowStockThreshold: body.lowStockThreshold ?? null,
        }),
      },
      include: { stockLevel: true },
    });
    res.status(200).json(toProductJson(updated));
  }
);

// DELETE /products/:id
inventoryRouter.delete(
  "/products/:id",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const id = parseId(req.params.id);
    if (id == null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const product = await prisma.product.findUnique({ where: { id } });
    if (product?.userId !== req.user.userId) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (product.imageUrl) {
      const urlOrKey = product.imageUrl;
      if (urlOrKey.startsWith("inventory/")) {
        try {
          await deleteObject(urlOrKey);
        } catch (err) {
          console.error("R2 deleteObject failed for key", urlOrKey, err);
        }
      } else if (
        urlOrKey.includes("/inventory/") &&
        (urlOrKey.startsWith("http") || urlOrKey.startsWith("https://"))
      ) {
        try {
          const key = urlOrKey.replace(/^https?:\/\/[^/]+\//, "");
          if (key.startsWith("inventory/")) await deleteObject(key);
        } catch (err) {
          console.error("R2 deleteObject failed for url", urlOrKey, err);
        }
      }
    }
    await prisma.product.delete({ where: { id } });
    res.status(204).send();
  }
);

// GET /products/:id/movements
inventoryRouter.get(
  "/products/:id/movements",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const id = parseId(req.params.id);
    if (id == null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const product = await prisma.product.findUnique({ where: { id } });
    if (product?.userId !== req.user.userId) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const queryResult = listMovementsQuerySchema.safeParse(req.query);
    if (!queryResult.success) {
      res.status(400).json({
        error: "Invalid query",
        details: queryResult.error.flatten(),
      });
      return;
    }
    const { limit, offset } = queryResult.data;
    const movements = await prisma.stockMovement.findMany({
      where: { productId: id },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    });
    res.status(200).json(movements.map(toMovementJson));
  }
);

// POST /products/:id/movements
inventoryRouter.post(
  "/products/:id/movements",
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const id = parseId(req.params.id);
    if (id == null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const product = await prisma.product.findUnique({
      where: { id },
      include: { stockLevel: true },
    });
    if (product?.userId !== req.user.userId) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const parseResult = createMovementSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({
        error: "Validation failed",
        details: parseResult.error.flatten(),
      });
      return;
    }
    const body = parseResult.data;
    const currentLevel = product.stockLevel;
    const currentQty = currentLevel
      ? Number(currentLevel.quantity)
      : 0;
    const newQty = currentQty + body.quantityDelta;
    if (newQty < 0) {
      res.status(400).json({
        error: "Insufficient stock",
        message: `Resulting quantity would be ${newQty}. Current: ${currentQty}.`,
      });
      return;
    }
    if (currentLevel) {
      await prisma.stockLevel.update({
        where: { productId: id },
        data: { quantity: new Decimal(newQty) },
      });
    } else {
      await prisma.stockLevel.create({
        data: { productId: id, quantity: body.quantityDelta },
      });
    }
    const movement = await prisma.stockMovement.create({
      data: {
        productId: id,
        quantityDelta: body.quantityDelta,
        type: body.type as StockMovementType,
        note: body.note ?? null,
        userId: req.user.userId,
      },
    });
    res.status(201).json(toMovementJson(movement));
  }
);
