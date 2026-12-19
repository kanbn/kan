import type { MiddlewareConsumer, NestModule } from "@nestjs/common";
import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { ZodSerializerInterceptor } from "nestjs-zod";

import { AnalyticsInterceptor } from "./common/analytics.interceptor.js";
import { RateLimitGuard } from "./common/guards/rate-limit.guard.js";
import { ErrorCaptureFilter } from "./common/logging/error-capture.filter.js";
import { RequestLoggingMiddleware } from "./common/logging/request-logging.middleware.js";
import { createRateLimiter, RATE_LIMITER } from "./common/rate-limiter.js";
import { TabIdMiddleware } from "./common/realtime.js";
import { HealthController } from "./health.controller.js";
import { AttachmentModule } from "./modules/attachment/attachment.module.js";
import { AuthModule } from "./modules/auth/auth.module.js";
import { BillingModule } from "./modules/billing/billing.module.js";
import { BoardLabelModule } from "./modules/board-label/board-label.module.js";
import { BoardMemberModule } from "./modules/board-member/board-member.module.js";
import { BoardModule } from "./modules/board/board.module.js";
import { CardModule } from "./modules/card/card.module.js";
import { ChecklistModule } from "./modules/checklist/checklist.module.js";
import { CustomFieldModule } from "./modules/custom-field/custom-field.module.js";
import { FeedbackModule } from "./modules/feedback/feedback.module.js";
import { ImportModule } from "./modules/import/import.module.js";
import { IntegrationModule } from "./modules/integration/integration.module.js";
import { LabelModule } from "./modules/label/label.module.js";
import { ListModule } from "./modules/list/list.module.js";
import { McpModule } from "./modules/mcp/mcp.module.js";
import { MemberModule } from "./modules/member/member.module.js";
import { PermissionModule } from "./modules/permission/permission.module.js";
import { RealtimeModule } from "./modules/realtime/realtime.module.js";
import { SessionModule } from "./modules/session/session.module.js";
import { StatsModule } from "./modules/stats/stats.module.js";
import { UserModule } from "./modules/user/user.module.js";
import { WebhookModule } from "./modules/webhook/webhook.module.js";
import { WorkspaceModule } from "./modules/workspace/workspace.module.js";

@Module({
  imports: [
    AttachmentModule,
    AuthModule,
    BoardModule,
    BoardMemberModule,
    CardModule,
    ChecklistModule,
    CustomFieldModule,
    FeedbackModule,
    ImportModule,
    IntegrationModule,
    BoardLabelModule,
    LabelModule,
    ListModule,
    McpModule,
    MemberModule,
    PermissionModule,
    RealtimeModule,
    SessionModule,
    StatsModule,
    UserModule,
    WebhookModule,
    WorkspaceModule,
    ...(process.env.NEXT_PUBLIC_KAN_ENV === "cloud" ? [BillingModule] : []),
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: ErrorCaptureFilter },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AnalyticsInterceptor },
    { provide: RATE_LIMITER, useFactory: createRateLimiter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(RequestLoggingMiddleware, TabIdMiddleware)
      .forRoutes("*path");
  }
}
