import { Sprout } from "@kevolution/sprout";
import css from "./app.css?url";
import * as models from "./models";
import { urls } from "./urls";

const sprout = new Sprout().init({
  urls,
  models,
  auth: {},
  ui: { css },
  lang: "es",
  timeZone: "America/Bogota",
});

export default sprout;
