import { describe, expect, it } from "vitest";

import { generateSlug } from "./generateSlug";

describe("generateSlug", () => {
  it("turns a name into a slug", () => {
    expect(generateSlug("  Q1 Roadmap: Web & Mobile ")).toBe(
      "q1-roadmap-web-mobile",
    );
  });

  it("does not keep hyphens at the ends", () => {
    expect(generateSlug("План 2026")).toBe("2026");
    expect(generateSlug("Roadmap 🚀")).toBe("roadmap");
  });

  it.each(["Проект", "项目计划", "プロジェクト", "🚀", "---"])(
    "falls back to a random slug for %s",
    (name) => {
      expect(generateSlug(name)).toMatch(/^[a-z0-9]{12}$/);
      expect(generateSlug(name)).not.toBe(generateSlug(name));
    },
  );
});
