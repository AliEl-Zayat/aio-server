import { Router } from "express";
import { knowledgePeopleRouter } from "./knowledge-people.js";
import { knowledgeTasksRouter } from "./knowledge-tasks.js";

export const knowledgeRouter = Router();

knowledgeRouter.use("/tasks", knowledgeTasksRouter);
knowledgeRouter.use("/people", knowledgePeopleRouter);
