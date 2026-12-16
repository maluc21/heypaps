"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { RotateCcw, Trash2 } from "lucide-react";
import type { AppLocale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  emptyTrash,
  purgeCategory,
  purgeProduct,
  purgeTag,
  restoreCategory,
  restoreProduct,
  restoreTag,
} from "@/lib/actions/trash";

export type TrashProduct = {
  id: string;
  name: string;
  slug: string;
  deleted_at: string;
  active: boolean;
  paused: boolean;
};

export type TrashCategory = {
  id: string;
  name: string;
  slug: string;
  deleted_at: string;
};

export type TrashTag = {
  id: string;
  name: string;
  color: string | null;
  deleted_at: string;
};

export type TrashBinData = {
  products: TrashProduct[];
  categories: TrashCategory[];
  tags: TrashTag[];
};

export const EMPTY_TRASH: TrashBinData = { products: [], categories: [], tags: [] };

const RETENTION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

type TabId = "products" | "categories" | "tags";
type ItemKind = "product" | "category" | "tag";

type PurgeTarget = { kind: ItemKind; id: string; name: string };

const KIND_KEY: Record<ItemKind, { singular: string; tab: TabId }> = {
  product: { singular: "product", tab: "products" },
  category: { singular: "category", tab: "categories" },
  tag: { singular: "tag", tab: "tags" },
};

function daysRemaining(deletedAt: string): number {
  const expires = new Date(deletedAt).getTime() + RETENTION_DAYS * DAY_MS;
  return Math.max(0, Math.ceil((expires - Date.now()) / DAY_MS));
}

type TrashItemRow = {
  key: string;
  name: string;
  deletedAt: string;
  meta?: React.ReactNode;
};

