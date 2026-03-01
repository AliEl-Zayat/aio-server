import { Router, Request, Response } from "express";
import { authMiddleware } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import {
  createMusicTrackSchema,
  updateMusicTrackSchema,
  type CreateMusicTrackBody,
  type UpdateMusicTrackBody,
} from "./music-track-schema.js";

export const musicTracksRouter = Router();

musicTracksRouter.use(authMiddleware);

function parseId(param: string | string[] | undefined): number | null {
  if (param === undefined) return null;
  const s = Array.isArray(param) ? param[0] : param;
  if (s === undefined) return null;
  const id = Number(s);
  return Number.isInteger(id) && id >= 1 ? id : null;
}

function toTrackJson(
  row: {
    id: number;
    userId: number;
    title: string;
    artist: string;
    album: string | null;
    coverUrl: string | null;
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
    album: row.album,
    coverUrl: row.coverUrl,
    links: Array.isArray(row.links) ? row.links : [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** GET /api/music/tracks — list current user's tracks */
musicTracksRouter.get("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const list = await prisma.musicTrack.findMany({
    where: { userId: req.user.userId },
    orderBy: { updatedAt: "desc" },
  });
  res.status(200).json(list.map(toTrackJson));
});

/** POST /api/music/tracks — create track */
musicTracksRouter.post("/", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = createMusicTrackSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data as CreateMusicTrackBody;
  const track = await prisma.musicTrack.create({
    data: {
      userId: req.user.userId,
      title: body.title,
      artist: body.artist,
      album: body.album ?? null,
      coverUrl: body.coverUrl ?? null,
      links: body.links ?? [],
    },
  });
  res.status(201).json(toTrackJson(track));
});

/** GET /api/music/tracks/:id — get one (if owner) */
musicTracksRouter.get("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const track = await prisma.musicTrack.findFirst({
    where: { id, userId: req.user.userId },
  });
  if (!track) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(200).json(toTrackJson(track));
});

/** PATCH /api/music/tracks/:id — update (if owner) */
musicTracksRouter.patch("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const existing = await prisma.musicTrack.findFirst({
    where: { id, userId: req.user.userId },
  });
  if (!existing) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const parsed = updateMusicTrackSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
    return;
  }
  const body = parsed.data as UpdateMusicTrackBody;
  const track = await prisma.musicTrack.update({
    where: { id },
    data: {
      ...(body.title !== undefined && { title: body.title }),
      ...(body.artist !== undefined && { artist: body.artist }),
      ...(body.album !== undefined && { album: body.album ?? null }),
      ...(body.coverUrl !== undefined && { coverUrl: body.coverUrl ?? null }),
      ...(body.links !== undefined && { links: body.links }),
    },
  });
  res.status(200).json(toTrackJson(track));
});

/** DELETE /api/music/tracks/:id — delete (if owner) */
musicTracksRouter.delete("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const id = parseId(req.params.id);
  if (id === null) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const existing = await prisma.musicTrack.findFirst({
    where: { id, userId: req.user.userId },
  });
  if (!existing) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await prisma.musicTrack.delete({ where: { id } });
  res.status(204).send();
});
