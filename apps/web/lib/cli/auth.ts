import { env } from "@/lib/env";

type AuthInput = {
  readonly callback: string | null;
  readonly state: string | null;
};

type AuthResult =
  | { readonly ok: true; readonly url: string }
  | { readonly ok: false; readonly message: string };

type TokenResult =
  | { readonly ok: true; readonly token: string }
  | { readonly ok: false; readonly message: string };

const getErrorUrl = (
  callback: string,
  state: string,
  message: string
): string => {
  const url = new URL(callback);
  url.searchParams.set("state", state);
  url.searchParams.set("error", message);
  return url.toString();
};

export const getCliAuthRedirect = ({
  callback,
  state,
}: AuthInput): AuthResult => {
  if (!(callback && state)) {
    return {
      ok: false,
      message: "The Maple CLI login callback is missing required parameters.",
    };
  }
  const target = new URL(callback);
  if (target.hostname !== "127.0.0.1" && target.hostname !== "localhost") {
    return {
      ok: false,
      message: "The Maple CLI login callback must target localhost.",
    };
  }
  return { ok: true, url: callback };
};

export const getCliCallbackUrl = (
  callback: string,
  state: string,
  token: string,
  webUrl: string
): string => {
  const url = new URL(callback);
  url.searchParams.set("state", state);
  url.searchParams.set("ott", token);
  url.searchParams.set("convexUrl", env.NEXT_PUBLIC_CONVEX_URL);
  url.searchParams.set("webUrl", webUrl);
  return url.toString();
};

export const getCliErrorUrl = getErrorUrl;

export const generateCliToken = async (
  origin: string,
  cookie: string | null
): Promise<TokenResult> => {
  const response = await fetch(`${origin}/api/auth/one-time-token/generate`, {
    cache: "no-store",
    headers: cookie ? { cookie } : {},
    method: "GET",
  });

  if (response.status === 404) {
    return {
      ok: false,
      message:
        "CLI browser login requires the Better Auth one-time-token route, but it is not enabled in the current API boundary.",
    };
  }

  if (response.status === 401) {
    return {
      ok: false,
      message: "Sign in to Maple in the browser before continuing CLI login.",
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      message: `Could not create a CLI login token (${response.status}).`,
    };
  }

  const body = (await response.json()) as unknown;
  if (
    body === null ||
    typeof body !== "object" ||
    typeof (body as { token?: unknown }).token !== "string"
  ) {
    return {
      ok: false,
      message: "CLI login token response was invalid.",
    };
  }

  return { ok: true, token: (body as { token: string }).token };
};
