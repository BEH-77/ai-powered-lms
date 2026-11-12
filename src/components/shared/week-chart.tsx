import { OKAY_MIN, RATING_LABEL, STRONG_MIN, ratingFor } from "@/lib/rating";
import { cn } from "@/lib/utils";

export type WeekBar = {
  /** "Week 1" */
  label: string;
  /** "Oct 6 – Oct 12" */
  range: string;
  /** 0–100, or null when there is no measurement yet. */
  value: number | null;
};

const PLOT_HEIGHT = 168; // px, for the 0–100 scale

/**
 * Bar chart of one 0–100 value per week (WF-07). One series, so one colour
 * and no legend; the two dashed lines mark where Okay and Strong begin.
 * Every bar has a tooltip on hover and on keyboard focus, the first and the
 * latest value are written out, and the same numbers are available as a table.
 */
export function WeekChart({ bars, caption }: { bars: WeekBar[]; caption: string }) {
  const rated = bars.filter((bar) => bar.value !== null);
  const firstRated = rated[0];
  const lastRated = rated[rated.length - 1];
  return (
    <figure>
      <figcaption className="sr-only">{caption}</figcaption>
      <div className="flex gap-3">
        {/* Scale: only the two thresholds that give the numbers a meaning. */}
        <div
          aria-hidden
          className="relative w-16 shrink-0 text-[11px] leading-none text-muted-foreground"
          style={{ height: PLOT_HEIGHT }}
        >
          <span className="absolute right-0 -translate-y-1/2" style={{ bottom: `${STRONG_MIN}%` }}>
            Strong {STRONG_MIN}
          </span>
          <span className="absolute right-0 translate-y-1/2" style={{ bottom: `${OKAY_MIN}%` }}>
            Okay {OKAY_MIN}
          </span>
          <span className="absolute right-0 bottom-0">0</span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative border-b border-foreground/25" style={{ height: PLOT_HEIGHT }}>
            <div
              aria-hidden
              className="absolute inset-x-0 border-t border-dashed border-foreground/15"
              style={{ bottom: `${STRONG_MIN}%` }}
            />
            <div
              aria-hidden
              className="absolute inset-x-0 border-t border-dashed border-foreground/15"
              style={{ bottom: `${OKAY_MIN}%` }}
            />
            <ul className="absolute inset-0 flex items-end gap-0.5">
              {bars.map((bar) => {
                const labelled = bar === firstRated || bar === lastRated;
                const text =
                  bar.value === null
                    ? `${bar.label} (${bar.range}): no measurement yet`
                    : `${bar.label} (${bar.range}): ${bar.value} out of 100, ${RATING_LABEL[ratingFor(bar.value)]}`;
                return (
                  <li
                    key={bar.label}
                    tabIndex={0}
                    className="group relative flex h-full min-w-0 flex-1 items-end justify-center rounded-md outline-none hover:bg-primary/5 focus-visible:bg-primary/5 focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <span className="sr-only">{text}</span>
                    {bar.value !== null && (
                      <div
                        aria-hidden
                        className="relative w-3/5 max-w-14 rounded-t bg-primary"
                        style={{ height: `${Math.max(bar.value, 1)}%` }}
                      >
                        {labelled && (
                          <span className="absolute inset-x-0 -top-5 text-center text-xs font-semibold text-foreground">
                            {bar.value}
                          </span>
                        )}
                      </div>
                    )}
                    <div
                      aria-hidden
                      className={cn(
                        "pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden w-max max-w-48 -translate-x-1/2 rounded-md border bg-card px-2.5 py-1.5 text-xs shadow-md",
                        "group-hover:block group-focus-visible:block"
                      )}
                    >
                      <p className="font-semibold">
                        {bar.value === null ? "No measurement yet" : `${bar.value} / 100`}
                        {bar.value !== null && (
                          <span className="font-normal text-muted-foreground">
                            {" "}
                            · {RATING_LABEL[ratingFor(bar.value)]}
                          </span>
                        )}
                      </p>
                      <p className="text-muted-foreground">
                        {bar.label} · {bar.range}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          <ul aria-hidden className="mt-2 flex gap-0.5 text-xs text-muted-foreground">
            {bars.map((bar) => (
              <li key={bar.label} className="min-w-0 flex-1 truncate text-center">
                {bar.label}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-primary">Show as table</summary>
        <table className="mt-2 w-full max-w-md text-left">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b text-xs tracking-wide text-muted-foreground uppercase">
              <th scope="col" className="py-1.5 pr-3 font-semibold">
                Week
              </th>
              <th scope="col" className="py-1.5 pr-3 font-semibold">
                Dates
              </th>
              <th scope="col" className="py-1.5 font-semibold">
                Average mastery
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {bars.map((bar) => (
              <tr key={bar.label}>
                <th scope="row" className="py-1.5 pr-3 font-medium">
                  {bar.label}
                </th>
                <td className="py-1.5 pr-3 text-muted-foreground">{bar.range}</td>
                <td className="py-1.5">
                  {bar.value === null
                    ? "—"
                    : `${bar.value} / 100 · ${RATING_LABEL[ratingFor(bar.value)]}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
