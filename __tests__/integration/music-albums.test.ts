import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";

const USER_A_ID = 1;
const USER_B_ID = 2;
const ALBUM_ID = 1;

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

const musicAlbumFindManyMock = vi.fn();
const musicAlbumFindFirstMock = vi.fn();
const musicAlbumCreateMock = vi.fn();
const musicAlbumUpdateMock = vi.fn();
const musicAlbumDeleteMock = vi.fn();

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    musicAlbum: {
      findMany: (...args: unknown[]) => musicAlbumFindManyMock(...args),
      findFirst: (...args: unknown[]) => musicAlbumFindFirstMock(...args),
      create: (...args: unknown[]) => musicAlbumCreateMock(...args),
      update: (...args: unknown[]) => musicAlbumUpdateMock(...args),
      delete: (...args: unknown[]) => musicAlbumDeleteMock(...args),
    },
  },
}));

function baseAlbum(overrides: Record<string, unknown> = {}) {
  return {
    id: ALBUM_ID,
    userId: USER_A_ID,
    title: "Album One",
    artist: "Artist A",
    coverUrl: "https://example.com/cover.jpg",
    releaseYear: 2024,
    links: [{ provider: "Spotify", url: "https://open.spotify.com/album/1" }],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("music-albums integration", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/music/albums without auth returns 401", async () => {
    const res = await request(app).get("/api/music/albums");
    expect(res.status).toBe(401);
  });

  it("GET /api/music/albums returns empty list", async () => {
    musicAlbumFindManyMock.mockResolvedValue([]);
    const res = await request(app)
      .get("/api/music/albums")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("POST /api/music/albums returns 201", async () => {
    const album = baseAlbum();
    musicAlbumCreateMock.mockResolvedValue(album);
    const res = await request(app)
      .post("/api/music/albums")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        title: "Album One",
        artist: "Artist A",
        coverUrl: "https://example.com/cover.jpg",
        releaseYear: 2024,
        links: [{ provider: "Spotify", url: "https://open.spotify.com/album/1" }],
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: ALBUM_ID,
      title: "Album One",
      artist: "Artist A",
      releaseYear: 2024,
    });
  });

  it("GET /api/music/albums/:id returns 200 when owner", async () => {
    const album = baseAlbum();
    musicAlbumFindFirstMock.mockResolvedValue(album);
    const res = await request(app)
      .get(`/api/music/albums/${ALBUM_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: ALBUM_ID, title: "Album One" });
  });

  it("GET /api/music/albums/:id returns 404 for other user", async () => {
    musicAlbumFindFirstMock.mockResolvedValue(null);
    const res = await request(app)
      .get(`/api/music/albums/${ALBUM_ID}`)
      .set("Authorization", `Bearer ${tokenB()}`);
    expect(res.status).toBe(404);
  });

  it("PATCH /api/music/albums/:id returns 200", async () => {
    const album = baseAlbum();
    const updated = { ...album, title: "Album Updated" };
    musicAlbumFindFirstMock.mockResolvedValue(album);
    musicAlbumUpdateMock.mockResolvedValue(updated);
    const res = await request(app)
      .patch(`/api/music/albums/${ALBUM_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ title: "Album Updated" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: "Album Updated" });
  });

  it("DELETE /api/music/albums/:id returns 204", async () => {
    const album = baseAlbum();
    musicAlbumFindFirstMock.mockResolvedValue(album);
    musicAlbumDeleteMock.mockResolvedValue(album);
    const res = await request(app)
      .delete(`/api/music/albums/${ALBUM_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(204);
  });
});
