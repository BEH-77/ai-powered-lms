import { cn } from "@/lib/utils";

/** Schola wordmark: blue diamond + name, as in the wireframes. */
export function Logo({
  className,
  size = "md",
}: {
  className?: string;
  size?: "md" | "lg";
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2.5 font-bold text-primary",
        size === "lg" ? "text-2xl tracking-wide" : "text-xl",
        className
      )}
    >
      <span
        aria-hidden
        className={cn(
          "inline-block rotate-45 rounded-[2px] bg-primary",
          size === "lg" ? "size-4" : "size-3.5"
        )}
      />
      {size === "lg" ? "SCHOLA" : "Schola"}
    </span>
  );
}
