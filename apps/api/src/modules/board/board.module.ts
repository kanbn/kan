import { Module } from "@nestjs/common";

import {
  BoardBackgroundController,
  BoardBackgroundReadController,
} from "./board-background.controller.js";
import { BoardBackgroundService } from "./board-background.service.js";
import {
  BoardController,
  PublicBoardController,
  WorkspaceBoardController,
} from "./board.controller.js";
import { BoardService } from "./board.service.js";

@Module({
  controllers: [
    WorkspaceBoardController,
    BoardBackgroundController,
    BoardBackgroundReadController,
    BoardController,
    PublicBoardController,
  ],
  providers: [BoardService, BoardBackgroundService],
  exports: [BoardService],
})
export class BoardModule {}
