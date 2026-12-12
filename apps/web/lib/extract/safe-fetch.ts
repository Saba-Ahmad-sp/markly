import "server-only";
import { lookup as dnsLookup } from "node:dns";
import ipaddr from "ipaddr.js";
import { Agent, fetch as undiciFetch } from "undici";

/**
 * Every server-side fetch of a user-supplied URL goes through here (AGENTS.md rule 4).
 *
 * Defences against SSRF:
 * - http/https only, default ports only
 * - DNS answers are checked at *connect time* (custom lookup), so DNS rebinding can't
 *   slip a private address in between the check and the request
 * - redirects are followed manually (max 3), each hop re-validated
 * - timeouts and response size caps
 */

export class SafeFetchError extends Error {
  constructor(
    message: string,
    readonly code:
      | "bad_url"
      | "blocked_address"
      | "too_many_redirects"
      | "too_large"
      | "bad_status"
      | "bad_type"
      | "timeout"
      | "network",
  ) {
    super(message);
    this.name = "SafeFetchError";
  }
}

/** True for loopback, private, link-local, CGNAT, multicast, reserved and metadata ranges. */
export function isBlockedAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return true;
  const parsed = ipaddr.process(address); // unwraps IPv4-mapped IPv6
  return parsed.range() !== "unicast";
}

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | { address: string; family: number }[],
  family?: number,
) => void;

type Resolver = (
  hostname: string,
  options: { all: true; family?: number },
  cb: (err: NodeJS.ErrnoException | null, addresses: { address: string; family: number }[]) => void,
) => void;

/** Builds a DNS lookup that refuses to connect if any answer is a non-public address. */
export function createGuardedLookup(resolve: Resolver = dnsLookup as unknown as Resolver) {
  return function guardedLookup(
    hostname: string,
    options: { all?: boolean; family?: number },
    callback: LookupCallback,
  ): void {
    resolve(hostname, { all: true, family: options.family }, (err, list) => {
      if (err) return callback(err, []);
      if (list.length === 0 || list.some((a) => isBlockedAddress(a.address))) {
        const e = new Error(`Blocked address for ${hostname}`) as NodeJS.ErrnoException;
        e.code = "EBLOCKED";
        return callback(e, []);
      }
      if (options.all) return callback(null, list);
      const first = list[0] as { address: string; family: number };
      callback(null, first.address, first.family);
    });
  };
}

const guardedLookup = createGuardedLookup();

const agent = new Agent({
  connect: { lookup: guardedLookup as never, timeout: 5_000 },
  headersTimeout: 8_000,
  bodyTimeout: 8_000,
});

export function assertFetchableUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SafeFetchError("Not a valid URL", "bad_url");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new SafeFetchError("Only http and https links can be fetched", "bad_url");
  if (url.username || url.password) throw new SafeFetchError("Links with credentials are not fetched", "bad_url");
  if (url.port && url.port !== "80" && url.port !== "443")
    throw new SafeFetchError("Only default ports are fetched", "bad_url");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (ipaddr.isValid(host) && isBlockedAddress(host))
    throw new SafeFetchError("That address is not public", "blocked_address");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local"))
    throw new SafeFetchError("That address is not public", "blocked_address");
  return url;
}

export interface SafeFetchOptions {
  maxBytes?: number;
  timeoutMs?: number;
  accept?: string;
  userAgent?: string;
  /** Allowed content-type prefixes, e.g. ["image/"]. */
  allowTypes?: string[];
}

export interface SafeResponse {
  url: string;
  status: number;
  contentType: string;
  body: Buffer;
}

const DEFAULT_UA = "Mozilla/5.0 (compatible; MarklyBot/1.0; +https://markly.app/bot) facebookexternalhit/1.1";

export async function safeFetch(rawUrl: string, opts: SafeFetchOptions = {}): Promise<SafeResponse> {
  const maxBytes = opts.maxBytes ?? 2 * 1024 * 1024;
  const deadline = AbortSignal.timeout(opts.timeoutMs ?? 8_000);
  let current = assertFetchableUrl(rawUrl);

  for (let hop = 0; hop <= 3; hop++) {
    let res: Awaited<ReturnType<typeof undiciFetch>>;
    try {
      res = await undiciFetch(current, {
        dispatcher: agent,
        redirect: "manual",
        signal: deadline,
        headers: {
          "user-agent": opts.userAgent ?? DEFAULT_UA,
          accept: opts.accept ?? "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
          "accept-language": "en",
        },
      });
    } catch (err) {
      const cause = (err as { cause?: { code?: string } }).cause;
      if (cause?.code === "EBLOCKED") throw new SafeFetchError("That address is not public", "blocked_address");
      if ((err as Error).name === "TimeoutError" || (err as Error).name === "AbortError")
        throw new SafeFetchError("The site took too long to answer", "timeout");
      throw new SafeFetchError("Couldn't reach the site", "network");
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel();
      if (!location) throw new SafeFetchError("Redirect without a location", "bad_status");
      if (hop === 3) throw new SafeFetchError("Too many redirects", "too_many_redirects");
      current = assertFetchableUrl(new URL(location, current).toString());
      continue;
    }
    if (res.status < 200 || res.status >= 300) {
      await res.body?.cancel();
      throw new SafeFetchError(`The site answered ${res.status}`, "bad_status");
    }

    const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
    if (opts.allowTypes && !opts.allowTypes.some((t) => contentType.startsWith(t))) {
      await res.body?.cancel();
      throw new SafeFetchError(`Unexpected content type ${contentType}`, "bad_type");
    }
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > maxBytes) {
      await res.body?.cancel();
      throw new SafeFetchError("Response is too large", "too_large");
    }

    const chunks: Buffer[] = [];
    let size = 0;
    if (res.body) {
      for await (const chunk of res.body) {
        size += chunk.byteLength;
        if (size > maxBytes) {
          throw new SafeFetchError("Response is too large", "too_large");
        }
        chunks.push(Buffer.from(chunk));
      }
    }
    return { url: current.toString(), status: res.status, contentType, body: Buffer.concat(chunks) };
  }
  throw new SafeFetchError("Too many redirects", "too_many_redirects");
}

export async function safeFetchJson<T>(url: string, opts: SafeFetchOptions = {}): Promise<T> {
  const res = await safeFetch(url, { accept: "application/json", ...opts });
  return JSON.parse(res.body.toString("utf8")) as T;
}
