import type { TrelloCardCoverSource } from "@kan/server/utils/trello";
import { createLogger } from "@kan/logger";
import {
  deleteObject,
  getObjectBytes,
  getObjectMetadata,
  putObject,
} from "@kan/shared/utils";

import type { CardCoverPreviewStorage } from "../card/card-cover-preview.js";
import {
  deleteCardCoverObjects,
  ensureCardCoverPreviews,
} from "../card/card-cover-preview.js";

const logger = createLogger("trello-card-cover");

const maxSourceBytes = 50 * 1024 * 1024;
const maxConcurrentImports = 2;
const maxRedirects = 3;
const trelloHosts = new Set(["api.trello.com", "trello.com"]);
const trelloBackgroundHosts = new Set([
  "d2k1ftgv7pobq7.cloudfront.net",
  "trello-backgrounds.s3.amazonaws.com",
]);
const trelloRedirectHosts = new Set([
  ...trelloHosts,
  ...trelloBackgroundHosts,
  "trello-attachments.s3.amazonaws.com",
]);
const allowedContentTypes = new Set([
  "application/octet-stream",
  "binary/octet-stream",
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const redirectStatuses = new Set([301, 302, 303, 307, 308]);

let activeImports = 0;
const pendingImports: (() => void)[] = [];

const acquireImportSlot = async () => {
  if (activeImports === maxConcurrentImports) {
    await new Promise<void>((resolve) => pendingImports.push(resolve));
  } else {
    activeImports += 1;
  }

  return () => {
    const next = pendingImports.shift();
    if (next) next();
    else activeImports -= 1;
  };
};

const createStorage = (): CardCoverPreviewStorage => ({
  headObject: getObjectMetadata,
  getObject: getObjectBytes,
  putObject,
  deleteObject,
});

const stripCredentials = (url: URL) => {
  for (const key of ["key", "token"]) {
    if (url.searchParams.has(key)) url.searchParams.delete(key);
  }
};

const assertSourceUrl = (source: TrelloCardCoverSource) => {
  let url: URL;
  try {
    url = new URL(source.url);
  } catch (error) {
    throw new Error("Trello card cover URL is invalid", { cause: error });
  }

  if (url.protocol !== "https:" || (url.port && url.port !== "443"))
    throw new Error("Trello card cover URL must use HTTPS");
  if (url.username || url.password)
    throw new Error("Trello card cover URL must not contain credentials");

  stripCredentials(url);

  if (source.kind === "uploaded-background") {
    if (!trelloBackgroundHosts.has(url.hostname))
      throw new Error("Trello card cover URL is not on an allowed CDN");
    return url;
  }

  if (!isAttachmentDownloadUrl(url, source))
    throw new Error("Trello attachment URL does not match the selected cover");

  return url;
};

const isAttachmentDownloadUrl = (
  url: URL,
  source: Extract<TrelloCardCoverSource, { kind: "attachment" }>,
) => {
  const trelloIdPattern = /^[a-zA-Z0-9_-]+$/;
  if (
    !trelloHosts.has(url.hostname) ||
    !trelloIdPattern.test(source.cardId) ||
    !trelloIdPattern.test(source.attachmentId)
  )
    return false;

  const prefix = `/1/cards/${source.cardId}/attachments/${source.attachmentId}/download/`;
  const filename = url.pathname.slice(prefix.length);
  return (
    url.pathname.startsWith(prefix) &&
    filename.length > 0 &&
    !/\/|%2f|%5c/i.test(filename)
  );
};

const escapeOAuthValue = (value: string) =>
  value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');

const getAuthorization = (apiKey: string, token: string) =>
  `OAuth oauth_consumer_key="${escapeOAuthValue(apiKey)}", oauth_token="${escapeOAuthValue(token)}"`;

const fetchSource = async (args: {
  source: TrelloCardCoverSource;
  apiKey: string;
  token: string;
  fetcher: typeof fetch;
}) => {
  const initialUrl = assertSourceUrl(args.source);
  const signal = AbortSignal.timeout(60_000);
  let currentUrl = initialUrl;
  let leftInitialOrigin = false;

  for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount++) {
    const sendAuthorization =
      args.source.kind === "attachment" &&
      !leftInitialOrigin &&
      isAttachmentDownloadUrl(currentUrl, args.source);
    const response = await args.fetcher(currentUrl, {
      headers: sendAuthorization
        ? { Authorization: getAuthorization(args.apiKey, args.token) }
        : undefined,
      redirect: "manual",
      signal,
    });

    if (!redirectStatuses.has(response.status)) return response;
    await response.body?.cancel();
    if (redirectCount === maxRedirects)
      throw new Error("Trello card cover redirected too many times");

    const location = response.headers.get("location");
    if (!location)
      throw new Error("Trello card cover redirect has no location");

    const nextUrl = new URL(location, currentUrl);
    if (
      nextUrl.protocol !== "https:" ||
      (nextUrl.port && nextUrl.port !== "443") ||
      nextUrl.username ||
      nextUrl.password ||
      !trelloRedirectHosts.has(nextUrl.hostname)
    )
      throw new Error("Trello card cover redirected to an untrusted host");

    stripCredentials(nextUrl);
    leftInitialOrigin ||= nextUrl.origin !== initialUrl.origin;
    currentUrl = nextUrl;
  }

  throw new Error("Trello card cover redirect failed");
};

const readBoundedBody = async (response: Response) => {
  if (!response.body) throw new Error("Trello card cover response has no body");

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  const stream = response.body as unknown as AsyncIterable<Uint8Array>;

  for await (const chunk of stream) {
    totalBytes += chunk.byteLength;
    if (totalBytes > maxSourceBytes)
      throw new Error("Trello card cover exceeds the 50 MiB limit");
    chunks.push(chunk);
  }

  if (totalBytes === 0) throw new Error("Trello card cover is empty");

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return body;
};

export const importTrelloCardCover = async (args: {
  bucket: string;
  attachmentPublicId: string;
  source: TrelloCardCoverSource;
  targetKey: string;
  apiKey: string;
  token: string;
  fetcher?: typeof fetch;
  storage?: CardCoverPreviewStorage;
}) => {
  if (
    typeof args.source.bytes === "number" &&
    (args.source.bytes <= 0 || args.source.bytes > maxSourceBytes)
  )
    throw new Error("Trello card cover size is invalid or exceeds 50 MiB");

  const fetcher = args.fetcher ?? fetch;
  const storage = args.storage ?? createStorage();
  const releaseImportSlot = await acquireImportSlot();

  try {
    const response = await fetchSource({
      source: args.source,
      apiKey: args.apiKey,
      token: args.token,
      fetcher,
    });
    const responseContentType = response.headers
      .get("content-type")
      ?.split(";", 1)[0]
      ?.trim()
      .toLowerCase();
    try {
      if (!response.ok)
        throw new Error(`Trello card cover returned HTTP ${response.status}`);

      const declaredLength = Number(response.headers.get("content-length"));
      if (declaredLength > maxSourceBytes)
        throw new Error("Trello card cover exceeds the 50 MiB limit");

      if (responseContentType && !allowedContentTypes.has(responseContentType))
        throw new Error("Trello card cover is not a supported raster image");
    } catch (error) {
      await response.body?.cancel();
      throw error;
    }

    const body = await readBoundedBody(response);

    try {
      await storage.putObject(
        args.bucket,
        args.targetKey,
        body,
        responseContentType ?? "application/octet-stream",
      );
      const preview = await ensureCardCoverPreviews({
        bucket: args.bucket,
        attachmentPublicId: args.attachmentPublicId,
        s3Key: args.targetKey,
        storage,
      });
      const contentType =
        preview.sourceContentType ??
        responseContentType ??
        "application/octet-stream";

      if (contentType !== responseContentType)
        await storage.putObject(args.bucket, args.targetKey, body, contentType);

      return { contentType, size: body.byteLength };
    } catch (error) {
      await cleanupTrelloCardCover({
        bucket: args.bucket,
        attachmentPublicId: args.attachmentPublicId,
        s3Key: args.targetKey,
        storage,
      });
      throw error;
    }
  } finally {
    releaseImportSlot();
  }
};

export const cleanupTrelloCardCover = async (
  args: Parameters<typeof deleteCardCoverObjects>[0],
) => {
  const deletions = await deleteCardCoverObjects(args);
  for (const { key, result } of deletions) {
    if (result?.status === "rejected")
      logger.warn(
        { err: result.reason, key },
        "Failed to clean up a Trello card cover import",
      );
  }
};
