import { afterEach, describe, expect, it } from "vitest";

import { createS3Client, withKeyPrefix } from "./s3";

const originalS3Region = process.env.S3_REGION;
const originalS3KeyPrefix = process.env.S3_KEY_PREFIX;

afterEach(() => {
  if (originalS3Region === undefined) {
    delete process.env.S3_REGION;
  } else {
    process.env.S3_REGION = originalS3Region;
  }
  if (originalS3KeyPrefix === undefined) {
    delete process.env.S3_KEY_PREFIX;
  } else {
    process.env.S3_KEY_PREFIX = originalS3KeyPrefix;
  }
});

describe("createS3Client", () => {
  it("defaults to us-east-1 when S3_REGION is unset", async () => {
    delete process.env.S3_REGION;

    const client = createS3Client();

    await expect(client.config.region()).resolves.toBe("us-east-1");
    client.destroy();
  });

  it("defaults to us-east-1 when S3_REGION is empty", async () => {
    process.env.S3_REGION = "";

    const client = createS3Client();

    await expect(client.config.region()).resolves.toBe("us-east-1");
    client.destroy();
  });

  it("uses S3_REGION when it is configured", async () => {
    process.env.S3_REGION = "eu-west-1";

    const client = createS3Client();

    await expect(client.config.region()).resolves.toBe("eu-west-1");
    client.destroy();
  });

  it("does not add optional checksums to presigned browser uploads", async () => {
    const client = createS3Client();

    await expect(client.config.requestChecksumCalculation()).resolves.toBe(
      "WHEN_REQUIRED",
    );
    client.destroy();
  });
});

describe("withKeyPrefix", () => {
  it("returns the key unchanged when S3_KEY_PREFIX is unset", () => {
    delete process.env.S3_KEY_PREFIX;

    expect(withKeyPrefix("user-id/avatar.png")).toBe("user-id/avatar.png");
  });

  it("returns the key unchanged when S3_KEY_PREFIX is empty", () => {
    process.env.S3_KEY_PREFIX = "";

    expect(withKeyPrefix("user-id/avatar.png")).toBe("user-id/avatar.png");
  });

  it("prepends S3_KEY_PREFIX as a folder", () => {
    process.env.S3_KEY_PREFIX = "kan";

    expect(withKeyPrefix("user-id/avatar.png")).toBe("kan/user-id/avatar.png");
  });

  it("ignores leading and trailing slashes in S3_KEY_PREFIX", () => {
    process.env.S3_KEY_PREFIX = "/apps/kan/";

    expect(withKeyPrefix("user-id/avatar.png")).toBe(
      "apps/kan/user-id/avatar.png",
    );
  });
});
