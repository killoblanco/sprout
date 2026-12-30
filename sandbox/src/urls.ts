import { Hono } from "hono";
import { EditarClientePage, NuevoClientePage } from "./views/clientes";
import { EditarFacturaPage, FacturasPage, NuevaFacturaPage } from "./views/facturas";
import { LandingPage } from "./views/landing";

const urls = new Hono();

urls.get("/", LandingPage.handler);
urls.all("/clientes/nuevo", NuevoClientePage.handler);
urls.all("/clientes/:id", EditarClientePage.handler);
urls.get("/facturas", FacturasPage.handler);
urls.all("/facturas/nueva", NuevaFacturaPage.handler);
urls.all("/facturas/:id", EditarFacturaPage.handler);

export { urls };
