import { describe, it, expect } from "vitest";
import {
  patchPreferencesSchema,
  DEFAULT_PREFERENCES,
} from "../../src/routes/preferences-schema.js";

describe("preferences-schema", () => {
  describe("patchPreferencesSchema", () => {
    it("accepts valid partial payload", () => {
      const partial = { themeMode: "LIGHT" as const };
      const result = patchPreferencesSchema.safeParse(partial);
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toEqual(partial);
    });

    it("accepts empty object (all optional)", () => {
      const result = patchPreferencesSchema.safeParse({});
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toEqual({});
    });

    it("accepts full valid payload", () => {
      const full = {
        themePreset: "default",
        fontFamily: "Inter",
        themeMode: "SYSTEM" as const,
        pageLayout: "CENTERED" as const,
        navbarBehavior: "STICKY" as const,
        sidebarStyle: "INSET" as const,
        sidebarCollapseMode: "ICON" as const,
      };
      const result = patchPreferencesSchema.safeParse(full);
      expect(result.success).toBe(true);
      if (result.success) expect(result.data).toEqual(full);
    });

    it("rejects invalid enum value", () => {
      const result = patchPreferencesSchema.safeParse({
        themeMode: "INVALID",
      });
      expect(result.success).toBe(false);
    });

    it("rejects unknown keys (strict)", () => {
      const result = patchPreferencesSchema.safeParse({
        themeMode: "LIGHT",
        unknownKey: "x",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("DEFAULT_PREFERENCES", () => {
    it("matches expected defaults", () => {
      expect(DEFAULT_PREFERENCES).toEqual({
        themePreset: "default",
        fontFamily: "Inter",
        themeMode: "SYSTEM",
        pageLayout: "CENTERED",
        navbarBehavior: "STICKY",
        sidebarStyle: "INSET",
        sidebarCollapseMode: "ICON",
      });
    });
  });
});
