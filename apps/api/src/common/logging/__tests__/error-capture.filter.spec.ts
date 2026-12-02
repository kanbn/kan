import type { INestApplication } from "@nestjs/common";
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpException,
  HttpStatus,
  Module,
  NotFoundException,
  Post,
} from "@nestjs/common";
import { APP_FILTER, APP_PIPE } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import { createZodDto, ZodValidationPipe } from "nestjs-zod";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { ErrorCaptureFilter } from "../error-capture.filter.js";

class ThingDto extends createZodDto(z.object({ name: z.string().min(1) })) {}

@Controller()
class ErrorsController {
  @Get("missing")
  missing() {
    throw new NotFoundException("Thing not found");
  }

  @Get("seats")
  seats() {
    throw new ForbiddenException({
      code: "seat_limit_reached",
      message: "This workspace has no seats left",
    });
  }

  @Get("slow-down")
  slowDown() {
    throw new HttpException("Too many requests", HttpStatus.TOO_MANY_REQUESTS);
  }

  @Get("boom")
  boom() {
    throw new Error("database password is hunter2");
  }

  @Post("things")
  create(@Body() body: ThingDto) {
    return body;
  }
}

@Module({
  controllers: [ErrorsController],
  providers: [
    { provide: APP_FILTER, useClass: ErrorCaptureFilter },
    { provide: APP_PIPE, useClass: ZodValidationPipe },
  ],
})
class TestModule {}

let app: INestApplication;
let url: string;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [TestModule],
  }).compile();
  app = module.createNestApplication({ logger: false });
  await app.listen(0);
  url = await app.getUrl();
});

afterAll(async () => {
  await app.close();
});

const get = async (path: string, init?: RequestInit) => {
  const res = await fetch(`${url}${path}`, init);
  return { status: res.status, body: await res.json() };
};

describe("error responses", () => {
  it("all share one shape with a stable code", async () => {
    expect(await get("/missing")).toEqual({
      status: 404,
      body: { statusCode: 404, code: "not_found", message: "Thing not found" },
    });
    expect(await get("/seats")).toEqual({
      status: 403,
      body: {
        statusCode: 403,
        code: "seat_limit_reached",
        message: "This workspace has no seats left",
      },
    });
    expect(await get("/slow-down")).toEqual({
      status: 429,
      body: {
        statusCode: 429,
        code: "rate_limited",
        message: "Too many requests",
      },
    });
  });

  it("hides the details of unexpected errors", async () => {
    expect(await get("/boom")).toEqual({
      status: 500,
      body: {
        statusCode: 500,
        code: "internal_error",
        message: "Internal server error",
      },
    });
  });

  it("lists the failing fields of a validation error", async () => {
    const { status, body } = await get("/things", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "" }),
    });
    expect(status).toBe(400);
    expect(body).toMatchObject({
      statusCode: 400,
      code: "validation_failed",
      errors: [expect.objectContaining({ path: ["name"] })],
    });
  });
});
