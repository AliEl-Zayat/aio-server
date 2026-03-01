import { z } from "zod";

export const themeModeSchema = z.enum(["LIGHT", "DARK", "SYSTEM"]);
export const pageLayoutSchema = z.enum(["CENTERED", "FULL_WIDTH"]);
export const navbarBehaviorSchema = z.enum(["STICKY", "SCROLL"]);
export const sidebarStyleSchema = z.enum(["INSET", "SIDEBAR", "FLOATING"]);
export const sidebarCollapseModeSchema = z.enum(["ICON", "OFF_CANVAS"]);

export const patchPreferencesSchema = z
  .object({
    themePreset: z.string().max(100).optional(),
    fontFamily: z.string().max(100).optional(),
    themeMode: themeModeSchema.optional(),
    pageLayout: pageLayoutSchema.optional(),
    navbarBehavior: navbarBehaviorSchema.optional(),
    sidebarStyle: sidebarStyleSchema.optional(),
    sidebarCollapseMode: sidebarCollapseModeSchema.optional(),
    convertToLocaleCurrency: z.boolean().optional(),
  })
  .strict();

export type PatchPreferencesBody = z.infer<typeof patchPreferencesSchema>;

export const DEFAULT_PREFERENCES = {
  themePreset: "default",
  fontFamily: "Inter",
  themeMode: "SYSTEM" as const,
  pageLayout: "CENTERED" as const,
  navbarBehavior: "STICKY" as const,
  sidebarStyle: "INSET" as const,
  sidebarCollapseMode: "ICON" as const,
  convertToLocaleCurrency: false,
};
