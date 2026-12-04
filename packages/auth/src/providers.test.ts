import { afterEach, describe, expect, it, vi } from "vitest";

import { isEmailSignInEnabled } from "./providers";

describe("isEmailSignInEnabled", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is on unless email is disabled", () => {
    expect(isEmailSignInEnabled()).toBe(true);
    vi.stubEnv("NEXT_PUBLIC_DISABLE_EMAIL", "TRUE");
    expect(isEmailSignInEnabled()).toBe(false);
  });

  it("is always on in cloud", () => {
    vi.stubEnv("NEXT_PUBLIC_DISABLE_EMAIL", "true");
    vi.stubEnv("NEXT_PUBLIC_KAN_ENV", "cloud");
    expect(isEmailSignInEnabled()).toBe(true);
  });
});
