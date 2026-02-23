import { describe, it, expect } from "vitest";
import {
  slugSchema,
  createOrganizationSchema,
  updateOrganizationSchema,
  organizationRoleSchema,
  addMemberSchema,
  updateMemberRoleSchema,
} from "../../src/routes/organization-schema.js";

describe("organization-schema", () => {
  describe("slugSchema", () => {
    it("accepts valid lowercase hyphenated slug", () => {
      expect(slugSchema.safeParse("acme-corp").success).toBe(true);
      expect(slugSchema.safeParse("my-org-1").success).toBe(true);
      expect(slugSchema.safeParse("a").success).toBe(true);
    });

    it("rejects empty string", () => {
      expect(slugSchema.safeParse("").success).toBe(false);
    });

    it("rejects slug over 100 chars", () => {
      expect(slugSchema.safeParse("a".repeat(101)).success).toBe(false);
    });

    it("rejects uppercase", () => {
      expect(slugSchema.safeParse("Acme-Corp").success).toBe(false);
    });

    it("rejects leading/trailing hyphen", () => {
      expect(slugSchema.safeParse("-acme").success).toBe(false);
      expect(slugSchema.safeParse("acme-").success).toBe(false);
    });

    it("rejects invalid characters", () => {
      expect(slugSchema.safeParse("acme_corp").success).toBe(false);
      expect(slugSchema.safeParse("acme corp").success).toBe(false);
    });
  });

  describe("createOrganizationSchema", () => {
    it("accepts valid create payload", () => {
      const valid = { name: "Acme Corp", slug: "acme-corp" };
      const result = createOrganizationSchema.safeParse(valid);
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toEqual(valid);
    });

    it("rejects missing name", () => {
      expect(createOrganizationSchema.safeParse({ slug: "acme" }).success).toBe(
        false
      );
    });

    it("rejects missing slug", () => {
      expect(
        createOrganizationSchema.safeParse({ name: "Acme" }).success
      ).toBe(false);
    });

    it("rejects invalid slug on create", () => {
      expect(
        createOrganizationSchema.safeParse({
          name: "Acme",
          slug: "Invalid Slug",
        }).success
      ).toBe(false);
    });

    it("rejects unknown keys (strict)", () => {
      expect(
        createOrganizationSchema.safeParse({
          name: "Acme",
          slug: "acme",
          extra: "x",
        }).success
      ).toBe(false);
    });
  });

  describe("updateOrganizationSchema", () => {
    it("accepts valid partial update (name only)", () => {
      const result = updateOrganizationSchema.safeParse({ name: "New Name" });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toEqual({ name: "New Name" });
    });

    it("accepts valid partial update (slug only)", () => {
      const result = updateOrganizationSchema.safeParse({ slug: "new-slug" });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toEqual({ slug: "new-slug" });
    });

    it("accepts empty object (all optional)", () => {
      const result = updateOrganizationSchema.safeParse({});
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toEqual({});
    });

    it("rejects invalid slug on update", () => {
      expect(
        updateOrganizationSchema.safeParse({ slug: "Bad Slug" }).success
      ).toBe(false);
    });
  });

  describe("organizationRoleSchema", () => {
    it("accepts MEMBER", () => {
      const result = organizationRoleSchema.safeParse("MEMBER");
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toBe("MEMBER");
    });

    it("accepts ADMIN", () => {
      const result = organizationRoleSchema.safeParse("ADMIN");
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toBe("ADMIN");
    });

    it("rejects invalid role", () => {
      expect(organizationRoleSchema.safeParse("OWNER").success).toBe(false);
      expect(organizationRoleSchema.safeParse("member").success).toBe(false);
      expect(organizationRoleSchema.safeParse("").success).toBe(false);
    });
  });

  describe("addMemberSchema", () => {
    it("requires userId or email (rejects when both missing)", () => {
      const result = addMemberSchema.safeParse({ role: "MEMBER" });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.some((i) => i.message === "userId or email required")).toBe(true);
      }
    });

    it("accepts userId only (role defaults to MEMBER)", () => {
      const result = addMemberSchema.safeParse({ userId: 1 });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.userId).toBe(1);
        expect(result.data.role).toBe("MEMBER");
      }
    });

    it("accepts email only", () => {
      const result = addMemberSchema.safeParse({
        email: "user@example.com",
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.email).toBe("user@example.com");
        expect(result.data.role).toBe("MEMBER");
      }
    });

    it("accepts userId with explicit role ADMIN", () => {
      const result = addMemberSchema.safeParse({
        userId: 2,
        role: "ADMIN",
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.userId).toBe(2);
        expect(result.data.role).toBe("ADMIN");
      }
    });

    it("rejects invalid role", () => {
      expect(
        addMemberSchema.safeParse({ userId: 1, role: "OWNER" }).success
      ).toBe(false);
    });
  });

  describe("updateMemberRoleSchema", () => {
    it("accepts MEMBER", () => {
      const result = updateMemberRoleSchema.safeParse({ role: "MEMBER" });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toEqual({ role: "MEMBER" });
    });

    it("accepts ADMIN", () => {
      const result = updateMemberRoleSchema.safeParse({ role: "ADMIN" });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toEqual({ role: "ADMIN" });
    });

    it("rejects invalid role", () => {
      expect(
        updateMemberRoleSchema.safeParse({ role: "INVALID" }).success
      ).toBe(false);
    });

    it("rejects missing role", () => {
      expect(updateMemberRoleSchema.safeParse({}).success).toBe(false);
    });
  });
});
