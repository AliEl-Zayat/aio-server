import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";

const USER_A_ID = 1;
const USER_B_ID = 2;
const TRACK_ID = 1;

const tokenA = () =>
  signToken(
    { userId: USER_A_ID, email: "a@test.com", role: "USER" },
    config.jwtSecret
  );
const tokenB = () =>
  signToken(
    { userId: USER_B_ID, email: "b@test.com", role: "USER" },
    config.jwtSecret
  );

const musicTrackFindManyMock = vi.fn();
const musicTrackFindFirstMock = vi.fn();
const musicTrackCreateMock = vi.fn();
const musicTrackUpdateMock = vi.fn();
const musicTrackDeleteMock = vi.fn();

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    musicTrack: {
      findMany: (...args: unknown[]) => musicTrackFindManyMock(...args),
      findFirst: (...args: unknown[]) => musicTrackFindFirstMock(...args),
      create: (...args: unknown[]) => musicTrackCreateMock(...args),
      update: (...args: unknown[]) => musicTrackUpdateMock(...args),
      delete: (...args: unknown[]) => musicTrackDeleteMock(...args),
    },
  },
}));

function baseTrack(overrides: Record<string, unknown> = {}) {
  return {
    id: TRACK_ID,
    userId: USER_A_ID,
    title: "Track One",
    artist: "Artist A",
    album: "Album X",
    coverUrl: "https://example.com/cover.jpg",
    links: [{ provider: "Spotify", url: "https://open.spotify.com/track/1" }],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("music-tracks integration", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/music/tracks without auth returns 401", async () => {
    const res = await request(app).get("/api/music/tracks");
    expect(res.status).toBe(401);
  });

  it("GET /api/music/tracks returns empty list", async () => {
    musicTrackFindManyMock.mockResolvedValue([]);
    const res = await request(app)
      .get("/api/music/tracks")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("POST /api/music/tracks returns 201", async () => {
    const track = baseTrack();
    musicTrackCreateMock.mockResolvedValue(track);
    const res = await request(app)
      .post("/api/music/tracks")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        title: "Track One",
        artist: "Artist A",
        album: "Album X",
        coverUrl: "https://example.com/cover.jpg",
        links: [{ provider: "Spotify", url: "https://open.spotify.com/track/1" }],
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: TRACK_ID,
      title: "Track One",
      artist: "Artist A",
      links: [{ provider: "Spotify", url: "https://open.spotify.com/track/1" }],
    });
  });

  it("GET /api/music/tracks/:id returns 200 when owner", async () => {
    const track = baseTrack();
    musicTrackFindFirstMock.mockResolvedValue(track);
    const res = await request(app)
      .get(`/api/music/tracks/${TRACK_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: TRACK_ID, title: "Track One" });
  });

  it("GET /api/music/tracks/:id returns 404 for other user", async () => {
    musicTrackFindFirstMock.mockResolvedValue(null);
    const res = await request(app)
      .get(`/api/music/tracks/${TRACK_ID}`)
      .set("Authorization", `Bearer ${tokenB()}`);
    expect(res.status).toBe(404);
  });

  it("PATCH /api/music/tracks/:id returns 200", async () => {
    const track = baseTrack();
    const updated = { ...track, title: "Track Updated" };
    musicTrackFindFirstMock.mockResolvedValue(track);
    musicTrackUpdateMock.mockResolvedValue(updated);
    const res = await request(app)
      .patch(`/api/music/tracks/${TRACK_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ title: "Track Updated" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: "Track Updated" });
  });

  it("DELETE /api/music/tracks/:id returns 204", async () => {
    const track = baseTrack();
    musicTrackFindFirstMock.mockResolvedValue(track);
    musicTrackDeleteMock.mockResolvedValue(track);
    const res = await request(app)
      .delete(`/api/music/tracks/${TRACK_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(204);
  });

  it("POST with invalid link url returns 400", async () => {
    const res = await request(app)
      .post("/api/music/tracks")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        title: "T",
        artist: "A",
        links: [{ provider: "Spotify", url: "not-a-url" }],
      });
    expect(res.status).toBe(400);
    expect(musicTrackCreateMock).not.toHaveBeenCalled();
  });
});
