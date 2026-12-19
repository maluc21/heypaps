export type QrImageSettings = {
  src: string;
  height: number;
  width: number;
  excavate: boolean;
  crossOrigin: "anonymous";
};

/** URL que se codifica en el QR, con origen para distinguir escaneos. */
export function buildQrTargetUrl(rawUrl: string): string {
  try {
    const target = new URL(rawUrl);
    target.searchParams.set("src", "qr");
    return target.toString();
  } catch {
    const [base, hash = ""] = rawUrl.split("#");
    const separator = base.includes("?") ? "&" : "?";
    return `${base}${separator}src=qr${hash ? `#${hash}` : ""}`;
  }
}

/** Con logo se usa corrección alta; sin logo, Q para buena lectura impresa. */
export function qrErrorLevel(includeLogo: boolean): "H" | "Q" {
  return includeLogo ? "H" : "Q";
}

/** Logo centrado ~20% del QR, con excavación para no dañar los módulos. */
export function qrImageSettings(
  size: number,
  logoUrl: string | null | undefined,
): QrImageSettings | undefined {
  const src = logoUrl?.trim();
  if (!src) return undefined;
  const logoSize = Math.max(1, Math.round(size * 0.2));
  return {
    src,
    height: logoSize,
    width: logoSize,
    excavate: true,
    crossOrigin: "anonymous",
  };
}
