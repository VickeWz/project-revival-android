/**
 * Turns a Supabase sign-in error into a message that says what is wrong, so a failed login
 * (wrong password, unconfirmed email, no internet) can be told apart on the phone.
 */
export function signInErrorMessage(error: unknown): string {
  const { code, name, message, status } = (error ?? {}) as { code?: string; name?: string; message?: string; status?: number };
  const text = message ?? "";
  if (code === "invalid_credentials" || /invalid login credentials/i.test(text)) {
    return "Fel e-post eller lösenord.";
  }
  if (code === "email_not_confirmed" || /email not confirmed/i.test(text)) {
    return "E-postadressen är inte bekräftad än. Öppna länken i mejlet från GameRun och försök igen.";
  }
  if (name === "AuthRetryableFetchError" || status === 0 || /failed to fetch|network ?error|load failed|fetch failed/i.test(text)) {
    return "Ingen kontakt med servern. Kontrollera att telefonen har internet.";
  }
  if (code === "over_request_rate_limit" || status === 429) {
    return "För många försök. Vänta en stund och försök igen.";
  }
  if (code === "user_banned") return "Kontot är spärrat.";
  if (code === "validation_failed" || /unable to validate email|invalid format/i.test(text)) {
    return "E-postadressen ser inte rätt ut.";
  }
  const detail = code ?? (status ? `HTTP ${status}` : name);
  return `Kunde inte logga in${detail ? ` (${detail})` : ""}. Försök igen.`;
}
