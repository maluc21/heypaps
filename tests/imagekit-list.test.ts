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
