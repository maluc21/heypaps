"use client";

/**
 * Panel de superadmin (plan §6.1, §6.2).
 *
 * Muestra metadatos de las tiendas: estado, plan, uso, productos y ultimo
 * acceso. El superadmin suspende, reactiva o cambia el plan; support solo lee.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import type { AppLocale } from "@/i18n/config";
import { intlLocale } from "@/i18n/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  adminAuditLog,
  adminListStores,
  adminSetStorePlan,
  adminSetStoreStatus,
  type AdminList,
  type AdminStore,
  type AuditEntry,
} from "@/lib/actions/admin";

const STATUS_KEYS: Record<string, "published" | "draft" | "suspended"> = {
  published: "published",
  draft: "draft",
  suspended: "suspended",
};

export function StoreAdmin({ initial }: { initial: AdminList }) {
  const router = useRouter();
  const t = useTranslations("dashboard.superadmin");
  const tPanel = useTranslations("dashboard.panel");
  const locale = useLocale() as AppLocale;
  const statusLabel = (status: string) =>
    t(`status.${STATUS_KEYS[status] ?? "draft"}`);
  const [stores, setStores] = useState<AdminStore[]>(initial.stores);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [auditFor, setAuditFor] = useState<AdminStore | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);

  const isSuperadmin = initial.role === "superadmin";

  const refresh = async () => {
    const data = await adminListStores();
    if (data) {
      setStores(data.stores);
    }
    router.refresh();
  };

  const changeStatus = async (store: AdminStore, status: AdminStore["status"]) => {
    setBusyId(store.id);
    const res = await adminSetStoreStatus(store.id, status);
    setBusyId(null);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(`${store.name}: ${statusLabel(status)}`);
    await refresh();
  };

  const changePlan = async (store: AdminStore, planCode: string) => {
    if (planCode === store.plan_code) return;
    setBusyId(store.id);
    const res = await adminSetStorePlan(store.id, planCode);
    setBusyId(null);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(t("planToast", { store: store.name, plan: planCode }));
    await refresh();
  };

  const openAudit = async (store: AdminStore) => {
    setAuditFor(store);
    setAudit([]);
    const entries = await adminAuditLog(store.id);
    setAudit(entries);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 pb-16">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("summary", { count: stores.length, role: initial.role })}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void refresh()}>
          {t("refresh")}
        </Button>
      </div>

      {stores.length === 0 ? (
        <p className="rounded-xl border border-border bg-card p-8 text-center text-muted-foreground">
          {t("empty")}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-white">
          <table className="w-full bg-white text-sm">
            <thead>
              <tr className="border-b bg-white text-left">
                <th className="p-3">{t("store")}</th>
                <th className="p-3">{t("statusLabel")}</th>
                <th className="p-3">{t("plan")}</th>
                <th className="p-3 text-right">{tPanel("products")}</th>
                <th className="p-3 text-right">{tPanel("storage")}</th>
                <th className="p-3">{t("owner")}</th>
                <th className="p-3">{t("lastAccess")}</th>
                <th className="p-3 text-right">{t("actions")}</th>
              </tr>
            </thead>
            <tbody>
              {stores.map((store) => (
                <tr key={store.id} className="border-b bg-white hover:bg-[#efefeb]">
                  <td className="p-3">
                    <div className="font-medium">{store.name}</div>
                    <div className="text-xs text-muted-foreground">/{store.slug}</div>
                  </td>
                  <td className="p-3">
                    <Badge
                      variant={
                        store.status === "published"
                          ? "default"
                          : store.status === "suspended"
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {statusLabel(store.status)}
                    </Badge>
                  </td>
                  <td className="p-3">
                    {isSuperadmin ? (
                      <select
                        aria-label={t("planAria", { name: store.name })}
                        value={store.plan_code}
                        disabled={busyId === store.id}
                        onChange={(e) => void changePlan(store, e.target.value)}
                        className="rounded-md border border-input bg-white px-2 py-1 text-sm"
                      >
                        {initial.plans.map((plan) => (
                          <option key={plan.plan_code} value={plan.plan_code}>
                            {plan.plan_code}
                          </option>
                        ))}
                      </select>
                    ) : (
                      store.plan_code
                    )}
                  </td>
                  <td className="p-3 text-right">
                    {store.products} / {store.max_products}
                  </td>
                  <td className="p-3 text-right">
                    {formatBytes(store.bytes_used)} / {formatBytes(store.max_storage_bytes)}
                  </td>
                  <td className="p-3 text-xs">{store.owner_email ?? "—"}</td>
                  <td className="p-3 text-xs">
                    {store.last_sign_in_at
                      ? new Date(store.last_sign_in_at).toLocaleString(
                          intlLocale(locale),
                        )
                      : t("never")}
                  </td>
                  <td className="p-3 text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void openAudit(store)}
                      >
                        {t("audit")}
                      </Button>
                      {isSuperadmin ? (
                        <>
                          {store.status === "suspended" ? (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busyId === store.id}
                              onClick={() => void changeStatus(store, "published")}
                            >
                              {t("reactivate")}
                            </Button>
                          ) : (
                            <Button
                              variant="destructive"
                              size="sm"
                              disabled={busyId === store.id}
                              onClick={() => void changeStatus(store, "suspended")}
                            >
                              {t("suspend")}
                            </Button>
                          )}
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {auditFor ? (
        <AuditPanel
          store={auditFor}
          entries={audit}
          locale={locale}
          onClose={() => setAuditFor(null)}
        />
      ) : null}
    </div>
  );
}

function AuditPanel({
  store,
  entries,
  locale,
  onClose,
}: {
  store: AdminStore;
  entries: AuditEntry[];
  locale: AppLocale;
  onClose: () => void;
}) {
  const t = useTranslations("dashboard.superadmin");
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold">{t("auditTitle", { store: store.name })}</h2>
        <Button variant="ghost" size="sm" onClick={onClose}>
          {t("close")}
        </Button>
      </div>

      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("auditEmpty")}</p>
      ) : (
        <ul className="space-y-1 text-xs">
          {entries.map((entry) => (
            <li key={entry.id} className="flex gap-2 border-b py-1 last:border-0">
              <span className="w-40 shrink-0 text-muted-foreground">
                {new Date(entry.created_at).toLocaleString(intlLocale(locale))}
              </span>
              <span className="w-44 shrink-0 font-medium">{entry.action}</span>
              <span className="min-w-0 flex-1 truncate">
                {entry.actor_email ?? t("system")}
                {entry.meta && Object.keys(entry.meta).length > 0
                  ? ` · ${JSON.stringify(entry.meta)}`
                  : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
