import { describe, expect, it } from "vitest";
import { signInErrorMessage } from "@/lib/auth-errors";

describe("sign-in error messages", () => {
  it("tells the common causes apart", () => {
    expect(signInErrorMessage({ code: "invalid_credentials", message: "Invalid login credentials", status: 400 })).toBe("Fel e-post eller lösenord.");
    expect(signInErrorMessage({ message: "Invalid login credentials" })).toBe("Fel e-post eller lösenord.");
    expect(signInErrorMessage({ code: "email_not_confirmed", message: "Email not confirmed", status: 400 })).toMatch(/inte bekräftad/);
    expect(signInErrorMessage({ name: "AuthRetryableFetchError", message: "Failed to fetch", status: 0 })).toMatch(/internet/);
    expect(signInErrorMessage({ message: "TypeError: Failed to fetch" })).toMatch(/internet/);
    expect(signInErrorMessage({ code: "over_request_rate_limit", status: 429 })).toMatch(/För många försök/);
  });

  it("shows a code for anything else", () => {
    expect(signInErrorMessage({ code: "unexpected_failure", status: 500 })).toBe("Kunde inte logga in (unexpected_failure). Försök igen.");
    expect(signInErrorMessage({ status: 502 })).toBe("Kunde inte logga in (HTTP 502). Försök igen.");
    expect(signInErrorMessage(null)).toBe("Kunde inte logga in. Försök igen.");
  });
});
