import Link from "next/link";
import { ArrowUpRight, type LucideIcon } from "lucide-react";

type Metric = {
  label: string;
  value: string | number;
  supporting: string;
  href: string;
  icon: LucideIcon;
};

export function DashboardMetrics({ items }: { items: Metric[] }) {
  return <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
    {items.map(({ label, value, supporting, href, icon: Icon }) =>
      <li key={label} className="min-w-0">
        <Link href={href} className="group block h-full rounded-xl border bg-card p-4 shadow-card outline-none transition-colors hover:border-primary/55 focus-visible:ring-2 focus-visible:ring-ring sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Icon size={18} aria-hidden /></span>
            <ArrowUpRight className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden />
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-2 sm:mt-4">
            <span className="num font-heading text-3xl leading-none text-foreground">{value}</span>
            <span className="text-sm font-semibold">{label}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{supporting}</p>
        </Link>
      </li>)}
  </ul>;
}
