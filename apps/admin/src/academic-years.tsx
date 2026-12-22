import { useEffect, useState, type FormEvent } from "react";
import type { User } from "oidc-client-ts";
import { auth, restoreSignIn } from "./auth";

class AccessError extends Error {}

type Year = { startYear: number; startsOn: string; endsOn: string };

async function api<T>(token: string, pathname: string, body?: Year, createOnly = false): Promise<T> {
  const headers = new Headers({ Authorization: `Bearer ${token}` });
  if (body) headers.set("Content-Type", "application/json");
  if (createOnly) headers.set("If-None-Match", "*");
  const response = await fetch(pathname, {
    method: body ? "PUT" : "GET",
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
    redirect: "error",
  });
  if (response.status === 401) throw new AccessError("Your session expired. Sign in again.");
  if (response.status === 403) throw new AccessError("This account needs the administrator role.");
  if (response.status === 400) throw new Error("Enter valid dates and a matching start year.");
  if (response.status === 412) throw new Error("This academic year already exists. Reload to edit it.");
  if (!response.ok) throw new Error("The service is unavailable. Try again.");
  return response.json();
}

export function AcademicYears({ onUserChange }: { onUserChange?: (signedIn: boolean) => void }) {
  const [user, setUser] = useState<User | null>(null);
  const [pendingUser, setPendingUser] = useState<User | null>(null);
  const [gateState, setGateState] = useState<"none" | "pending" | "disabled">("none");
  const [years, setYears] = useState<Year[]>([]);
  const [editing, setEditing] = useState<Year | null>(null);
  const [status, setStatus] = useState(auth ? "Checking sign-in…" : "Administrator sign-in is awaiting Neon Auth setup.");
  const [tone, setTone] = useState<"neutral" | "success" | "error">("neutral");
  const [busy, setBusy] = useState(Boolean(auth));

  useEffect(() => {
    if (!busy) onUserChange?.(Boolean(user));
  }, [busy, user, onUserChange]);

  async function verifyAccess(account: User | null) {
    if (!account || account.expired) {
      setUser(null);
      setPendingUser(null);
      setGateState("none");
      setTone("neutral");
      setStatus("Use your administrator account to manage academic years.");
      return;
    }
    const [meRes, yearsRes] = await Promise.all([
      fetch("/api/me", {
        headers: { Authorization: `Bearer ${account.access_token}` },
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      }),
      fetch("/api/admin/academic-years", {
        headers: { Authorization: `Bearer ${account.access_token}` },
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      }),
    ]);
    if (meRes.status === 401 || yearsRes.status === 401) {
      await auth?.removeUser();
      setUser(null);
      setPendingUser(null);
      setGateState("none");
      setTone("error");
      setStatus("Your session expired. Sign in again.");
      return;
    }
    if (meRes.status === 403) {
      const body = await meRes.json().catch(() => ({})) as { status?: string };
      setUser(null);
      setPendingUser(account);
      setGateState(body.status === "disabled" ? "disabled" : "pending");
      setTone("neutral");
      setStatus("");
      return;
    }
    if (!meRes.ok) throw new Error("Could not complete sign-in. Please try again.");
    if (yearsRes.status === 403) throw new AccessError("This account needs the administrator role.");
    if (!yearsRes.ok) throw new Error("The service is unavailable. Try again.");
    const result = await yearsRes.json() as { years: Year[] };
    setPendingUser(null);
    setGateState("none");
    setYears(result.years);
    setUser(account);
    setStatus("");
  }

  useEffect(() => {
    if (!auth) return;
    let active = true;
    const removeListener = auth.events.addAccessTokenExpired(() => {
      active = false;
      void auth?.removeUser();
      setBusy(false);
      setUser(null);
      setPendingUser(null);
      setGateState("none");
      setYears([]);
      setEditing(null);
      setTone("error");
      setStatus("Your session expired. Sign in again.");
    });
    void (async () => {
      try {
        const account = await restoreSignIn();
        if (!active) return;
        await verifyAccess(account);
      } catch (error) {
        if (!active) return;
        await auth?.removeUser();
        if (active) {
          setTone("error");
          setStatus(error instanceof AccessError ? error.message : "Could not complete sign-in. Please try again.");
        }
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => {
      active = false;
      removeListener();
    };
  }, []);

  async function retryAccess() {
    if (!pendingUser || busy) return;
    setBusy(true);
    try {
      await verifyAccess(pendingUser);
    } catch (error) {
      setTone("error");
      setStatus(error instanceof AccessError ? error.message : "Could not check account status. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signIn() {
    setBusy(true);
    try {
      await auth?.signinRedirect();
      setBusy(false);
    } catch {
      setTone("error");
      setBusy(false);
      setStatus("The identity provider is unavailable. Try again.");
    }
  }

  async function signOut() {
    setUser(null);
    setPendingUser(null);
    setGateState("none");
    setYears([]);
    setEditing(null);
    setTone("neutral");
    setStatus("Signed out of ScholarDesk.");
    setBusy(true);
    try {
      await auth?.removeUser();
      const { providerAuth } = await import("./provider-auth");
      const result = await providerAuth?.signOut();
      if (result?.error) throw result.error;
    } catch {
      setStatus("Signed out locally. Your browser may still remember this account.");
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    const values = new FormData(event.currentTarget);
    const form = {
      startYear: Number(values.get("startYear")),
      startsOn: String(values.get("startsOn")),
      endsOn: String(values.get("endsOn")),
    };
    if (!editing && years.some((year) => year.startYear === form.startYear)) {
      setTone("error");
      setStatus("This academic year already exists. Choose Edit to change its dates.");
      return;
    }
    setBusy(true);
    try {
      const { year } = await api<{ year: Year }>(
        user.access_token, `/api/admin/academic-years/${form.startYear}`, form, !editing,
      );
      if (user.expired) return;
      setYears((current) => [...current.filter((item) => item.startYear !== year.startYear), year]
        .sort((a, b) => b.startYear - a.startYear));
      setEditing(null);
      setTone("success");
      setStatus("Academic year saved.");
    } catch (error) {
      if (error instanceof AccessError) {
        setUser(null);
        setEditing(null);
        setYears([]);
        await auth?.removeUser();
      }
      setTone("error");
      setStatus(error instanceof Error ? error.message : "The academic year could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  if (busy && !user && gateState === "none") return (
    <div className="surface">
      <p role="status" className="cell-sub">Loading academic years…</p>
    </div>
  );

  if (gateState === "pending" || gateState === "disabled") return (
    <section className="provider-shell">
      <header className="provider-brand">
        <div className="provider-wordmark">
          <img className="provider-logo" src="/logo.png" alt="ScholarDesk" />
          <span>ScholarDesk</span>
        </div>
        <p>K. K. Wagh Polytechnic, Nashik</p>
      </header>
      <div className="provider-content">
        <div className="provider-card">
          <h1>{gateState === "disabled" ? "Account disabled" : "Pending approval"}</h1>
          <p>
            {gateState === "disabled"
              ? "Your ScholarDesk access has been disabled by an administrator. Contact the Scholarship Section if you need access restored."
              : "Your account is signed in, but an administrator has not assigned a ScholarDesk role yet. Try again once approved."}
          </p>
          {status && <p role="alert" className={tone === "error" ? "provider-feedback" : ""}>{status}</p>}
          <button type="button" className="provider-button" disabled={busy} onClick={() => void retryAccess()}>
            {busy ? "Checking…" : "Check status again"}
          </button>
          <button type="button" className="provider-button provider-button-secondary" disabled={busy} onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </div>
    </section>
  );

  if (!user) return (
    <section className="provider-shell">
      <header className="provider-brand">
        <div className="provider-wordmark">
          <img className="provider-logo" src="/logo.png" alt="ScholarDesk" />
          <span>ScholarDesk</span>
        </div>
        <p>K. K. Wagh Polytechnic, Nashik</p>
      </header>
      <div className="provider-content">
        <div className="provider-card">
          <h1>Admin sign-in</h1>
          <p role="status" className={tone === "error" ? "provider-feedback" : ""}>{status}</p>
          <button type="button" className="provider-button" disabled={busy || !auth} onClick={signIn}>
            {busy ? "Please wait..." : "Sign in to ScholarDesk"}
          </button>
        </div>
      </div>
    </section>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="surface" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h3>Academic year settings</h3>
          <p className="cell-sub" role="status">
            {`Signed in · ${years.length} academic year${years.length === 1 ? "" : "s"} loaded`}
          </p>
        </div>

      </div>

      {status && user && (
        <div className={`feedback ${tone === "neutral" ? "" : tone}`} role="status">{status}</div>
      )}

      {user && (
        <>
          <div className="surface flush">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Academic year</th>
                    <th>First day</th>
                    <th>Last day</th>
                    <th style={{ textAlign: "right" }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {years.length === 0 && (
                    <tr><td colSpan={4} className="cell-sub">No academic years configured.</td></tr>
                  )}
                  {years.map((year) => (
                    <tr key={year.startYear}>
                      <td className="cell-title">{year.startYear}–{year.startYear + 1}</td>
                      <td>{year.startsOn}</td>
                      <td>{year.endsOn}</td>
                      <td style={{ textAlign: "right" }}>
                        <button className="btn btn-secondary btn-sm" type="button" disabled={busy} onClick={() => setEditing(year)}>
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="surface">
            <h3 style={{ marginBottom: 14 }}>{editing ? `Edit ${editing.startYear}–${editing.startYear + 1}` : "Add academic year"}</h3>
            <form className="year-form" key={editing?.startYear ?? "new"} onSubmit={save}>
              <label>
                Start year
                <input name="startYear" type="number" min="1900" max="9998" defaultValue={editing?.startYear} readOnly={!!editing} required />
              </label>
              <label>
                First day
                <input name="startsOn" type="date" defaultValue={editing?.startsOn} required />
              </label>
              <label>
                Last day
                <input name="endsOn" type="date" defaultValue={editing?.endsOn} required />
              </label>
              <div className="form-actions">
                <button className="btn" type="submit" disabled={busy}>Save academic year</button>
                {editing && <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>}
              </div>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
