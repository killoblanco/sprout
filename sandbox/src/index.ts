import { Sprout } from "@kevolution/sprout";
import { blog } from "@kevolution/sprout-blog";
import css from "./app.css?url";
import { urls } from "./urls";
import { pagina } from "./views/layout";

const sprout = new Sprout().init({
  urls,
  auth: {},
  plugins: [blog({ title: "Blog", description: "Notas sobre Sprout y Cloudflare Workers.", layout: pagina })],
  ui: { css },
  lang: "es",
  timeZone: "America/Bogota",
});

export default sprout;
