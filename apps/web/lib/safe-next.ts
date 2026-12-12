/**
 * Where to send someone after sign-in. Only same-site paths are allowed, so a crafted
 * `?next=//evil.example` or `/\evil.example` can't bounce users to another website.
 */
export function safeNext(next: string | null | undefined, origin = "http://localhost"): string {
  if (!next?.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  try {
    const url = new URL(next, origin);
    if (url.origin !== new URL(origin).origin) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}
