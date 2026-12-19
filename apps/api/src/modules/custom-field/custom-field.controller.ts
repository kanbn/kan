import { Body, Delete, Get, HttpCode, Param, Post, Put } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { toJson } from "../../common/to-json.util.js";
import { CustomFieldService } from "./custom-field.service.js";
import {
  CustomFieldBoardParamsDto,
  CustomFieldCardParamsDto,
  CustomFieldCardValueParamsDto,
  CustomFieldClearValueResponseDto,
  CustomFieldCreateDefinitionInputDto,
  CustomFieldCreateOptionInputDto,
  CustomFieldDefinitionResponseDto,
  CustomFieldFieldParamsDto,
  CustomFieldOptionParamsDto,
  CustomFieldOptionResponseDto,
  CustomFieldReorderDefinitionsInputDto,
  CustomFieldReorderOptionsInputDto,
  CustomFieldSaveDefinitionInputDto,
  CustomFieldSetValueInputDto,
  CustomFieldSuccessResponseDto,
  CustomFieldUpdateDefinitionInputDto,
  CustomFieldUpdateDefinitionResponseDto,
  CustomFieldUpdateOptionInputDto,
  CustomFieldValueResponseDto,
} from "./dto/custom-field.dto.js";

@AuthenticatedController("Custom fields", "")
export class CustomFieldController {
  constructor(private readonly customFieldService: CustomFieldService) {}

  @Get("boards/:boardPublicId/custom-fields")
  @ApiOperation({
    operationId: "customFieldDefinitionsByBoard",
    summary: "List custom field definitions",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: [CustomFieldDefinitionResponseDto] })
  async definitionsByBoard(
    @CurrentUser() user: User,
    @Param() params: CustomFieldBoardParamsDto,
  ) {
    return toJson(
      await this.customFieldService.definitionsByBoard(user.id, params),
    );
  }

  @Post("boards/:boardPublicId/custom-fields")
  @HttpCode(200)
  @ApiOperation({
    operationId: "customFieldCreateDefinition",
    summary: "Create a custom field definition",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: CustomFieldDefinitionResponseDto })
  async createDefinition(
    @CurrentUser() user: User,
    @Param() params: CustomFieldBoardParamsDto,
    @Body() input: CustomFieldCreateDefinitionInputDto,
  ) {
    return toJson(
      await this.customFieldService.createDefinition(user.id, {
        ...input,
        ...params,
      }),
    );
  }

  @Put("custom-fields/:fieldPublicId")
  @ApiOperation({
    operationId: "customFieldUpdateDefinition",
    summary: "Update a custom field definition",
  })
  @ApiParam({ name: "fieldPublicId" })
  @ZodResponse({ status: 200, type: CustomFieldUpdateDefinitionResponseDto })
  async updateDefinition(
    @CurrentUser() user: User,
    @Param() params: CustomFieldFieldParamsDto,
    @Body() input: CustomFieldUpdateDefinitionInputDto,
  ) {
    return toJson(
      await this.customFieldService.updateDefinition(user.id, {
        ...input,
        ...params,
      }),
    );
  }

  @Put("custom-fields/:fieldPublicId/configuration")
  @ApiOperation({
    operationId: "customFieldSaveDefinition",
    summary: "Save a custom field definition",
  })
  @ApiParam({ name: "fieldPublicId" })
  @ZodResponse({ status: 200, type: CustomFieldSuccessResponseDto })
  async saveDefinition(
    @CurrentUser() user: User,
    @Param() params: CustomFieldFieldParamsDto,
    @Body() input: CustomFieldSaveDefinitionInputDto,
  ) {
    return toJson(
      await this.customFieldService.saveDefinition(user.id, {
        ...input,
        ...params,
      }),
    );
  }

  @Delete("custom-fields/:fieldPublicId")
  @ApiOperation({
    operationId: "customFieldDeleteDefinition",
    summary: "Delete a custom field definition",
  })
  @ApiParam({ name: "fieldPublicId" })
  @ZodResponse({ status: 200, type: CustomFieldSuccessResponseDto })
  async deleteDefinition(
    @CurrentUser() user: User,
    @Param() params: CustomFieldFieldParamsDto,
  ) {
    return toJson(
      await this.customFieldService.deleteDefinition(user.id, params),
    );
  }

