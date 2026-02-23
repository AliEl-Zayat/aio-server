import { describe, it, expect } from "vitest";
import {
  createProjectSchema,
  updateProjectSchema,
} from "../../src/routes/project-schema.js";

describe("project-schema", () => {
  describe("createProjectSchema", () => {
    it("accepts valid create payload with organizationId", () => {
      const valid = {
        name: "My Project",
        slug: "my-project",
        organizationId: 1,
      };
      const result = createProjectSchema.safeParse(valid);
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toEqual(valid);
    });

    it("accepts valid create payload without organizationId", () => {
      const valid = { name: "Standalone Project", slug: "standalone-project" };
      const result = createProjectSchema.safeParse(valid);
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toEqual(valid);
    });

    it("rejects invalid slug on create", () => {
      expect(
        createProjectSchema.safeParse({
          name: "Project",
          slug: "Invalid Slug",
        }).success
      ).toBe(false);
      expect(
        createProjectSchema.safeParse({
          name: "Project",
          slug: "UPPERCASE",
        }).success
      ).toBe(false);
    });

    it("rejects invalid name on create", () => {
      expect(
        createProjectSchema.safeParse({
          name: "",
          slug: "valid-slug",
        }).success
      ).toBe(false);
      expect(
        createProjectSchema.safeParse({
          name: "x".repeat(201),
          slug: "valid-slug",
        }).success
      ).toBe(false);
      expect(
        createProjectSchema.safeParse({ slug: "valid-slug" }).success
      ).toBe(false);
    });

    it("rejects unknown keys (strict)", () => {
      expect(
        createProjectSchema.safeParse({
          name: "Project",
          slug: "project",
          extra: "x",
        }).success
      ).toBe(false);
    });
  });

  describe("updateProjectSchema", () => {
    it("accepts valid partial update (name only)", () => {
      const result = updateProjectSchema.safeParse({ name: "New Name" });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toEqual({ name: "New Name" });
    });

    it("accepts valid partial update (slug only)", () => {
      const result = updateProjectSchema.safeParse({ slug: "new-slug" });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toEqual({ slug: "new-slug" });
    });

    it("accepts empty object (all optional)", () => {
      const result = updateProjectSchema.safeParse({});
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toEqual({});
    });

    it("rejects invalid slug on update", () => {
      expect(
        updateProjectSchema.safeParse({ slug: "Bad Slug" }).success
      ).toBe(false);
    });

    it("rejects invalid name on update", () => {
      expect(
        updateProjectSchema.safeParse({ name: "" }).success
      ).toBe(false);
      expect(
        updateProjectSchema.safeParse({ name: "x".repeat(201) }).success
      ).toBe(false);
    });
  });
});
