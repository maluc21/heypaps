"use client";

import { useState } from "react";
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
    toast.success("Perfil actualizado.");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Perfil de usuario</CardTitle>
        <CardDescription>Información del administrador de la cuenta.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="account-full-name">Nombre</Label>
          <Input
            id="account-full-name"
            autoComplete="name"
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="account-email">Correo electrónico</Label>
          <Input
            id="account-email"
            type="email"
            value={email}
            readOnly
            aria-describedby="account-email-help"
          />
          <p id="account-email-help" className="text-xs text-muted-foreground">
            El correo de acceso no se puede cambiar desde esta pantalla.
          </p>
        </div>
        <Button
          type="button"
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
          {saving ? "Guardando…" : "Guardar perfil"}
        </Button>
      </CardContent>
    </Card>
  );
}
