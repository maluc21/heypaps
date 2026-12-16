export type PublicStatusKey = "inStock" | "madeToOrder" | "outOfStock" | "paused";

/** Traduce el estado que devuelve la BD/RPC (español) a una clave de UI. */
export function publicStatusKey(raw: string | null | undefined): PublicStatusKey | null {
  switch (raw) {
    case "Disponible":
      return "inStock";
    case "Agotado":
      return "outOfStock";
    case "Por encargo":
      return "madeToOrder";
    case "Pausado":
      return "paused";
    default:
      return null;
  }
}
