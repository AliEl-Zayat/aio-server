import { Router } from "express";
import { musicTracksRouter } from "./music-tracks.js";
import { musicAlbumsRouter } from "./music-albums.js";

export const musicRouter = Router();

musicRouter.use("/tracks", musicTracksRouter);
musicRouter.use("/albums", musicAlbumsRouter);
