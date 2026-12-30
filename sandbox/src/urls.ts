import { Hono } from "hono";
import { LandingPage } from "./views/landing";

const urls = new Hono();

urls.get("/", LandingPage.handler);

export { urls };
