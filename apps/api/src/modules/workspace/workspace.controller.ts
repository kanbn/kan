import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import {
  ApiExtension,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import {
  CheckSlugAvailabilityQueryDto,
  CheckSlugAvailabilityResponseDto,
  CreateWorkspaceDto,
  SearchQueryDto,
  SearchResponseDto,
  UpdateWorkspaceDto,
  WorkspaceCreateResponseDto,
  WorkspaceDeleteResponseDto,
  WorkspaceDetailResponseDto,
  WorkspaceListResponseDto,
  WorkspaceMemberListResponseDto,
  WorkspaceMembersQueryDto,
  WorkspaceSlugExistsResponseDto,
  WorkspaceSubscriptionListResponseDto,
  WorkspaceUpdateResponseDto,
  WorkspaceWithBoardsResponseDto,
} from "./dto/workspace.dto.js";
import { WorkspaceService } from "./workspace.service.js";

@AuthenticatedController("Workspaces", "workspaces")
export class WorkspaceController {
  constructor(private readonly workspaceService: WorkspaceService) {}

  @Get()
  @ApiOperation({ operationId: "getWorkspaces", summary: "Get all workspaces" })
  @ZodResponse({ status: 200, type: WorkspaceListResponseDto })
  async all(@CurrentUser() user: User): Promise<WorkspaceListResponseDto> {
    return { results: await this.workspaceService.all({ userId: user.id }) };
  }

  // Must come before `:workspacePublicId` — otherwise that param route
  // would greedily match this literal path segment.
  @Get("check-slug-availability")
  @ApiOperation({
    operationId: "checkSlugAvailability",
    summary: "Check if a workspace slug is available",
  })
  @ZodResponse({ status: 200, type: CheckSlugAvailabilityResponseDto })
  async checkSlugAvailability(
    @CurrentUser() user: User,
    @Query() query: CheckSlugAvailabilityQueryDto,
  ): Promise<CheckSlugAvailabilityResponseDto> {
    return this.workspaceService.checkSlugAvailability({
      workspaceSlug: query.workspaceSlug,
      workspacePublicId: query.workspacePublicId,
      userId: user.id,
    });
  }

  // Must also come before `:workspacePublicId` for the same reason.
  @ApiExtension("x-internal", true)
  @Get("has-available-partner-slot")
  @ApiOperation({
    operationId: "hasAvailablePartnerSlot",
    summary: "Check if the user has an available partner license slot",
  })
  @ApiResponse({ status: 200, schema: { type: "boolean" } })
  async hasAvailablePartnerSlot(@CurrentUser() user: User): Promise<boolean> {
    return this.workspaceService.hasAvailablePartnerSlot({ userId: user.id });
  }

  @Get("slug/:workspaceSlug")
  @ApiOperation({
    operationId: "getWorkspaceBySlug",
    summary: "Get a workspace by slug",
  })
  @ApiParam({ name: "workspaceSlug" })
  @ZodResponse({ status: 200, type: WorkspaceWithBoardsResponseDto })
  async bySlug(
    @CurrentUser() user: User,
    @Param("workspaceSlug") workspaceSlug: string,
  ): Promise<WorkspaceWithBoardsResponseDto> {
    return this.workspaceService.bySlug({ workspaceSlug, userId: user.id });
  }

  @Get(":workspacePublicId")
  @ApiOperation({
    operationId: "getWorkspace",
    summary: "Get a workspace by public ID",
  })
  @ApiParam({ name: "workspacePublicId" })
  @ZodResponse({ status: 200, type: WorkspaceDetailResponseDto })
  async byId(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
  ): Promise<WorkspaceDetailResponseDto> {
    return this.workspaceService.byId({ workspacePublicId, userId: user.id });
  }

  @ApiExtension("x-internal", true)
  @Get(":workspacePublicId/subscriptions")
  @ApiOperation({
    operationId: "getWorkspaceSubscriptions",
    summary: "List a workspace's billing subscriptions",
  })
  @ApiParam({ name: "workspacePublicId" })
  @ZodResponse({ status: 200, type: WorkspaceSubscriptionListResponseDto })
  async subscriptions(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
  ): Promise<WorkspaceSubscriptionListResponseDto> {
    return {
      results: await this.workspaceService.subscriptions({
        workspacePublicId,
        userId: user.id,
      }),
    };
  }

  @Get(":workspacePublicId/members")
  @ApiOperation({
    operationId: "getWorkspaceMembers",
    summary: "List a workspace's members",
  })
  @ApiParam({ name: "workspacePublicId" })
  @ZodResponse({ status: 200, type: WorkspaceMemberListResponseDto })
  async members(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
    @Query() query: WorkspaceMembersQueryDto,
  ): Promise<WorkspaceMemberListResponseDto> {
    return {
      results: await this.workspaceService.members({
        workspacePublicId,
        userId: user.id,
        ...query,
      }),
    };
  }

  @Get(":workspacePublicId/search")
  @ApiOperation({
    operationId: "searchWorkspace",
    summary: "Search boards and cards in a workspace",
  })
  @ApiParam({ name: "workspacePublicId" })
  @ZodResponse({ status: 200, type: SearchResponseDto })
  async search(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
    @Query() query: SearchQueryDto,
  ): Promise<SearchResponseDto> {
    return this.workspaceService.search({
      workspacePublicId,
      ...query,
      userId: user.id,
    });
  }

  @Post()
  @ApiOperation({
    operationId: "createWorkspace",
    summary: "Create a workspace",
  })
  @ZodResponse({ status: 201, type: WorkspaceCreateResponseDto })
  async create(
    @CurrentUser() user: User,
    @Body() input: CreateWorkspaceDto,
  ): Promise<WorkspaceCreateResponseDto> {
    return this.workspaceService.create({
      name: input.name,
      description: input.description,
      slug: input.slug,
      userId: user.id,
      userEmail: user.email,
    });
  }

  @Patch(":workspacePublicId")
  @ApiOperation({
    operationId: "updateWorkspace",
    summary: "Update a workspace",
  })
  @ApiParam({ name: "workspacePublicId" })
  @ZodResponse({ status: 200, type: WorkspaceUpdateResponseDto })
  async update(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
    @Body() input: UpdateWorkspaceDto,
  ): Promise<WorkspaceUpdateResponseDto> {
    return this.workspaceService.update({
      workspacePublicId,
      userId: user.id,
      name: input.name,
      slug: input.slug,
      description: input.description,
      showEmailsToMembers: input.showEmailsToMembers,
      weekStartDay: input.weekStartDay,
    });
  }

  @Delete(":workspacePublicId")
  @ApiOperation({
    operationId: "deleteWorkspace",
    summary: "Delete a workspace",
  })
  @ApiParam({ name: "workspacePublicId" })
  @ZodResponse({ status: 200, type: WorkspaceDeleteResponseDto })
  async delete(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
  ): Promise<WorkspaceDeleteResponseDto> {
    return this.workspaceService.delete({
      workspacePublicId,
      userId: user.id,
    });
  }
}

// Public: lets the web app return a real 404 for unknown workspace URLs.
@ApiTags("Workspaces")
@Controller("workspaces/:workspaceSlug/exists")
export class PublicWorkspaceController {
  constructor(private readonly workspaceService: WorkspaceService) {}

  @Get()
  @ApiOperation({
    operationId: "checkWorkspaceSlugExists",
    summary: "Check whether a workspace slug exists",
  })
  @ApiParam({ name: "workspaceSlug" })
  @ZodResponse({ status: 200, type: WorkspaceSlugExistsResponseDto })
  async exists(@Param("workspaceSlug") workspaceSlug: string) {
    return this.workspaceService.slugExists(workspaceSlug);
  }
}