export function TrashBin({
  storeId,
  role,
  initialTrashData,
}: {
  storeId: string;
  role: string;
  initialTrashData: TrashBinData;
}) {
  const router = useRouter();
  const t = useTranslations("settings.trashUI");
  const locale = useLocale() as AppLocale;
  const [tab, setTab] = useState<TabId>("products");
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<PurgeTarget | null>(null);
  const [emptyOpen, setEmptyOpen] = useState(false);

  const canRestore = role === "owner" || role === "editor";
  const canPurge = role === "owner";

  const counts: Record<TabId, number> = {
    products: initialTrashData.products.length,
    categories: initialTrashData.categories.length,
    tags: initialTrashData.tags.length,
  };
  const total = counts.products + counts.categories + counts.tags;

  const daysLabel = (deletedAt: string): string => {
    const days = daysRemaining(deletedAt);
    if (days === 0) return t("readyToPurge");
    return days === 1 ? t("daysLeftOne") : t("daysLeftOther", { days });
  };

  const rowsByTab: Record<TabId, TrashItemRow[]> = {
    products: initialTrashData.products.map((p) => ({
      key: p.id,
      name: p.name,
      deletedAt: p.deleted_at,
      meta: (
        <span className="text-xs text-muted-foreground">
          {p.paused
            ? t("paused")
            : p.active
              ? t("visible")
              : t("hidden")}{" "}
          · /{p.slug}
        </span>
      ),
    })),
    categories: initialTrashData.categories.map((c) => ({
      key: c.id,
      name: c.name,
      deletedAt: c.deleted_at,
      meta: <span className="text-xs text-muted-foreground">/{c.slug}</span>,
    })),
    tags: initialTrashData.tags.map((item) => ({
      key: item.id,
      name: item.name,
      deletedAt: item.deleted_at,
      meta: item.color ? (
        <span
          aria-hidden="true"
          className="inline-block size-2.5 rounded-full align-middle"
          style={{ backgroundColor: item.color }}
        />
      ) : undefined,
    })),
  };

  const activeRows = rowsByTab[tab];
  const activeKind: ItemKind =
    tab === "products" ? "product" : tab === "categories" ? "category" : "tag";

  async function runRestore(kind: ItemKind, id: string, name: string) {
    setPendingKey(`${kind}:${id}`);
    const res =
      kind === "product"
        ? await restoreProduct(id)
        : kind === "category"
          ? await restoreCategory(id)
          : await restoreTag(id);
    setPendingKey(null);

    if (res.error) {
      toast.error(res.error);
      return;
    }

    if (kind === "product") {
      const product = initialTrashData.products.find((item) => item.id === id);
      if (product?.active && !product.paused) {
        toast.success(t("restoredProductVisible", { name }));
      } else if (product?.paused) {
        toast.success(t("restoredProductPaused", { name }));
      } else {
        toast.success(t("restoredProductHidden", { name }));
      }
    } else {
      toast.success(t("restoredOther", { name }));
    }
    router.refresh();
  }

  async function runPurge(target: PurgeTarget) {
    setPendingKey(`purge:${target.id}`);
    const res =
      target.kind === "product"
        ? await purgeProduct(target.id)
        : target.kind === "category"
          ? await purgeCategory(target.id)
          : await purgeTag(target.id);
    setPendingKey(null);
    setPurgeTarget(null);

    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(t("purged", { name: target.name }));
    router.refresh();
  }

  async function runEmpty() {
    setPendingKey("empty");
    const res = await emptyTrash(storeId);
    setPendingKey(null);
    setEmptyOpen(false);

    if ("error" in res && res.error) {
      toast.error(res.error);
      return;
    }
    const countsRes = res as { products?: number; categories?: number; tags?: number };
    toast.success(
      t("emptied", {
        products: countsRes.products ?? 0,
        categories: countsRes.categories ?? 0,
        tags: countsRes.tags ?? 0,
      }),
    );
    router.refresh();
  }

  function renderActions(kind: ItemKind, id: string, name: string) {
    if (!canRestore && !canPurge) return null;
    return (
      <div className="flex shrink-0 items-center gap-2">
        {canRestore ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pendingKey !== null}
            onClick={() => void runRestore(kind, id, name)}
          >
            <RotateCcw aria-hidden="true" />
            {t("restore")}
          </Button>
        ) : null}
        {canPurge ? (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={pendingKey !== null}
            onClick={() => setPurgeTarget({ kind, id, name })}
          >
            <Trash2 aria-hidden="true" />
            {t("purge")}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label={t("tabsAria")} className="flex flex-wrap gap-2">
          {(Object.keys(KIND_KEY) as ItemKind[]).map((kind) => {
            const tabId = KIND_KEY[kind].tab;
            const isActive = tab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setTab(tabId)}
                className={
                  isActive
                    ? "rounded-lg border border-primary-600 bg-primary-600 px-3 py-1.5 text-sm font-medium text-white"
                    : "rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:border-primary-600"
                }
              >
                {t(`tabs.${tabId}`)} ({counts[tabId]})
              </button>
            );
          })}
        </div>
        {canPurge ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={total === 0 || pendingKey !== null}
            className="border-destructive text-destructive hover:bg-destructive hover:text-white"
            onClick={() => setEmptyOpen(true)}
          >
            <Trash2 aria-hidden="true" />
            {t("empty")}
          </Button>
        ) : null}
      </div>

      {!canPurge && role === "editor" ? (
        <p className="text-xs text-muted-foreground">{t("editorHint")}</p>
      ) : null}
      {role === "viewer" ? (
        <p className="text-xs text-muted-foreground">{t("viewerHint")}</p>
      ) : null}

      {activeRows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          {t(`emptyStates.${tab}`)}
        </p>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-lg border border-border bg-white md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium">{t("columns.name")}</th>
                  <th className="px-3 py-2 font-medium">{t("columns.deletedAt")}</th>
                  <th className="px-3 py-2 font-medium">{t("columns.daysLeft")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("columns.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {activeRows.map((row) => (
                  <tr key={row.key} className="border-b border-border last:border-b-0">
                    <td className="px-3 py-2">
                      <span className="font-medium">{row.name}</span>{" "}
                      {row.meta}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {formatDate(row.deletedAt, locale)}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {daysLabel(row.deletedAt)}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end">
                        {renderActions(activeKind, row.key, row.name)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="space-y-2 md:hidden">
            {activeRows.map((row) => (
              <li
                key={row.key}
                className="flex items-start justify-between gap-3 rounded-lg border border-border bg-white p-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="truncate font-medium">{row.name}</p>
                  {row.meta}
                  <p className="text-xs text-muted-foreground">
                    {t("deletedOn", { date: formatDate(row.deletedAt, locale) })} ·{" "}
                    {daysLabel(row.deletedAt)}
                  </p>
                </div>
                {renderActions(activeKind, row.key, row.name)}
              </li>
            ))}
          </ul>
        </>
      )}

      <Dialog
        open={purgeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setPurgeTarget(null);
        }}
      >
        <DialogContent>
          {purgeTarget ? (
            <>
              <DialogHeader>
                <DialogTitle>{t("purgeDialog.title", { name: purgeTarget.name })}</DialogTitle>
                <DialogDescription>
                  {t("purgeDialog.base")}{" "}
                  {purgeTarget.kind === "product"
                    ? t("purgeDialog.product")
                    : purgeTarget.kind === "category"
                      ? t("purgeDialog.category")
                      : t("purgeDialog.tag")}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pendingKey !== null}
                  onClick={() => setPurgeTarget(null)}
                >
                  {t("cancel")}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={pendingKey !== null}
                  onClick={() => void runPurge(purgeTarget)}
                >
                  {t("purge")}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={emptyOpen}
        onOpenChange={(open) => {
          if (!open) setEmptyOpen(false);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("emptyDialog.title")}</DialogTitle>
            <DialogDescription>
              {t("emptyDialog.description", {
                products: counts.products,
                categories: counts.categories,
                tags: counts.tags,
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pendingKey !== null}
              onClick={() => setEmptyOpen(false)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pendingKey !== null}
              onClick={() => void runEmpty()}
            >
              {t("empty")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
