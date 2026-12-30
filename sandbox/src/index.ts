import { Sprout } from "@kevolution/sprout";
import * as models from "./models";
import { urls } from "./urls";

const sprout = new Sprout().init({
  urls,
  models,
  auth: {},
  lang: "es",
  timeZone: "America/Bogota",
});

export default sprout;
