const maxSourceBytes = 50 * 1024 * 1024;
const maxConcurrentImports = 2;
const allowedContentTypes = new Set([
  "application/octet-stream",
  "binary/octet-stream",
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

let activeImports = 0;
const pendingImports: (() => void)[] = [];

export const acquireTrelloMediaSlot = async () => {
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

export const stripTrelloMediaCredentials = (url: URL) => {
  for (const key of ["key", "token"]) {
    if (url.searchParams.has(key)) url.searchParams.delete(key);
  }
};

const readBoundedBody = async (response: Response, description: string) => {
  if (!response.body) throw new Error(`${description} response has no body`);

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  const stream = response.body as unknown as AsyncIterable<Uint8Array>;

  for await (const chunk of stream) {
    totalBytes += chunk.byteLength;
    if (totalBytes > maxSourceBytes)
      throw new Error(`${description} exceeds the 50 MiB limit`);
    chunks.push(chunk);
  }

  if (totalBytes === 0) throw new Error(`${description} is empty`);

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return body;
};

export const isValidTrelloMediaSize = (bytes: number | null | undefined) =>
  typeof bytes !== "number" || (bytes > 0 && bytes <= maxSourceBytes);

export const readTrelloImage = async (
  response: Response,
  description: string,
) => {
  const contentType = response.headers
    .get("content-type")
    ?.split(";", 1)[0]
    ?.trim()
    .toLowerCase();
  try {
    if (!response.ok)
      throw new Error(`${description} returned HTTP ${response.status}`);

    const declaredLength = Number(response.headers.get("content-length"));
    if (declaredLength > maxSourceBytes)
      throw new Error(`${description} exceeds the 50 MiB limit`);

    if (contentType && !allowedContentTypes.has(contentType))
      throw new Error(`${description} is not a supported raster image`);
  } catch (error) {
    await response.body?.cancel();
    throw error;
  }

  return { body: await readBoundedBody(response, description), contentType };
};
