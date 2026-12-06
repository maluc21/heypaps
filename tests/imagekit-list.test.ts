/**
 * Listado de archivos del DAM: la API de ImageKit rechaza con HTTP 400
 * `fileType=file` (solo acepta all, image, non-image). Esto hizo fallar el
 * cron de limpieza en producción; el filtro correcto es `type=file`.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { listFiles } from "@/lib/imagekit-admin";

function fileEntry(n: number) {
  return { fileId: `id-${n}`, filePath: `/stores/s/f${n}.jpg`, createdAt: "2026-01-01T00:00:00Z" };
}

afterEach(() => vi.unstubAllGlobals());

describe("listFiles", () => {
  it("filtra con type=file y no envía fileType", async () => {
    const fetchMock = vi.fn(async () => Response.json([fileEntry(1)]));
    vi.stubGlobal("fetch", fetchMock);

    const result = await listFiles("/stores/s/", "k");

    const url = String((fetchMock.mock.calls[0] as unknown[])[0]);
    expect(url).toContain("type=file");
    expect(url).not.toContain("fileType");
    expect(result).toHaveLength(1);
  });

  it("pagina con skip hasta que una página viene incompleta", async () => {
    const page1 = Array.from({ length: 1000 }, (_, i) => fileEntry(i));
    const page2 = [fileEntry(1000), fileEntry(1001)];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(page1))
      .mockResolvedValueOnce(Response.json(page2));
    vi.stubGlobal("fetch", fetchMock);

    const result = await listFiles("/stores/s/", "k");

    expect(result).toHaveLength(1002);
    expect(String((fetchMock.mock.calls[1] as unknown[])[0])).toContain("skip=1000");
  });

  it("lanza si ImageKit responde con error (no devuelve una lista parcial)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("x", { status: 400 })));
    await expect(listFiles("/stores/s/", "k")).rejects.toThrow(/HTTP 400/);
  });
});

describe("límite de tasa (HTTP 429)", () => {
  it("retryDelayMs usa X-RateLimit-Reset, luego Retry-After, y acota el valor", async () => {
    const { retryDelayMs } = await import("@/lib/imagekit-admin");
    const h = (o: Record<string, string>) => ({ headers: new Headers(o) });
    expect(retryDelayMs(h({ "x-ratelimit-reset": "1500" }), 0)).toBe(1500);
    expect(retryDelayMs(h({ "retry-after": "2" }), 0)).toBe(2000);
    expect(retryDelayMs(h({}), 0)).toBe(500);
    expect(retryDelayMs(h({}), 2)).toBe(2000);
    expect(retryDelayMs(h({ "x-ratelimit-reset": "999999" }), 0)).toBe(6000);
  });

  it("reintenta el listado tras un 429 y devuelve el resultado", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response("", { status: 429, headers: { "x-ratelimit-reset": "100" } }))
        .mockResolvedValueOnce(Response.json([fileEntry(1)]));
      vi.stubGlobal("fetch", fetchMock);

      const pending = listFiles("/stores/s/", "k");
      await vi.advanceTimersByTimeAsync(1000);
      const result = await pending;

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(result).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("falla si el 429 persiste tras agotar los reintentos", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn(async () => new Response("", { status: 429, headers: { "x-ratelimit-reset": "100" } }));
      vi.stubGlobal("fetch", fetchMock);

      const pending = listFiles("/stores/s/", "k");
      const assertion = expect(pending).rejects.toThrow(/HTTP 429/);
      await vi.advanceTimersByTimeAsync(10_000);
      await assertion;
      expect(fetchMock).toHaveBeenCalledTimes(5);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("deleteFolder", () => {
  it("envía DELETE /v1/folder con la ruta normalizada y tolera 404", async () => {
    const { deleteFolder } = await import("@/lib/imagekit-admin");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response("", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    expect(await deleteFolder("stores/abc", "k")).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.imagekit.io/v1/folder");
    expect(init.method).toBe("DELETE");
    expect(JSON.parse(String(init.body))).toEqual({ folderPath: "/stores/abc/" });
    expect(await deleteFolder("/stores/abc/", "k")).toBe(false);
  });
});
