import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { checkBackblaze, infrastructureError, readDeploymentEnv, SetupError } from "./backblaze.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const adminDir = fileURLToPath(new URL("../apps/admin/", import.meta.url));
const apiDir = fileURLToPath(new URL("../apps/api/", import.meta.url));
const secretsFile = fileURLToPath(new URL("../apps/api/.env.deploy.secrets", import.meta.url));
const publish = process.argv[2] === "--publish";

function run(entry, args, cwd, env) {
  const result = spawnSync(process.execPath, [`${root}${entry}`, ...args], { cwd, env, stdio: "inherit" });
  if (result.error || result.status !== 0) throw new SetupError(`${entry} failed.`);
}

function httpsUrl(value, label) {
  let url;
  try { url = new URL(value); } catch { throw new SetupError(`Set ${label} to a valid HTTPS URL.`); }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new SetupError(`Set ${label} to an HTTPS URL without credentials, query, or fragment.`);
  }
  return url;
}

async function validate(settings, secrets) {
  const missing = ["CLOUDFLARE_ACCOUNT_ID", "SCHOLARDESK_API_ORIGIN", "NEON_BRANCH_ID", "OIDC_ISSUER",
    "OIDC_AUDIENCE", "OIDC_JWKS_URL", "OIDC_SIGNING_ALG", "OIDC_WEB_CLIENT_ID", "OIDC_WEB_REDIRECT_URI"]
    .filter((key) => !settings[key]);
  if (missing.length) throw new SetupError(`Set deployment values: ${missing.join(", ")}.`);
  if (!/^[0-9a-f]{32}$/i.test(settings.CLOUDFLARE_ACCOUNT_ID)) throw new SetupError("Invalid Cloudflare account ID.");
  const origin = httpsUrl(settings.SCHOLARDESK_API_ORIGIN, "SCHOLARDESK_API_ORIGIN");
  const redirect = httpsUrl(settings.OIDC_WEB_REDIRECT_URI, "OIDC_WEB_REDIRECT_URI");
  if (origin.pathname !== "/" || redirect.origin !== origin.origin || redirect.pathname !== "/") {
    throw new SetupError("Use the same shared Worker origin for the API and the web OAuth callback.");
  }
  const issuer = httpsUrl(settings.OIDC_ISSUER, "OIDC_ISSUER");
  const audience = httpsUrl(settings.OIDC_AUDIENCE, "OIDC_AUDIENCE");
  httpsUrl(settings.OIDC_JWKS_URL, "OIDC_JWKS_URL");
  if (issuer.href.replace(/\/$/, "") === audience.href.replace(/\/$/, "") ||
    !["EdDSA", "ES256", "RS256"].includes(settings.OIDC_SIGNING_ALG)) {
    throw new SetupError("Configure a separate OAuth resource and its supported signing algorithm.");
  }
  if (!secrets.DATABASE_URL) throw new SetupError("Set DATABASE_URL in apps/api/.env.deploy.secrets.");
  if (Object.keys(secrets).some((key) => !["DATABASE_URL", "B2_KEY_ID", "B2_APPLICATION_KEY"].includes(key))) {
    throw new SetupError("The deployment secrets file may only contain Worker database and Backblaze secrets.");
  }

  const sql = neon(secrets.DATABASE_URL);
  const [db] = await sql`
    SELECT current_setting('neon.branch_id', true) AS branch,
           pg_has_role(current_user, 'neon_superuser', 'MEMBER') AS elevated,
           has_table_privilege('neon_auth.session', 'SELECT') AS read_auth_sessions,
           has_column_privilege('neon_auth."user"', 'email', 'SELECT') AS read_user_email,
           has_table_privilege('scholardesk.accounts','SELECT') AS read_accounts,
           has_table_privilege('scholardesk.accounts','DELETE') AS delete_accounts,
           has_table_privilege('scholardesk.academic_years','INSERT') AS insert_years,
           has_table_privilege('scholardesk.academic_years','UPDATE') AS update_years,
           has_table_privilege('scholardesk.academic_years','DELETE') AS delete_years,
           has_table_privilege('scholardesk.application_audit_log','DELETE') AS delete_audit
  `;
  if (db.branch !== settings.NEON_BRANCH_ID || db.elevated || db.read_auth_sessions || !db.read_user_email ||
    !db.read_accounts || db.delete_accounts || !db.insert_years || !db.update_years || db.delete_years || db.delete_audit) {
    throw new SetupError("The Neon URL must point to the configured branch with the restricted Worker role.");
  }
  await checkBackblaze(settings, secrets);
}

try {
  const settings = publish ? await readDeploymentEnv("../.env.deploy.local") : {};
  if (publish) await validate(settings, await readDeploymentEnv("../apps/api/.env.deploy.secrets"));
  const web = {
    ...process.env,
    VITE_NEON_AUTH_URL: settings.OIDC_ISSUER ?? "",
    VITE_OIDC_ISSUER: settings.OIDC_ISSUER ?? "",
    VITE_OIDC_DISCOVERY_URL: "",
    VITE_OIDC_CLIENT_ID: settings.OIDC_WEB_CLIENT_ID ?? "",
    VITE_OIDC_RESOURCE: settings.OIDC_AUDIENCE ?? "",
    VITE_OIDC_REDIRECT_URI: settings.OIDC_WEB_REDIRECT_URI ?? "",
    VITE_OIDC_SCOPE: "openid",
    VITE_SCHOLARSHIP_FIXTURES: "disabled",
  };
  run("node_modules/typescript/bin/tsc", ["--noEmit"], adminDir, web);
  run("node_modules/vite/bin/vite.js", ["build"], adminDir, web);

  const args = ["deploy"];
  if (publish) {
    args.push("--secrets-file", secretsFile);
    const keys = ["OIDC_ISSUER", "OIDC_AUDIENCE", "OIDC_SIGNING_ALG", "OIDC_JWKS_URL", "B2_ENDPOINT", "B2_REGION", "B2_BUCKET"];
    for (const key of keys) args.push("--var", `${key}:${settings[key]}`);
    args.push("--var", `OIDC_CLIENT_IDS:${[settings.OIDC_WEB_CLIENT_ID, settings.OIDC_ANDROID_CLIENT_ID].filter(Boolean).join(",")}`);
    args.push("--var", "SCHOLARSHIP_FIXTURES:disabled");
    args.push("--var", "ERP_MODE:college-erp");
  } else {
    args.push("--dry-run", "--outdir", ".wrangler/deployment-check");
  }
  run("node_modules/wrangler/bin/wrangler.js", args, apiDir,
    publish ? { ...process.env, CLOUDFLARE_ACCOUNT_ID: settings.CLOUDFLARE_ACCOUNT_ID } : process.env);
  console.log(publish ? "Shared Worker deployment completed." : "Shared Worker build and deployment dry run passed.");
} catch (error) {
  console.error("Shared Worker setup failed.", infrastructureError(error));
  process.exitCode = 1;
}
