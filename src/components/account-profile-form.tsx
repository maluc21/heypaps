"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateOwnProfile } from "@/lib/actions/profile";
import { useUnsavedChanges } from "@/components/unsaved-changes-guard";

export function AccountProfileForm({
  initialName,
  email,
}: {
  initialName: string;
  email: string;
}) {
  const t = useTranslations("account.profile");
  const [name, setName] = useState(initialName);
  const [savedName, setSavedName] = useState(initialName);
  const [saving, setSaving] = useState(false);

  useUnsavedChanges(name.trim() !== savedName);

  const save = async () => {
    const result = await updateOwnProfile(name);
    if (result.error) {
      toast.error(result.error);
      return;
    }

    const normalizedName = name.trim();
    setName(normalizedName);
    setSavedName(normalizedName);
    toast.success(t("saved"));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="account-full-name">{t("name")}</Label>
            <Input
              id="account-full-name"
              autoComplete="name"
              maxLength={100}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="account-email">{t("email")}</Label>
            <Input
              id="account-email"
              type="email"
              value={email}
              readOnly
              aria-describedby="account-email-help"
            />
            <p id="account-email-help" className="text-xs text-muted-foreground">
              {t("emailHelp")}
            </p>
          </div>
        </div>
        <Button
          type="button"
          className="w-full gap-2 transition-transform active:scale-[0.98] sm:w-auto"
          disabled={saving || name.trim().length < 2 || name.trim() === savedName}
          onClick={async () => {
            setSaving(true);
            try {
              await save();
            } finally {
              setSaving(false);
            }
          }}
        >
          <Check className="size-4" strokeWidth={1.75} aria-hidden="true" />
          {saving ? t("saving") : t("save")}
        </Button>
      </CardContent>
    </Card>
  );
}
