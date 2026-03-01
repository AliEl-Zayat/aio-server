import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";

const USER_A_ID = 1;
const USER_B_ID = 2;
const ORG_ID = 1;
const PROJECT_ID = 1;
const SECRET_KEY_ID = 1;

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

const secretKeyFindManyMock = vi.fn();
const secretKeyFindUniqueMock = vi.fn();
const secretKeyCreateMock = vi.fn();
const secretKeyUpdateMock = vi.fn();
const secretKeyDeleteMock = vi.fn();
const orgMemberFindFirstMock = vi.fn();
const orgMemberFindManyMock = vi.fn();
const projectFindUniqueMock = vi.fn();
const projectFindManyMock = vi.fn();

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    secretKey: {
      findMany: (...args: unknown[]) => secretKeyFindManyMock(...args),
      findUnique: (...args: unknown[]) => secretKeyFindUniqueMock(...args),
      create: (...args: unknown[]) => secretKeyCreateMock(...args),
      update: (...args: unknown[]) => secretKeyUpdateMock(...args),
      delete: (...args: unknown[]) => secretKeyDeleteMock(...args),
    },
    organizationMember: {
      findFirst: (...args: unknown[]) => orgMemberFindFirstMock(...args),
      findMany: (...args: unknown[]) => orgMemberFindManyMock(...args),
    },
    project: {
      findUnique: (...args: unknown[]) => projectFindUniqueMock(...args),
      findMany: (...args: unknown[]) => projectFindManyMock(...args),
    },
  },
}));

const encryptMock = vi.fn();
const decryptMock = vi.fn();
vi.mock("../../src/lib/secret-keys-encryption.js", () => ({
  encrypt: (plain: string) => encryptMock(plain),
  decrypt: (cipher: string) => decryptMock(cipher),
}));

function baseSecretKey(overrides: Record<string, unknown> = {}) {
  return {
    id: SECRET_KEY_ID,
    name: "My API Key",
    kind: "API_KEY" as const,
    encryptedValue: "encrypted-placeholder",
    hint: "***x",
    userId: USER_A_ID,
    organizationId: null,
    projectId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    organization: null,
    project: null,
    ...overrides,
  };
}

/** Shape returned by API (select excludes encryptedValue for list/create/update) */
function apiShape(row: ReturnType<typeof baseSecretKey>) {
  const { encryptedValue: _omit, ...rest } = row;
  return rest;
}

