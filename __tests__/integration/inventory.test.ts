import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signToken } from "../../src/lib/jwt.js";
import { config } from "../../src/config.js";

const USER_A_ID = 1;
const USER_B_ID = 2;
const PRODUCT_ID = 10;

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

const productFindManyMock = vi.fn();
const productFindUniqueMock = vi.fn();
const productFindFirstMock = vi.fn();
const productCreateMock = vi.fn();
const productUpdateMock = vi.fn();
const productDeleteMock = vi.fn();
const stockLevelCreateMock = vi.fn();
const stockLevelUpdateMock = vi.fn();
const stockMovementFindManyMock = vi.fn();
const stockMovementCreateMock = vi.fn();

vi.mock("../../src/prisma.js", () => ({
  prisma: {
    product: {
      findMany: (...args: unknown[]) => productFindManyMock(...args),
      findUnique: (...args: unknown[]) => productFindUniqueMock(...args),
      findFirst: (...args: unknown[]) => productFindFirstMock(...args),
      create: (...args: unknown[]) => productCreateMock(...args),
      update: (...args: unknown[]) => productUpdateMock(...args),
      delete: (...args: unknown[]) => productDeleteMock(...args),
    },
    stockLevel: {
      create: (...args: unknown[]) => stockLevelCreateMock(...args),
      update: (...args: unknown[]) => stockLevelUpdateMock(...args),
    },
    stockMovement: {
      findMany: (...args: unknown[]) => stockMovementFindManyMock(...args),
      create: (...args: unknown[]) => stockMovementCreateMock(...args),
    },
  },
}));

const uploadFileMock = vi.fn();
vi.mock("../../src/lib/upload-service.js", () => ({
  uploadFile: (...args: unknown[]) => uploadFileMock(...args),
}));
vi.mock("../../src/lib/r2-config.js", () => ({
  getR2Config: () => ({
    accountId: "test",
    accessKeyId: "key",
    secretAccessKey: "secret",
    bucketName: "bucket",
    endpoint: "https://test.r2.cloudflarestorage.com",
  }),
}));
vi.mock("../../src/lib/r2-client.js", () => ({
  uploadBuffer: vi.fn(),
  deleteObject: vi.fn().mockResolvedValue(undefined),
}));

