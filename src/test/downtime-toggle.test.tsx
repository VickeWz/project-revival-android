import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  upsert: vi.fn(), navigate: vi.fn(),
  row: { start_time: "00:00:00", end_time: "07:00:00", days_enabled: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], is_enabled: false },
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ profile: { id: "parent-1" } }) }));
vi.mock("@/lib/router-compat", () => ({ useNavigate: () => mocks.navigate, useSearchParams: () => [new URLSearchParams("childId=child-1")] }));
vi.mock("@/components/layout/AppScreen", () => ({ AppScreen: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const query = { select: () => query, eq: () => query,
        maybeSingle: () => Promise.resolve({ data: table === "profiles" ? { display_name: "Barn" } : mocks.row, error: null }),
        upsert: mocks.upsert };
      return query;
    },
  },
}));
import Downtime from "@/screens/parent/Downtime";

describe("parent downtime toggle persistence", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.row.is_enabled = false; mocks.upsert.mockResolvedValue({ error: null }); });
  afterEach(cleanup);
  it("saves on immediately for the selected child without pressing Save", async () => {
    render(<Downtime />);
    fireEvent.click(await screen.findByRole("switch"));
    await waitFor(() => expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({ parent_id: "parent-1", child_id: "child-1", is_enabled: true, start_time: "00:00", end_time: "07:00" }), { onConflict: "parent_id,child_id" }));
    await waitFor(() => expect(screen.getByRole("switch")).toBeChecked());
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
  it("saves off immediately without pressing Save", async () => {
    mocks.row.is_enabled = true;
    render(<Downtime />);
    fireEvent.click(await screen.findByRole("switch"));
    await waitFor(() => expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({ child_id: "child-1", is_enabled: false }), { onConflict: "parent_id,child_id" }));
    await waitFor(() => expect(screen.getByRole("switch")).not.toBeChecked());
  });
  it("keeps the last saved value when saving fails", async () => {
    mocks.upsert.mockResolvedValue({ error: new Error("offline") });
    render(<Downtime />);
    fireEvent.click(await screen.findByRole("switch"));
    await waitFor(() => expect(mocks.upsert).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("switch")).toBeEnabled());
    expect(screen.getByRole("switch")).not.toBeChecked();
  });
});