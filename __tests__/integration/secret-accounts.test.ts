import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";

const USER_A_ID = 1;
const USER_B_ID = 2;
const ORG_ID = 1;
const PROJECT_ID = 1;
const ACCOUNT_ID = 1;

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

const secretAccountFindManyMock = vi.fn();
const secretAccountFindUniqueMock = vi.fn();
const secretAccountCreateMock = vi.fn();
const secretAccountUpdateMock = vi.fn();
const secretAccountDeleteMock = vi.fn();
const orgMemberFindFirstMock = vi.fn();
const orgMemberFindManyMock = vi.fn();
const projectFindUniqueMock = vi.fn();
const projectFindManyMock = vi.fn();

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    secretAccount: {
      findMany: (...args: unknown[]) => secretAccountFindManyMock(...args),
      findUnique: (...args: unknown[]) => secretAccountFindUniqueMock(...args),
      create: (...args: unknown[]) => secretAccountCreateMock(...args),
      update: (...args: unknown[]) => secretAccountUpdateMock(...args),
      delete: (...args: unknown[]) => secretAccountDeleteMock(...args),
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

function baseAccount(overrides: Record<string, unknown> = {}) {
  return {
    id: ACCOUNT_ID,
    name: "GitHub work",
    service: "GitHub",
    loginUrl: "https://github.com/login",
    username: "user@example.com",
    encryptedPassword: "enc-placeholder",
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

function apiShape(row: ReturnType<typeof baseAccount>) {
  const { encryptedPassword: _omit, ...rest } = row;
  return rest;
}

describe("secret-accounts integration", () => {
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

  it("GET /api/secret-accounts without auth returns 401", async () => {
    const res = await request(app).get("/api/secret-accounts");
    expect(res.status).toBe(401);
  });

  it("list empty (200 [])", async () => {
    orgMemberFindManyMock.mockResolvedValue([]);
    projectFindManyMock.mockResolvedValue([]);
    secretAccountFindManyMock.mockResolvedValue([]);

    const res = await request(app)
      .get("/api/secret-accounts")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("create account (201)", async () => {
    const row = baseAccount();
    secretAccountCreateMock.mockResolvedValue(apiShape(row));

    const res = await request(app)
      .post("/api/secret-accounts")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "GitHub work",
        service: "GitHub",
        loginUrl: "https://github.com/login",
        username: "user@example.com",
        password: "secret123",
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: ACCOUNT_ID,
      name: "GitHub work",
      service: "GitHub",
      loginUrl: "https://github.com/login",
      username: "user@example.com",
      organizationId: null,
      projectId: null,
    });
    expect(res.body).not.toHaveProperty("encryptedPassword");
    expect(res.body).not.toHaveProperty("password");
    expect(encryptMock).toHaveBeenCalledWith("secret123");
  });

  it("create with invalid body returns 400", async () => {
    const res = await request(app)
      .post("/api/secret-accounts")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "X", username: "u" });
    expect(res.status).toBe(400);
    expect(secretAccountCreateMock).not.toHaveBeenCalled();
  });

  it("GET /api/secret-accounts/:id returns metadata only (200)", async () => {
    const row = baseAccount();
    secretAccountFindUniqueMock.mockResolvedValue(row);

    const res = await request(app)
      .get(`/api/secret-accounts/${ACCOUNT_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: ACCOUNT_ID,
      name: "GitHub work",
      username: "user@example.com",
    });
    expect(res.body).not.toHaveProperty("encryptedPassword");
    expect(res.body).not.toHaveProperty("password");
  });

  it("GET /api/secret-accounts/:id/reveal returns password (200)", async () => {
    const row = baseAccount();
    secretAccountFindUniqueMock.mockResolvedValue(row);
    decryptMock.mockReturnValue("decrypted-password");

    const res = await request(app)
      .get(`/api/secret-accounts/${ACCOUNT_ID}/reveal`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ password: "decrypted-password" });
    expect(decryptMock).toHaveBeenCalledWith("enc-placeholder");
  });

  it("GET /api/secret-accounts/:id returns 404 when not found", async () => {
    secretAccountFindUniqueMock.mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/secret-accounts/${ACCOUNT_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(404);
  });

  it("PATCH /api/secret-accounts/:id updates name (200)", async () => {
    const row = baseAccount();
    const updated = baseAccount({ name: "New name" });
    secretAccountFindUniqueMock.mockResolvedValue(row);
    secretAccountUpdateMock.mockResolvedValue(apiShape(updated));

    const res = await request(app)
      .patch(`/api/secret-accounts/${ACCOUNT_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "New name" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "New name" });
    expect(encryptMock).not.toHaveBeenCalled();
  });

  it("PATCH with password re-encrypts (200)", async () => {
    const row = baseAccount();
    const updated = baseAccount();
    secretAccountFindUniqueMock.mockResolvedValue(row);
    secretAccountUpdateMock.mockResolvedValue(apiShape(updated));

    const res = await request(app)
      .patch(`/api/secret-accounts/${ACCOUNT_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ password: "new-secret" });
    expect(res.status).toBe(200);
    expect(encryptMock).toHaveBeenCalledWith("new-secret");
  });

  it("DELETE /api/secret-accounts/:id returns 204", async () => {
    const row = baseAccount();
    secretAccountFindUniqueMock.mockResolvedValue(row);
    secretAccountDeleteMock.mockResolvedValue(row);

    const res = await request(app)
      .delete(`/api/secret-accounts/${ACCOUNT_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(204);
    expect(secretAccountDeleteMock).toHaveBeenCalledWith({ where: { id: ACCOUNT_ID } });
  });

  it("GET /api/secret-accounts/:id returns 404 when user cannot access", async () => {
    const row = baseAccount();
    (row as { userId: number }).userId = USER_B_ID;
    secretAccountFindUniqueMock.mockResolvedValue(row);

    const res = await request(app)
      .get(`/api/secret-accounts/${ACCOUNT_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(404);
  });

  it("list ?service=GitHub filters by service", async () => {
    orgMemberFindManyMock.mockResolvedValue([]);
    projectFindManyMock.mockResolvedValue([]);
    const row = baseAccount({ service: "GitHub" });
    secretAccountFindManyMock.mockResolvedValue([apiShape(row)]);

    const res = await request(app)
      .get("/api/secret-accounts?service=GitHub")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(secretAccountFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ AND: expect.any(Array) }),
      })
    );
  });
});
