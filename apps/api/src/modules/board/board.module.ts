import { Module } from "@nestjs/common";

import {
  BoardController,
  BoardCoverController,
  PublicBoardController,
  WorkspaceBoardController,
} from "./board.controller.js";
import { BoardService } from "./board.service.js";

@Module({
  controllers: [
    WorkspaceBoardController,
    BoardController,
    BoardCoverController,
    PublicBoardController,
  ],
  providers: [BoardService],
  exports: [BoardService],
})
export class BoardModule {}
