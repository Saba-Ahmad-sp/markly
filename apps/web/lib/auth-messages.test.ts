import { describe, expect, it } from "vitest";
import { friendly } from "./auth-messages";

describe("friendly", () => {
  it.each([
    ["This email is not on the Markly invite list.", /invite list/],
    ["Database error saving new user", /Couldn't create your account/],
    ["Invalid login credentials", /Wrong email or password/],
    ["Token has expired or is invalid", /expired or is wrong/],
    ["For security purposes, you can only request this after 30 seconds.", /Too many attempts/],
    ["Unsupported provider: provider is not enabled", /isn't switched on/],
    ["New password should be different from the old password.", /haven't used/],
    ["Password should be at least 6 characters.", /too weak/],
  ])("%s", (input, expected) => {
    expect(friendly(input)).toMatch(expected);
  });

  it("never shows raw or injected text", () => {
    expect(friendly("Your account is locked, call 555")).toBe(
      "That didn't work. Try again, or sign in with an email code.",
    );
  });

  it("explains a wrong change-password code", () => {
    expect(friendly("Invalid nonce")).toMatch(/code is wrong/);
  });

  it("explains being offline", () => {
    expect(friendly("Failed to fetch")).toMatch(/connection/);
  });
});