  @Put("boards/:boardPublicId/custom-fields/order")
  @ApiOperation({
    operationId: "customFieldReorderDefinitions",
    summary: "Reorder custom field definitions",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: CustomFieldSuccessResponseDto })
  async reorderDefinitions(
    @CurrentUser() user: User,
    @Param() params: CustomFieldBoardParamsDto,
    @Body() input: CustomFieldReorderDefinitionsInputDto,
  ) {
    return toJson(
      await this.customFieldService.reorderDefinitions(user.id, {
        ...input,
        ...params,
      }),
    );
  }

  @Post("custom-fields/:fieldPublicId/options")
  @HttpCode(200)
  @ApiOperation({
    operationId: "customFieldCreateOption",
    summary: "Create a custom field option",
  })
  @ApiParam({ name: "fieldPublicId" })
  @ZodResponse({ status: 200, type: CustomFieldOptionResponseDto })
  async createOption(
    @CurrentUser() user: User,
    @Param() params: CustomFieldFieldParamsDto,
    @Body() input: CustomFieldCreateOptionInputDto,
  ) {
    return toJson(
      await this.customFieldService.createOption(user.id, {
        ...input,
        ...params,
      }),
    );
  }

  @Put("custom-field-options/:optionPublicId")
  @ApiOperation({
    operationId: "customFieldUpdateOption",
    summary: "Update a custom field option",
  })
  @ApiParam({ name: "optionPublicId" })
  @ZodResponse({ status: 200, type: CustomFieldOptionResponseDto })
  async updateOption(
    @CurrentUser() user: User,
    @Param() params: CustomFieldOptionParamsDto,
    @Body() input: CustomFieldUpdateOptionInputDto,
  ) {
    return toJson(
      await this.customFieldService.updateOption(user.id, {
        ...input,
        ...params,
      }),
    );
  }

  @Delete("custom-field-options/:optionPublicId")
  @ApiOperation({
    operationId: "customFieldArchiveOption",
    summary: "Archive a custom field option",
  })
  @ApiParam({ name: "optionPublicId" })
  @ZodResponse({ status: 200, type: CustomFieldSuccessResponseDto })
  async archiveOption(
    @CurrentUser() user: User,
    @Param() params: CustomFieldOptionParamsDto,
  ) {
    return toJson(await this.customFieldService.archiveOption(user.id, params));
  }

  @Put("custom-fields/:fieldPublicId/options/order")
  @ApiOperation({
    operationId: "customFieldReorderOptions",
    summary: "Reorder custom field options",
  })
  @ApiParam({ name: "fieldPublicId" })
  @ZodResponse({ status: 200, type: CustomFieldSuccessResponseDto })
  async reorderOptions(
    @CurrentUser() user: User,
    @Param() params: CustomFieldFieldParamsDto,
    @Body() input: CustomFieldReorderOptionsInputDto,
  ) {
    return toJson(
      await this.customFieldService.reorderOptions(user.id, {
        ...input,
        ...params,
      }),
    );
  }

  @Get("cards/:cardPublicId/custom-fields")
  @ApiOperation({
    operationId: "customFieldValuesByCard",
    summary: "List custom field values",
  })
  @ApiParam({ name: "cardPublicId" })
  @ZodResponse({ status: 200, type: [CustomFieldValueResponseDto] })
  async valuesByCard(
    @CurrentUser() user: User,
    @Param() params: CustomFieldCardParamsDto,
  ) {
    return toJson(await this.customFieldService.valuesByCard(user.id, params));
  }

  @Put("cards/:cardPublicId/custom-fields/:fieldPublicId")
  @ApiOperation({
    operationId: "customFieldSetValue",
    summary: "Set a custom field value",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "fieldPublicId" })
  @ZodResponse({ status: 200, type: CustomFieldValueResponseDto })
  async setValue(
    @CurrentUser() user: User,
    @Param() params: CustomFieldCardValueParamsDto,
    @Body() input: CustomFieldSetValueInputDto,
  ) {
    return toJson(
      await this.customFieldService.setValue(user.id, { ...input, ...params }),
    );
  }

  @Delete("cards/:cardPublicId/custom-fields/:fieldPublicId")
  @ApiOperation({
    operationId: "customFieldClearValue",
    summary: "Clear a custom field value",
  })
  @ApiParam({ name: "cardPublicId" })
  @ApiParam({ name: "fieldPublicId" })
  @ZodResponse({ status: 200, type: CustomFieldClearValueResponseDto })
  async clearValue(
    @CurrentUser() user: User,
    @Param() params: CustomFieldCardValueParamsDto,
  ) {
    return toJson(await this.customFieldService.clearValue(user.id, params));
  }
}
