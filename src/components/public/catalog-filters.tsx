"use client";

type CategoryOption = { slug: string; name: string };
type TagOption = { id: string; name: string; slug: string };

type Props = {
  storeSlug: string;
  categories: CategoryOption[];
  tags: TagOption[];
  category: string | null;
  tag: string | null;
  query: string | null;
};

export function CatalogFilters({
  storeSlug,
  categories,
  tags,
  category,
  tag,
  query,
}: Props) {
  return (
    <form
      action={`/cat/${storeSlug}`}
      method="get"
      aria-label="Filtrar catálogo"
      className="flex items-center gap-2 w-full"
    >
      {query ? <input type="hidden" name="q" value={query} /> : null}
      <label className="sr-only" htmlFor="catalog-category">
        Categoría
      </label>
      <select
        id="catalog-category"
        name="c"
        defaultValue={category ?? ""}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className="h-12 min-w-0 flex-1 rounded-xl border border-input bg-card px-4 text-base text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value="">Categorías</option>
        {categories.map((categoryOption) => (
          <option key={categoryOption.slug} value={categoryOption.slug}>
            {categoryOption.name}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="catalog-tag">
        Etiqueta
      </label>
      <select
        id="catalog-tag"
        name="e"
        defaultValue={tag ?? ""}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className="h-12 min-w-0 flex-1 rounded-xl border border-input bg-card px-4 text-base text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value="">Etiquetas</option>
        {tags.map((tagOption) => (
          <option key={tagOption.id} value={tagOption.slug}>
            {tagOption.name}
          </option>
        ))}
      </select>
    </form>
  );
}
