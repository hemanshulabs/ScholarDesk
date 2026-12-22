import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseEnv } from "node:util";
import { DeleteObjectCommand, GetBucketAclCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export class SetupError extends Error {}

function storageClient(settings, secrets) {
  const { B2_ENDPOINT, B2_REGION, B2_BUCKET } = settings;
  if (!B2_REGION || !B2_BUCKET || B2_ENDPOINT?.replace(/\/$/, "") !== `https://s3.${B2_REGION}.backblazeb2.com`) {
    throw new SetupError("Set B2_ENDPOINT, B2_REGION, and B2_BUCKET to the matching Backblaze bucket settings.");
  }
  if (!secrets.B2_KEY_ID || !secrets.B2_APPLICATION_KEY) {
    throw new SetupError("Set B2_KEY_ID and B2_APPLICATION_KEY in apps/api/.env.deploy.secrets.");
  }
  return new S3Client({
    endpoint: B2_ENDPOINT,
    region: B2_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: secrets.B2_KEY_ID, secretAccessKey: secrets.B2_APPLICATION_KEY },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

export async function checkBackblaze(settings, secrets, { roundtrip = false } = {}) {
  const s3 = storageClient(settings, secrets);
  const Bucket = settings.B2_BUCKET;
  const send = (command) => s3.send(command, { abortSignal: AbortSignal.timeout(15000) });
  try {
    const acl = await send(new GetBucketAclCommand({ Bucket }));
    const owner = acl.Owner?.ID;
    if (!owner || !acl.Grants?.length || acl.Grants.some(({ Grantee }) =>
      Grantee?.Type !== "CanonicalUser" || Grantee.ID !== owner
    )) {
      throw new SetupError("Backblaze bucket privacy could not be confirmed.");
    }
    if (!roundtrip) return;

    const Key = `_infra-checks/${randomUUID()}.txt`;
    const sample = "ScholarDesk storage check\n";
    const { VersionId } = await send(new PutObjectCommand({ Bucket, Key, Body: sample, ContentType: "text/plain" }));
    if (!VersionId) throw new SetupError("The storage check object returned no version ID. Check the _infra-checks prefix.");
    try {
      const file = await send(new GetObjectCommand({ Bucket, Key, VersionId }));
      assert.equal(await file.Body?.transformToString(), sample, "Storage read-back did not match the fixture.");
    } finally {
      await send(new DeleteObjectCommand({ Bucket, Key, VersionId }));
    }
  } finally {
    s3.destroy();
  }
}

export async function readDeploymentEnv(relativePath) {
  const path = fileURLToPath(new URL(relativePath, import.meta.url));
  try {
    return parseEnv(await readFile(path, "utf8"));
  } catch {
    throw new SetupError(`Missing or unreadable deployment settings at ${relativePath}.`);
  }
}

export function infrastructureError(error) {
  if (error instanceof SetupError) return error.message;
  return error instanceof Error ? error.name : "Unknown infrastructure error.";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const roundtrip = process.argv.includes("--roundtrip");
  try {
    const settings = await readDeploymentEnv("../.env.deploy.local");
    const secrets = await readDeploymentEnv("../apps/api/.env.deploy.secrets");
    await checkBackblaze(settings, secrets, { roundtrip });
    console.log(roundtrip ? "Backblaze bucket is private. Fixture write, read, and version cleanup passed."
      : "Backblaze credentials and private bucket ACL verified.");
  } catch (error) {
    console.error("Backblaze verification failed.", infrastructureError(error));
    process.exitCode = 1;
  }
}