describe("inventory integration", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    app = createApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/inventory/products without auth returns 401", async () => {
    const res = await request(app).get("/api/inventory/products");
    expect(res.status).toBe(401);
  });

  it("GET /api/inventory/products returns empty list", async () => {
    productFindManyMock.mockResolvedValue([]);
    const res = await request(app)
      .get("/api/inventory/products")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("POST /api/inventory/products returns 201 and creates product with quantity 0", async () => {
    const product = {
      id: PRODUCT_ID,
      userId: USER_A_ID,
      name: "Widget",
      sku: "WID-1",
      description: null,
      unit: "pcs",
      currency: "USD",
      lowStockThreshold: 5,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    productCreateMock.mockResolvedValue(product);
    stockLevelCreateMock.mockResolvedValue({});
    productFindUniqueMock.mockResolvedValue({
      ...product,
      stockLevel: { quantity: 0 },
    });

    const res = await request(app)
      .post("/api/inventory/products")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "Widget",
        sku: "WID-1",
        unit: "pcs",
        currency: "USD",
        lowStockThreshold: 5,
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: PRODUCT_ID,
      name: "Widget",
      sku: "WID-1",
      unit: "pcs",
      quantity: 0,
    });
    expect(productCreateMock).toHaveBeenCalled();
    expect(stockLevelCreateMock).toHaveBeenCalledWith({
      data: { productId: PRODUCT_ID, quantity: 0 },
    });
  });

  it("POST /api/inventory/products with densityGPerCm3 returns 201 with density in response", async () => {
    const product = {
      id: PRODUCT_ID,
      userId: USER_A_ID,
      name: "PLA Pro",
      sku: "PLA-1",
      description: null,
      unit: "kg",
      unitPrice: 25,
      densityGPerCm3: 1.24,
      currency: "USD",
      lowStockThreshold: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    productCreateMock.mockResolvedValue(product);
    stockLevelCreateMock.mockResolvedValue({});
    productFindUniqueMock.mockResolvedValue({
      ...product,
      stockLevel: { quantity: 0 },
    });

    const res = await request(app)
      .post("/api/inventory/products")
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        name: "PLA Pro",
        sku: "PLA-1",
        unit: "kg",
        unitPrice: 25,
        densityGPerCm3: 1.24,
        currency: "USD",
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: PRODUCT_ID,
      name: "PLA Pro",
      densityGPerCm3: 1.24,
      quantity: 0,
    });
  });

  it("PATCH /api/inventory/products/:id with densityGPerCm3 returns 200 with density in response", async () => {
    const existing = {
      id: PRODUCT_ID,
      userId: USER_A_ID,
      name: "PLA Pro",
      sku: "PLA-1",
      description: null,
      unit: "kg",
      unitPrice: 25,
      densityGPerCm3: null,
      currency: "USD",
      lowStockThreshold: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    productFindUniqueMock.mockResolvedValue(existing);
    const updated = {
      ...existing,
      densityGPerCm3: 1.24,
    };
    productUpdateMock.mockResolvedValue({
      ...updated,
      stockLevel: { quantity: 0 },
    });

    const res = await request(app)
      .patch(`/api/inventory/products/${PRODUCT_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ densityGPerCm3: 1.24 });
    expect(res.status).toBe(200);
    expect(res.body.densityGPerCm3).toBe(1.24);
  });

  it("GET /api/inventory/products/:id returns 200 with product and stockLevel", async () => {
    const product = {
      id: PRODUCT_ID,
      userId: USER_A_ID,
      name: "Widget",
      sku: "WID-1",
      description: null,
      unit: "pcs",
      currency: "USD",
      lowStockThreshold: 5,
      createdAt: new Date(),
      updatedAt: new Date(),
      stockLevel: { quantity: 10 },
    };
    productFindUniqueMock.mockResolvedValue(product);

    const res = await request(app)
      .get(`/api/inventory/products/${PRODUCT_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: PRODUCT_ID,
      name: "Widget",
      quantity: 10,
    });
  });

  it("GET /api/inventory/products/:id for other user returns 404", async () => {
    productFindUniqueMock.mockResolvedValue({
      id: PRODUCT_ID,
      userId: USER_B_ID,
      name: "Other",
      sku: null,
      description: null,
      unit: "pcs",
      currency: null,
      lowStockThreshold: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      stockLevel: { quantity: 0 },
    });

    const res = await request(app)
      .get(`/api/inventory/products/${PRODUCT_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(404);
  });

  it("list with lowStock filter returns only low-stock products", async () => {
    const products = [
      {
        id: 1,
        userId: USER_A_ID,
        name: "Low",
        sku: null,
        description: null,
        unit: "pcs",
        currency: null,
        lowStockThreshold: 10,
        createdAt: new Date(),
        updatedAt: new Date(),
        stockLevel: { quantity: 3 },
      },
    ];
    productFindManyMock.mockResolvedValue(products);

    const res = await request(app)
      .get("/api/inventory/products?lowStock=true")
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].quantity).toBe(3);
    expect(res.body[0].lowStockThreshold).toBe(10);
  });

  it("POST /api/inventory/products/:id/movements PURCHASE increases stock", async () => {
    const product = {
      id: PRODUCT_ID,
      userId: USER_A_ID,
      name: "Widget",
      sku: null,
      description: null,
      unit: "pcs",
      currency: null,
      lowStockThreshold: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      stockLevel: { quantity: 5 },
    };
    productFindUniqueMock.mockResolvedValue(product);
    stockLevelUpdateMock.mockResolvedValue({});
    stockMovementCreateMock.mockResolvedValue({
      id: 1,
      productId: PRODUCT_ID,
      quantityDelta: 10,
      type: "PURCHASE",
      referenceType: null,
      referenceId: null,
      note: "Restock",
      createdAt: new Date(),
      userId: USER_A_ID,
    });

    const res = await request(app)
      .post(`/api/inventory/products/${PRODUCT_ID}/movements`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        quantityDelta: 10,
        type: "PURCHASE",
        note: "Restock",
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      productId: PRODUCT_ID,
      quantityDelta: 10,
      type: "PURCHASE",
    });
    expect(stockLevelUpdateMock).toHaveBeenCalledWith({
      where: { productId: PRODUCT_ID },
      data: { quantity: expect.anything() },
    });
  });

  it("POST movement that would make quantity negative returns 400", async () => {
    const product = {
      id: PRODUCT_ID,
      userId: USER_A_ID,
      name: "Widget",
      sku: null,
      description: null,
      unit: "pcs",
      currency: null,
      lowStockThreshold: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      stockLevel: { quantity: 2 },
    };
    productFindUniqueMock.mockResolvedValue(product);

    const res = await request(app)
      .post(`/api/inventory/products/${PRODUCT_ID}/movements`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({
        quantityDelta: -5,
        type: "SALE",
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/[Ii]nsufficient stock/);
    expect(stockMovementCreateMock).not.toHaveBeenCalled();
  });

  it("PATCH /api/inventory/products/:id updates product", async () => {
    const existing = {
      id: PRODUCT_ID,
      userId: USER_A_ID,
      name: "Widget",
      sku: "WID-1",
      description: null,
      unit: "pcs",
      currency: "USD",
      lowStockThreshold: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    productFindUniqueMock.mockResolvedValue(existing);
    const updated = {
      ...existing,
      name: "Super Widget",
      lowStockThreshold: 10,
    };
    productUpdateMock.mockResolvedValue({
      ...updated,
      stockLevel: { quantity: 0 },
    });

    const res = await request(app)
      .patch(`/api/inventory/products/${PRODUCT_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .send({ name: "Super Widget", lowStockThreshold: 10 });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Super Widget");
    expect(res.body.lowStockThreshold).toBe(10);
  });

  it("DELETE /api/inventory/products/:id returns 204", async () => {
    productFindUniqueMock.mockResolvedValue({
      id: PRODUCT_ID,
      userId: USER_A_ID,
      name: "Widget",
      sku: null,
      description: null,
      unit: "pcs",
      currency: null,
      lowStockThreshold: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    productDeleteMock.mockResolvedValue({});

    const res = await request(app)
      .delete(`/api/inventory/products/${PRODUCT_ID}`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(204);
    expect(productDeleteMock).toHaveBeenCalledWith({ where: { id: PRODUCT_ID } });
  });

  it("GET /api/inventory/products/:id/movements returns list", async () => {
    productFindUniqueMock.mockResolvedValue({
      id: PRODUCT_ID,
      userId: USER_A_ID,
      name: "Widget",
      sku: null,
      description: null,
      unit: "pcs",
      currency: null,
      lowStockThreshold: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    stockMovementFindManyMock.mockResolvedValue([
      {
        id: 1,
        productId: PRODUCT_ID,
        quantityDelta: 10,
        type: "PURCHASE",
        referenceType: null,
        referenceId: null,
        note: "Restock",
        createdAt: new Date(),
        userId: USER_A_ID,
      },
    ]);

    const res = await request(app)
      .get(`/api/inventory/products/${PRODUCT_ID}/movements`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].type).toBe("PURCHASE");
    expect(res.body[0].quantityDelta).toBe(10);
  });

  it("POST /api/inventory/products/:id/upload-image with file returns 200 and imageUrl", async () => {
    const product = {
      id: PRODUCT_ID,
      userId: USER_A_ID,
      name: "Widget",
      sku: null,
      description: null,
      imageUrl: null,
      unit: "pcs",
      unitPrice: null,
      currency: null,
      lowStockThreshold: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      stockLevel: { quantity: 0 },
    };
    productFindUniqueMock.mockResolvedValue(product);
    const updatedProduct = {
      ...product,
      imageUrl: "https://pub.r2.dev/inventory/10/photo.png",
    };
    productUpdateMock.mockResolvedValue(updatedProduct);
    uploadFileMock.mockResolvedValue({
      key: "inventory/10/photo.png",
      url: "https://pub.r2.dev/inventory/10/photo.png",
    });

    const buffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const res = await request(app)
      .post(`/api/inventory/products/${PRODUCT_ID}/upload-image`)
      .set("Authorization", `Bearer ${tokenA()}`)
      .attach("file", buffer, "photo.png");

    expect(res.status).toBe(200);
    expect(res.body.imageUrl).toBe("https://pub.r2.dev/inventory/10/photo.png");
    expect(uploadFileMock).toHaveBeenCalledTimes(1);
    expect(productUpdateMock).toHaveBeenCalledWith({
      where: { id: PRODUCT_ID },
      data: { imageUrl: "https://pub.r2.dev/inventory/10/photo.png" },
      include: { stockLevel: true },
    });
  });

  it("POST /api/inventory/products/:id/upload-image without file returns 400", async () => {
    productFindUniqueMock.mockResolvedValue({
      id: PRODUCT_ID,
      userId: USER_A_ID,
      name: "Widget",
      sku: null,
      description: null,
      imageUrl: null,
      unit: "pcs",
      unitPrice: null,
      currency: null,
      lowStockThreshold: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await request(app)
      .post(`/api/inventory/products/${PRODUCT_ID}/upload-image`)
      .set("Authorization", `Bearer ${tokenA()}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/no file|uploaded/i);
    expect(uploadFileMock).not.toHaveBeenCalled();
  });
});