describe("secret-keys integration", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
    encryptMock.mockImplementation((plain: string) => `enc:${Buffer.from(plain).toString("base64url")}`);
    decryptMock.mockImplementation((cipher: string) => {
      if (cipher.startsWith("enc:"))
        return Buffer.from(cipher.slice(4), "base64url").toString("utf8");
      throw new Error("Invalid");
    });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    encryptMock.mockImplementation((plain: string) => `enc:${Buffer.from(plain).toString("base64url")}`);
    decryptMock.mockImplementation((cipher: string) => {
      if (cipher.startsWith("enc:"))
        return Buffer.from(cipher.slice(4), "base64url").toString("utf8");
      throw new Error("Invalid");
    });
  });

  it("GET /api/secret-keys without auth returns 401", async () => {
    const res = await request(app).get("/api/secret-keys");
    expect(res.status).toBe(401);
  });

  it("list empty (200 [])", async () => {
    orgMemberFindManyMock.mockResolvedValue([]);
    projectFindManyMock.mockResolvedValue([]);
    secretKeyFindManyMock.mockResolvedValue([]);

    const res = await request(app)
      .get("/api/secret-keys")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("create personal API_KEY (201)", async () => {
    const row = baseSecretKey({
      kind: "API_KEY",
      name: "GitHub PAT",
      hint: "***t",
    });
    secretKeyCreateMock.mockResolvedValue(apiShape(row));

    const res = await request(app)
      .post("/api/secret-keys")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "GitHub PAT",
        kind: "API_KEY",
        value: "ghp_secret",
        hint: "***t",
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: SECRET_KEY_ID,
      name: "GitHub PAT",
      kind: "API_KEY",
      hint: "***t",
      organizationId: null,
      projectId: null,
    });
    expect(res.body).not.toHaveProperty("encryptedValue");
    expect(res.body).not.toHaveProperty("value");
    expect(encryptMock).toHaveBeenCalledWith("ghp_secret");
  });

  it("create ENCRYPTION_KEY (201)", async () => {
    const row = baseSecretKey({ kind: "ENCRYPTION_KEY", name: "Signing key" });
    secretKeyCreateMock.mockResolvedValue(apiShape(row));

    const res = await request(app)
      .post("/api/secret-keys")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "Signing key",
        kind: "ENCRYPTION_KEY",
        value: "key-material",
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ kind: "ENCRYPTION_KEY", name: "Signing key" });
  });

  it("create with invalid body returns 400", async () => {
    const res = await request(app)
      .post("/api/secret-keys")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "X", kind: "API_KEY" });
    expect(res.status).toBe(400);
    expect(secretKeyCreateMock).not.toHaveBeenCalled();
  });

  it("GET /api/secret-keys/:id returns metadata only (200)", async () => {
    const row = baseSecretKey();
    secretKeyFindUniqueMock.mockResolvedValue(row);

    const res = await request(app)
      .get(`/api/secret-keys/${SECRET_KEY_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: SECRET_KEY_ID, name: "My API Key", kind: "API_KEY", hint: "***x" });
    expect(res.body).not.toHaveProperty("encryptedValue");
    expect(res.body).not.toHaveProperty("value");
  });

  it("GET /api/secret-keys/:id/reveal returns value (200)", async () => {
    const row = baseSecretKey();
    secretKeyFindUniqueMock.mockResolvedValue(row);
    decryptMock.mockReturnValue("decrypted-secret");

    const res = await request(app)
      .get(`/api/secret-keys/${SECRET_KEY_ID}/reveal`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ value: "decrypted-secret" });
    expect(decryptMock).toHaveBeenCalledWith("encrypted-placeholder");
  });

  it("GET /api/secret-keys/:id returns 404 when not found", async () => {
    secretKeyFindUniqueMock.mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/secret-keys/${SECRET_KEY_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(404);
  });

  it("GET /api/secret-keys/:id/reveal returns 404 when not found", async () => {
    secretKeyFindUniqueMock.mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/secret-keys/${SECRET_KEY_ID}/reveal`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(404);
  });

  it("PATCH /api/secret-keys/:id updates name (200)", async () => {
    const row = baseSecretKey();
    const updated = baseSecretKey({ name: "New name" });
    secretKeyFindUniqueMock.mockResolvedValue(row);
    secretKeyUpdateMock.mockResolvedValue(apiShape(updated));

    const res = await request(app)
      .patch(`/api/secret-keys/${SECRET_KEY_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "New name" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "New name" });
    expect(encryptMock).not.toHaveBeenCalled();
  });

  it("PATCH /api/secret-keys/:id with value re-encrypts (200)", async () => {
    const row = baseSecretKey();
    const updated = baseSecretKey();
    secretKeyFindUniqueMock.mockResolvedValue(row);
    secretKeyUpdateMock.mockResolvedValue(apiShape(updated));

    const res = await request(app)
      .patch(`/api/secret-keys/${SECRET_KEY_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ value: "new-secret" });
    expect(res.status).toBe(200);
    expect(encryptMock).toHaveBeenCalledWith("new-secret");
  });

  it("DELETE /api/secret-keys/:id returns 204", async () => {
    const row = baseSecretKey();
    secretKeyFindUniqueMock.mockResolvedValue(row);
    secretKeyDeleteMock.mockResolvedValue(row);

    const res = await request(app)
      .delete(`/api/secret-keys/${SECRET_KEY_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(204);
    expect(secretKeyDeleteMock).toHaveBeenCalledWith({ where: { id: SECRET_KEY_ID } });
  });

  it("GET /api/secret-keys/:id returns 404 when user cannot access", async () => {
    const row = baseSecretKey();
    row.userId = USER_B_ID;
    secretKeyFindUniqueMock.mockResolvedValue(row);

    const res = await request(app)
      .get(`/api/secret-keys/${SECRET_KEY_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(404);
  });

  it("list ?kind=API_KEY filters by kind", async () => {
    orgMemberFindManyMock.mockResolvedValue([]);
    projectFindManyMock.mockResolvedValue([]);
    const row = baseSecretKey({ kind: "API_KEY" });
    secretKeyFindManyMock.mockResolvedValue([apiShape(row)]);

    const res = await request(app)
      .get("/api/secret-keys?kind=API_KEY")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(secretKeyFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ AND: expect.any(Array) }),
      })
    );
  });
});
