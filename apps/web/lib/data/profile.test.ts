import { describe, expect, it } from "vitest";
import { profileFromMetadata } from "./profile";

describe("profileFromMetadata", () => {
  it("prefers Markly's own name and photo over Google's", () => {
    expect(
      profileFromMetadata({
        markly_name: "Saba",
        full_name: "Google Name",
        markly_avatar: "https://x/own.webp",
        avatar_url: "https://google/pic",
      }),
    ).toEqual({ name: "Saba", avatarUrl: "https://x/own.webp" });
  });

  it("falls back to Google's full_name/name and avatar_url/picture", () => {
    expect(profileFromMetadata({ name: "  N  ", picture: "https://google/p" })).toEqual({
      name: "N",
      avatarUrl: "https://google/p",
    });
  });

  it("hides every photo after the user removed theirs, even Google's", () => {
    expect(profileFromMetadata({ markly_avatar_removed: true, avatar_url: "https://google/pic" }).avatarUrl).toBeNull();
  });

  it("ignores blank and non-string values", () => {
    expect(profileFromMetadata({ markly_name: "   ", full_name: 42 })).toEqual({ name: null, avatarUrl: null });
  });
});
