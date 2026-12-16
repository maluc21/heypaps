import { ChevronDown } from "lucide-react";
import type { SelectHTMLAttributes } from "react";

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  containerClassName?: string;
};

export function NativeSelect({
  className = "",
  containerClassName = "",
  children,
  ...props
}: Props) {
  return (
    <span className={`relative inline-flex min-w-0 items-center ${containerClassName}`}>
      <select
        {...props}
        className={`h-11 w-full appearance-none rounded-md border border-input bg-background pl-3 pr-8 text-base text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:h-10 md:text-sm ${className}`}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-2.5 size-4 text-muted-foreground"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    </span>
  );
}
