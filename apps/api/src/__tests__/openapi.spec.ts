import type { OpenAPIObject } from "@nestjs/swagger";
import { afterEach, describe, expect, it, vi } from "vitest";

import { publicOpenApiDocument } from "../openapi.js";

describe("publicOpenApiDocument", () => {
  it("drops x-internal operations and paths left empty", () => {
    const document = {
      openapi: "3.0.0",
      info: { title: "Kan API", version: "1.0.0" },
      paths: {
        "/users": {
          get: { operationId: "getUser", responses: {} },
          post: {
            operationId: "setPassword",
            "x-internal": true,
            responses: {},
          },
        },
        "/feedback": {
          post: {
            operationId: "createFeedback",
            "x-internal": true,
            responses: {},
          },
        },
      },
    } as unknown as OpenAPIObject;

    expect(publicOpenApiDocument(document).paths).toEqual({
      "/users": { get: { operationId: "getUser", responses: {} } },
    });
  });

  afterEach(() => vi.unstubAllEnvs());

  it("points servers at the instance's public /api/v1", () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://kan.example.com/");
    const document = {
      openapi: "3.0.0",
      paths: {},
    } as unknown as OpenAPIObject;

    expect(publicOpenApiDocument(document).servers).toEqual([
      { url: "https://kan.example.com/api/v1" },
    ]);
  });
});
