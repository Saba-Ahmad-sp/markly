/** Shortest password Markly accepts (Supabase enforces its own minimum too). */
export const MIN_PASSWORD = 8;

/** Turns Supabase/Google errors into plain sentences that say what to do. */
export function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invite list")) return "This email isn't on the Markly invite list. Ask the owner to add it.";
  if (m.includes("database error")) return "Couldn't create your account just now. Try again in a moment.";
  if (m.includes("invalid login credentials"))
    return "Wrong email or password. Never set a password? Sign in with a code, then set one in Account.";
  if (m.includes("expired") || (m.includes("invalid") && (m.includes("otp") || m.includes("token"))))
    return "That code has expired or is wrong. Send a new code and try again.";
  if (m.includes("rate limit") || m.includes("too many") || m.includes("security purposes"))
    return "Too many attempts. Wait a minute, then try again.";
  if (m.includes("provider is not enabled")) return "Google sign-in isn't switched on yet. Use your email instead.";
  if (m.includes("should be different")) return "Pick a password you haven't used here before.";
  if (m.includes("password should be") || m.includes("weak password"))
    return "That password is too weak. Use at least 8 characters with letters and numbers.";
  if (m.includes("nonce") || m.includes("reauthentication"))
    return "That code is wrong or has expired. Send a new code and try again.";
  if (m.includes("fetch") || m.includes("network")) return "Couldn't reach the sign-in server. Check your connection.";
  // Never show raw server text (or text someone put in a ?error= link) to the user.
  console.error("auth error:", message);
  return "That didn't work. Try again, or sign in with an email code.";
}
