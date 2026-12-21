import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DeleteAccountConfirmation } from "./DeleteAccountConfirmation";

vi.mock("@lingui/core/macro", () => ({
  t: (strings: TemplateStringsArray, ...values: unknown[]) =>
    strings.reduce(
      (message, part, index) =>
        `${message}${part}${index < values.length ? String(values[index]) : ""}`,
      "",
    ),
}));

const mocks = vi.hoisted(() => ({
  closeModal: vi.fn(),
  deleteUser: vi.fn(() => Promise.resolve({ data: {}, error: null })),
  push: vi.fn(),
  showPopup: vi.fn(),
}));

vi.mock("@kan/auth/client", () => ({
  authClient: { deleteUser: mocks.deleteUser },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock("~/providers/modal", () => ({
  useModal: () => ({ closeModal: mocks.closeModal }),
}));

vi.mock("~/providers/popup", () => ({
  usePopup: () => ({ showPopup: mocks.showPopup }),
}));

function renderDialog() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <DeleteAccountConfirmation />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("DeleteAccountConfirmation", () => {
  it("renders a visible checked state and unlocks deletion once acknowledged", async () => {
    const user = userEvent.setup();
    renderDialog();

    const checkbox = screen.getByRole<HTMLInputElement>("checkbox");
    const deleteButton = screen.getByRole<HTMLButtonElement>("button", {
      name: "Delete account",
    });

    expect(checkbox.checked).toBe(false);
    expect(deleteButton.disabled).toBe(true);

    await user.click(checkbox);

    expect(checkbox.checked).toBe(true);
    expect(checkbox.className.split(/\s+/)).toEqual(
      expect.arrayContaining([
        "bg-transparent",
        "text-indigo-600",
        "checked:bg-indigo-600",
      ]),
    );
    expect(deleteButton.disabled).toBe(false);
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });

  it("keeps the checkbox keyboard operable and locks deletion again when unchecked", async () => {
    const user = userEvent.setup();
    renderDialog();

    const checkbox = screen.getByRole<HTMLInputElement>("checkbox");
    const deleteButton = screen.getByRole<HTMLButtonElement>("button", {
      name: "Delete account",
    });

    checkbox.focus();
    await user.keyboard(" ");

    expect(checkbox.checked).toBe(true);
    expect(deleteButton.disabled).toBe(false);

    await user.keyboard(" ");

    expect(checkbox.checked).toBe(false);
    expect(deleteButton.disabled).toBe(true);
  });
});
