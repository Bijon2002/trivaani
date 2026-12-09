const STORAGE_PREFIX = "trivaani:tracking:";

export function rememberTrackingToken(reference: string, token: string) {
  if (!reference || !token) return;
  try {
    window.sessionStorage.setItem(`${STORAGE_PREFIX}${reference}`, token);
  } catch {
    // Session storage can be unavailable in private or restricted contexts.
  }
}

export function recallTrackingToken(reference: string): string {
  if (!reference) return "";
  try {
    return window.sessionStorage.getItem(`${STORAGE_PREFIX}${reference}`) || "";
  } catch {
    return "";
  }
}
