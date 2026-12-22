const callback = "https://scholardesk-api.scholardesk.workers.dev/oauthredirect";

// Chrome may require a user gesture to leave the custom tab. Keep the target
// fixed and pass the original OAuth result to AppAuth for state validation.
export function androidReturnLink(value: unknown, expectedState?: string | null) {
  if (typeof value !== "string" || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.origin + url.pathname !== callback || url.username || url.password || url.hash) return null;
  const params = url.searchParams;
  const state = params.get("state");
  if (!state || params.getAll("state").length !== 1 ||
      (expectedState !== undefined && expectedState !== state)) return null;
  if (params.getAll("code").length + params.getAll("error").length !== 1 ||
      !(params.get("code") || params.get("error"))) return null;
  return "intent://" + url.host + url.pathname + "?" + params.toString() +
    "#Intent;scheme=https;package=com.scholardesk.mobile;end";
}
