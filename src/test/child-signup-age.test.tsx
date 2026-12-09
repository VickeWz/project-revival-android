import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { birthYearForAge } from "@/lib/movement-formula";

const mocks = vi.hoisted(() => ({ signUp: vi.fn(), signIn: vi.fn(), reset: vi.fn() }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => mocks }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { resetPasswordForEmail: mocks.reset } } }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() } }));
import Login from "@/screens/Login";

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const fillIn = () => {
  fireEvent.change(screen.getByLabelText("Namn"), { target: { value: "Test" } });
  fireEvent.change(screen.getByLabelText("E-post"), { target: { value: "child-check@example.com" } });
  fireEvent.change(screen.getByLabelText("Lösenord"), { target: { value: "child-fixture" } });
};

it("asks a child for their age and sends it as a birth year", async () => {
  mocks.signUp.mockResolvedValueOnce({ error: null, needsConfirmation: true });
  render(<Login />);
  fireEvent.click(screen.getByRole("button", { name: /Jag är barn/ }));
  const age = screen.getByLabelText("Ålder");
  expect(age).toBeRequired();
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(
    ["Välj ålder", ...Array.from({ length: 15 }, (_, index) => `${5 + index} år`), "20+ år"],
  );
  fillIn();
  fireEvent.change(age, { target: { value: "12" } });
  fireEvent.click(screen.getByRole("button", { name: /^Skapa konto$/ }));
  await waitFor(() =>
    expect(mocks.signUp).toHaveBeenCalledWith("child-check@example.com", "child-fixture", "Test", "child", birthYearForAge(12)),
  );
});

it("lets a child choose 20+, sent as the birth year for 20", async () => {
  mocks.signUp.mockResolvedValueOnce({ error: null, needsConfirmation: true });
  render(<Login />);
  fireEvent.click(screen.getByRole("button", { name: /Jag är barn/ }));
  fillIn();
  fireEvent.change(screen.getByLabelText("Ålder"), { target: { value: "20" } });
  fireEvent.click(screen.getByRole("button", { name: /^Skapa konto$/ }));
  await waitFor(() =>
    expect(mocks.signUp).toHaveBeenCalledWith("child-check@example.com", "child-fixture", "Test", "child", birthYearForAge(20)),
  );
});

it("does not create a child account without an age", async () => {
  render(<Login />);
  fireEvent.click(screen.getByRole("button", { name: /Jag är barn/ }));
  fillIn();
  fireEvent.submit(screen.getByLabelText("Ålder").closest("form")!);
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Välj din ålder."));
  expect(mocks.signUp).not.toHaveBeenCalled();
});

it("does not ask a parent for an age", () => {
  render(<Login />);
  fireEvent.click(screen.getByRole("button", { name: /Jag är förälder/ }));
  expect(screen.getByLabelText("Namn")).toBeInTheDocument();
  expect(screen.queryByLabelText("Ålder")).not.toBeInTheDocument();
});
