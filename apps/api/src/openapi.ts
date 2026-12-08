import { writeFileSync } from "fs";
import type { INestApplication } from "@nestjs/common";
import type {
  OpenAPIObject,
  ReferenceObject,
  SchemaObject,
} from "@nestjs/swagger";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { cleanupOpenApiDoc } from "nestjs-zod";

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle("Kan API")
    .setDescription("OpenAPI compliant REST API")
    .setVersion("1.0.0")
    .addBearerAuth(
      {
        type: "http",
        scheme: "bearer",
        bearerFormat: undefined,
        description: "Your Kan API key: `Authorization: Bearer <key>`.",
      },
      "bearer",
    )
    .addApiKey(
      {
        type: "apiKey",
        in: "header",
        name: "x-api-key",
        description:
          "Your Kan API key, as an alternative to the bearer header.",
      },
      "apiKey",
    )
    .build();

  // Required by nestjs-zod: hoists nested schemas out of inline $defs into
  // components.schemas entries with resolvable $refs, which orval needs.
  const document = withErrorResponses(
    cleanupOpenApiDoc(
      SwaggerModule.createDocument(app, config, { ignoreGlobalPrefix: true }),
    ),
  );
  openResponseSchemas(document);
  return document;
}

// Zod describes the exact serialized output. Consumers should accept fields
// added in later releases, including on objects nested inside a response.
function openResponseSchemas(document: OpenAPIObject) {
  const visited = new Set<SchemaObject>();
  function visit(schema: SchemaObject | ReferenceObject | undefined) {
    if (!schema) return;
    if ("$ref" in schema) {
      const prefix = "#/components/schemas/";
      if (schema.$ref.startsWith(prefix))
        visit(document.components?.schemas?.[schema.$ref.slice(prefix.length)]);
      return;
    }
    if (visited.has(schema)) return;
    visited.add(schema);
    if (schema.additionalProperties === false)
      delete schema.additionalProperties;
    if (typeof schema.additionalProperties === "object")
      visit(schema.additionalProperties);
    visit(schema.items);
    for (const child of [
      ...Object.values(schema.properties ?? {}),
      ...(schema.allOf ?? []),
      ...(schema.anyOf ?? []),
      ...(schema.oneOf ?? []),
    ])
      visit(child);
  }

  for (const path of Object.values(document.paths))
    for (const method of [
      "get",
      "put",
      "post",
      "patch",
      "delete",
      "head",
      "options",
      "trace",
    ] as const)
      for (const response of Object.values(path[method]?.responses ?? {}))
        if (response && !("$ref" in response))
          for (const media of Object.values(response.content ?? {}))
            visit(media.schema);
}

// Every error has the body ErrorCaptureFilter sends.
function withErrorResponses(document: OpenAPIObject): OpenAPIObject {
  document.components = {
    ...document.components,
    schemas: {
      ...document.components?.schemas,
      ApiError: {
        type: "object",
        required: ["statusCode", "code", "message"],
        properties: {
          statusCode: { type: "integer", example: 404 },
          code: {
            type: "string",
            description:
              "Stable, machine-readable reason, e.g. not_found, validation_failed, rate_limited, seat_limit_reached.",
            example: "not_found",
          },
          message: { type: "string", description: "Readable explanation." },
          errors: {
            type: "array",
            description: "The failing fields, only on validation_failed.",
            items: {
              type: "object",
              properties: {
                path: { type: "array", items: {} },
                message: { type: "string" },
              },
            },
          },
        },
      },
    },
  };
  for (const path of Object.values(document.paths))
    for (const method of ["get", "put", "post", "patch", "delete"] as const)
      if (path[method])
        path[method].responses.default = {
          description: "Error",
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ApiError" },
            },
          },
        };
  return document;
}

// openapi.json on disk keeps x-internal operations so the web client can call them.
export function publicOpenApiDocument(document: OpenAPIObject): OpenAPIObject {
  const paths: OpenAPIObject["paths"] = {};
  for (const [route, item] of Object.entries(document.paths)) {
    const kept = Object.fromEntries(
      Object.entries(item).filter(
        ([, op]) =>
          !(op as Record<string, unknown> | undefined)?.["x-internal"],
      ),
    );
    if (Object.keys(kept).length) paths[route] = kept;
  }
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL;
  return {
    ...document,
    paths,
    ...(baseUrl && {
      servers: [{ url: `${baseUrl.replace(/\/$/, "")}/api/v1` }],
    }),
  };
}

export function writeOpenApiDocuments(app: INestApplication): OpenAPIObject {
  const document = buildOpenApiDocument(app);
  writeFileSync("./openapi.json", JSON.stringify(document, null, 2));
  return document;
}
