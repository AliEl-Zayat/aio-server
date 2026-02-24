import { Router } from "express";
import { authRouter } from "./auth.js";
import { usersRouter } from "./users.js";
import { settingsRouter } from "./settings.js";
import { organizationsRouter } from "./organizations.js";
import { projectsRouter } from "./projects.js";
import { companiesRouter } from "./companies.js";
import { knowledgeRouter } from "./knowledge.js";
import { emailTemplatesRouter } from "./email-templates.js";
import { commandSnippetsRouter } from "./command-snippets.js";

export const apiRouter = Router();

apiRouter.use("/auth", authRouter);
apiRouter.use("/users", usersRouter);
apiRouter.use("/settings", settingsRouter);
apiRouter.use("/organizations", organizationsRouter);
apiRouter.use("/projects", projectsRouter);
apiRouter.use("/companies", companiesRouter);
apiRouter.use("/knowledge", knowledgeRouter);
apiRouter.use("/email-templates", emailTemplatesRouter);
apiRouter.use("/command-snippets", commandSnippetsRouter);
