import { ATTACHMENT_READ_PATH } from "../constants";
import { env } from "../env";

export const isAttachmentReadProxyEnabled = () =>
  process.env.S3_READ_MODE === "proxy";

const encoder = new TextEncoder();
const encodeRead = (
  bucket: string,
  key: string,
  expires: number,
  filename?: string,
) =>
  encoder.encode(
    JSON.stringify(["attachment-read-v1", bucket, key, expires, filename]),
  );

function signingKey(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function createAttachmentReadUrl(
  bucket: string,
  key: string,
  expiresIn: number,
  filename?: string,
) {
  const baseUrl = env("NEXT_PUBLIC_BASE_URL");
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!baseUrl || !secret) {
    throw new Error(
      "NEXT_PUBLIC_BASE_URL and BETTER_AUTH_SECRET are required for attachment read proxying",
    );
  }

  const expires = Math.floor(Date.now() / 1000) + expiresIn;
  const signature = await crypto.subtle.sign(
    "HMAC",
    await signingKey(secret),
    encodeRead(bucket, key, expires, filename),
  );

  const url = new URL(ATTACHMENT_READ_PATH, baseUrl);
  url.searchParams.set("key", key);
  url.searchParams.set("expires", String(expires));
  url.searchParams.set("signature", Buffer.from(signature).toString("hex"));
  if (filename !== undefined) url.searchParams.set("filename", filename);
  return url.toString();
}

export async function verifyAttachmentRead(
  bucket: string,
  key: string,
  expires: string,
  signature: string,
  filename?: string,
) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (
    !secret ||
    !/^\d{10}$/.test(expires) ||
    !/^[0-9a-f]{64}$/.test(signature)
  ) {
    return false;
  }

  const expiresAt = Number(expires);
  if (expiresAt <= Math.floor(Date.now() / 1000)) return false;

  return crypto.subtle.verify(
    "HMAC",
    await signingKey(secret),
    Uint8Array.from(Buffer.from(signature, "hex")),
    encodeRead(bucket, key, expiresAt, filename),
  );
}
