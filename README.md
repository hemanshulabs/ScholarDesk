# ScholarDesk

ScholarDesk is an Android scholarship management app for K. K. Wagh Polytechnic, Nashik. This workspace includes the sign-in, access, and academic-year foundation. See [AGENTS.md](AGENTS.md) for the implementation plan and project requirements.

## Workspace

| Directory | Purpose |
| --- | --- |
| [apps/mobile](apps/mobile) | Flutter and Dart Android app with package ID `com.scholardesk.mobile` |
| [apps/api](apps/api) | TypeScript API on Cloudflare Workers with Wrangler |
| [apps/admin](apps/admin) | React and TypeScript admin web app using Vite |
| [packages/database](packages/database) | Neon PostgreSQL connectivity check and migration directory |
| [.agent](.agent) | Coding-agent instructions, plan, and feature backlog |

## Run locally

Use Node.js 22.12 or later on the 22.x line, or Node.js 24 or later. For Android, install Flutter with Dart 3.11 or later within the 3.x line, plus the Android SDK and an emulator or device.

Install the JavaScript dependencies from the repository root.

```powershell
npm ci
```

Start the API and the admin app in separate terminals at the repository root.

```powershell
npm run dev:api
```

```powershell
npm run dev:admin
```

- Worker health endpoint at [localhost:8787/api/health](http://localhost:8787/api/health).
- Admin panel at [localhost:5173](http://localhost:5173). Its Vite proxy uses `SCHOLARDESK_API_ORIGIN` from the ignored admin environment file when set and otherwise uses the local Worker.

Run Android from an emulator with the Worker already running.

```powershell
Set-Location apps/mobile
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8787
```

For a USB-connected Android device, use `adb reverse tcp:8787 tcp:8787` and set `API_BASE_URL=http://127.0.0.1:8787`. Use an HTTPS API origin for release builds.

## Neon and Backblaze configuration

The local health endpoint reports Worker availability. It does not query cloud services.

- For a read-only Neon connection check, copy [packages/database/.env.example](packages/database/.env.example) to `packages/database/.env`, set `DATABASE_URL` from a development branch, and run `npm run db:check` at the root. Store reviewed schema changes in [packages/database/migrations](packages/database/migrations).
- The Worker uses a restricted Neon login with account lookup and academic-year access. The database-owner connection in `packages/database/.env` is for migration and account provisioning.
- Keep cloud credentials on the server. Use Wrangler secrets for deployed credential values. Keep local credentials in the ignored environment files.

## Shared API deployment

Development and production use one Cloudflare Worker named `scholardesk-api`. It serves the admin web app and the `/api/*` routes on the same origin, using one Neon branch and one private Backblaze bucket. The shared build disables fixture screens and routes. Local synthetic testing remains separate from the shared data.

| File | Values |
| --- | --- |
| `.env.deploy.local` | Cloudflare account ID, public HTTPS Worker origin, Neon branch ID, OAuth issuer and JWKS URL, API audience, public client IDs, exact hosted web callback, B2 endpoint, region, and bucket name. See [.env.deploy.example](.env.deploy.example). |
| `apps/api/.env.deploy.secrets` | Restricted Neon `DATABASE_URL`, B2 application key ID and key. See [the secrets template](apps/api/.env.deploy.secrets.example). |

Use a private Backblaze bucket and a standard read/write application key limited to that bucket. Enter the S3 endpoint as `https://s3.<region>.backblazeb2.com`. A local Wrangler OAuth sign-in is sufficient for local deployment. Unattended deployments use an account-scoped `CLOUDFLARE_API_TOKEN` from the automation environment. [Backblaze credentials](https://www.backblaze.com/docs/cloud-storage-get-started-with-a-backblaze-integration) · [Wrangler identity and scopes](https://developers.cloudflare.com/workers/wrangler/commands/general/#whoami)

```powershell
npm run deploy:check
npm run storage:check
```

`deploy:check` builds the shared admin bundle and packages the Worker without uploading it. `storage:check` verifies the bucket ACL. Pass `-- --roundtrip` to write and read one synthetic object and remove its exact B2 version.

Once the shared Worker origin and Backblaze settings are confirmed, `npm run deploy:api` checks the database role and bucket privacy, builds the admin, and uploads the single Worker with its secrets. Register the exact hosted OAuth callback and update Neon's trusted domain, login page, and consent page to that origin. Keep the localhost callback on the same client for local web development. Set `SCHOLARDESK_API_ORIGIN` in the admin development environment and use that same HTTPS origin for Flutter's `API_BASE_URL`. [Workers static assets](https://developers.cloudflare.com/workers/static-assets/binding/) · [Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

## Configure the foundation

Use Managed Better Auth with Neon's OAuth Provider on the approved development branch. The Android and web clients use Authorization Code with PKCE and ask for a token for the ScholarDesk API through the OAuth `resource` parameter. Verify native client registration and the discovery document on that branch before sharing builds. [Neon OAuth Provider](https://neon.com/faqs?a=78358dfe-bb15-46f1-be0d-cd4fe012b2b6) · [OAuth resource configuration](https://better-auth.com/docs/plugins/oauth-provider/tokens)

### Configure the provider pages

The admin app serves [sign-in](http://localhost:5173/auth/login) and [consent](http://localhost:5173/auth/consent). Set `VITE_NEON_AUTH_URL` to the public Auth URL for the branch in the ignored admin environment file. The pages complete requests generated by the provider. Opening the URLs directly shows how to restart an authorization request.

For local web testing, enable localhost access on the same Neon branch, then enter these values under **Settings → Better Auth → OAuth provider**. [Neon setup instructions](https://neon.com/docs/auth/guides/plugins/oauth-provider#enable-the-oauth-provider)

| Neon field | Local value |
| --- | --- |
| Login page URL | `http://localhost:5173/auth/login` |
| Consent page URL | `http://localhost:5173/auth/consent` |
| Resource URLs | An HTTPS identifier for the ScholarDesk development API, for example `https://scholardesk.example/api`. Use the same string for the clients' resource and the Worker's audience. |

For an HTTPS deployment, add the deployed origin as a trusted domain. Serve the app's index for both auth paths and apply the response headers specified in [apps/admin/public/_headers](apps/admin/public/_headers) if the host uses a different header format.

### Register clients and configure access

1. Apply [001_foundation.sql](packages/database/migrations/001_foundation.sql) to the approved Neon development branch. Provision test accounts in `scholardesk.accounts` using the exact issuer and verified API access-token subject. Use the appropriate role from `admin`, `student`, `verifier`, and `hod`.
2. Register the web public OAuth client with PKCE and grant it access to the ScholarDesk API resource. The current dev client uses `http://localhost:5173` as its callback. Set `VITE_OIDC_REDIRECT_URI` to the exact registered URL, including its trailing slash only when the registration has one. Android registration follows once its verified HTTPS App Link is implemented. Neon managed clients reject the custom scheme currently in Flutter. [Neon redirect URI rules](https://neon.com/docs/auth/guides/plugins/oauth-provider#redirect-uri-rules)
3. Configure the Worker through [apps/api/.dev.vars.example](apps/api/.dev.vars.example). Set `DATABASE_URL`, `OIDC_ISSUER`, `OIDC_AUDIENCE` to the ScholarDesk API resource, `OIDC_JWKS_URL`, `OIDC_SIGNING_ALG` to the branch's signing algorithm, and `OIDC_CLIENT_IDS` to the two approved public client IDs separated by commas. The Worker supports `EdDSA`, `ES256`, and `RS256`, with one configured per environment. It requires an `at+jwt` token with an approved `azp` client claim and verifies the issuer, audience, signature, and expiry. The protected routes return 503 without the required settings. The health route remains available.
4. Configure the admin app using [apps/admin/.env.example](apps/admin/.env.example). Set the web client ID, issuer, and resource. For Android, pass `OIDC_CLIENT_ID`, `OIDC_ISSUER`, and `OIDC_RESOURCE` through `--dart-define`. In both clients, set the resource to exactly the Worker's `OIDC_AUDIENCE`. Set `VITE_OIDC_DISCOVERY_URL` or `OIDC_DISCOVERY_URL` when the branch supplies an explicit discovery URL. Use an HTTPS `API_BASE_URL` on Android for authenticated requests.

Both clients clear their local sign-in state on sign-out or expiry. The Worker checks account status on each request. Existing signed tokens can remain valid until expiry while their account is enabled. [OAuth resource server verification](https://better-auth.com/docs/plugins/oauth-provider/resource-server)

## Checks

```powershell
npm run typecheck
npm run build:admin
npm run test:foundation
Set-Location apps/mobile
flutter analyze
flutter build apk --debug --dart-define=API_BASE_URL=http://10.0.2.2:8787
```

The foundation test uses synthetic signed tokens and a local PostgreSQL-compatible database. Live Neon Auth and Neon PostgreSQL verification require the environments in [the foundation decisions](.agent/foundation.md).
