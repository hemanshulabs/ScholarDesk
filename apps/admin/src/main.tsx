import { androidReturnLink } from "./android-return";
import { lazy, Suspense, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/inter";
import { AcademicYears } from "./academic-years";
import { AccountsView } from "./accounts-view";
import { LiveApplicationsView } from "./live-applications-view";
import { LiveReportsView } from "./live-reports-view";
import { SchemesView } from "./schemes-view";
import { StudentsView } from "./students-view";
import { INITIAL_APPLICATIONS, INITIAL_AUDIT } from "./fixture-data";
import { ApplicationsView, ReportsView } from "./workspace";
import "./styles.css";
import "./provider-pages.css";
import "./desk.css";
import {
  LayoutDashboard,
  Users,
  ClipboardList,
  GraduationCap,
  CalendarDays,
  ShieldCheck,
  ChartColumn,
  LogOut,
} from "lucide-react";
import { auth } from "./auth";

import { Overview } from "./overview";

const ProviderPage = lazy(async () => ({ default: (await import("./provider-pages")).ProviderPage }));
const fixturePreview = import.meta.env.VITE_SCHOLARSHIP_FIXTURES === "enabled";

const pages = {
  dashboard: ["Dashboard", "Scholarship overview", LayoutDashboard],
  students: ["Students", "Civil Engineering · CAP Round I", Users],
  applications: ["Applications", "Review submissions and request corrections", ClipboardList],
  schemes: ["Schemes & rules", "Manage eligibility rules and benefits", GraduationCap],
  reports: ["Reports & audit", "Review scholarship data and export reports", ChartColumn],
  years: ["Academic years", "Set dates for each academic year", CalendarDays],
  accounts: ["Users & access", "Approve accounts and assign roles", ShieldCheck],
} as const;
type Tab = keyof typeof pages;

function App() {
  const [tab, setTab] = useState<Tab>(fixturePreview ? "applications" : "dashboard");
  const [adminSignedIn, setAdminSignedIn] = useState(false);
  const [role, setRole] = useState("");
  const [applications, setApplications] = useState(INITIAL_APPLICATIONS);
  const [audit, setAudit] = useState(INITIAL_AUDIT);
  const [filter, setFilter] = useState("");
  const [leaving, setLeaving] = useState(false);
  const admin = role === "admin" || fixturePreview;
  function go(page: Tab, initial = "") {
    setFilter(initial);
    setTab(page);
    window.scrollTo(0, 0);
  }
  async function logout() {
    setLeaving(true);
    try {
      await auth?.removeUser();
      const { providerAuth } = await import("./provider-auth");
      await providerAuth?.signOut();
    } finally {
      window.location.replace("/");
    }
  }
  const navigation = (Object.keys(pages) as Tab[])
    .filter((key) => admin || ["dashboard", "students", "applications", "reports"].includes(key))
    .filter((key) => !fixturePreview || key !== "dashboard");
  const signedIn = adminSignedIn || fixturePreview;
  return (
    <div className={signedIn ? "shell desk" : "shell signed-out"}>
      {signedIn && (
        <aside className="sidebar">
          <div className="brand">
            <img className="brand-logo" src="/logo.png" alt="" />
            <div>
              <div className="brand-title">ScholarDesk</div>
              <div className="brand-sub">K. K. Wagh Polytechnic</div>
            </div>
          </div>
          <select
            className="mobile-nav"
            aria-label="Go to section"
            value={tab}
            onChange={(e) => go(e.target.value as Tab)}
          >
            {navigation.map((key) => (
              <option key={key} value={key}>
                {pages[key][0]}
              </option>
            ))}
          </select>
          <nav className="nav" aria-label="Primary">
            {navigation.map((key) => {
              const [name, , Icon] = pages[key];
              return (
                <button
                  key={key}
                  type="button"
                  aria-current={tab === key ? "page" : undefined}
                  className={"nav-item " + (tab === key ? "active" : "")}
                  onClick={() => go(key)}
                >
                  <Icon size={19} />
                  {name}
                </button>
              );
            })}
          </nav>
          <div className="sidebar-footer">
            <button type="button" className="nav-item" onClick={logout} disabled={leaving}>
              <LogOut size={18} />
              Sign out
            </button>
          </div>
        </aside>
      )}
      <main className="main-area">
        {signedIn && (
          <header className="topbar">
            <div>
              <h1>{pages[tab][0]}</h1>
              <p className="topbar-sub">{pages[tab][1]}</p>
            </div>
            <div className="desk-role">
              <ShieldCheck size={17} />
              {fixturePreview
                ? "Synthetic fixtures"
                : admin
                  ? "Administrator"
                  : role === "hod"
                    ? "Head of department"
                    : "Verifier"}
            </div>
          </header>
        )}
        {tab === "dashboard" && (
          <LiveApplicationsView
            key="home"
            onUserChange={setAdminSignedIn}
            onRole={setRole}
            overview={(token, summary, currentRole) => (
              <Overview token={token} summary={summary} admin={currentRole === "admin"} go={go} />
            )}
          />
        )}
        {tab === "applications" &&
          (fixturePreview ? (
            <ApplicationsView
              applications={applications}
              setApplications={setApplications}
              audit={audit}
              setAudit={setAudit}
            />
          ) : (
            <LiveApplicationsView
              key="queue"
              initialStatus={filter}
              onRole={setRole}
              onUserChange={setAdminSignedIn}
            />
          ))}
        {tab === "students" && <StudentsView initialFilter={filter} onUserChange={setAdminSignedIn} />}
        {tab === "schemes" && <SchemesView onUserChange={setAdminSignedIn} />}
        {tab === "years" && <AcademicYears onUserChange={setAdminSignedIn} />}
        {tab === "accounts" && <AccountsView onUserChange={setAdminSignedIn} />}
        {tab === "reports" &&
          (fixturePreview ? (
            <ReportsView applications={applications} audit={audit} />
          ) : (
            <LiveReportsView onUserChange={setAdminSignedIn} />
          ))}
      </main>
    </div>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Admin root element is missing");
const route = window.location.pathname.replace(/\/$/, "");
const providerRoute = route === "/auth/login" || route === "/auth/consent";
const missedAppLink = route === "/oauthredirect";
const androidLink = missedAppLink ? androidReturnLink(window.location.href) : null;
if (missedAppLink) window.history.replaceState({}, "", route);
if (providerRoute) {
  document.title = route === "/auth/consent" ? "Review access | ScholarDesk" : "Sign in | ScholarDesk";
}

createRoot(root).render(
  missedAppLink ? (
    <main className="provider-content">
      <div className="provider-card">
        <h1>Return to ScholarDesk</h1>
        {androidLink && (
          <a className="provider-button app-return" href={androidLink}>
            Open ScholarDesk
          </a>
        )}
        <p>
          If the app stays closed, check Android settings. In Settings, open Apps, ScholarDesk, then Open by
          default. Enable supported links and start sign-in again in the app.
        </p>
      </div>
    </main>
  ) : providerRoute ? (
    <Suspense
      fallback={
        <main style={{ padding: 32 }}>
          <p role="status">Opening ScholarDesk…</p>
        </main>
      }
    >
      <ProviderPage consent={route === "/auth/consent"} search={window.location.search} />
    </Suspense>
  ) : (
    <App />
  ),
);
