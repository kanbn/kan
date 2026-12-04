import type { INestApplication } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import { ZodSerializerInterceptor, ZodValidationPipe } from "nestjs-zod";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { AuthGuard } from "../../../common/guards/auth.guard.js";
import { OptionalAuthGuard } from "../../../common/guards/optional-auth.guard.js";
import * as sessionUtil from "../../../common/session.util.js";
import { CardController, CardReadController } from "../card.controller.js";
import { CardService } from "../card.service.js";
import {
  ActivitiesResponseSchema,
  CardDetailSchema,
  CreateCardSchema,
  UpdateCardSchema,
} from "../dto/card.dto.js";

// A card as GET returns it: create and update now answer with the whole card.
const cardDetail = (
  publicId: string,
  priority: "urgent" | "high" | "medium" | "low" | null,
) => ({
  publicId,
  title: "Card",
  description: null,
  cardNumber: 1,
  index: 0,
  dueDate: null,
  priority,
  createdBy: "user_1",
  archivedAt: null,
  labels: [],
  attachments: [],
  checklists: [],
  list: {
    publicId: "list_1234567",
    name: "To do",
    board: {
      publicId: "board_123456",
      name: "Board",
      labels: [],
      lists: [],
      workspace: { publicId: "workspace_12", cardPrefix: "CARD" },
    },
  },
  members: [],
});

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

describe("card priority in the request schemas", () => {
  const base = {
    title: "Card",
    description: "",
    listPublicId: "list_1234567",
    labelPublicIds: [],
    memberPublicIds: [],
    position: "end",
  };

  it.each(["urgent", "high", "medium", "low"])("accepts %s", (priority) => {
    expect(CreateCardSchema.parse({ ...base, priority }).priority).toBe(
      priority,
    );
    expect(UpdateCardSchema.parse({ priority }).priority).toBe(priority);
  });

  it("accepts null to mean no priority, and leaves the field out when it is omitted", () => {
    expect(UpdateCardSchema.parse({ priority: null }).priority).toBeNull();
    expect(CreateCardSchema.parse({ ...base, priority: null }).priority).toBe(
      null,
    );
    expect(UpdateCardSchema.parse({ title: "New" })).not.toHaveProperty(
      "priority",
    );
  });

  it.each(["critical", "none", "", "HIGH", 1])(
    "rejects the unknown value %j",
    (priority) => {
      expect(UpdateCardSchema.safeParse({ priority }).success).toBe(false);
      expect(CreateCardSchema.safeParse({ ...base, priority }).success).toBe(
        false,
      );
    },
  );

  it("is part of the card detail and its history", () => {
    expect(Object.keys(CardDetailSchema.shape)).toContain("priority");
    const activity = ActivitiesResponseSchema.shape.results.element.shape;
    expect(Object.keys(activity)).toEqual(
      expect.arrayContaining(["fromPriority", "toPriority"]),
    );
  });
});

describe("card priority over HTTP", () => {
  const service = {
    create: vi.fn(),
    update: vi.fn(),
  };
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [CardController],
      providers: [
        { provide: CardService, useValue: service },
        { provide: APP_PIPE, useClass: ZodValidationPipe },
        { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
      ],
    })
      .overrideGuard(AuthGuard)
      .useValue({
        canActivate: (context: {
          switchToHttp: () => { getRequest: () => { user?: unknown } };
        }) => {
          context.switchToHttp().getRequest().user = {
            id: "user_1",
            name: "Henry",
          };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication({ logger: false });
    await app.listen(0);
    url = await app.getUrl();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const send = (method: string, path: string, body: object) =>
    fetch(`${url}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  const newCard = {
    title: "Card",
    description: "",
    listPublicId: "list_1234567",
    labelPublicIds: [],
    memberPublicIds: [],
    position: "end",
  };

  it("answers 400 to an unknown priority on POST and PATCH, without calling the service", async () => {
    const post = await send("POST", "/cards", {
      ...newCard,
      priority: "critical",
    });
    const patch = await send("PATCH", "/cards/card_1234567", {
      priority: "critical",
    });

    expect(post.status).toBe(400);
    expect(patch.status).toBe(400);
    expect(service.create).not.toHaveBeenCalled();
    expect(service.update).not.toHaveBeenCalled();
  });

  it("passes a valid priority to the service on POST", async () => {
    service.create.mockResolvedValue(cardDetail("card_new1234", "low"));

    const res = await send("POST", "/cards", { ...newCard, priority: "low" });

    expect(res.status).toBe(201);
    expect(service.create).toHaveBeenCalledWith(
      expect.objectContaining({ priority: "low", userId: "user_1" }),
    );
  });

  it("passes null on PATCH to clear the priority, and nothing when the field is omitted", async () => {
    service.update.mockResolvedValue(cardDetail("card_1234567", null));

    await send("PATCH", "/cards/card_1234567", { priority: null });
    await send("PATCH", "/cards/card_1234567", { title: "New" });

    expect(service.update.mock.calls[0]?.[0]).toMatchObject({ priority: null });
    expect(service.update.mock.calls[1]?.[0]).not.toHaveProperty("priority");
  });

  it("returns the priority in the PATCH response", async () => {
    service.update.mockResolvedValue(cardDetail("card_1234567", "urgent"));

    const res = await send("PATCH", "/cards/card_1234567", {
      priority: "urgent",
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ priority: "urgent" });
  });
});
