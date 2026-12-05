"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function CopyPublicLinkButton({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    try {
      const url = new URL(path, window.location.origin).toString();
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("No se pudo copiar el link.");
    }
  };

  return (
    <Button
      type="button"
      variant={copied ? "default" : "outline"}
      className={`w-full transition-colors ${copied ? "bg-green-700 text-white hover:bg-green-800" : ""}`}
      onClick={copyLink}
      aria-live="polite"
    >
      {copied ? (
        <>
          <Check className="size-4" aria-hidden="true" />
          ¡Link copiado!
        </>
      ) : (
        <>
          <Copy className="size-4" aria-hidden="true" />
          Copiar link
        </>
      )}
    </Button>
  );
}
