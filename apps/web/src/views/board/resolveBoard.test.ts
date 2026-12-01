import { describe, expect, it } from "vitest";

import type { BoardDetail } from "../../utils/boardCache";
import { resolveBoard } from "./resolveBoard";

const member = (publicId: string) => ({ publicId, email: `${publicId}@x` });

describe("resolveBoard", () => {
  it("puts labels and members back on cards, in the card's order", () => {
    const board = {
      labels: [
        { publicId: "l1", name: "Bug" },
        { publicId: "l2", name: "Idea" },
      ],
      workspace: { members: [member("m1")] },
      // m2 lost board access but is still on a card.
      members: [member("m1"), member("m2")],
      lists: [
        {
          publicId: "a",
          cards: [
            {
              publicId: "c1",
              labelPublicIds: ["l2", "l1", "gone"],
              memberPublicIds: ["m2", "m1"],
            },
          ],
        },
      ],
    } as unknown as BoardDetail;

    const [card] = resolveBoard(board).lists[0]!.cards;
    expect(card!.labels.map((l) => l.name)).toEqual(["Idea", "Bug"]);
    expect(card!.members.map((m) => m.publicId)).toEqual(["m2", "m1"]);
  });
});
