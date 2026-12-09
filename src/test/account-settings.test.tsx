import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  updateUser: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/lib/untyped-db", () => ({ untypedRpc: mocks.rpc, untypedFrom: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { updateUser: mocks.updateUser },
    from: () => ({
      update: (values: unknown) => ({ eq: (_c: string, id: string) => mocks.update(values, id) }),
    }),
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import {
  cleanName,
  deleteMyAccount,
  isEmail,
  passwordProblem,
  saveDisplayName,
} from "@/lib/account";
import { DeleteAccount } from "@/components/settings/DeleteAccount";

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe("account helpers", () => {
  it("cleans names and refuses empty or too long ones", () => {
    expect(cleanName("  Elsa   Berg ")).toBe("Elsa Berg");
    expect(cleanName("   ")).toBeNull();
    expect(cleanName("x".repeat(41))).toBeNull();
  });

  it("checks new passwords and e-mail addresses", () => {
    expect(passwordProblem("kort", "kort")).toMatch(/minst 8/);
    expect(passwordProblem("långtlösen", "långtlösem")).toBe("Lösenorden är inte lika.");
    expect(passwordProblem("långtlösen", "långtlösen")).toBeNull();
    expect(isEmail("anna@exempel.se")).toBe(true);
    expect(isEmail("anna@exempel")).toBe(false);
  });

  it("saves only the cleaned name", async () => {
    mocks.update.mockResolvedValue({ error: null });
    await saveDisplayName("p1", "  Anna ");
    expect(mocks.update).toHaveBeenCalledWith({ display_name: "Anna" }, "p1");
    await expect(saveDisplayName("p1", " ")).rejects.toThrow();
  });

  it("reads the delete answers", async () => {
    mocks.rpc.mockResolvedValue({ data: { status: "invalid", attemptsRemaining: 3 }, error: null });
    expect(await deleteMyAccount(" 123456 ")).toEqual({ status: "invalid", attemptsRemaining: 3 });
    expect(mocks.rpc).toHaveBeenCalledWith("delete_my_account", { p_code: "123456" });
    mocks.rpc.mockResolvedValue({ data: { status: "deleted" }, error: null });
    await deleteMyAccount();
    expect(mocks.rpc).toHaveBeenLastCalledWith("delete_my_account", { p_code: null });
  });
});

describe("Radera konto", () => {
  it("lets a parent delete only after typing RADERA", async () => {
    const onDeleted = vi.fn();
    mocks.rpc.mockResolvedValue({ data: { status: "deleted" }, error: null });
    render(<DeleteAccount target={{ kind: "parent" }} onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole("button", { name: "Radera mitt konto" }));
    expect(await screen.findByText(/Dina barn kopplas bort/)).toBeInTheDocument();
    const confirm = screen.getAllByRole("button", { name: "Radera mitt konto" }).at(-1)!;
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Skriv RADERA för att bekräfta"), {
      target: { value: "radera" },
    });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(mocks.rpc).toHaveBeenCalledWith("delete_my_account", { p_code: null });
  });

  it("asks a linked child for the parent's code and says when it is wrong", async () => {
    const onDeleted = vi.fn();
    mocks.rpc.mockResolvedValueOnce({
      data: { status: "invalid", attemptsRemaining: 4 },
      error: null,
    });
    render(<DeleteAccount target={{ kind: "child", parentName: "Anna" }} onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole("button", { name: "Radera mitt konto" }));
    const code = await screen.findByLabelText(/Kod från Anna/);
    fireEvent.change(code, { target: { value: "12a3456" } });
    expect(code).toHaveValue("123456");
    fireEvent.click(screen.getAllByRole("button", { name: "Radera mitt konto" }).at(-1)!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Fel kod. Du har 4 försök kvar.");
    expect(onDeleted).not.toHaveBeenCalled();

    mocks.rpc.mockResolvedValueOnce({ data: { status: "deleted" }, error: null });
    fireEvent.click(screen.getAllByRole("button", { name: "Radera mitt konto" }).at(-1)!);
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(mocks.rpc).toHaveBeenLastCalledWith("delete_my_account", { p_code: "123456" });
  });

  it("lets a child without a parent delete at once", async () => {
    const onDeleted = vi.fn();
    mocks.rpc.mockResolvedValue({ data: { status: "deleted" }, error: null });
    render(<DeleteAccount target={{ kind: "child", parentName: null }} onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole("button", { name: "Radera mitt konto" }));
    await screen.findByText(/Alla dina steg/);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Radera mitt konto" }).at(-1)!);
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
  });

  it("lets a parent delete a child's account and says when the database is not ready", async () => {
    const onDeleted = vi.fn();
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function" },
    });
    render(
      <DeleteAccount
        target={{ kind: "linkedChild", childId: "c1", childName: "Elsa" }}
        onDeleted={onDeleted}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Radera Elsas konto" }));
    expect(await screen.findByText(/Elsa loggas ut på sin telefon/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Skriv RADERA för att bekräfta"), {
      target: { value: "RADERA" },
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Radera Elsas konto" }).at(-1)!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Det går inte att radera konton än");
    expect(mocks.rpc).toHaveBeenCalledWith("delete_child_account", { p_child_id: "c1" });

    mocks.rpc.mockResolvedValueOnce({ data: { status: "deleted" }, error: null });
    fireEvent.click(screen.getAllByRole("button", { name: "Radera Elsas konto" }).at(-1)!);
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
  });
});
