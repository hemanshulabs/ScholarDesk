import { neon } from "@neondatabase/serverless";
import { postgresAccountStore } from "./accounts.ts";
import { postgresApplicationStore } from "./applications/store.ts";
import { authenticate, isSigningAlgorithm } from "./auth.ts";
import { createB2Storage } from "./documents/b2.ts";
import { postgresDocumentStore } from "./documents/store.ts";
import { createErpProvider } from "./erp/provider.ts";
import { capStore } from "./erp/cap.ts";
import { postgresStudentStore } from "./erp/store.ts";
import { postgresStore } from "./foundation.ts";
import { handle } from "./handler.ts";
import { postgresReportStore } from "./reports/store.ts";
import { postgresSchemeStore } from "./schemes/store.ts";

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, () => {
      const {
        DATABASE_URL, OIDC_ISSUER, OIDC_AUDIENCE, OIDC_JWKS_URL, OIDC_SIGNING_ALG, OIDC_CLIENT_IDS,
      } = env;
      if (!DATABASE_URL || !OIDC_ISSUER || !OIDC_AUDIENCE || !OIDC_JWKS_URL ||
          !isSigningAlgorithm(OIDC_SIGNING_ALG)) return null;

      const clientIds = new Set(OIDC_CLIENT_IDS.split(",").map((id) => id.trim()).filter(Boolean));
      if (!clientIds.size) return null;
      const issuerUrl = new URL(OIDC_ISSUER);
      const audienceUrl = new URL(OIDC_AUDIENCE);
      const jwksUrl = new URL(OIDC_JWKS_URL);
      if ([issuerUrl, audienceUrl, jwksUrl].some(
        (url) => url.protocol !== "https:" || url.username || url.password || url.hash,
      )) return null;
      if (audienceUrl.href.replace(/\/$/, "") === issuerUrl.href.replace(/\/$/, "")) return null;

      const config = {
        issuer: OIDC_ISSUER, audience: OIDC_AUDIENCE, jwksUrl,
        algorithm: OIDC_SIGNING_ALG, clientIds,
      };
      const connection = neon(DATABASE_URL);
      const query = (text: string, values: unknown[]) => connection.query(text, values);
      const documentStorage =
        env.B2_ENDPOINT && env.B2_REGION && env.B2_BUCKET && env.B2_KEY_ID && env.B2_APPLICATION_KEY
          ? createB2Storage({
              endpoint: env.B2_ENDPOINT,
              region: env.B2_REGION,
              bucket: env.B2_BUCKET,
              keyId: env.B2_KEY_ID,
              applicationKey: env.B2_APPLICATION_KEY,
            })
          : undefined;
      return {
        authenticate: (incoming) => authenticate(incoming, config),
        store: postgresStore(query),
        accountStore: postgresAccountStore(query),
        studentStore: postgresStudentStore(query),
        cap: capStore(query),
        documentStore: postgresDocumentStore(query),
        schemeStore: postgresSchemeStore(query),
        applicationStore: postgresApplicationStore(query),
        reportStore: postgresReportStore(query),
        documentStorage,
        erpProvider: createErpProvider(env.ERP_MODE),
      };
    }, env.SCHOLARSHIP_FIXTURES === "enabled");
  },
};
