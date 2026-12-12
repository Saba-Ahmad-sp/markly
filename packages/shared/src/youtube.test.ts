import { describe, expect, it } from "vitest";
import { formatDuration, parseIsoDuration, relativeTime, savedAgo } from "./format";
import { parseTimestamp, parseYouTube, youTubeEmbedUrl } from "./youtube";

describe("parseYouTube", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "video"],
    ["https://youtu.be/dQw4w9WgXcQ", "video"],
    ["https://www.youtube.com/shorts/dQw4w9WgXcQ", "short"],
    ["https://www.youtube.com/live/dQw4w9WgXcQ", "live"],
    ["https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", "video"],
  ])("%s -> %s", (url, kind) => {
    expect(parseYouTube(url)).toMatchObject({ videoId: "dQw4w9WgXcQ", kind });
  });

  it("reads timestamps in every format", () => {
    expect(parseYouTube("https://youtu.be/dQw4w9WgXcQ?t=90")?.startSeconds).toBe(90);
    expect(parseYouTube("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s")?.startSeconds).toBe(90);
    expect(parseTimestamp("1h2m3s")).toBe(3723);
    expect(parseTimestamp("45s")).toBe(45);
    expect(parseTimestamp("abc")).toBeNull();
    expect(parseTimestamp("0")).toBeNull();
  });

  it("rejects playlists, channels, bad IDs and other hosts", () => {
    expect(parseYouTube("https://www.youtube.com/playlist?list=PL123")).toBeNull();
    expect(parseYouTube("https://www.youtube.com/@channel")).toBeNull();
    expect(parseYouTube("https://www.youtube.com/watch?v=short")).toBeNull();
    expect(parseYouTube("https://notyoutube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
  });

  it("builds a privacy-friendly embed URL with a start time", () => {
    const url = new URL(youTubeEmbedUrl("dQw4w9WgXcQ", 90));
    expect(url.hostname).toBe("www.youtube-nocookie.com");
    expect(url.searchParams.get("start")).toBe("90");
  });
});

describe("format helpers", () => {
  it("formats durations", () => {
    expect(formatDuration(754)).toBe("12:34");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(null)).toBe("");
  });
  it("parses ISO 8601 durations", () => {
    expect(parseIsoDuration("PT1H2M3S")).toBe(3723);
    expect(parseIsoDuration("PT45S")).toBe(45);
    expect(parseIsoDuration("nope")).toBeNull();
  });
  it("describes time relative to now", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(relativeTime("2026-12-10T11:59:30Z", now)).toBe("just now");
    expect(relativeTime("2026-12-10T09:00:00Z", now)).toBe("3 h");
    expect(relativeTime("2026-12-07T12:00:00Z", now)).toBe("3 days");
    expect(savedAgo("2026-12-07T12:00:00Z", now)).toBe("saved 3 days ago");
  });
});
