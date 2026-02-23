import { Router } from "express";
import { knowledgeTasksRouter } from "./knowledge-tasks.js";

export const knowledgeRouter = Router();

knowledgeRouter.use("/tasks", knowledgeTasksRouter);
