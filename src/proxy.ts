import { NextResponse, type NextRequest } from "next/server";

/**
 * Sends visitors without a session cookie to the sign-in page early.
 * This is only a shortcut: every page, action and route checks the session in the database itself.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has("zbm_session")) return NextResponse.next();
  const url = request.nextUrl.clone();
  const target = `${url.pathname}${url.search}`;
  url.pathname = "/login";
  url.search = target === "/" ? "" : `?next=${encodeURIComponent(target)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api|_next|login|start|forgot-password|reset-password|favicon.ico|apple-icon.png|icon-512.png|zenith-mark.png).*)"],
};
