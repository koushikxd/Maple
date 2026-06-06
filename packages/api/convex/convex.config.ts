import workflow from "@convex-dev/workflow/convex.config";
import { defineApp } from "convex/server";
import auth from "./auth/convex.config";

const app = defineApp();

app.use(auth);
app.use(workflow);

export default app;
