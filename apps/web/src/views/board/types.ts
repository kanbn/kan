import type { ResolvedBoard } from "./resolveBoard";
import type { BoardDetail } from "~/utils/boardCache";

export type BoardList = ResolvedBoard["lists"][number];

export type BoardCard = BoardList["cards"][number];

// As cached: cards carry label and member IDs only.
export type CachedList = BoardDetail["lists"][number];

export type CachedCard = CachedList["cards"][number];
