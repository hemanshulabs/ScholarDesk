import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";

export function isSigningAlgorithm(value: string): value is "EdDSA" | "ES256" | "RS256" {
  return value === "EdDSA" || value === "ES256" || value === "RS256";
}

export type Credentials = {
  issuer: string;
  audience: string;
  jwksUrl: URL;
  algorithm: "EdDSA" | "ES256" | "RS256";
  clientIds: ReadonlySet<string>;
};

export type Identity = { issuer: string; subject: string };

export async function authenticate(
  request: Request,
  config: Credentials,
  keys: JWTVerifyGetKey = createRemoteJWKSet(config.jwksUrl, { timeoutDuration: 3000 }),
): Promise<Identity | null> {
  const match = request.headers.get("Authorization")?.match(/^Bearer ([\w.-]+)$/i);
  if (!match) return null;

  try {
    const { payload } = await jwtVerify(match[1], keys, {
      issuer: config.issuer,
      audience: config.audience,
      algorithms: [config.algorithm],
      typ: "at+jwt",
      requiredClaims: ["sub", "iat", "exp"],
    });
    const client = payload.client_id === undefined ? payload.azp : payload.client_id;
    if (typeof client !== "string" || !config.clientIds.has(client)) return null;
    if (payload.azp !== undefined && payload.azp !== client) return null;
    if (payload.cnf !== undefined) return null;
    if (typeof payload.sub !== "string" || !payload.sub.trim() || payload.sub.length > 255) return null;
    return { issuer: config.issuer, subject: payload.sub };
  } catch (error) {
    if (error instanceof errors.JWTInvalid ||
        error instanceof errors.JWSInvalid ||
        error instanceof errors.JWTExpired ||
        error instanceof errors.JWTClaimValidationFailed ||
        error instanceof errors.JWSSignatureVerificationFailed ||
        error instanceof errors.JWKSNoMatchingKey ||
        error instanceof errors.JOSEAlgNotAllowed) return null;
    throw error;
  }
}
