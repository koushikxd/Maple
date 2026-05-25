import { initLogger } from "evlog";

initLogger({
  env: { service: "api" },
});

export { createError, parseError, useLogger } from "evlog";
