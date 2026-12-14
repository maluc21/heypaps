import Link from "next/link";
import { LinkPending } from "@/components/public/link-pending";
import { catalogHref, type CatalogFilters } from "@/lib/catalog-href";
import type { PublicCategory, PublicTag } from "@/lib/catalog";

type Props = {
  storeSlug: string;
  categories: PublicCategory[];
  tags: PublicTag[];
  filters: CatalogFilters;
};

const CHIP =
  "relative inline-flex h-11 shrink-0 items-center gap-1.5 overflow-hidden rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const CHIP_ON = "bg-foreground text-background";
const CHIP_OFF = "bg-muted text-foreground hover:bg-muted/70";

/** Chips tipo Pinterest: tocar uno activo lo quita. Sin JS propio: son enlaces. */
export function CatalogChips({ storeSlug, categories, tags, filters }: Props) {
  const showAll = !filters.category && !filters.tag;
  return (
    <nav aria-label="Filtrar por categoría o etiqueta" className="-mx-3 sm:-mx-4">
      <ul className="flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:px-4 [&::-webkit-scrollbar]:hidden">
        <li>
          <Link
            href={catalogHref(storeSlug, { query: filters.query })}
            prefetch={false}
            aria-current={showAll ? "true" : undefined}
            className={`${CHIP} ${showAll ? CHIP_ON : CHIP_OFF}`}
          >
            Todo
            <LinkPending />
          </Link>
        </li>
        {categories.map((option) => {
          const active = filters.category === option.slug;
          return (
            <li key={`c-${option.slug}`}>
              <Link
                href={catalogHref(storeSlug, {
                  category: active ? null : option.slug,
                  tag: filters.tag,
                  query: filters.query,
                })}
                prefetch={false}
                aria-current={active ? "true" : undefined}
                className={`${CHIP} ${active ? CHIP_ON : CHIP_OFF}`}
              >
                {option.name}
                <LinkPending />
              </Link>
            </li>
          );
        })}
        {categories.length > 0 && tags.length > 0 ? (
          <li aria-hidden="true" className="mx-1 my-2.5 w-px shrink-0 bg-border" />
        ) : null}
        {tags.map((option) => {
          const active = filters.tag === option.slug;
          const dot =
            option.color && /^#[0-9a-f]{6}$/i.test(option.color) ? option.color : null;
          return (
            <li key={`e-${option.slug}`}>
              <Link
                href={catalogHref(storeSlug, {
                  category: filters.category,
                  tag: active ? null : option.slug,
                  query: filters.query,
                })}
                prefetch={false}
                aria-current={active ? "true" : undefined}
                className={`${CHIP} ${active ? CHIP_ON : CHIP_OFF}`}
              >
                {dot ? (
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: dot }}
                  />
                ) : null}
                {option.name}
                <LinkPending />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
