import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const plugin = vi.hoisted(() => ({
  checkPermissions: vi.fn(),
  requestPermissions: vi.fn(),
  schedule: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => "android" } }));
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: plugin }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }));

import { NotificationSettings } from "@/components/settings/NotificationSettings";
import { ALL_NOTIFICATION_IDS, getNotificationSettings, type PlannedNotification } from "@/lib/notifications";
import {
  clearNotifications, onNotificationsGranted, requestNotificationPermission, syncNotifications,
} from "@/services/localNotifications";

const reminder = (id: number, at: number): PlannedNotification => ({ id, at, title: "Dags att röra på dig?", body: "…" });

// A plain in-memory localStorage (this Node has none in tests).
const stored = new Map<string, string>();
beforeEach(() => {
  vi.clearAllMocks();
  stored.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
    clear: () => stored.clear(),
  });
  plugin.checkPermissions.mockResolvedValue({ display: "granted" });
  plugin.schedule.mockResolvedValue({ notifications: [] });
  plugin.cancel.mockResolvedValue(undefined);
});

describe("syncing with the phone", () => {
  it("schedules a plan once and replaces it when it changes", async () => {
    await clearNotifications();
    plugin.cancel.mockClear();
    const plan = [reminder(1011, Date.UTC(2026, 11, 6, 15))];
    await syncNotifications(plan);
    await syncNotifications(plan);
    expect(plugin.schedule).toHaveBeenCalledTimes(1);
    expect(plugin.cancel).toHaveBeenCalledWith({ notifications: ALL_NOTIFICATION_IDS.map((id) => ({ id })) });
    expect(plugin.schedule.mock.calls[0]![0].notifications[0]).toMatchObject({ id: 1011, title: "Dags att röra på dig?", schedule: { allowWhileIdle: true } });

    await syncNotifications([reminder(1012, Date.UTC(2026, 11, 7, 15))]);
    expect(plugin.schedule).toHaveBeenCalledTimes(2);
    expect(plugin.cancel).toHaveBeenCalledTimes(2);
  });

  it("schedules nothing without permission, and tries again later", async () => {
    plugin.checkPermissions.mockResolvedValue({ display: "prompt" });
    const plan = [reminder(1011, Date.UTC(2026, 11, 8, 15))];
    await syncNotifications(plan);
    expect(plugin.schedule).not.toHaveBeenCalled();
    plugin.checkPermissions.mockResolvedValue({ display: "granted" });
    await syncNotifications(plan);
    expect(plugin.schedule).toHaveBeenCalledTimes(1);
  });

  it("removes everything on sign-out", async () => {
    await syncNotifications([reminder(1011, Date.UTC(2026, 11, 9, 15))]);
    plugin.cancel.mockClear();
    await clearNotifications();
    expect(plugin.cancel).toHaveBeenCalledTimes(1);
  });

  it("tells listeners when the child allows notifications", async () => {
    const granted = vi.fn();
    const stop = onNotificationsGranted(granted);
    plugin.requestPermissions.mockResolvedValue({ display: "granted" });
    await expect(requestNotificationPermission()).resolves.toBe("granted");
    expect(granted).toHaveBeenCalledTimes(1);
    stop();
  });
});

describe("Inställningar → Notiser", () => {
  it("shows three switches that are on from the start", async () => {
    plugin.checkPermissions.mockResolvedValue({ display: "granted" });
    render(<NotificationSettings profileId="child-1" />);
    for (const name of ["Skärmtiden snart slut", "Tid som går ut", "Påminnelse att röra på dig"]) {
      expect(screen.getByRole("switch", { name })).toHaveAttribute("aria-checked", "true");
    }
    fireEvent.click(screen.getByRole("switch", { name: "Påminnelse att röra på dig" }));
    expect(getNotificationSettings("child-1").moveReminder).toBe(false);
    expect(plugin.requestPermissions).not.toHaveBeenCalled();
  });

  it("asks the phone when a switch is turned on without permission, and says where to fix a no", async () => {
    plugin.checkPermissions.mockResolvedValue({ display: "prompt" });
    plugin.requestPermissions.mockResolvedValue({ display: "denied" });
    localStorage.setItem("gamerun.notifications.child-2", JSON.stringify({ expiring: false }));
    render(<NotificationSettings profileId="child-2" />);
    await waitFor(() => expect(plugin.checkPermissions).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("switch", { name: "Tid som går ut" }));
    await waitFor(() => expect(plugin.requestPermissions).toHaveBeenCalledTimes(1));
    expect(toastError).toHaveBeenCalledWith("Notiser är avstängda för GameRun", { description: "Slå på dem i telefonens inställningar." });
    expect(await screen.findByRole("status")).toHaveTextContent("Notiser är avstängda för GameRun i telefonens inställningar.");
    expect(getNotificationSettings("child-2").expiring).toBe(true);
  });
});
