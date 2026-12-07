import { describe, expect, it } from "vitest";
import { normalizeSocialLink, type SocialPlatform } from "@/lib/social-links";

const value = (platform: SocialPlatform, raw: string) => {
  const result = normalizeSocialLink(platform, raw);
  if (!result.ok) throw new Error(result.error);
  return result.value;
};
const error = (platform: SocialPlatform, raw: string) => {
  const result = normalizeSocialLink(platform, raw);
  return result.ok ? null : result.error;
};

describe("normalizeSocialLink", () => {
  it("vacío es válido y queda vacío", () => {
    expect(value("instagram", "")).toBe("");
    expect(value("x", "   ")).toBe("");
  });

  it("un usuario, con o sin @, da el enlace canónico", () => {
    expect(value("instagram", "@mi.tienda_1")).toBe("https://instagram.com/mi.tienda_1");
    expect(value("tiktok", "mitienda")).toBe("https://tiktok.com/@mitienda");
    expect(value("youtube", "@micanal")).toBe("https://youtube.com/@micanal");
    expect(value("linkedin", "miempresa")).toBe("https://linkedin.com/in/miempresa");
    expect(value("x", "tuusuario")).toBe("https://x.com/tuusuario");
  });

  it("normaliza enlaces: www, móvil, sin https, parámetros y barra final", () => {
    expect(value("instagram", "https://www.instagram.com/mi.tienda/?igsh=abc#x")).toBe("https://instagram.com/mi.tienda");
    expect(value("facebook", "m.facebook.com/mipagina")).toBe("https://facebook.com/mipagina");
    expect(value("facebook", "https://facebook.com/profile.php?id=1000123")).toBe("https://facebook.com/profile.php?id=1000123");
    expect(value("tiktok", "https://www.tiktok.com/@mi.tienda?lang=es")).toBe("https://tiktok.com/@mi.tienda");
    expect(value("linkedin", "https://www.linkedin.com/company/mi-empresa/about")).toBe("https://linkedin.com/company/mi-empresa");
    expect(value("youtube", "https://youtube.com/channel/UC123_abc")).toBe("https://youtube.com/channel/UC123_abc");
    expect(value("x", "https://twitter.com/tuusuario")).toBe("https://x.com/tuusuario");
  });

  it("es idempotente: lo guardado se vuelve a aceptar igual", () => {
    for (const [platform, raw] of [
      ["instagram", "@a.b"],
      ["facebook", "https://facebook.com/profile.php?id=99"],
      ["tiktok", "u"],
      ["linkedin", "https://linkedin.com/school/uni"],
      ["youtube", "https://youtube.com/c/canal"],
      ["x", "u_1"],
    ] as const) {
      const once = value(platform, raw);
      expect(value(platform, once)).toBe(once);
    }
  });

  it("rechaza el enlace de otra red y nombra la red afectada", () => {
    expect(error("instagram", "https://facebook.com/mi.tienda")).toBe("Instagram: el enlace no es de Instagram.");
    expect(error("x", "https://instagram.com/tuusuario")).toMatch(/^X \(Twitter\): el enlace no es de X/);
    expect(error("instagram", "https://evil.com/instagram.com/x")).toMatch(/no es de Instagram/);
    expect(error("instagram", "https://instagram.com.evil.com/x")).toMatch(/no es de Instagram/);
  });

  it("rechaza enlaces sin perfil o con formato equivocado", () => {
    expect(error("instagram", "https://instagram.com/")).toMatch(/no apunta a un perfil/);
    expect(error("tiktok", "https://tiktok.com/mitienda")).toMatch(/@usuario/);
    expect(error("linkedin", "https://linkedin.com/feed")).toMatch(/linkedin\.com\/company/);
    expect(error("youtube", "https://youtube.com/watch?v=abc")).toMatch(/canal/);
    expect(error("facebook", "https://facebook.com/profile.php?id=abc")).toMatch(/perfil/);
  });

  it("rechaza texto que no es usuario ni enlace, y esquemas peligrosos", () => {
    for (const raw of ["a b", "a?x=1", "javascript:alert(1)", "<x>", "mi tienda!", "https://"]) {
      expect(error("instagram", raw)).toMatch(/^Instagram:/);
    }
    expect(error("instagram", "ftp://instagram.com/x")).toMatch(/^Instagram:/);
    expect(error("instagram", "javascript://instagram.com/%0Aalert(1)")).toMatch(/^Instagram:/);
  });
});
