import { neon } from "@neondatabase/serverless";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("Set DATABASE_URL in packages/database/.env to check Neon connectivity.");
  process.exit(1);
}

try {
  const sql = neon(connectionString);
  await sql`SELECT 1`;
  console.log("Neon connectivity check passed.");
} catch {
  console.error("Neon connectivity check failed. Verify the branch, credentials, and network access.");
  process.exitCode = 1;
}
