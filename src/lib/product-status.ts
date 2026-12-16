export type ProductStatus = "available" | "unavailable" | "hidden";

export type ProductStatusInput = {
  active: boolean;
  paused: boolean;
};

export const PRODUCT_STATUS_OPTIONS = [
  {
    value: "available",
    labelKey: "available",
    dotClassName: "bg-green-600",
    badgeClassName: "border-green-300 bg-green-100 text-green-900",
  },
  {
    value: "unavailable",
    labelKey: "unavailable",
    dotClassName: "bg-red-500",
    badgeClassName: "border-red-300 bg-red-100 text-red-900",
  },
  {
    value: "hidden",
    labelKey: "hidden",
    dotClassName: "bg-gray-400",
    badgeClassName: "border-gray-300 bg-gray-200 text-gray-700",
  },
] as const;

export function getProductStatus(product: ProductStatusInput): ProductStatus {
  if (!product.active) return "hidden";
  if (product.paused) return "unavailable";
  return "available";
}
