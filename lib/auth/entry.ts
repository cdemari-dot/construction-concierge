// Where a signed-out request for the two field apps should go.
// Field (/m) is the foreman's phone. Crew Punch (/kiosk) is the jobsite tablet.
// They do not share a sign-in screen.

/** Signed-out Field app visits open the foreman PIN / QR screen. */
export function foremanSignInPath(pathname: string): "/crew" | null {
  if (pathname === "/m" || pathname.startsWith("/m/")) return "/crew";
  return null;
}

/**
 * Signed-out Crew Punch keeps the office email login and remembers the tablet
 * path. Deeper paths are not a single kiosk screen, so they are not remembered.
 */
export function kioskLoginNext(pathname: string): string | null {
  return /^\/kiosk(\/[A-Za-z0-9-]*)?$/.test(pathname) ? pathname : null;
}

/** Signed-out Site visit app (/v and anything under it) opens the email login, then returns to /v. */
export function visitLoginNext(pathname: string): string | null {
  return pathname === "/v" || pathname.startsWith("/v/") ? "/v" : null;
}
