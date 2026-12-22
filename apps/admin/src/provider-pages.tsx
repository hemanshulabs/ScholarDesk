import { androidReturnLink } from "./android-return";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { expiredRequest, providerAuth, readProviderRequest } from "./provider-auth";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/inter";
import "./provider-pages.css";

type Provider = NonNullable<typeof providerAuth>;
type OAuthRequest = NonNullable<ReturnType<typeof readProviderRequest>>;

const restartMessage = "Return to the app and start sign-in again.";
const permissions = new Map([
  ["openid", "Confirm your identity"],
  ["profile", "Read your basic profile"],
  ["email", "Read your email address and verification status"],
  ["offline_access", "Stay signed in after you close the app"],
]);

export function ProviderPage({
  consent,
  search,
}: {
  consent: boolean;
  search: string;
}) {
  const request = readProviderRequest(search);
  const title = consent ? "Review access" : "Sign in";

  return (
    <main className="provider-shell" aria-labelledby="provider-title">
      <header className="provider-brand">
        <div className="provider-wordmark">
          <img className="provider-logo" src="/logo.png" alt="ScholarDesk" />
          <span>ScholarDesk</span>
        </div>
        <p>K. K. Wagh Polytechnic</p>
      </header>
      <div className="provider-content">
        <div className="provider-card">
          <h1 id="provider-title">{title}</h1>
          {!request ? (
            <>
              <p>There’s no active sign-in request. {restartMessage}</p>
              <a className="provider-link" href="/">Open web admin</a>
            </>
          ) : !providerAuth ? (
            <p role="alert">Neon Auth isn’t configured for this environment.</p>
          ) : consent ? (
            <Consent provider={providerAuth} request={request} />
          ) : (
            <Login provider={providerAuth} request={request} />
          )}
        </div>
      </div>
    </main>
  );
}

function Feedback({ children }: { children: ReactNode }) {
  return children ? <p className="provider-feedback" role="alert">{children}</p> : null;
}

function ReturnToApp({ link }: { link: string }) {
  return (
    <>
      <p>Finish sign-in on this device.</p>
      <a className="provider-button app-return" href={link}>Open ScholarDesk</a>
      <p>If the app stays closed, enable supported links for ScholarDesk in Android settings and restart sign-in.</p>
    </>
  );
}

function useHandoff(pending: boolean) {
  const [link, setLink] = useState<string | null>(null);
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    if (!pending || link) return;
    const timer = window.setTimeout(() => setStalled(true), 12000);
    return () => window.clearTimeout(timer);
  }, [pending, link]);

  function onResult(data: unknown) {
    if (!data || typeof data !== "object" || !("url" in data)) return;
    const state = new URLSearchParams(window.location.search).get("state");
    setLink(androidReturnLink(data.url, state));
  }

  const recovery = link ? <ReturnToApp link={link} /> : pending && stalled ? (
    <>
      <Feedback>The browser did not finish signing in. Reload to try again or start a new sign-in from the app.</Feedback>
      <button className="provider-button" type="button" onClick={() => window.location.reload()}>Reload sign-in</button>
    </>
  ) : null;
  return { onResult, recovery };
}

