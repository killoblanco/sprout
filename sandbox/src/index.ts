import { Sprout } from "@kevolution/sprout";
import { urls } from "./urls";

const sprout = new Sprout().init({
  urls,
  timeZone: "America/Bogota",
});

export default sprout;
