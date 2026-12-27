import { GUARDS_METADATA } from "@nestjs/common/constants";
import { describe, expect, it, vi } from "vitest";

import { AuthGuard } from "../../../common/guards/auth.guard.js";
import { OptionalAuthGuard } from "../../../common/guards/optional-auth.guard.js";
import * as sessionUtil from "../../../common/session.util.js";
import { CardController, CardReadController } from "../card.controller.js";
import { CreateCardSchema, UpdateCardSchema } from "../dto/card.dto.js";

const guardsOf = (target: object) =>
  (Reflect.getMetadata(GUARDS_METADATA, target) as unknown[] | undefined) ?? [];

const contextFor = (request: object) =>
  ({ switchToHttp: () => ({ getRequest: () => request }) }) as never;

describe("card controllers", () => {
  it("require auth for writes and optional auth for reads", () => {
    expect(guardsOf(CardController)).toContain(AuthGuard);
    expect(guardsOf(CardReadController)).toEqual([OptionalAuthGuard]);
  });
});

describe("OptionalAuthGuard", () => {
  it("lets anonymous requests through without a user", async () => {
    vi.spyOn(sessionUtil, "resolveUserFromHeaders").mockResolvedValue({
      user: null,
    });
    const request: { headers: object; user?: unknown } = { headers: {} };

    expect(await new OptionalAuthGuard().canActivate(contextFor(request))).toBe(
      true,
    );
    expect(request.user).toBeUndefined();
  });

  it("attaches the user when the request is authenticated", async () => {
    const user = { id: "user_1" };
    vi.spyOn(sessionUtil, "resolveUserFromHeaders").mockResolvedValue({
      user,
    } as never);
    const request: { headers: object; user?: unknown } = { headers: {} };

    await new OptionalAuthGuard().canActivate(contextFor(request));

    expect(request.user).toBe(user);
  });
});

describe("CreateCardSchema", () => {
  it("parses an ISO due date into a Date and rejects other formats", () => {
    const base = {
      title: "Card",
      description: "",
      listPublicId: "list_1234567",
      labelPublicIds: [],
      memberPublicIds: [],
      position: "end",
    };

    expect(
      CreateCardSchema.parse({ ...base, dueDate: "2026-03-01T00:00:00.000Z" })
        .dueDate,
    ).toEqual(new Date("2026-03-01T00:00:00.000Z"));
    expect(CreateCardSchema.parse({ ...base, dueDate: null }).dueDate).toBe(
      null,
    );
    expect(
      CreateCardSchema.safeParse({ ...base, dueDate: "next tuesday" }).success,
    ).toBe(false);
  });
});

describe("card due-date offsets", () => {
  const base = {
    title: "Card",
    description: "",
    listPublicId: "list_1234567",
    labelPublicIds: [],
    memberPublicIds: [],
    position: "end",
  };

  it.each([
    ["2027-01-05T09:00:00+05:30", "2027-01-05T03:30:00.000Z"],
    ["2027-01-05T03:30:00+00:00", "2027-01-05T03:30:00.000Z"],
    ["2027-01-06T18:00:00-05:00", "2027-01-06T23:00:00.000Z"],
    ["2027-01-05T03:30:00Z", "2027-01-05T03:30:00.000Z"],
  ])(
    "parses %s as the same instant on create and update",
    (input, expected) => {
      expect(
        CreateCardSchema.parse({ ...base, dueDate: input }).dueDate,
      ).toEqual(new Date(expected));
      expect(UpdateCardSchema.parse({ dueDate: input }).dueDate).toEqual(
        new Date(expected),
      );
    },
  );

  it.each(["2027-01-05", "2027-01-05T09:00:00", "2027-01-05T09:00:00+99:00"])(
    "rejects an invalid or timezone-free timestamp: %s",
    (dueDate) => {
      expect(CreateCardSchema.safeParse({ ...base, dueDate }).success).toBe(
        false,
      );
      expect(UpdateCardSchema.safeParse({ dueDate }).success).toBe(false);
    },
  );

  it("keeps clearing and omitted due dates distinct", () => {
    expect(UpdateCardSchema.parse({ dueDate: null }).dueDate).toBeNull();
    expect(UpdateCardSchema.parse({}).dueDate).toBeUndefined();
    expect(CreateCardSchema.parse(base).dueDate).toBeUndefined();
  });
});
