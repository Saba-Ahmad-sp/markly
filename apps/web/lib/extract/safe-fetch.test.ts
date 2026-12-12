import { describe, expect, it } from "vitest";
import { assertFetchableUrl, createGuardedLookup, isBlockedAddress, SafeFetchError, safeFetch } from "./safe-fetch";

describe("isBlockedAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.5",
    "192.168.1.10",
    "169.254.169.254", // cloud metadata
    "100.64.0.1", // CGNAT
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "fe80::1",
    "fd00::1",
    "::ffff:127.0.0.1", // IPv4-mapped loopback
    "not-an-ip",
  ])("blocks %s", (ip) => {
    expect(isBlockedAddress(ip)).toBe(true);
  });

  it.each(["8.8.8.8", "142.250.183.14", "2606:4700:4700::1111"])("allows public %s", (ip) => {
    expect(isBlockedAddress(ip)).toBe(false);
  });
});

describe("assertFetchableUrl", () => {
  it("rejects non-http schemes, credentials, odd ports and local names", () => {
    for (const bad of [
      "file:///etc/passwd",
      "ftp://example.com",
      "http://user:pw@example.com",
      "http://example.com:8080/",
      "http://localhost/",
      "http://printer.local/",
      "http://127.0.0.1/",
      "http://[::1]/",
      "http://169.254.169.254/latest/meta-data",
    ]) {
      expect(() => assertFetchableUrl(bad), bad).toThrow(SafeFetchError);
    }
  });

  it("accepts normal public URLs", () => {
    expect(assertFetchableUrl("https://www.youtube.com/watch?v=x").hostname).toBe("www.youtube.com");
  });
});

describe("createGuardedLookup (DNS rebinding defence)", () => {
  const fakeDns =
    (answers: string[]) => (_h: string, _o: unknown, cb: (e: null, a: { address: string; family: number }[]) => void) =>
      cb(
        null,
        answers.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })),
      );

  it("fails the connection when any DNS answer is private", async () => {
    const lookup = createGuardedLookup(fakeDns(["93.184.216.34", "10.0.0.7"]));
    const err = await new Promise<NodeJS.ErrnoException | null>((resolve) =>
      lookup("rebind.example", { all: true }, (e) => resolve(e)),
    );
    expect(err?.code).toBe("EBLOCKED");
  });

  it("passes public answers through", async () => {
    const lookup = createGuardedLookup(fakeDns(["93.184.216.34"]));
    const address = await new Promise<unknown>((resolve) => lookup("ok.example", {}, (_e, addr) => resolve(addr)));
    expect(address).toBe("93.184.216.34");
  });
});

describe("safeFetch", () => {
  it("refuses private IP literals before any request", async () => {
    await expect(safeFetch("http://127.0.0.1/")).rejects.toMatchObject({ code: "blocked_address" });
  });
});
