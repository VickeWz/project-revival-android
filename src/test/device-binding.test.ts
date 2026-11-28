import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { deviceBlockedMessage } from "@/lib/device-binding";

describe("one child account per phone", () => {
  it("explains why a phone is refused and lets the others in", () => {
    expect(deviceBlockedMessage("other_device")).toMatch(/annan telefon/);
    expect(deviceBlockedMessage("device_taken")).toMatch(/annat barnkonto/);
    expect(deviceBlockedMessage("ok")).toBeNull();
    expect(deviceBlockedMessage("not_child")).toBeNull();
    expect(deviceBlockedMessage("unavailable")).toBeNull();
  });
});
