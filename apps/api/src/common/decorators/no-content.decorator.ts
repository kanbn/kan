import { applyDecorators, HttpCode } from "@nestjs/common";
import { ApiNoContentResponse } from "@nestjs/swagger";

export const NoContent = () =>
  applyDecorators(HttpCode(204), ApiNoContentResponse());
