import { Router, Request, Response } from "express";
import { authMiddleware } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import {
  createMusicAlbumSchema,
  updateMusicAlbumSchema,
  type CreateMusicAlbumBody,
  type UpdateMusicAlbumBody,
} from "./music-album-schema.js";

export const musicAlbumsRouter = Router();

musicAlbumsRouter.use(authMiddleware);

function parseId(param: string | string[] | undefined): number | null {
  if (param === undefined) return null;
  const s = Array.isArray(param) ? param[0] : param;
  if (s === undefined) return null;
  const id = Number(s);
  return Number.isInteger(id) && id >= 1 ? id : null;
}

function toAlbumJson(
  row: {
    id: number;
    userId: number;
    title: string;
    artist: string | null;
    coverUrl: string | null;
    releaseYear: number | null;
    links: unknown;
    createdAt: Date;
    updatedAt: Date;
  }
) {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    artist: row.artist,
    coverUrl: row.coverUrl,
    releaseYear: row.releaseYear,
    links: Array.isArray(row.links) ? row.links : [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** GET /api/music/albums — list current user's albums */
musicAlbumsRouter.get("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const list = await prisma.musicAlbum.findMany({
    where: { userId: req.user.userId },
    orderBy: { updatedAt: "desc" },
  });
  res.status(200).json(list.map(toAlbumJson));
});

/** POST /api/music/albums — create album */
musicAlbumsRouter.post("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = createMusicAlbumSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data as CreateMusicAlbumBody;
  const album = await prisma.musicAlbum.create({
    data: {
      userId: req.user.userId,
      title: body.title,
      artist: body.artist ?? null,
      coverUrl: body.coverUrl ?? null,
      releaseYear: body.releaseYear ?? null,
      links: body.links ?? [],
    },
  });
  res.status(201).json(toAlbumJson(album));
});

/** GET /api/music/albums/:id — get one (if owner) */
musicAlbumsRouter.get("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const album = await prisma.musicAlbum.findFirst({
    where: { id, userId: req.user.userId },
  });
  if (!album) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(200).json(toAlbumJson(album));
});

/** PATCH /api/music/albums/:id — update (if owner) */
musicAlbumsRouter.patch("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const existing = await prisma.musicAlbum.findFirst({
    where: { id, userId: req.user.userId },
  });
  if (!existing) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const parsed = updateMusicAlbumSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data as UpdateMusicAlbumBody;
  const album = await prisma.musicAlbum.update({
    where: { id },
    data: {
      ...(body.title !== undefined && { title: body.title }),
      ...(body.artist !== undefined && { artist: body.artist ?? null }),
      ...(body.coverUrl !== undefined && { coverUrl: body.coverUrl ?? null }),
      ...(body.releaseYear !== undefined && { releaseYear: body.releaseYear ?? null }),
      ...(body.links !== undefined && { links: body.links }),
    },
  });
  res.status(200).json(toAlbumJson(album));
});

/** DELETE /api/music/albums/:id — delete (if owner) */
musicAlbumsRouter.delete("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const existing = await prisma.musicAlbum.findFirst({
    where: { id, userId: req.user.userId },
  });
  if (!existing) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await prisma.musicAlbum.delete({ where: { id } });
  res.status(204).send();
});
