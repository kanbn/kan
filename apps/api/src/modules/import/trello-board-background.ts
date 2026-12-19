import { createLogger } from "@kan/logger";
import {
  deleteObject,
  getObjectBytes,
  getObjectMetadata,
  putObject,
} from "@kan/shared/utils";

import type { BoardBackgroundPreviewStorage } from "../board/board-background-preview.js";
import {
  deleteBoardBackgroundObjects,
  ensureBoardBackgroundPreviews,
} from "../board/board-background-preview.js";
import {
  acquireTrelloMediaSlot,
  readTrelloImage,
  stripTrelloMediaCredentials,
} from "./trello-media.js";

const logger = createLogger("trello-board-background");
const allowedHosts = new Set([
  "d2k1ftgv7pobq7.cloudfront.net",
  "trello-backgrounds.s3.amazonaws.com",
]);
const createStorage = (): BoardBackgroundPreviewStorage => ({
  headObject: getObjectMetadata,
  getObject: getObjectBytes,
  putObject,
  deleteObject,
});

const assertAllowedUrl = (sourceUrl: string) => {
  let url: URL;
  try {
    url = new URL(sourceUrl);
  } catch (error) {
    throw new Error("Trello background URL is invalid", { cause: error });
  }

  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    !allowedHosts.has(url.hostname)
  )
    throw new Error("Trello background URL is not on an allowed CDN");

  stripTrelloMediaCredentials(url);
  return url;
};

export const importTrelloBoardBackground = async (args: {
  bucket: string;
  boardPublicId: string;
  sourceUrl: string;
  targetKey: string;
  fetcher?: typeof fetch;
  storage?: BoardBackgroundPreviewStorage;
}) => {
  const url = assertAllowedUrl(args.sourceUrl);
  const fetcher = args.fetcher ?? fetch;
  const storage = args.storage ?? createStorage();
  const releaseImportSlot = await acquireTrelloMediaSlot();

  try {
    const response = await fetcher(url, {
      redirect: "error",
      signal: AbortSignal.timeout(60_000),
    });
    const { body, contentType } = await readTrelloImage(
      response,
      "Trello background",
    );

    try {
      await storage.putObject(
        args.bucket,
        args.targetKey,
        body,
        contentType ?? "application/octet-stream",
      );
      await ensureBoardBackgroundPreviews({
        bucket: args.bucket,
        boardPublicId: args.boardPublicId,
        s3Key: args.targetKey,
        storage,
      });
    } catch (error) {
      await cleanupTrelloBoardBackground({
        bucket: args.bucket,
        boardPublicId: args.boardPublicId,
        s3Key: args.targetKey,
        storage,
      });
      throw error;
    }

    return args.targetKey;
  } finally {
    releaseImportSlot();
  }
};

export const cleanupTrelloBoardBackground = async (
  args: Parameters<typeof deleteBoardBackgroundObjects>[0],
) => {
  const deletions = await deleteBoardBackgroundObjects(args);
  for (const { key, result } of deletions) {
    if (result?.status === "rejected")
      logger.warn(
        { err: result.reason, key, boardPublicId: args.boardPublicId },
        "Failed to clean up a Trello board background import",
      );
  }
};
