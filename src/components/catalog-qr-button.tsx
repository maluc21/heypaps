"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Download, QrCode } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function CatalogQrButton({ url, slug }: { url: string; slug: string }) {
  const t = useTranslations("dashboard.panel");
  const [open, setOpen] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const downloadQr = () => {
    const canvas = canvasRef.current;
    if (!canvas) {
      toast.error(t("qrError"));
      return;
    }
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = `qr-${slug}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast.success(t("qrDownloaded"));
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="w-full justify-center gap-2 transition-transform active:scale-[0.98]"
        onClick={() => setOpen(true)}
      >
        <QrCode className="size-4" strokeWidth={1.75} aria-hidden="true" />
        {t("qr")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xs">
          <DialogHeader>
            <DialogTitle>{t("qrTitle")}</DialogTitle>
            <DialogDescription>{t("qrDescription")}</DialogDescription>
          </DialogHeader>
          <div className="flex justify-center rounded-lg border border-border bg-white p-3">
            <QRCodeCanvas
              ref={canvasRef}
              value={url}
              size={200}
              marginSize={2}
              level="M"
              title={t("qrAria", { url })}
            />
          </div>
          <p className="truncate text-center font-mono text-xs text-muted-foreground">
            {url.replace(/^https?:\/\//, "")}
          </p>
          <Button
            type="button"
            className="w-full justify-center gap-2 transition-transform active:scale-[0.98]"
            onClick={downloadQr}
          >
            <Download
              className="size-4"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            {t("qrDownload")}
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
