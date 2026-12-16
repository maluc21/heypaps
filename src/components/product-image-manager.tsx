"use client";

/**
 * Subida y borrado de imágenes del producto (plan §6.2, tareas 3.1, 3.2 y 3.3).
 *
 * La lógica de subida vive en src/lib/image-upload.ts; este componente solo
 * maneja la lista de imágenes y el estado de la interfaz.
 */

import { useRef, useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { deleteUploadedImage, uploadImage } from "@/lib/image-upload";
import { MAX_IMAGE_CAPTION } from "@/lib/image-captions";
import { Trash2 } from "lucide-react";

type Props = {
  storeId: string;
  productId: string;
  images: string[];
  /** Texto corto de cada foto, con la ruta de la foto como clave. */
  captions: Record<string, string>;
  maxImages: number;
  onChange: (images: string[]) => void;
  onCaptionsChange: (captions: Record<string, string>) => void;
};

export function ProductImageManager({
  storeId,
  productId,
  images,
  captions,
  maxImages,
  onChange,
  onCaptionsChange,
}: Props) {
  const t = useTranslations("products.images");
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  const slotsLeft = Math.max(0, maxImages - images.length);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files);

    if (list.length > slotsLeft) {
      toast.error(t("maxAllowed", { max: maxImages }));
      return;
    }

    setBusy(true);
    const uploaded: string[] = [];

    try {
      for (const file of list) {
        setProgress(t("uploadingFile", { name: file.name }));
        const result = await uploadImage(file, storeId);
        uploaded.push(result.filePath);
      }

      if (uploaded.length > 0) {
        onChange([...images, ...uploaded]);
        toast.success(t("uploaded", { count: uploaded.length }));
      }
    } catch (err) {
      toast.error(String((err as Error)?.message ?? t("uploadFailed")));
    } finally {
      setBusy(false);
      setProgress(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleRemove = async (filePath: string) => {
    setBusy(true);
    try {
      await deleteUploadedImage(storeId, filePath, productId);
      onChange(images.filter((id) => id !== filePath));
      onCaptionsChange(
        Object.fromEntries(Object.entries(captions).filter(([key]) => key !== filePath)),
      );
      toast.success(t("deleted"));
    } catch (err) {
      toast.error(String((err as Error)?.message ?? t("deleteFailed")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      {images.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 min-[420px]:grid-cols-3">
          {images.map((filePath, index) => (
            <li
              key={filePath}
              className="overflow-hidden rounded-lg border border-border"
            >
              <div className="relative aspect-square">
                <Image
                  src={filePath}
                  alt=""
                  fill
                  sizes="(min-width: 1024px) 30vw, 45vw"
                  className="object-cover"
                />
              </div>
              <div className="space-y-1 border-t border-border p-1.5">
                <Textarea
                  value={captions[filePath] ?? ""}
                  maxLength={MAX_IMAGE_CAPTION}
                  placeholder={t("captionPlaceholder")}
                  aria-label={t("captionAria", { index: index + 1 })}
                  onChange={(e) =>
                    // Es una frase corta: sin saltos de línea.
                    onCaptionsChange({ ...captions, [filePath]: e.target.value.replace(/[\r\n]+/g, " ") })
                  }
                  // Crece con el texto (2 líneas mínimo, tope para 80 caracteres), con letra pequeña.
                  className="field-sizing-content min-h-9 max-h-24 resize-none rounded-sm px-1.5 py-1 text-[11px] leading-tight md:text-[11px]"
                />
                {(captions[filePath] ?? "").length >= MAX_IMAGE_CAPTION - 20 ? (
                  <p
                    aria-live="polite"
                    className="text-right text-[10px] leading-none text-muted-foreground"
                  >
                    {(captions[filePath] ?? "").length}/{MAX_IMAGE_CAPTION}
                  </p>
                ) : null}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => handleRemove(filePath)}
                aria-label={t("deleteAria", { index: index + 1 })}
                title={t("deleteAria", { index: index + 1 })}
                className="h-9 w-full gap-1 rounded-none border-0 border-t border-border bg-clip-border px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="size-3.5" />
                {t("delete")}
              </Button>
            </li>
          ))}
          {slotsLeft > 0 ? (
            <li
              className="overflow-hidden rounded-lg border border-dashed border-border"
            >
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={busy}
                className="flex aspect-square w-full items-center justify-center text-2xl text-muted-foreground hover:bg-muted/50"
                aria-label={t("addImage")}
              >
                +
              </button>
              <div aria-hidden="true" className="h-[5.125rem] border-t border-dashed border-border" />
            </li>
          ) : null}
        </ul>
      ) : (
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className="relative aspect-square w-full overflow-hidden rounded-lg border border-dashed border-border flex items-center justify-center cursor-pointer hover:bg-muted/50"
        >
          <span className="text-3xl text-muted-foreground">+</span>
        </div>
      )}

      <input
        ref={inputRef}
        id="product-images"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        disabled={busy || slotsLeft === 0}
        onChange={(e) => void handleFiles(e.target.files)}
        className="hidden"
      />

      {progress ? (
        <p className="text-xs text-muted-foreground">{progress}</p>
      ) : null}
      {slotsLeft === 0 && images.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          {t("maxReached", { max: maxImages })}
        </p>
      ) : null}
    </div>
  );
}
