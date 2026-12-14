import Image from "next/image";
import Link from "next/link";
import { ProductTagBadge } from "@/components/product-tag-badge";
import { LinkPending } from "@/components/public/link-pending";
import { stableHash, type PinItem } from "@/lib/pin-layout";

/** Ancho real de un pin: contenedor max-w-5xl, padding y gaps de §6.9. */
export const PIN_SIZES =
  "(min-width: 1024px) 236px, (min-width: 640px) calc((100vw - 56px) / 3), calc((100vw - 32px) / 2)";

/** Estatus que el comprador puede ver (mismos estilos que hoy). */
const STATUS_STYLES: Record<string, string> = {
  Pausado: "bg-amber-100 text-amber-900",
  Agotado: "bg-red-100 text-red-900",
  "Por encargo": "bg-sky-100 text-sky-900",
};

/** Tonos de los pins de texto. Clases literales para que Tailwind las genere. */
const TEXT_PIN_TONES = [
  "bg-amber-50 text-amber-950",
  "bg-sky-50 text-sky-950",
  "bg-rose-50 text-rose-950",
  "bg-emerald-50 text-emerald-950",
  "bg-violet-50 text-violet-950",
  "bg-stone-100 text-stone-900",
];

type Props = {
  pin: PinItem;
  /** Primera fila real: se descarga sin esperar al scroll. */
  eager?: boolean;
  /** Candidata a LCP. */
  highPriority?: boolean;
};

export function PinCard({ pin, eager = false, highPriority = false }: Props) {
  const statusStyle = STATUS_STYLES[pin.status];
  return (
    <Link
      href={pin.href}
      prefetch={false}
      className="group block rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <div
        className="relative w-full overflow-hidden rounded-2xl bg-muted transition-transform duration-150 ease-out group-active:scale-[0.98] motion-reduce:transition-none motion-reduce:group-active:scale-100"
        style={{ aspectRatio: `1 / ${pin.ratio}`, backgroundColor: pin.color ?? undefined }}
      >
        {pin.image ? (
          <Image
            src={pin.image}
            alt=""
            fill
            sizes={PIN_SIZES}
            loading={eager ? "eager" : "lazy"}
            fetchPriority={highPriority ? "high" : "auto"}
            className="object-cover transition-[filter] duration-200 group-hover:brightness-95"
          />
        ) : (
          <div
            aria-hidden="true"
            className={`absolute inset-0 flex items-center justify-center p-4 text-center ${
              TEXT_PIN_TONES[stableHash(pin.id) % TEXT_PIN_TONES.length]
            }`}
          >
            <span className="line-clamp-4 text-base font-semibold leading-tight sm:text-lg">
              {pin.name}
            </span>
          </div>
        )}
        {statusStyle || pin.tag ? (
          <div className="absolute left-2 top-2 z-10 flex max-w-[calc(100%_-_1rem)] flex-col items-start gap-1 *:shadow-sm">
            {statusStyle ? (
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusStyle}`}>
                {pin.status}
              </span>
            ) : null}
            {pin.tag ? <ProductTagBadge label={pin.tag} /> : null}
          </div>
        ) : null}
        <LinkPending />
      </div>
      <div className="px-1 pb-1 pt-2">
        {/* En un pin de texto el nombre ya está dentro del bloque: aquí queda solo para lectores de pantalla. */}
        <h3 className={pin.image ? "line-clamp-2 text-sm font-medium leading-snug" : "sr-only"}>
          {pin.name}
        </h3>
        <p
          className={
            pin.price.kind === "amount"
              ? "mt-0.5 text-sm font-semibold"
              : "mt-0.5 text-xs text-muted-foreground"
          }
        >
          {pin.price.text}
        </p>
      </div>
    </Link>
  );
}
