import { internalQuery } from "./_generated/server";
import { getSecret } from "./model/secrets.model";

export const get = internalQuery({
  args: {},
  handler: async (ctx) => await getSecret(ctx),
});
