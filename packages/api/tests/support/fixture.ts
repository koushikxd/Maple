import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../../convex/fixtures", import.meta.url).pathname;

export const readFixture = <T>(path: string): T =>
  JSON.parse(readFileSync(join(ROOT, path), "utf8")) as T;
