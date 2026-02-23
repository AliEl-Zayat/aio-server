import { describe, it, expect, beforeAll, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";
import { DEFAULT_PREFERENCES } from "../../src/routes/preferences-schema.js";

const { findUniqueMock, upsertMock } = vi.hoisted(() => ({
  findUniqueMock: vi.fn(),
  upsertMock: vi.fn(),
}));

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    user: { findUnique: vi.fn().mockResolvedValue(null) },
    userPreferences: {
      findUnique: findUniqueMock,
      upsert: upsertMock,
    },
  },
}));

const TEST_USER_ID = 1;
const TEST_EMAIL = "prefs@test.com";
const TEST_ROLE = "USER";

function validToken(): string {
  return signToken(
    { userId: TEST_USER_ID, email: TEST_EMAIL, role: TEST_ROLE },
    config.jwtSecret
  );
}

describe("preferences integration", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
  });

  it("GET /api/users/me/preferences without auth returns 401", async () => {
    const res = await request(app).get("/api/users/me/preferences");
    expect(res.status).toBe(401);
    expect(res.body.error).toBeDefined();
  });

  it("PATCH /api/users/me/preferences without auth returns 401", async () => {
    const res = await request(app)
      .patch("/api/users/me/preferences")
      .send({ themeMode: "DARK" });
    expect(res.status).toBe(401);
    expect(res.body.error).toBeDefined();
  });

  it("GET /api/users/me/preferences with auth returns 200 with defaults when no row", async () => {
    findUniqueMock.mockResolvedValue(null);
    const res = await request(app)
      .get("/api/users/me/preferences")
      .set("Authorization", `Bearer ${validToken()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(DEFAULT_PREFERENCES);
  });

  it("PATCH /api/users/me/preferences persists and returns full prefs", async () => {
    const updatedRow = {
      id: 1,
      userId: TEST_USER_ID,
      themePreset: "default",
      fontFamily: "Inter",
      themeMode: "DARK",
      pageLayout: "CENTERED",
      navbarBehavior: "STICKY",
      sidebarStyle: "INSET",
      sidebarCollapseMode: "ICON",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    upsertMock.mockResolvedValueOnce(updatedRow);

    const res = await request(app)
      .patch("/api/users/me/preferences")
      .set("Authorization", `Bearer ${validToken()}`)
      .send({ themeMode: "DARK" });
    expect(res.status).toBe(200);
    expect(res.body.themeMode).toBe("DARK");
    expect(res.body.themePreset).toBe(DEFAULT_PREFERENCES.themePreset);
  });

  it("PATCH /api/users/me/preferences with invalid enum returns 400", async () => {
    const res = await request(app)
      .patch("/api/users/me/preferences")
      .set("Authorization", `Bearer ${validToken()}`)
      .send({ themeMode: "INVALID" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });
});
