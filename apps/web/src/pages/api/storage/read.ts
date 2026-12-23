import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { NextApiRequest, NextApiResponse } from "next";
import { GetObjectCommand, S3ServiceException } from "@aws-sdk/client-s3";
import sharp from "sharp";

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

const thumbnailSize = 128;
const maxThumbnailSourceBytes = 16 * 1024 * 1024;
const maxThumbnailSourcePixels = 25_000_000;
const thumbnailSourceTypes = new Set([
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const thumbnailSourceFormats = new Set(["gif", "heif", "jpeg", "png", "webp"]);

async function sendThumbnail(
  res: NextApiResponse,
  source: Readable,
  mediaType: string,
  contentLength: number | undefined,
) {
  if (!thumbnailSourceTypes.has(mediaType)) {
    source.destroy();
    res.status(415).end();
    return;
  }
  if (contentLength !== undefined && contentLength > maxThumbnailSourceBytes) {
    source.destroy();
    res.status(413).end();
    return;
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of source as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > maxThumbnailSourceBytes) {
      res.status(413).end();
      return;
    }
    chunks.push(chunk);
  }

  let image: Buffer;
  try {
    const input = sharp(Buffer.concat(chunks, size), {
      limitInputPixels: maxThumbnailSourcePixels,
      pages: 1,
    });
    const { format } = await input.metadata();
    if (!thumbnailSourceFormats.has(format)) {
      res.status(415).end();
      return;
    }
    image = await input
      .rotate()
      .resize(thumbnailSize, thumbnailSize, {
        fit: "cover",
        withoutEnlargement: true,
      })
      .webp()
      .toBuffer();
  } catch {
    res.status(415).end();
    return;
  }

  res.setHeader("Content-Type", "image/webp");
  res.setHeader("Content-Disposition", "inline");
  res.setHeader("Content-Length", image.length);
  res.end(image);
}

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

  const { key, expires, signature, filename, thumbnail } = req.query;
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

  if (
    thumbnail !== undefined &&
    (thumbnail !== "1" || filename !== undefined)
  ) {
    res.status(400).end();
    return;
  }

  const range = req.headers.range;
  if (
    range &&
    (thumbnail !== undefined || !/^bytes=(?:\d+-\d*|\d*-\d+)$/.test(range))
  ) {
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
    if (!(object.Body instanceof Readable)) {
      res.status(502).end();
      return;
    }

    const contentType = object.ContentType ?? "application/octet-stream";
    const mediaType = contentType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
    res.setHeader("Content-Security-Policy", "sandbox");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (thumbnail === "1") {
      await sendThumbnail(res, object.Body, mediaType, object.ContentLength);
      return;
    }

    res.setHeader("Content-Type", contentType);
    res.setHeader(
      "Content-Disposition",
      filename !== undefined
        ? attachmentContentDisposition(filename)
        : inlineImageTypes.has(mediaType)
          ? "inline"
          : "attachment",
    );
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
