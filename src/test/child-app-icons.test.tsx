import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/lib/untyped-db", () => ({ untypedFrom: mocks.from, untypedRpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { ChildAppIcon, ChildAppPicker } from "@/components/parent/ChildAppPicker";
import { cleanApps, createAppSharer, createIconSharer, iconHash, isAppIcon, loadChildApps } from "@/lib/child-apps";

const png = (seed: string) => `data:image/png;base64,${btoa(`png-${seed}`)}`;
const webp = `data:image/webp;base64,${btoa("webp")}`;
const tiktok = { id: "com.zhiliaoapp.musically", name: "TikTok" };
const youtube = { id: "com.google.android.youtube", name: "YouTube" };
const roblox = { id: "com.roblox.client", name: "Roblox" };

afterEach(cleanup);

function memoryStorage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value), values };
}

describe("app icons", () => {
  it("accepts only small PNG and WebP images", () => {
    expect(isAppIcon(png("a"))).toBe(true);
    expect(isAppIcon(webp)).toBe(true);
    expect(isAppIcon("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(isAppIcon("javascript:alert(1)")).toBe(false);
    expect(isAppIcon(`data:image/png;base64,${"A".repeat(16001)}`)).toBe(false);
    expect(cleanApps([{ ...tiktok, icon: png("t") }, { ...youtube, icon: "https://example.com/y.png" }])).toEqual([
      { ...tiktok, icon: png("t") },
      youtube,
    ]);
  });

  it("uploads only icons the database lacks or that changed, 25 at a time", async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `com.example.app${i}`, name: `App ${i}` }));
    const upload = vi.fn().mockResolvedValue(undefined);
    let icons = many.map((app) => ({ id: app.id, icon: png(app.id) }));
    const missing = vi.fn().mockResolvedValue(many.map((app) => app.id));
    const storage = memoryStorage();
    const share = createIconSharer({ list: async () => [...icons, { id: "com.not.shared", icon: png("x") }, { id: "com.bad", icon: "nope" }], missing, upload, storage });

    expect(await share("child-1", many)).toBe(30);
    expect(upload).toHaveBeenCalledTimes(2);
    expect(upload.mock.calls[0]![0]).toHaveLength(25);
    expect(upload.mock.calls[1]![0]).toHaveLength(5);

    // Now the database has them all: nothing to send.
    upload.mockClear();
    missing.mockResolvedValue([]);
    expect(await share("child-1", many)).toBe(0);
    expect(upload).not.toHaveBeenCalled();

    // One app got a new icon, and one was reinstalled (the database lost its icon).
    icons = icons.map((item, i) => (i === 3 ? { ...item, icon: png("new") } : item));
    missing.mockResolvedValue([many[7]!.id]);
    expect(await share("child-1", many)).toBe(2);
    expect(upload).toHaveBeenCalledWith([
      { id: many[3]!.id, icon: png("new") },
      { id: many[7]!.id, icon: png(many[7]!.id) },
    ]);
    expect(JSON.parse(storage.values.get("gamerun.sharedIcons.child-1")!)[many[3]!.id]).toBe(iconHash(png("new")));
  });

  it("sends nothing before the database has icons", async () => {
    const upload = vi.fn();
    const share = createIconSharer({
      list: async () => [{ id: tiktok.id, icon: png("t") }],
      missing: async () => { throw new Error("column child_apps.icon does not exist"); },
      upload,
      storage: memoryStorage(),
    });
    expect(await share("child-1", [tiktok])).toBe(0);
    expect(upload).not.toHaveBeenCalled();
  });

  it("shares icons also when the app list itself did not change", async () => {
    const icons = vi.fn().mockResolvedValue(0);
    const upload = vi.fn().mockResolvedValue(undefined);
    let now = 0;
    const share = createAppSharer({ list: async () => [tiktok], upload, storage: memoryStorage(), now: () => now, icons });
    expect(await share("child-1")).toBe(true);
    now += 7 * 60 * 60 * 1000;
    expect(await share("child-1")).toBe(false);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(icons).toHaveBeenCalledTimes(2);
    expect(icons).toHaveBeenLastCalledWith("child-1", [tiktok]);
  });

  it("reads the icons for the parent, and the names alone before the database has them", async () => {
    const query = (result: unknown) => ({ select: () => ({ eq: async () => result }) });
    mocks.from.mockReturnValueOnce(query({ data: [{ package_name: tiktok.id, label: "TikTok", icon: png("t") }, { package_name: roblox.id, label: "Roblox", icon: null }], error: null }));
    expect(await loadChildApps("child-1")).toEqual([roblox, { ...tiktok, icon: png("t") }]);

    mocks.from
      .mockReturnValueOnce(query({ data: null, error: { code: "42703", message: "column child_apps.icon does not exist" } }))
      .mockReturnValueOnce(query({ data: [{ package_name: tiktok.id, label: "TikTok" }], error: null }));
    expect(await loadChildApps("child-1")).toEqual([tiktok]);
  });

  it("shows each app's own icon in the picker and the first letter without one", () => {
    const { container } = render(
      <ChildAppPicker apps={[{ ...tiktok, icon: png("t") }, youtube]} selected={[]} onChange={() => {}} />,
    );
    const images = container.querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute("src", png("t"));
    expect(screen.getByRole("checkbox", { name: "YouTube" })).toHaveTextContent("Y");
  });

  it("falls back to the first letter when an icon cannot be shown", () => {
    const { container } = render(<ChildAppIcon app={{ ...tiktok, icon: png("t") }} />);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(container).toHaveTextContent("T");
  });
});
