type ProductTagBadgeProps = {
  label: string;
};

export function ProductTagBadge({ label }: ProductTagBadgeProps) {
  return (
    <span
      className="max-w-full truncate rounded-full bg-white px-2 py-0.5 text-xs font-medium text-black"
    >
      {label}
    </span>
  );
}
