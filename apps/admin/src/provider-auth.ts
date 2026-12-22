import { createAuthClient } from "@neon/auth";

function providerUrl(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
      return null;
    }
    return url.href.replace(/\/$/, "");
  } catch {
    return null;
  }
}

const issuer = providerUrl(import.meta.env.VITE_NEON_AUTH_URL || import.meta.env.VITE_OIDC_ISSUER);
export const providerAuth = issuer ? createAuthClient(issuer) : null;

function receiveUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.hash) return null;
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return null;
    return { host: url.host, local };
  } catch {
    return null;
  }
}

export function readProviderRequest(search: string) {
  const query = new URLSearchParams(search);
  const read = (key: string) => {
    const values = query.getAll(key);
    return values.length === 1 && values[0] ? values[0] : null;
  };
  const clientId = read("client_id");
  const redirectUri = read("redirect_uri");
  const destination = redirectUri ? receiveUrl(redirectUri) : null;
  const resources = query.getAll("resource");
  const signedFields = new Set(query.getAll("ba_param"));
  if (!clientId || !destination || !read("sig") || !resources.length ||
      !["client_id", "redirect_uri", "resource"].every((field) => signedFields.has(field)) ||
      (query.has("scope") && (!read("scope") || !signedFields.has("scope"))) ||
      resources.some((resource) => !receiveUrl(resource))) return null;

  return {
    clientId,
    destination,
    resources: [...new Set(resources)],
    scopes: [...new Set((read("scope") ?? "").split(/\s+/).filter(Boolean))],
    requiresSignIn: signedFields.has("prompt") &&
      (read("prompt") ?? "").split(/\s+/).some((item) => item === "login" || item === "create"),
  };
}

export function expiredRequest(error: unknown, isDecision = false) {
  if (!error || typeof error !== "object") return false;
  return (isDecision && "status" in error && error.status === 400) ||
    ("oauthError" in error && error.oauthError === "invalid_grant");
}
