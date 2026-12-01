import { NextResponse, type NextRequest } from "next/server";

/**
 * Coarse auth gate for page navigations: send visitors without a session cookie
 * to /login. Real enforcement happens server-side in every API route and in the
 * services (requireProfile), which validate the session against the database.
 * API routes are excluded here so they can return a 401 JSON instead of a
 * redirect. Kept cookie-presence only because middleware runs on the edge and
 * cannot reach the SQLite database.
 */

const SESSION_COOKIE = "ro_session";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // The login page is always reachable.
  if (pathname === "/login" || pathname.startsWith("/login/")) {
    return NextResponse.next();
  }

  if (!request.cookies.get(SESSION_COOKIE)?.value) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  // Guard pages only: skip API routes, Next internals, and static assets.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
