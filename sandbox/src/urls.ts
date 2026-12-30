import { Hono } from "hono";
import { FacturasPage } from "./views/facturas";
import { LandingPage } from "./views/landing";

const urls = new Hono();

urls.get("/", LandingPage.handler);
urls.get("/facturas", FacturasPage.handler);

export { urls };
