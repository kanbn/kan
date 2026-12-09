import type { OpenAPIObject } from "@nestjs/swagger";
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { createZodDto, ZodResponse } from "nestjs-zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { buildOpenApiDocument, publicOpenApiDocument } from "../openapi.js";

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

it("allows additive fields on response objects while preserving strict input schemas", async () => {
  class ExampleDto extends createZodDto(
    z.strictObject({
      items: z.array(z.strictObject({ name: z.string() })),
    }),
  ) {}

  @Controller("examples")
  class ExampleController {
    @Post()
    @ZodResponse({ status: 201, type: ExampleDto })
    create(@Body() input: ExampleDto) {
      return input;
    }
  }

  @Module({ controllers: [ExampleController] })
  class ExampleModule {}

  const app = await NestFactory.create(ExampleModule, {
    preview: true,
    logger: false,
  });
  try {
    const schemas = buildOpenApiDocument(app).components?.schemas;
    expect(schemas?.ExampleDto).toMatchObject({
      additionalProperties: false,
      properties: { items: { items: { additionalProperties: false } } },
    });
    const output = schemas?.ExampleDto_Output;
    expect(output).toMatchObject({
      required: ["items"],
      properties: {
        items: {
          type: "array",
          items: {
            required: ["name"],
            properties: { name: { type: "string" } },
          },
        },
      },
    });
    expect(JSON.stringify(output)).not.toContain(
      '"additionalProperties":false',
    );
  } finally {
    await app.close();
  }
});
