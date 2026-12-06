"use client";

type CategoryOption = {
  slug: string;
  name: string;
};

type Props = {
  storeSlug: string;
  categories: CategoryOption[];
  category: string | null;
  tag: string | null;
  query: string | null;
};

export function CategoryFilterSelect({
  storeSlug,
  categories,
  category,
  tag,
  query,
}: Props) {
  return (
    <form
      action={`/cat/${storeSlug}`}
      method="get"
      aria-label="Filtrar por categoría"
      className="sm:hidden"
    >
      {tag ? <input type="hidden" name="e" value={tag} /> : null}
      {query ? <input type="hidden" name="q" value={query} /> : null}
      <label className="sr-only" htmlFor="catalog-category">
        Categoría
      </label>
      <select
        id="catalog-category"
        name="c"
        defaultValue={category ?? ""}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className="h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-sm text-foreground"
      >
        <option value="">Todas las categorías</option>
        {categories.map((categoryOption) => (
          <option key={categoryOption.slug} value={categoryOption.slug}>
            {categoryOption.name}
          </option>
        ))}
      </select>
    </form>
  );
}
