import { afterEach, describe, expect, it, vi } from "vitest";

import { createS3Client, generateAttachmentUrl, generateAvatarUrl } from "./s3";

const originalS3Region = process.env.S3_REGION;

afterEach(() => {
  vi.unstubAllEnvs();
  if (originalS3Region === undefined) {
    delete process.env.S3_REGION;
  } else {
    process.env.S3_REGION = originalS3Region;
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

describe("storage read URLs", () => {
  it("defaults to presigned S3 attachment URLs and keeps avatar reads direct", async () => {
    vi.stubEnv("S3_READ_MODE", undefined);
    vi.stubEnv("S3_ENDPOINT", "http://s3.internal:9000");
    vi.stubEnv("S3_FORCE_PATH_STYLE", "true");
    vi.stubEnv("S3_ACCESS_KEY_ID", "access");
    vi.stubEnv("S3_SECRET_ACCESS_KEY", "secret");
    vi.stubEnv("NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME", "attachments");
    vi.stubEnv("NEXT_PUBLIC_AVATAR_BUCKET_NAME", "avatars");

    const attachment = new URL(
      (await generateAttachmentUrl("card/file", 60, "demo.txt")) ?? "",
    );
    expect(attachment.origin).toBe("http://s3.internal:9000");
    expect(attachment.pathname).toBe("/attachments/card/file");
    expect(
      attachment.searchParams.get("response-content-disposition"),
    ).toContain("demo.txt");
    expect(attachment.searchParams.has("X-Amz-Signature")).toBe(true);

    vi.stubEnv("S3_READ_MODE", "proxy");
    const avatar = new URL((await generateAvatarUrl("user/avatar.png")) ?? "");
    expect(avatar.origin).toBe(attachment.origin);
    expect(avatar.pathname).toBe("/avatars/user/avatar.png");
    expect(avatar.searchParams.has("X-Amz-Signature")).toBe(true);
  });
});
