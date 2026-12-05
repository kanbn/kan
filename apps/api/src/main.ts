import "reflect-metadata";

import type { Request, Response } from "express";
import { NestFactory } from "@nestjs/core";
import { ZodValidationPipe } from "nestjs-zod";

import { runMigrations } from "@kan/db/client";
import { createLogger } from "@kan/logger";

import { AppModule } from "./app.module.js";
import { NestPinoLogger } from "./common/logging/nest-pino.logger.js";
import { db } from "./common/session.util.js";
import { mcpStrategy } from "./modules/mcp/mcp.strategy.js";
import { buildOpenApiDocument, publicOpenApiDocument } from "./openapi.js";

async function bootstrap() {
  // ponytail: assumes one api replica starts at a time; add an advisory lock if it scales out
  if (process.env.RUN_MIGRATIONS === "true") await runMigrations(db);

  const app = await NestFactory.create(AppModule, {
    logger: new NestPinoLogger(),
    rawBody: true,
  });
  app.enableShutdownHooks(["SIGINT"]);

  app.enableCors({
    origin:
      process.env.CORS_ORIGIN ??
      process.env.NEXT_PUBLIC_BASE_URL ??
      "http://localhost:3000",
    credentials: true,
  });

  // ponytail: serves pre-/v1 root paths for clients built before the prefix; remove next release
  app.use((req: Request, _res: Response, next: () => void) => {
    if (!/^\/(v1|api|health)(\/|\?|$)/.test(req.url)) req.url = `/v1${req.url}`;
    next();
  });

  // auth and session keep the web app's /api/auth and /api/session paths.
  app.setGlobalPrefix("v1", {
    exclude: ["health", "api/auth/*path", "api/session/*path"],
  });
  app.useGlobalPipes(new ZodValidationPipe());

  // Served from memory, not disk — openapi.json on disk is produced by the
  // dedicated `pnpm openapi` script (see openapi.generate.ts), not on boot.
  const document = publicOpenApiDocument(buildOpenApiDocument(app));
  app
    .getHttpAdapter()
    .get("/v1/openapi.json", (_req, res: Response) => res.json(document));

  mcpStrategy.setHttpAdapter(app.getHttpAdapter());
  app.connectMicroservice({ strategy: mcpStrategy });
  await app.startAllMicroservices();

  const port = process.env.API_PORT ?? 4000;
  await app.listen(port);
  createLogger("api").info({ port }, "API server running");
}

void bootstrap();
