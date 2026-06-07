import { ConvexHttpClient } from "convex/browser";
import type { FunctionReference } from "convex/server";
import { ResultAsync } from "neverthrow";
import { refreshToken } from "./auth";
import { toError } from "./redact";
import type { ApiCall, CliError, Client, Store } from "./types";

export const createClient = (
  store: Store,
  now: number,
  fetcher: typeof fetch
): ResultAsync<Client, CliError> =>
  refreshToken(fetcher, store, now).map((token) => {
    const convex = new ConvexHttpClient(store.convexUrl, {
      auth: token.token,
      fetch: fetcher,
      logger: false,
      skipConvexDeploymentUrlCheck: true,
    });
    return {
      call: (call: ApiCall) => {
        if (call.kind === "query") {
          return convex.query(
            call.ref as FunctionReference<"query">,
            call.args
          );
        }
        if (call.kind === "mutation") {
          return convex.mutation(
            call.ref as FunctionReference<"mutation">,
            call.args
          );
        }
        return convex.action(
          call.ref as FunctionReference<"action">,
          call.args
        );
      },
      upload: async (url, file, contentType) => {
        const response = await fetcher(url, {
          body: file,
          headers: { "Content-Type": contentType },
          method: "POST",
        });
        if (!response.ok) {
          throw new Error(`Storage upload failed (${response.status}).`);
        }
        return response.json();
      },
    };
  });

export const callApi = (
  client: Client,
  call: ApiCall
): ResultAsync<unknown, CliError> =>
  ResultAsync.fromPromise(client.call(call), (error) =>
    toError("server", error)
  );
