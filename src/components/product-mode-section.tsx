"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { TriangleAlert } from "lucide-react";
import { setProductMode } from "@/lib/actions/product";
import {
  advancedDataDiscards,
  type AdvancedDataInput,
  type ProductMode,
} from "@/lib/catalog-mode";

type Props = {
  productId: string;
  productVersion: number;
  mode: ProductMode;
  product: AdvancedDataInput;
  pricingMode?: string;
};

export function ProductModeSection({
  productId,
  productVersion,
  mode,
  product,
  pricingMode,
}: Props) {
  const router = useRouter();
  const t = useTranslations("products.modeSection");
  const tModes = useTranslations("products.modes");
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const isSimple = mode === "SIMPLE";
  const nextMode: ProductMode = isSimple ? "COMPLETE" : "SIMPLE";
  const discards = isSimple ? [] : advancedDataDiscards(product, pricingMode);
  const modeLabel = tModes(isSimple ? "simple" : "complete");

  const requestChange = () => {
    if (discards.length > 0) setConfirmOpen(true);
    else void change(false);
  };

  const change = async (discard: boolean) => {
    setConfirmOpen(false);
    setSaving(true);
    const res = await setProductMode(productId, productVersion, nextMode, discard);
    setSaving(false);
    if (res.error === "CONFLICT") {
      toast.error(t("conflict"));
      return;
    }
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(
      nextMode === "COMPLETE" ? t("advancedEnabled") : t("simplified"),
    );
    router.refresh();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {t("title")}
          <Badge variant="outline">{modeLabel}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {isSimple ? t("simpleBody") : t("completeBody")}
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={requestChange}
          disabled={saving}
          className="w-full bg-white sm:w-auto"
        >
          {saving
            ? t("saving")
            : isSimple
              ? t("enableAdvanced")
              : t("simplify")}
        </Button>
      </CardContent>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <div className="space-y-2">
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <TriangleAlert className="size-5 shrink-0" aria-hidden="true" />
              {t("confirmTitle")}
            </DialogTitle>
            <DialogDescription>{t("confirmDescription")}</DialogDescription>
          </div>
          <ul className="list-disc space-y-1.5 pl-5 text-sm">
            {discards.map((code) => (
              <li key={code}>{t(`discards.${code}`)}</li>
            ))}
          </ul>
          <p className="text-sm font-medium">{t("irreversible")}</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
              {t("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={saving}
              onClick={() => void change(true)}
            >
              {t("confirmSimplify")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
