import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

const getLocalCallback = (req: NextRequest): URL => {
  const callback = req.nextUrl.searchParams.get("callbackUrl");
  if (callback?.startsWith("/") && !callback.startsWith("//")) {
    return new URL(callback, req.url);
  }
  return new URL("/", req.url);
};

export const proxy = (req: NextRequest) => {
  const session = getSessionCookie(req);
  const onAuth = req.nextUrl.pathname.startsWith("/auth");
  const onCliAuth = req.nextUrl.pathname.startsWith("/cli/auth");

  if (!(session || onAuth)) {
    const url = new URL("/auth", req.url);
    if (onCliAuth) {
      url.searchParams.set(
        "callbackUrl",
        `${req.nextUrl.pathname}${req.nextUrl.search}`
      );
    }
    return NextResponse.redirect(url);
  }
  if (session && onAuth) {
    return NextResponse.redirect(getLocalCallback(req));
  }
  return NextResponse.next();
};

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|app-logo.jpeg).*)"],
};
