import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

export const proxy = (req: NextRequest) => {
  const session = getSessionCookie(req);
  const onAuth = req.nextUrl.pathname.startsWith("/auth");

  if (!(session || onAuth)) {
    return NextResponse.redirect(new URL("/auth", req.url));
  }
  if (session && onAuth) {
    return NextResponse.redirect(new URL("/", req.url));
  }
  return NextResponse.next();
};

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|app-logo.jpeg).*)"],
};
