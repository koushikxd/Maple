import { createEvlog } from "evlog/next";

export const { withEvlog, useLogger, createError } = createEvlog({
  env: { service: "web" },
});

export { parseError } from "evlog";
