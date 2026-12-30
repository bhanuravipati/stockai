/** What to tell someone whom Google sent back without signing them in. The code comes from the address, so it only ever picks a sentence. */
export function googleProblem(code: unknown): string | null {
  if (typeof code !== "string" || !code) return null;
  if (code === "access_denied") return "You left Google before finishing, so nothing changed.";
  if (code === "account_not_linked") {
    return "This email already has an account with a password. Sign in with the password, then connect Google on your Account page.";
  }
  if (code === "email_does_not_match") return "That Google account has another email. Choose the one with the same email as this account.";
  if (code === "account_already_linked_to_different_user") return "That Google account is already connected to another account here.";
  return "Google sign-in did not work. Please try again.";
}
