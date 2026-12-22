import { UserManager, WebStorageStateStore } from "oidc-client-ts";

const {
  VITE_OIDC_ISSUER, VITE_OIDC_CLIENT_ID, VITE_OIDC_RESOURCE, VITE_OIDC_DISCOVERY_URL,
  VITE_OIDC_SCOPE, VITE_OIDC_REDIRECT_URI,
} = import.meta.env;

function httpsUrl(value: string | undefined) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.hash;
  } catch {
    return false;
  }
}

function callbackUrl() {
  const configured = VITE_OIDC_REDIRECT_URI;
  if (!configured) return window.location.origin + "/";
  try {
    const parsed = new URL(configured);
    if (parsed.origin !== window.location.origin || parsed.pathname !== "/" ||
        parsed.search || parsed.hash || parsed.username || parsed.password) return null;
    return configured;
  } catch {
    return null;
  }
}

const redirectUri = callbackUrl();

export const auth = httpsUrl(VITE_OIDC_ISSUER) && VITE_OIDC_CLIENT_ID &&
  redirectUri && httpsUrl(VITE_OIDC_RESOURCE) &&
  (!VITE_OIDC_DISCOVERY_URL || httpsUrl(VITE_OIDC_DISCOVERY_URL))
  ? new UserManager({
      authority: VITE_OIDC_ISSUER,
      metadataUrl: VITE_OIDC_DISCOVERY_URL || undefined,
      client_id: VITE_OIDC_CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: "code",
      resource: VITE_OIDC_RESOURCE,
      extraTokenParams: { resource: VITE_OIDC_RESOURCE },
      scope: VITE_OIDC_SCOPE || "openid",
      automaticSilentRenew: false,
      userStore: new WebStorageStateStore({ store: window.sessionStorage }),
    })
  : null;

export async function restoreSignIn() {
  if (!auth) return null;
  const params = new URLSearchParams(window.location.search);
  if (!params.has("code") && !params.has("error")) return auth.getUser();

  try {
    return await auth.signinRedirectCallback();
  } finally {
    window.history.replaceState({}, "", window.location.pathname);
  }
}
