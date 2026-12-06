import { describe, expect, it } from "vitest";
import {
  GRACE_MS,
  isStaleOrphan,
  mapLimit,
  parseScan,
  unknownStoreFolders,
} from "@/lib/dam-cleanup";

const NOW = Date.parse("2026-12-06T12:00:00Z");
const old = new Date(NOW - GRACE_MS - 1000).toISOString();
const fresh = new Date(NOW - 60_000).toISOString();

describe("parseScan", () => {
  it("acepta la forma antigua (arreglo)", () => {
    const scan = parseScan([{ store_id: "AAA", file_ids: ["f1"] }]);
    expect(scan?.stores[0].fileIds.has("f1")).toBe(true);
    expect(scan?.knownStoreIds.has("aaa")).toBe(true);
  });

  it("acepta la forma nueva y suma las tiendas borradas a las conocidas", () => {
    const scan = parseScan({
      stores: [{ store_id: "a", file_ids: [] }],
      known_store_ids: ["a", "B"],
    });
    expect([...scan!.knownStoreIds].sort()).toEqual(["a", "b"]);
  });

  it("rechaza formas irreconocibles en vez de devolver una lista vacía", () => {
    expect(parseScan(null)).toBeNull();
    expect(parseScan("x")).toBeNull();
    expect(parseScan({ stores: "no" })).toBeNull();
    expect(parseScan([{ file_ids: [] }])).toBeNull();
  });
});

describe("isStaleOrphan", () => {
  const registered = new Set(["ok"]);
  it("borra lo no registrado y viejo", () => {
    expect(isStaleOrphan({ fileId: "x", createdAt: old }, registered, NOW)).toBe(true);
  });
  it("conserva lo registrado, lo reciente y lo sin fecha", () => {
    expect(isStaleOrphan({ fileId: "ok", createdAt: old }, registered, NOW)).toBe(false);
    expect(isStaleOrphan({ fileId: "x", createdAt: fresh }, registered, NOW)).toBe(false);
    expect(isStaleOrphan({ fileId: "x" }, registered, NOW)).toBe(false);
    expect(isStaleOrphan({ fileId: "x", createdAt: "basura" }, registered, NOW)).toBe(false);
    expect(isStaleOrphan({ fileId: "", createdAt: old }, registered, NOW)).toBe(false);
  });
});

describe("unknownStoreFolders", () => {
  it("ignora las tiendas conocidas sin distinguir mayúsculas", () => {
    const known = new Set(["abc"]);
    expect(unknownStoreFolders(["ABC", "zzz"], known)).toEqual(["zzz"]);
  });
});

describe("mapLimit", () => {
  it("respeta el límite y el orden", async () => {
    let running = 0;
    let peak = 0;
    const out = await mapLimit([1, 2, 3, 4, 5, 6], 2, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10, 12]);
    expect(peak).toBeLessThanOrEqual(2);
  });
});

describe("isDeletableStrayFolder", () => {
  it("solo acepta nombres con forma de id de tienda", async () => {
    const { isDeletableStrayFolder } = await import("@/lib/dam-cleanup");
    expect(isDeletableStrayFolder("739b95f6-0915-4b41-8a83-b5f77d915007")).toBe(true);
    for (const name of ["perf", "..", "a/b", "", "739b95f6-0915-4b41-8a83-b5f77d91500"]) {
      expect(isDeletableStrayFolder(name)).toBe(false);
    }
  });
});
