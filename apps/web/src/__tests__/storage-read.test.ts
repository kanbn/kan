import { Readable, Writable } from "node:stream";
import type { GetObjectCommand } from "@aws-sdk/client-s3";
import type { NextApiRequest, NextApiResponse } from "next";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as sharedUtils from "@kan/shared/utils";

import handler from "../pages/api/storage/read";

const { send, destroy } = vi.hoisted(() => ({
  send: vi.fn<(command: GetObjectCommand) => Promise<unknown>>(),
  destroy: vi.fn(),
}));

vi.mock("@kan/shared/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof sharedUtils>()),
  createS3Client: () => ({ send, destroy }),
}));

function request(
  query: Record<string, string>,
  headers: Record<string, string> = {},
) {
  return { method: "GET", query, headers } as unknown as NextApiRequest;
}

function response() {
  const chunks: Buffer[] = [];
  const headers = new Map<string, string>();
  const stream = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk);
      callback();
    },
  });
  const res = Object.assign(stream, {
    statusCode: 200,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    setHeader(name: string, value: string | number) {
      headers.set(name.toLowerCase(), String(value));
      return this;
    },
  }) as unknown as NextApiResponse;
  return { res, chunks, headers };
}

const key = "workspace/card/image +#.png";

async function attachmentLink(expiresIn = 60, filename?: string) {
  const link = await sharedUtils.generateAttachmentUrl(
    key,
    expiresIn,
    filename,
  );
  if (!link) throw new Error("Missing attachment URL");
  return new URL(link);
}

describe("GET /api/storage/read", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("S3_READ_MODE", "proxy");
    vi.stubEnv("BETTER_AUTH_SECRET", "test-secret");
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "http://kan.local:3000");
    vi.stubEnv("NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME", "attachments");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("streams a signed image preview from the configured attachment bucket", async () => {
    const link = await attachmentLink();
    expect(link.origin).toBe("http://kan.local:3000");
    expect(link.pathname).toBe("/api/storage/read");

    const { res, chunks, headers } = response();
    send.mockResolvedValue({
      Body: Readable.from([Buffer.from("image")]),
      ContentType: "image/png",
      ContentLength: 5,
    });
    await handler(
      request({ ...Object.fromEntries(link.searchParams), bucket: "other" }),
      res,
    );

    expect(res.statusCode).toBe(200);
    expect(Buffer.concat(chunks).toString()).toBe("image");
    expect(headers.get("content-disposition")).toBe("inline");
    expect(headers.get("content-security-policy")).toBe("sandbox");
    expect(headers.get("cache-control")).toBe("private, no-store");
    expect(send.mock.calls[0]?.[0].input).toMatchObject({
      Bucket: "attachments",
      Key: key,
    });
    expect(destroy).toHaveBeenCalledOnce();
  });

  it("returns a 128px WebP thumbnail without caching the signed response", async () => {
    const link = await attachmentLink();
    const original = await sharp({
      create: {
        width: 640,
        height: 480,
        channels: 3,
        background: "blue",
      },
    })
      .png()
      .toBuffer();
    send.mockResolvedValue({
      Body: Readable.from([original]),
      ContentType: "image/png",
      ContentLength: original.length,
    });

    const { res, chunks, headers } = response();
    await handler(
      request({ ...Object.fromEntries(link.searchParams), thumbnail: "1" }),
      res,
    );

    expect(res.statusCode).toBe(200);
    expect(headers.get("content-type")).toBe("image/webp");
    expect(headers.get("cache-control")).toBe("private, no-store");
    expect(headers.has("accept-ranges")).toBe(false);
    const thumbnail = Buffer.concat(chunks);
    expect(thumbnail.byteLength).toBeLessThan(original.byteLength);
    expect(await sharp(thumbnail).metadata()).toMatchObject({
      format: "webp",
      width: 128,
      height: 128,
    });
    expect(send.mock.calls[0]?.[0].input.Key).toBe(key);
  });

  it("rejects expired thumbnails and does not transform downloads or ranges", async () => {
    const valid = Object.fromEntries((await attachmentLink()).searchParams);
    const expired = Object.fromEntries((await attachmentLink(-1)).searchParams);
    const download = Object.fromEntries(
      (await attachmentLink(60, "image.png")).searchParams,
    );
    for (const [query, status] of [
      [expired, 403],
      [download, 400],
    ] as const) {
      const { res } = response();
      await handler(request({ ...query, thumbnail: "1" }), res);
      expect(res.statusCode).toBe(status);
    }

    const { res } = response();
    await handler(
      request({ ...valid, thumbnail: "1" }, { range: "bytes=0-3" }),
      res,
    );
    expect(res.statusCode).toBe(416);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects unsupported, invalid, and oversized thumbnail sources", async () => {
    const link = await attachmentLink();
    const query = { ...Object.fromEntries(link.searchParams), thumbnail: "1" };
    for (const [contentType, contentLength, status] of [
      ["image/svg+xml", 5, 415],
      ["image/png", 5, 415],
      ["image/png", 17 * 1024 * 1024, 413],
    ] as const) {
      send.mockResolvedValueOnce({
        Body: Readable.from([Buffer.from("image")]),
        ContentType: contentType,
        ContentLength: contentLength,
      });
      const { res } = response();
      await handler(request(query), res);
      expect(res.statusCode).toBe(status);
    }
  });

  it("returns a partial download with the original filename", async () => {
    const filename = `démo "print" (Bob's).png`;
    const link = await attachmentLink(60, filename);
    const { res, chunks, headers } = response();
    send.mockResolvedValue({
      Body: Readable.from([Buffer.from("part")]),
      ContentType: "image/png",
      ContentRange: "bytes 0-3/100",
      ContentLength: 4,
    });
    await handler(
      request(Object.fromEntries(link.searchParams), { range: "bytes=0-3" }),
      res,
    );

    expect(res.statusCode).toBe(206);
    expect(headers.get("content-range")).toBe("bytes 0-3/100");
    expect(headers.get("content-disposition")).toBe(
      "attachment; filename=\"d_mo _print_ (Bob's).png\"; filename*=UTF-8''d%C3%A9mo%20%22print%22%20%28Bob%27s%29.png",
    );
    expect(Buffer.concat(chunks).toString()).toBe("part");
    expect(send.mock.calls[0]?.[0].input.Range).toBe("bytes=0-3");
  });

  it("rejects unsigned, expired and modified links before contacting S3", async () => {
    const valid = Object.fromEntries((await attachmentLink()).searchParams);
    const expired = Object.fromEntries((await attachmentLink(-1)).searchParams);
    for (const query of [
      { key },
      expired,
      { ...valid, key: "another/file" },
      { ...valid, filename: "other.png" },
      { ...valid, expires: String(Number(valid.expires) + 60) },
    ]) {
      const { res } = response();
      await handler(request(query), res);
      expect(res.statusCode).toBe(403);
    }

    vi.stubEnv("NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME", "other");
    const { res } = response();
    await handler(request(valid), res);
    expect(res.statusCode).toBe(403);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects multi-range requests and disables the route in direct mode", async () => {
    const query = Object.fromEntries((await attachmentLink()).searchParams);
    const invalid = response();
    await handler(request(query, { range: "bytes=0-3,5-8" }), invalid.res);
    expect(invalid.res.statusCode).toBe(416);

    vi.stubEnv("S3_READ_MODE", undefined);
    const direct = response();
    await handler(request(query), direct.res);
    expect(direct.res.statusCode).toBe(404);
    expect(send).not.toHaveBeenCalled();
  });
});
