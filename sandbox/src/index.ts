import { Sprout } from "@kevolution/sprout";
import css from "./app.css?url";
import { urls } from "./urls";

const sprout = new Sprout().init({
  urls,
  auth: {},
  ui: { css },
  lang: "es",
  timeZone: "America/Bogota",
});

export default sprout;
