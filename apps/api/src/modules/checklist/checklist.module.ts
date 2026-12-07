import { Module } from "@nestjs/common";

import {
  CardChecklistController,
  ChecklistController,
  ChecklistItemController,
} from "./checklist.controller.js";
import { ChecklistService } from "./checklist.service.js";

@Module({
  controllers: [
    ChecklistController,
    ChecklistItemController,
    CardChecklistController,
  ],
  providers: [ChecklistService],
  exports: [ChecklistService],
})
export class ChecklistModule {}
