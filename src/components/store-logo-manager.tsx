"use client";

/**
 * Logo de la tienda (plan §2.6). Una sola imagen, opcional: sin logo el
 * catálogo público muestra las iniciales de la tienda.
 */

import { useRef, useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deleteUploadedImage, uploadImage } from "@/lib/image-upload";

type Props = {
  storeId: string;
  logo: string | null;
  storeName: string;
  onChange: (logo: string | null) => void;
};

export function StoreLogoManager({ storeId, logo, storeName, onChange }: Props) {
  const t = useTranslations("settings.logo");
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);

  const initials = storeName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  const handleFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;

    setSelectedFileName(file.name);
    setBusy(true);
    try {
      // El logo anterior se borra del DAM para no dejar archivos huerfanos
      // siguenusercontent contando en la cuota.
      if (logo) {
        await deleteUploadedImage(storeId, logo).catch(() => undefined);
      }
      const uploaded = await uploadImage(file, storeId);
      onChange(uploaded.filePath);
      toast.success(t("updated"));
    } catch (err) {
      toast.error(String((err as Error)?.message ?? t("uploadError")));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
      setSelectedFileName(null);
    }
  };

  const handleRemove = async () => {
    if (!logo) return;
    setBusy(true);
    try {
      await deleteUploadedImage(storeId, logo);
      onChange(null);
      toast.success(t("removed"));
    } catch (err) {
      toast.error(String((err as Error)?.message ?? t("removeError")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-center">
      <div className="relative size-28 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
        {logo ? (
          <Image src={logo} alt="" fill sizes="112px" className="object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-3xl font-semibold text-muted-foreground">
            {initials || "?"}
          </span>
        )}
      </div>

      <input
        ref={inputRef}
        id="store-logo"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={busy}
        onChange={(e) => void handleFile(e.target.files)}
        className="hidden"
      />

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="h-11 w-full gap-2 text-sm md:h-9 md:w-auto"
          >
            <ImagePlus className="size-4" aria-hidden="true" />
            {busy ? t("uploading") : t("selectImage")}
          </Button>
          {logo ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={handleRemove}
              className="h-11 w-full gap-2 border-red-300 bg-white text-sm text-red-700 hover:border-red-300 hover:bg-red-100 hover:text-red-800 md:h-9 md:w-auto"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              {t("remove")}
            </Button>
          ) : null}
        </div>
        {selectedFileName ? (
          <p className="min-w-0 wrap-break-word text-sm text-muted-foreground">
            {selectedFileName}
          </p>
        ) : logo ? null : (
          <p className="min-w-0 wrap-break-word text-sm text-muted-foreground">
            {t("noFile")}
          </p>
        )}
      </div>
    </div>
  );
}
