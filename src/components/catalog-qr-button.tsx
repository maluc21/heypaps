"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";
import { flushSync } from "react-dom";
import { useTranslations } from "next-intl";
import {
  Download,
  FileCode2,
  Image as ImageIcon,
  Loader2,
  QrCode,
  Sparkles,
} from "lucide-react";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { acknowledgeStoreQr } from "@/lib/actions/store";
import {
  buildQrTargetUrl,
  qrErrorLevel,
  qrImageSettings,
} from "@/lib/qr";

const PREVIEW_SIZE = 200;
const EXPORT_SIZE = 1024;
const POSTER_WIDTH = 1080;
const POSTER_HEIGHT = 1350;
const FONT_STACK =
  'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

type Props = {
  url: string;
  slug: string;
  storeId: string;
  storeName: string;
  logoUrl?: string | null;
  needsRefresh: boolean;
};

function subscribeToDesktop(callback: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const media = window.matchMedia("(min-width: 768px)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function getDesktopSnapshot() {
  return typeof window !== "undefined" &&
    typeof window.matchMedia === "function"
    ? window.matchMedia("(min-width: 768px)").matches
    : false;
}

function getDesktopServerSnapshot() {
  return false;
}

function useIsDesktop() {
  return useSyncExternalStore(
    subscribeToDesktop,
    getDesktopSnapshot,
    getDesktopServerSnapshot,
  );
}

function isSecurityError(error: unknown) {
  if (typeof DOMException !== "undefined" && error instanceof DOMException) {
    return error.name === "SecurityError";
  }
  return (
    error instanceof Error &&
    /securityerror|tainted|insecure/i.test(error.message)
  );
}

function triggerAnchorDownload(href: string, filename: string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function downloadBlob(blob: Blob, filename: string) {
  const href = URL.createObjectURL(blob);
  triggerAnchorDownload(href, filename);
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("No se pudo generar la imagen."));
      }, "image/png");
    } catch (error) {
      reject(error);
    }
  });
}

async function renderFixedPng(
  source: HTMLCanvasElement,
  width: number,
  height: number,
): Promise<Blob> {
  const output = document.createElement("canvas");
  output.width = width;
  output.height = height;
  const context = output.getContext("2d");
  if (!context) throw new Error("Canvas no disponible.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(source, 0, 0, width, height);
  return canvasToPngBlob(output);
}

function nextFrame() {
  return new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve());
    } else {
      window.setTimeout(resolve, 0);
    }
  });
}

