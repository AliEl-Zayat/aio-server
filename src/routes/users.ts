import { Router, Request, Response } from "express";
import { authMiddleware } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import {
  patchPreferencesSchema,
  DEFAULT_PREFERENCES,
  type PatchPreferencesBody,
} from "./preferences-schema.js";

export const usersRouter = Router();

function toPreferencesJson(prefs: {
  themePreset: string | null;
  fontFamily: string | null;
  themeMode: string | null;
  pageLayout: string | null;
  navbarBehavior: string | null;
  sidebarStyle: string | null;
  sidebarCollapseMode: string | null;
  convertToLocaleCurrency: boolean | null;
}) {
  return {
    themePreset: prefs.themePreset ?? DEFAULT_PREFERENCES.themePreset,
    fontFamily: prefs.fontFamily ?? DEFAULT_PREFERENCES.fontFamily,
    themeMode: prefs.themeMode ?? DEFAULT_PREFERENCES.themeMode,
    pageLayout: prefs.pageLayout ?? DEFAULT_PREFERENCES.pageLayout,
    navbarBehavior: prefs.navbarBehavior ?? DEFAULT_PREFERENCES.navbarBehavior,
    sidebarStyle: prefs.sidebarStyle ?? DEFAULT_PREFERENCES.sidebarStyle,
    sidebarCollapseMode:
      prefs.sidebarCollapseMode ?? DEFAULT_PREFERENCES.sidebarCollapseMode,
    convertToLocaleCurrency:
      prefs.convertToLocaleCurrency ?? DEFAULT_PREFERENCES.convertToLocaleCurrency,
  };
}

usersRouter.get("/me", authMiddleware, async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const user = await prisma.user.findUnique({
    where: { id: req.user.userId },
    select: { id: true, email: true, name: true, role: true },
  });
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.status(200).json(user);
});

usersRouter.get(
  "/me/preferences",
  authMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const prefs = await prisma.userPreferences.findUnique({
      where: { userId: req.user.userId },
    });
    if (!prefs) {
      res.status(200).json(DEFAULT_PREFERENCES);
      return;
    }
    res.status(200).json(toPreferencesJson(prefs));
  }
);

usersRouter.patch(
  "/me/preferences",
  authMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const parsed = patchPreferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
      return;
    }
    const body = parsed.data as PatchPreferencesBody;
    const defaults = { ...DEFAULT_PREFERENCES };
    const prefs = await prisma.userPreferences.upsert({
      where: { userId: req.user.userId },
      create: {
        userId: req.user.userId,
        themePreset: body.themePreset ?? defaults.themePreset,
        fontFamily: body.fontFamily ?? defaults.fontFamily,
        themeMode: body.themeMode ?? defaults.themeMode,
        pageLayout: body.pageLayout ?? defaults.pageLayout,
        navbarBehavior: body.navbarBehavior ?? defaults.navbarBehavior,
        sidebarStyle: body.sidebarStyle ?? defaults.sidebarStyle,
        sidebarCollapseMode: body.sidebarCollapseMode ?? defaults.sidebarCollapseMode,
        convertToLocaleCurrency: body.convertToLocaleCurrency ?? defaults.convertToLocaleCurrency,
      },
      update: {
        ...(body.themePreset !== undefined && { themePreset: body.themePreset }),
        ...(body.fontFamily !== undefined && { fontFamily: body.fontFamily }),
        ...(body.themeMode !== undefined && { themeMode: body.themeMode }),
        ...(body.pageLayout !== undefined && { pageLayout: body.pageLayout }),
        ...(body.navbarBehavior !== undefined && { navbarBehavior: body.navbarBehavior }),
        ...(body.sidebarStyle !== undefined && { sidebarStyle: body.sidebarStyle }),
        ...(body.sidebarCollapseMode !== undefined && {
          sidebarCollapseMode: body.sidebarCollapseMode,
        }),
        ...(body.convertToLocaleCurrency !== undefined && {
          convertToLocaleCurrency: body.convertToLocaleCurrency,
        }),
      },
    });
    res.status(200).json(toPreferencesJson(prefs));
  }
);
