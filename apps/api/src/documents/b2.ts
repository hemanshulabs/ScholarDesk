export interface DocumentStorage {
  putPdf(key: string, bytes: Uint8Array): Promise<void>;
  getPdf(key: string): Promise<Uint8Array | null>;
}

export interface B2Config {
  endpoint: string; // e.g. https://s3.us-east-005.backblazeb2.com
  region: string;   // e.g. us-east-005
  bucket: string;   // e.g. scholardesk
  keyId: string;
  applicationKey: string;
}

const enc = new TextEncoder();

async function sha256Hex(data: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new Uint8Array(data));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmac(key: Uint8Array | ArrayBuffer, data: string): Promise<ArrayBuffer> {
  const keyBytes = key instanceof ArrayBuffer ? key : new Uint8Array(key);
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", cryptoKey, enc.encode(data));
}

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function encodeKeyPath(key: string): string {
  return key.split("/").map(encodeURIComponent).join("/");
}

async function signedRequest(
  config: B2Config,
  method: "PUT" | "GET",
  key: string,
  body?: Uint8Array,
): Promise<Response> {
  const base = config.endpoint.replace(/\/$/, "");
  const url = new URL(`${base}/${encodeURIComponent(config.bucket)}/${encodeKeyPath(key)}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = body ? await sha256Hex(body) : await sha256Hex(new Uint8Array(0));

  const canonicalHeadersList: Array<[string, string]> = [
    ["host", url.host],
    ["x-amz-content-sha256", payloadHash],
    ["x-amz-date", amzDate],
  ];
  if (method === "PUT") {
    canonicalHeadersList.unshift(["content-type", "application/pdf"]);
  }
  canonicalHeadersList.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalHeaders = canonicalHeadersList.map(([k, v]) => `${k}:${v}\n`).join("");
  const signedHeaders = canonicalHeadersList.map(([k]) => k).join(";");
  const canonicalRequest = [
    method,
    url.pathname,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    await sha256Hex(enc.encode(canonicalRequest)),
  ].join("\n");

  const kDate = await hmac(enc.encode(`AWS4${config.applicationKey}`), dateStamp);
  const kRegion = await hmac(kDate, config.region);
  const kService = await hmac(kRegion, "s3");
  const kSigning = await hmac(kService, "aws4_request");
  const signature = toHex(await hmac(kSigning, stringToSign));

  const headers: Record<string, string> = {
    Authorization: `AWS4-HMAC-SHA256 Credential=${config.keyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (method === "PUT") {
    headers["Content-Type"] = "application/pdf";
  }

  return fetch(url.toString(), { method, headers, body: body ? new Uint8Array(body) : undefined });
}

export function createB2Storage(config: B2Config): DocumentStorage {
  return {
    async putPdf(key, bytes) {
      const res = await signedRequest(config, "PUT", key, bytes);
      if (!res.ok) {
        throw new Error(`Backblaze B2 upload failed with status ${res.status}`);
      }
    },
    async getPdf(key) {
      const res = await signedRequest(config, "GET", key);
      if (res.status === 404) return null;
      if (!res.ok) {
        throw new Error(`Backblaze B2 read failed with status ${res.status}`);
      }
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}