async function waitForCanvasRedraw() {
  await nextFrame();
  await nextFrame();
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function fitFontSize(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  weight: number,
) {
  let size = startSize;
  do {
    context.font = `${weight} ${size}px ${FONT_STACK}`;
    if (context.measureText(text).width <= maxWidth) break;
    size -= 2;
  } while (size > minSize);
  return size;
}

function clampTextToWidth(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
) {
  if (context.measureText(text).width <= maxWidth) return text;
  let clipped = text;
  while (clipped.length > 1 && context.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped.trimEnd()}…`;
}

async function renderPosterBlob(
  source: HTMLCanvasElement,
  params: { storeName: string; scanText: string; cleanUrl: string },
): Promise<Blob> {
  if (typeof document !== "undefined" && "fonts" in document) {
    await document.fonts.ready.catch(() => undefined);
  }

  const canvas = document.createElement("canvas");
  canvas.width = POSTER_WIDTH;
  canvas.height = POSTER_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas no disponible.");

  context.fillStyle = "#F7F5EF";
  context.fillRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);

  context.textAlign = "center";
  context.textBaseline = "middle";

  const rawStoreName = params.storeName.trim() || "HeyPaps";
  const nameMaxWidth = POSTER_WIDTH - 180;
  const nameSize = fitFontSize(
    context,
    rawStoreName,
    nameMaxWidth,
    72,
    38,
    700,
  );
  context.font = `700 ${nameSize}px ${FONT_STACK}`;
  const storeName = clampTextToWidth(context, rawStoreName, nameMaxWidth);
  context.fillStyle = "#18181B";
  context.fillText(storeName, POSTER_WIDTH / 2, 150);

  const cardX = 140;
  const cardY = 250;
  const cardWidth = 800;
  const cardHeight = 800;
  context.save();
  context.shadowColor = "rgba(24, 24, 27, 0.14)";
  context.shadowBlur = 40;
  context.shadowOffsetY = 18;
  roundedRect(context, cardX, cardY, cardWidth, cardHeight, 40);
  context.fillStyle = "#FFFFFF";
  context.fill();
  context.restore();

  context.save();
  roundedRect(context, cardX, cardY, cardWidth, cardHeight, 40);
  context.strokeStyle = "rgba(24, 24, 27, 0.08)";
  context.lineWidth = 2;
  context.stroke();
  context.restore();

  const qrSize = 720;
  context.drawImage(
    source,
    (POSTER_WIDTH - qrSize) / 2,
    cardY + (cardHeight - qrSize) / 2,
    qrSize,
    qrSize,
  );

  const scanSize = fitFontSize(
    context,
    params.scanText,
    POSTER_WIDTH - 160,
    42,
    30,
    600,
  );
  context.fillStyle = "#18181B";
  context.font = `600 ${scanSize}px ${FONT_STACK}`;
  context.fillText(params.scanText, POSTER_WIDTH / 2, 1165);

  const urlSize = fitFontSize(
    context,
    params.cleanUrl,
    POSTER_WIDTH - 180,
    30,
    22,
    500,
  );
  context.fillStyle = "#57534E";
  context.font = `500 ${urlSize}px ${FONT_STACK}`;
  context.fillText(params.cleanUrl, POSTER_WIDTH / 2, 1232);

  return canvasToPngBlob(canvas);
}

export function CatalogQrButton({
  url,
  slug,
  storeId,
  storeName,
  logoUrl,
  needsRefresh,
}: Props) {
  const t = useTranslations("dashboard.panel");
  const router = useRouter();
  const isDesktop = useIsDesktop();
  const [open, setOpen] = useState(false);
  const [acknowledgedSlug, setAcknowledgedSlug] = useState<string | null>(null);
  const [includeLogo, setIncludeLogo] = useState(true);
  const [logoState, setLogoState] = useState<{
    url: string;
    status: "ready" | "error";
  } | null>(null);
  const exportCanvasRef = useRef<HTMLCanvasElement>(null);
  const exportSvgRef = useRef<SVGSVGElement>(null);
  const logoFallbackNotifiedRef = useRef(false);

  const normalizedLogoUrl = logoUrl?.trim() || null;
  const refreshNeeded = needsRefresh && acknowledgedSlug !== slug;
  const qrValue = useMemo(() => buildQrTargetUrl(url), [url]);
  const cleanUrl = url.replace(/^https?:\/\//, "");

  useEffect(() => {
    if (!normalizedLogoUrl) return;
    let cancelled = false;
    const image = new window.Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (!cancelled) setLogoState({ url: normalizedLogoUrl, status: "ready" });
    };
    image.onerror = () => {
      if (!cancelled) setLogoState({ url: normalizedLogoUrl, status: "error" });
    };
    image.src = normalizedLogoUrl;
    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [normalizedLogoUrl]);

  const logoStatus: "none" | "loading" | "ready" | "error" = !normalizedLogoUrl
    ? "none"
    : logoState?.url === normalizedLogoUrl
      ? logoState.status
      : "loading";
  const effectiveIncludeLogo = includeLogo && logoStatus === "ready";
  const level = qrErrorLevel(effectiveIncludeLogo);

  const previewImageSettings = useMemo(
    () =>
      effectiveIncludeLogo
        ? qrImageSettings(PREVIEW_SIZE, normalizedLogoUrl)
        : undefined,
    [effectiveIncludeLogo, normalizedLogoUrl],
  );
  const exportImageSettings = useMemo(
    () =>
      effectiveIncludeLogo
        ? qrImageSettings(EXPORT_SIZE, normalizedLogoUrl)
        : undefined,
    [effectiveIncludeLogo, normalizedLogoUrl],
  );

  const notifyLogoFallback = () => {
    if (logoFallbackNotifiedRef.current) return;
    logoFallbackNotifiedRef.current = true;
    toast.warning(t("qrLogoFallback"));
  };

  const acknowledgeIfNeeded = (hadPendingRefresh: boolean) => {
    if (!hadPendingRefresh) return;
    void acknowledgeStoreQr(storeId)
      .then((res) => {
        if (res.error) return;
        setAcknowledgedSlug(slug);
        router.refresh();
      })
      .catch(() => {});
  };

  const exportQrBlob = async (
    render: (source: HTMLCanvasElement) => Promise<Blob>,
  ): Promise<{ blob: Blob; fallbackUsed: boolean }> => {
    const source = exportCanvasRef.current;
    if (!source) throw new Error(t("qrError"));
    try {
      return { blob: await render(source), fallbackUsed: false };
    } catch (error) {
      if (!effectiveIncludeLogo || !isSecurityError(error)) throw error;
      flushSync(() => {
        setIncludeLogo(false);
        if (normalizedLogoUrl) {
          setLogoState({ url: normalizedLogoUrl, status: "error" });
        }
      });
      await waitForCanvasRedraw();
      const cleanSource = exportCanvasRef.current;
      if (!cleanSource) throw error;
      return { blob: await render(cleanSource), fallbackUsed: true };
    }
  };

  const handleDownloadPng = async () => {
    const hadPendingRefresh = refreshNeeded;
    try {
      if (includeLogo && logoStatus === "error") notifyLogoFallback();
      const { blob, fallbackUsed } = await exportQrBlob((source) =>
        renderFixedPng(source, EXPORT_SIZE, EXPORT_SIZE),
      );
      if (fallbackUsed) notifyLogoFallback();
      downloadBlob(blob, `qr-${slug}.png`);
      toast.success(
        hadPendingRefresh ? t("qrNewDownloaded") : t("qrDownloaded"),
      );
      acknowledgeIfNeeded(hadPendingRefresh);
    } catch {
      toast.error(t("qrError"));
    }
  };

  const handleDownloadSvg = () => {
    const svg = exportSvgRef.current;
    if (!svg) {
      toast.error(t("qrError"));
      return;
    }
    const hadPendingRefresh = refreshNeeded;
    if (includeLogo && logoStatus === "error") notifyLogoFallback();
    try {
      const clone = svg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      const markup = new XMLSerializer().serializeToString(clone);
      const blob = new Blob(
        [`<?xml version="1.0" encoding="UTF-8"?>\n${markup}`],
        { type: "image/svg+xml;charset=utf-8" },
      );
      downloadBlob(blob, `qr-${slug}.svg`);
      toast.success(
        hadPendingRefresh ? t("qrNewDownloaded") : t("qrSvgDownloaded"),
      );
      acknowledgeIfNeeded(hadPendingRefresh);
    } catch {
      toast.error(t("qrError"));
    }
  };

  const handleDownloadPoster = async () => {
    const hadPendingRefresh = refreshNeeded;
    try {
      if (includeLogo && logoStatus === "error") notifyLogoFallback();
      const { blob, fallbackUsed } = await exportQrBlob((source) =>
        renderPosterBlob(source, {
          storeName,
          scanText: t("qrPosterScan"),
          cleanUrl,
        }),
      );
      if (fallbackUsed) notifyLogoFallback();
      downloadBlob(blob, `qr-${slug}-cartel.png`);
      toast.success(t("qrPosterDownloaded"));
      acknowledgeIfNeeded(hadPendingRefresh);
    } catch {
      toast.error(t("qrError"));
    }
  };

  const logoUnavailable = logoStatus === "error";
  const logoLoading = logoStatus === "loading";

  const modalBody = (
    <>
      {refreshNeeded ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs"
        >
          <Sparkles
            className="mt-0.5 size-4 shrink-0 text-primary"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <p className="font-semibold text-foreground">
              {t("qrRefreshTitle")}
            </p>
            <p className="text-muted-foreground">{t("qrRefreshBody")}</p>
          </div>
        </div>
      ) : null}

      <div className="flex justify-center rounded-lg border border-border bg-white p-3">
        <QRCodeCanvas
          value={qrValue}
          size={PREVIEW_SIZE}
          marginSize={4}
          level={level}
          imageSettings={previewImageSettings}
          title={t("qrAria", { url: qrValue })}
        />
      </div>

      <p className="truncate text-center font-mono text-xs text-muted-foreground">
        {cleanUrl}
      </p>

      {normalizedLogoUrl ? (
        <div className="space-y-1">
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg border border-border px-3 text-xs font-medium md:min-h-9">
            <span className="flex items-center gap-2">
              {logoLoading ? (
                <Loader2
                  className="size-4 animate-spin text-muted-foreground"
                  aria-hidden="true"
                />
              ) : (
                <ImageIcon
                  className="size-4 text-muted-foreground"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
              {t("qrIncludeLogo")}
            </span>
            <input
              type="checkbox"
              checked={effectiveIncludeLogo}
              disabled={logoLoading || logoUnavailable}
              onChange={(event) => setIncludeLogo(event.target.checked)}
              className="size-4 accent-primary disabled:opacity-50"
            />
          </label>
          {logoUnavailable ? (
            <p className="text-[11px] text-muted-foreground">
              {t("qrLogoUnavailable")}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-3 gap-2">
        <Button
          type="button"
          className="h-11 justify-center gap-1.5 px-2 text-xs transition-transform active:scale-[0.98]"
          onClick={() => void handleDownloadPng()}
        >
          <Download className="size-4" strokeWidth={1.75} aria-hidden="true" />
          {t("qrPng")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 justify-center gap-1.5 px-2 text-xs transition-transform active:scale-[0.98]"
          onClick={handleDownloadSvg}
        >
          <FileCode2
            className="size-4"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          {t("qrSvg")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 justify-center gap-1.5 px-2 text-xs transition-transform active:scale-[0.98]"
          onClick={() => void handleDownloadPoster()}
        >
          <ImageIcon
            className="size-4"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          {t("qrPoster")}
        </Button>
      </div>
      <p className="text-center text-[11px] text-muted-foreground">
        {t("qrExportHint")}
      </p>

      <div className="hidden" aria-hidden="true">
        <QRCodeCanvas
          ref={exportCanvasRef}
          value={qrValue}
          size={EXPORT_SIZE}
          marginSize={4}
          level={level}
          imageSettings={exportImageSettings}
        />
        <QRCodeSVG
          ref={exportSvgRef}
          value={qrValue}
          size={EXPORT_SIZE}
          marginSize={4}
          level={level}
          imageSettings={exportImageSettings}
        />
      </div>
    </>
  );

  return (
    <>
      <Button
        type="button"
        variant={refreshNeeded ? "default" : "outline"}
        className="w-full justify-center gap-2 transition-transform active:scale-[0.98]"
        onClick={() => setOpen(true)}
      >
        {refreshNeeded ? (
          <Sparkles className="size-4" strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <QrCode className="size-4" strokeWidth={1.75} aria-hidden="true" />
        )}
        {refreshNeeded ? t("qrNew") : t("qr")}
      </Button>

      {isDesktop ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>{t("qrTitle")}</DialogTitle>
              <DialogDescription>{t("qrDescription")}</DialogDescription>
            </DialogHeader>
            {modalBody}
          </DialogContent>
        </Dialog>
      ) : (
        <Drawer open={open} onOpenChange={setOpen}>
          <DrawerContent className="max-h-[92dvh] overflow-y-auto">
            <DrawerHeader>
              <DrawerTitle>{t("qrTitle")}</DrawerTitle>
              <DrawerDescription>{t("qrDescription")}</DrawerDescription>
            </DrawerHeader>
            {modalBody}
          </DrawerContent>
        </Drawer>
      )}
    </>
  );
}
