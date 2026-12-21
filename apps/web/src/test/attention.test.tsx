import { actionLabel, COPY } from "@mmi/shared";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AttentionPage } from "../admin/AttentionPage";

const discardOutboxItem = vi.fn(async (_key: string) => undefined);
const items = [
  {
    idempotencyKey: "k1",
    rpcName: "cancel_registration",
    status: "needs_attention" as const,
    lastError: "El cupo ya no está activo.",
    createdAt: "2026-12-21T12:00:00.000Z",
  },
];

vi.mock("../admin/AdminShell", () => ({
  AdminShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("../lib/db", () => ({
  db: {
    outbox: {
      orderBy: () => ({
        toArray: async () => items,
      }),
    },
  },
}));

vi.mock("../lib/sync", () => ({
  discardOutboxItem: (key: string) => discardOutboxItem(key),
  replayQueue: vi.fn(async () => undefined),
  retryOutboxItem: vi.fn(async () => undefined),
}));

describe("attention queue", () => {
  beforeEach(() => {
    discardOutboxItem.mockClear();
  });

  it("asks staff to confirm before discarding a blocked call", async () => {
    render(<AttentionPage />);
    expect(await screen.findByText(actionLabel("cancel_registration"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    const dialog = screen.getByRole("dialog", { name: "Descartar esta acción" });
    const confirm = within(dialog).getByRole("button", { name: "Descartar" });
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getByLabelText(COPY.confirmDiscardCall));
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => {
      expect(discardOutboxItem).toHaveBeenCalledWith("k1");
    });
  });
});
