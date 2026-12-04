import { Body, Delete, Get, Post, Query } from "@nestjs/common";
import { ApiExtension, ApiOperation } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { NoContent } from "../../common/decorators/no-content.decorator.js";
import {
  AuthorizationUrlQueryDto,
  AuthorizationUrlResponseDto,
  DisconnectIntegrationDto,
  GitHubStatusResponseDto,
  IntegrationProviderDto,
  SaveGitHubTokenDto,
  SaveTrelloTokenDto,
} from "./dto/integration.dto.js";
import { IntegrationService } from "./integration.service.js";

@ApiExtension("x-internal", true)
@AuthenticatedController("Integration", "integration")
export class IntegrationController {
  constructor(private readonly integrationService: IntegrationService) {}

  @Get("providers")
  @ApiOperation({
    operationId: "getIntegrationProviders",
    summary: "Get the current user's integration providers",
  })
  @ZodResponse({ status: 200, type: [IntegrationProviderDto] })
  async providers(@CurrentUser() user: User) {
    return this.integrationService.providers({ userId: user.id });
  }

  @Post("disconnect")
  @ApiOperation({
    operationId: "disconnectIntegration",
    summary: "Disconnect an integration",
  })
  @NoContent()
  async disconnect(
    @CurrentUser() user: User,
    @Body() input: DisconnectIntegrationDto,
  ) {
    await this.integrationService.disconnect({
      userId: user.id,
      provider: input.provider,
    });
  }

  @Get("authorize")
  @ApiOperation({
    operationId: "getIntegrationAuthorizationUrl",
    summary: "Get the authorization URL for an integration",
  })
  @ZodResponse({ status: 200, type: AuthorizationUrlResponseDto })
  async getAuthorizationUrl(
    @CurrentUser() user: User,
    @Query() query: AuthorizationUrlQueryDto,
  ) {
    return this.integrationService.getAuthorizationUrl({
      userId: user.id,
      provider: query.provider,
    });
  }

  @Post("github/token")
  @ApiOperation({
    operationId: "saveGitHubToken",
    summary: "Save a GitHub access token for the current user",
  })
  @NoContent()
  async saveGitHubToken(
    @CurrentUser() user: User,
    @Body() input: SaveGitHubTokenDto,
  ) {
    await this.integrationService.saveGitHubToken({
      userId: user.id,
      token: input.token,
    });
  }

  @Post("trello/token")
  @ApiOperation({
    operationId: "saveTrelloToken",
    summary: "Save a Trello access token for the current user",
  })
  @NoContent()
  async saveTrelloToken(
    @CurrentUser() user: User,
    @Body() input: SaveTrelloTokenDto,
  ) {
    await this.integrationService.saveTrelloToken({
      userId: user.id,
      token: input.token,
    });
  }

  @Delete("github")
  @ApiOperation({
    operationId: "disconnectGitHub",
    summary: "Disconnect the current user's GitHub integration",
  })
  @NoContent()
  async disconnectGitHub(@CurrentUser() user: User) {
    await this.integrationService.disconnectGitHub({ userId: user.id });
  }

  @Get("github/status")
  @ApiOperation({
    operationId: "getGitHubStatus",
    summary: "Check whether the current user has connected GitHub",
  })
  @ZodResponse({ status: 200, type: GitHubStatusResponseDto })
  async getGitHubStatus(@CurrentUser() user: User) {
    return this.integrationService.getGitHubStatus({ userId: user.id });
  }
}
