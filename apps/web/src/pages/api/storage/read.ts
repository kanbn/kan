import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { NextApiRequest, NextApiResponse } from "next";
import { GetObjectCommand, S3ServiceException } from "@aws-sdk/client-s3";

import { env } from "@kan/shared/env";
import {
  attachmentContentDisposition,
  createS3Client,
  isAttachmentReadProxyEnabled,
  verifyAttachmentRead,
} from "@kan/shared/utils";

export const config = { api: { responseLimit: false } };

const inlineImageTypes = new Set([
  "image/avif",
  "image/bmp",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/svg+xml",
  "image/webp",
  "image/x-icon",
  "image/vnd.microsoft.icon",
]);

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  res.setHeader("Cache-Control", "private, no-store");
  const bucket = env("NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME");
  if (!isAttachmentReadProxyEnabled() || !bucket) {
    res.status(404).end();
    return;
  }

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.status(405).end();
    return;
  }

  const { key, expires, signature, filename } = req.query;
  if (
    typeof key !== "string" ||
    !key ||
    typeof expires !== "string" ||
    typeof signature !== "string" ||
    (filename !== undefined && typeof filename !== "string") ||
    !(await verifyAttachmentRead(bucket, key, expires, signature, filename))
  ) {
    res.status(403).end();
    return;
  }

  const range = req.headers.range;
  if (range && !/^bytes=(?:\d+-\d*|\d*-\d+)$/.test(range)) {
    res.status(416).end();
    return;
  }

  const client = createS3Client();
  const abort = new AbortController();
  const cancel = () => abort.abort();
  res.once("close", cancel);
  try {
    const object = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key, Range: range }),
      { abortSignal: abort.signal },
    );
    res.off("close", cancel);
    if (!(object.Body instanceof Readable)) {
      res.status(502).end();
      return;
    }

    const contentType = object.ContentType ?? "application/octet-stream";
    const mediaType = contentType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
    res.setHeader("Content-Type", contentType);
    res.setHeader(
      "Content-Disposition",
      filename !== undefined
        ? attachmentContentDisposition(filename)
        : inlineImageTypes.has(mediaType)
          ? "inline"
          : "attachment",
    );
    res.setHeader("Content-Security-Policy", "sandbox");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Accept-Ranges", "bytes");
    if (object.ContentRange) {
      res.statusCode = 206;
      res.setHeader("Content-Range", object.ContentRange);
    }
    if (object.ContentLength !== undefined) {
      res.setHeader("Content-Length", object.ContentLength);
    }

    await pipeline(object.Body, res);
  } catch (error) {
    if (res.destroyed) return;
    if (res.headersSent) {
      res.destroy(error instanceof Error ? error : undefined);
      return;
    }

    const status =
      error instanceof S3ServiceException
        ? error.$metadata.httpStatusCode
        : undefined;
    res.status(status === 404 || status === 416 ? status : 502).end();
  } finally {
    res.off("close", cancel);
    client.destroy();
  }
}
