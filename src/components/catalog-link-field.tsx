"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function CatalogLinkField({ url }: { url: string }) {
  const t = useTranslations("dashboard.panel");
  const [copied, setCopied] = useState(false);
  const cleanUrl = url.replace(/^https?:\/\//, "");

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success(t("linkCopied"));
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t("copyLinkError"));
    }
  };

  return (
    <div
      className="flex h-12 min-w-0 items-center gap-1 rounded-lg border border-border bg-background pr-1 pl-3 text-sm lg:h-10"
      title={cleanUrl}
    >
      <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground select-all">
        {cleanUrl}
      </span>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className="shrink-0 transition-transform active:scale-[0.98]"
        onClick={copyLink}
        aria-label={copied ? t("linkCopied") : t("copyLinkAria")}
      >
        {copied ? (
          <Check
            className="size-4 text-emerald-600"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        ) : (
          <Copy className="size-4" strokeWidth={1.75} aria-hidden="true" />
        )}
      </Button>
      <span className="sr-only" aria-live="polite">
        {copied ? t("linkCopied") : ""}
      </span>
    </div>
  );
}
