import { STATUS_CODES } from "http";
import type { ArgumentsHost } from "@nestjs/common";
import type { Response } from "express";
import { Catch, HttpException } from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";

export interface ApiErrorBody {
  statusCode: number;
  code: string;
  message: string;
  errors?: unknown[];
}

const CODES: Record<number, string> = {
  429: "rate_limited",
  500: "internal_error",
};

const codeFor = (status: number) =>
  CODES[status] ??
  (STATUS_CODES[status] ?? "error").toLowerCase().replace(/\W+/g, "_");

export function toErrorBody(exception: unknown): ApiErrorBody {
  if (!(exception instanceof HttpException))
    return {
      statusCode: 500,
      code: codeFor(500),
      message: "Internal server error",
    };

  const statusCode = exception.getStatus();
  const response = exception.getResponse();
  const body: { code?: unknown; message?: unknown; errors?: unknown } =
    typeof response === "string" ? { message: response } : response;
  const errors = Array.isArray(body.errors) ? body.errors : undefined;
  const message = Array.isArray(body.message)
    ? body.message.join("; ")
    : typeof body.message === "string" && body.message
      ? body.message
      : (STATUS_CODES[statusCode] ?? "Error");

  return {
    statusCode,
    code:
      typeof body.code === "string"
        ? body.code
        : errors
          ? "validation_failed"
          : codeFor(statusCode),
    message,
    ...(errors && { errors }),
  };
}

// Hands the exception to the request log (guards and pipes throw before any
// interceptor runs), then sends every error in one shape.
@Catch()
export class ErrorCaptureFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    if (host.getType() !== "http") return super.catch(exception, host);

    const res = host.switchToHttp().getResponse<Response>();
    res.locals.error = exception;
    if (exception instanceof HttpException && exception.getStatus() < 400)
      return super.catch(exception, host);
    if (res.headersSent) return res.end();

    const body = toErrorBody(exception);
    res.status(body.statusCode).json(body);
  }
}