function Login({ provider, request }: { provider: Provider; request: OAuthRequest }) {
  const [stage, setStage] = useState<"checking" | "ready" | "matched" | "expired">("checking");
  const [busy, setBusy] = useState<"email" | "google" | "continue" | "switch" | null>(null);
  const handoff = useHandoff(!!busy);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const session = await provider.getSession();
        if (!current) return;
        if (session.error) throw session.error;
        if (session.data?.user && !request.requiresSignIn) {
          setEmail(session.data.user.email);
          setStage("matched");
        } else {
          setStage("ready");
        }
      } catch (failure) {
        if (!current) return;
        setStage(expiredRequest(failure) ? "expired" : "ready");
        setBusy(null);
        setError("Couldn’t continue sign-in. Try again.");
      }
    })();
    return () => { current = false; };
  }, [provider, request.requiresSignIn]);

  async function signIn(method: "email" | "google" | "continue", credentials?: { email: string; password: string }) {
    if (busy) return;
    setBusy(method);
    setError("");

    let continuing = method === "continue";
    try {
      if (method === "email" && credentials) {
        const result = await provider.signIn.email(credentials);
        if (result.error) throw result.error;
        if (result.data?.redirect) {
          handoff.onResult(result.data);
          return;
        }
      } else if (method === "google") {
        const result = await provider.signIn.social({ provider: "google", callbackURL: window.location.href });
        if (result.error) throw result.error;
        return;
      }

      continuing = true;
      const result = await provider.oauth2.continue({ selected: true });
      if (result.error) throw result.error;
      handoff.onResult(result.data);
    } catch (failure) {
      if (expiredRequest(failure, continuing)) setStage("expired");
      else setError(method === "email" ? "Couldn’t sign in. Check your email and password and try again." :
        "Couldn’t continue sign-in. Try again.");
      setBusy(null);
    }
  }

  async function switchAccount() {
    setBusy("switch");
    setError("");
    try {
      const result = await provider.signOut();
      if (result.error) throw result.error;
      setEmail("");
      setStage("ready");
    } catch {
      setError("Could not switch accounts. Try again.");
    } finally {
      setBusy(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void signIn("email", {
      email: String(fields.get("email") ?? "").trim(),
      password: String(fields.get("password") ?? ""),
    });
  }

  if (handoff.recovery) return handoff.recovery;
  if (stage === "expired") return <Feedback>This sign-in link is no longer valid. {restartMessage}</Feedback>;
  if (stage === "checking") return <p role="status">Checking your session…</p>;
  if (stage === "matched") return (
    <>
      <p>Continue as <strong>{email}</strong>?</p>
      <Feedback>{error}</Feedback>
      <button className="provider-button" type="button" disabled={!!busy} onClick={() => void signIn("continue")}>
        {busy === "continue" ? "Continuing..." : "Continue"}
      </button>
      <button className="provider-button provider-button-secondary" type="button" disabled={!!busy} onClick={switchAccount}>
        Use another account
      </button>
    </>
  );

  return (
    <>
      <p>Use your ScholarDesk account to continue to the app.</p>
      <form className="provider-form" onSubmit={submit}>
        <label htmlFor="provider-email">Email
          <input id="provider-email" name="email" type="email" autoComplete="username" required />
        </label>
        <label htmlFor="provider-password">Password
          <input id="provider-password" name="password" type="password" autoComplete="current-password" required />
        </label>
        <Feedback>{error}</Feedback>
        <button className="provider-button" type="submit" disabled={!!busy}>{busy === "email" ? "Signing in…" : "Sign in"}</button>
        <button className="provider-button provider-button-secondary" type="button" disabled={!!busy}
          onClick={() => void signIn("google")}>
          {busy === "google" ? "Opening Google…" : "Continue with Google"}
        </button>
      </form>
    </>
  );
}

function Consent({ provider, request }: { provider: Provider; request: OAuthRequest }) {
  const [clientName, setClientName] = useState("");
  const [pending, setPending] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const handoff = useHandoff(pending !== null);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    let current = true;
    void provider.oauth2.publicClient({ query: { client_id: request.clientId } }).then((result) => {
      if (!current) return;
      if (result.error || result.data?.client_id !== request.clientId || !result.data.client_name) {
        setError(`Couldn’t verify the requesting app. ${restartMessage}`);
      } else {
        setClientName(result.data.client_name);
      }
    }).catch(() => {
      if (current) setError(`Couldn’t load the requesting app. ${restartMessage}`);
    });
    return () => { current = false; };
  }, [provider, request.clientId]);

  async function answer(accept: boolean) {
    if (!clientName || pending !== null || expired) return;
    setError("");
    setPending(accept);
    try {
      const result = await provider.oauth2.consent({ accept });
      if (result.error) throw result.error;
      handoff.onResult(result.data);
    } catch (failure) {
      const invalid = expiredRequest(failure, true);
      setExpired(invalid);
      setError(invalid ? `This access request is no longer valid. ${restartMessage}` : "Couldn’t submit your decision. Try again.");
      setPending(null);
    }
  }

  if (handoff.recovery) return handoff.recovery;
  if (!clientName) return error ? <Feedback>{error}</Feedback> : <p role="status">Checking the requesting app…</p>;

  return (
    <>
      <p><strong>{clientName}</strong> is requesting access to your ScholarDesk account.</p>
      <dl className="provider-request">
        <dt>Requested permissions</dt>
        <dd>{request.scopes.length ? (
          <ul>{request.scopes.map((scope) => <li key={scope}>{permissions.get(scope) ?? scope}</li>)}</ul>
        ) : "No identity permissions listed."}</dd>
        <dt>API resource</dt>
        <dd>{request.resources.join(", ")}</dd>
        <dt>Returns to</dt>
        <dd>{request.destination.host}</dd>
      </dl>
      {request.destination.local && <p className="provider-local">This app will receive the response on this device.</p>}
      <Feedback>{error}</Feedback>
      <div className="provider-actions">
        <button className="provider-button provider-button-secondary" type="button" disabled={pending !== null || expired}
          onClick={() => void answer(false)}>{pending === false ? "Declining…" : "Deny"}</button>
        <button className="provider-button" type="button" disabled={pending !== null || expired}
          onClick={() => void answer(true)}>{pending === true ? "Allowing…" : "Allow access"}</button>
      </div>
    </>
  );
}
