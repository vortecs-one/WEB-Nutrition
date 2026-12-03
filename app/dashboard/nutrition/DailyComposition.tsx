"use client";

import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Cell, Label, Pie, PieChart } from "recharts";
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Modal } from "@/components/ui/modal";
import { useI18n } from "@/lib/i18n/provider";
import { useDayLog } from "@/lib/day-log/provider";
import { shiftDateKey } from "@/lib/day-log/date-key";
import { DAILY_VALUE, percentOfDailyValue } from "@/lib/health-formulas";
import { useEnergyBudget } from "@/lib/energy/use-energy-budget";
import { DailyHealthStats } from "./DailyHealthStats";
import { PeriodBalance } from "./PeriodBalance";
import { PulseShortcut } from "./PulseShortcut";

// Daily nutrient composition for one date key (the day selected in the
// Calories view's navigator). Two views of the same data:
// - CompositionSummary: compact rows + a small donut on the dashboard card.
// - CompositionDetails: larger donut + detailed rows in the card's popup.

// Macro rows are always shown, even at 0 g, so the card keeps its layout.
const MACRO_KEYS = new Set(["carbs", "protein", "fat"]);

// Map each chart key to its CSS variable color so we can draw dot swatches
const COLOR_MAP: Record<string, string> = {
  protein:   "var(--chart-1)",
  carbs:     "var(--chart-2)",
  fat:       "var(--chart-3)",
  vitamin:   "var(--chart-4)",
  creatine:  "var(--chart-5)",
  omega3:    "var(--chart-6)",
  otherSupp: "var(--chart-7)",
};

// `days` > 1 sums the window of that many days ending on `dateKey`, with the
// daily targets scaled to the same length.
function useDailyComposition(dateKey: string, days = 1) {
  const { dict } = useI18n();
  const t = dict.nutritionUser;
  const { dayData } = useDayLog();
  // Personal macro targets (grams), once the body profile is complete.
  const { macros: dailyMacros } = useEnergyBudget(dateKey);

  const macros = useMemo(
    () =>
      dailyMacros
        ? {
            protein: dailyMacros.protein * days,
            carbs: dailyMacros.carbs * days,
            fat: dailyMacros.fat * days,
          }
        : null,
    [dailyMacros, days],
  );

  const { meals, supplements } = useMemo(() => {
    if (days === 1 || !dateKey) return dayData(dateKey);
    const all: ReturnType<typeof dayData> = { ...dayData(""), meals: [], supplements: [] };
    for (let i = 0; i < days; i++) {
      const day = dayData(shiftDateKey(dateKey, -i));
      all.meals.push(...day.meals);
      all.supplements.push(...day.supplements);
    }
    return all;
  }, [dayData, dateKey, days]);

  // Nutrient totals — summed from logged meals.
  const nutrientTotals = useMemo(() => {
    const sum = (key: keyof (typeof meals)[number]) => {
      let any = false;
      let total = 0;
      for (const m of meals) {
        const v = m[key];
        if (typeof v === "number") { any = true; total += v; }
      }
      return any ? Math.round(total) : null;
    };
    return {
      protein: sum("protein"),
      carbs: sum("carbs"),
      fat: sum("fat"),
      saturatedFat: sum("saturatedFat"),
      sugars: sum("sugars"),
      fiber: sum("fiber"),
      sodium: sum("sodium"),
    };
  }, [meals]);

  // Nutrients without a natural "share of composition" %, shown against
  // standard 2000-kcal-diet daily value reference amounts instead.
  // Total sugars has no official daily value, so it's shown gram-only.
  // Always listed — 0 when nothing logged — so the card keeps its layout.
  const extraNutrients = useMemo(() => {
    const saturatedFat = nutrientTotals.saturatedFat ?? 0;
    const sugars = nutrientTotals.sugars ?? 0;
    const fiber = nutrientTotals.fiber ?? 0;
    const sodium = nutrientTotals.sodium ?? 0;
    const rows: ExtraNutrient[] = [
      { key: "saturatedFat", label: t.satFat, value: saturatedFat, unit: t.unitG, pct: percentOfDailyValue(saturatedFat, DAILY_VALUE.saturatedFat * days) },
      { key: "sugars", label: t.sugars, value: sugars, unit: t.unitG, pct: null },
      { key: "fiber", label: t.fiber, value: fiber, unit: t.unitG, pct: percentOfDailyValue(fiber, DAILY_VALUE.fiber * days) },
      { key: "sodium", label: t.sodium, value: sodium, unit: t.unitMg, pct: percentOfDailyValue(sodium, DAILY_VALUE.sodium * days) },
    ];
    return rows;
  }, [nutrientTotals, t, days]);

  const data = useMemo(() => {
    const protein = meals.reduce((s, m) => s + (m.protein ?? 0), 0);
    const carbs = meals.reduce((s, m) => s + (m.carbs ?? 0), 0);
    const fat = meals.reduce((s, m) => s + (m.fat ?? 0), 0);

    const countSupp = (type: string) =>
      supplements.filter((s) => s.type === type).length;
    const vitamins = countSupp("vitamin");
    const creatine = countSupp("creatine");
    const omega3 = countSupp("omega3");
    const otherSupp = countSupp("protein") + countSupp("other");

    return [
      { key: "carbs",     label: t.macroCarbs,      value: carbs,     fill: "var(--color-carbs)" },
      { key: "protein",   label: t.macroProtein,   value: protein,   fill: "var(--color-protein)" },
      { key: "fat",       label: t.macroFat,        value: fat,       fill: "var(--color-fat)" },
      { key: "vitamin",   label: t.chartVitamin,    value: vitamins,  fill: "var(--color-vitamin)" },
      { key: "creatine",  label: t.chartCreatine,   value: creatine,  fill: "var(--color-creatine)" },
      { key: "omega3",    label: t.chartOmega,      value: omega3,    fill: "var(--color-omega3)" },
      { key: "otherSupp", label: t.chartOtherSupp,  value: otherSupp, fill: "var(--color-otherSupp)" },
      // Macros always stay listed (0 g on an empty day); supplements only when logged.
    ].filter((d) => d.value > 0 || MACRO_KEYS.has(d.key));
  }, [meals, supplements, t]);

  const total = useMemo(() => data.reduce((s, d) => s + d.value, 0), [data]);

  // Grams for the macro rows (supplements have none — they show a %).
  const gramsFor = (key: string) =>
    key === "protein" ? nutrientTotals.protein ?? 0 :
    key === "carbs"   ? nutrientTotals.carbs ?? 0 :
    key === "fat"     ? nutrientTotals.fat ?? 0 :
    null;

  const targetFor = (key: string) =>
    macros && (key === "protein" || key === "carbs" || key === "fat") ? macros[key] : null;

  return { t, data, total, extraNutrients, gramsFor, targetFor };
}

type CompositionSlice = { key: string; label: string; value: number; fill: string };
type ExtraNutrient = { key: string; label: string; value: number; unit: string; pct: number | null };

// Macro row — compact list shows the gram quantity (over its daily target
// when the profile gives one); details show grams alongside the percentage,
// plus progress toward the target. The donut itself (slices, center label,
// tooltip) stays percentage-based regardless — only this text row changes.
function MacroRow({
  slice,
  grams,
  target,
  total,
  unitG,
  ofTarget,
  detailed,
}: {
  slice: CompositionSlice;
  grams: number | null;
  /** Daily target in grams, null without a complete profile. */
  target: number | null;
  total: number;
  unitG: string;
  /** "of {goal} g" caption for the progress bar. */
  ofTarget: string;
  detailed: boolean;
}) {
  const pct = total > 0 ? Math.round((slice.value / total) * 100) : 0;
  const color = COLOR_MAP[slice.key] ?? "inherit";
  return (
    <li className="flex flex-col gap-1">
      <div className="flex items-center gap-2 text-[11px] sm:text-sm">
        <span className="min-w-0 flex-1 truncate text-sidebar-foreground/70">
          {slice.label}
        </span>
        {detailed && grams != null && (
          <span className="shrink-0 tabular-nums text-sidebar-foreground/50 text-[11px]">
            {grams}{unitG}
            {target != null && ` ${ofTarget.replace("{goal}", String(target))}`}
          </span>
        )}
        <span className="shrink-0 font-bold tabular-nums min-w-10 text-right" style={{ color }}>
          {detailed ? (
            `${pct}%`
          ) : grams != null ? (
            <>
              {grams}
              {target != null && <span className="font-normal text-sidebar-foreground/50">/{target}</span>}
              {unitG}
            </>
          ) : (
            `${pct}%`
          )}
        </span>
      </div>
      {detailed && grams != null && target != null && (
        <div
          role="progressbar"
          aria-label={slice.label}
          aria-valuemin={0}
          aria-valuemax={target}
          aria-valuenow={Math.min(grams, target)}
          className="h-1.5 w-full overflow-hidden rounded-full bg-sidebar-foreground/10"
        >
          <div
            className="h-full rounded-full transition-[width]"
            style={{ width: `${Math.min(100, Math.round((grams / target) * 100))}%`, background: color }}
          />
        </div>
      )}
    </li>
  );
}

// Extra-nutrient row — compact list shows the quantity; details show grams
// alongside the percentage (blank when no daily value is defined, e.g.
// sugars, since its gram figure is already the light span beside it).
function ExtraRow({ nutrient: n, detailed }: { nutrient: ExtraNutrient; detailed: boolean }) {
  return (
    <li className="flex items-center gap-2 text-[11px] sm:text-sm">
      <span className="min-w-0 flex-1 truncate text-sidebar-foreground/70">
        {n.label}
      </span>
      {detailed && (
        <span className="shrink-0 tabular-nums text-sidebar-foreground/50 text-[11px]">
          {n.value}{n.unit}
        </span>
      )}
      <span className="shrink-0 font-semibold tabular-nums min-w-10 text-right text-sidebar-foreground/70">
        {detailed ? (n.pct != null ? `${n.pct}%` : "") : `${n.value}${n.unit}`}
      </span>
    </li>
  );
}

type DailyComposition = ReturnType<typeof useDailyComposition>;

/** Ring of the day's composition; the centre shows the biggest share. */
function CompositionDonut({
  data,
  total,
  t,
  className,
  interactive = false,
  compact = false,
}: {
  data: DailyComposition["data"];
  total: number;
  t: DailyComposition["t"];
  className: string;
  /** Slice tooltip on hover/tap; off where the whole card is the tap target. */
  interactive?: boolean;
  compact?: boolean;
}) {
  const top = data.reduce(
    (best, d) => (d.value > best.value ? d : best),
    data[0] ?? { label: "", value: 0 },
  );
  const topPct = total > 0 ? Math.round((top.value / total) * 100) : 0;
  const topLabel = total > 0 ? top.label : "";

  const chartConfig = {
    protein:   { label: t.macroProtein,  color: "var(--chart-1)" },
    carbs:     { label: t.macroCarbs,    color: "var(--chart-2)" },
    fat:       { label: t.macroFat,      color: "var(--chart-3)" },
    vitamin:   { label: t.chartVitamin,  color: "var(--chart-4)" },
    creatine:  { label: t.chartCreatine, color: "var(--chart-5)" },
    omega3:    { label: t.chartOmega,    color: "var(--chart-6)" },
    otherSupp: { label: t.chartOtherSupp,color: "var(--chart-7)" },
  } satisfies ChartConfig;

  // Nothing logged yet: a single muted ring stands in for the slices.
  const pieData =
    total > 0
      ? data
      : [{ key: "empty", label: "", value: 1, fill: "var(--sidebar-foreground)" }];

  return (
    <ChartContainer config={chartConfig} className={`aspect-square shrink-0 ${className}`}>
      <PieChart>
        {interactive && total > 0 && (
          <ChartTooltip
            cursor={false}
            content={
              <ChartTooltipContent
                nameKey="key"
                formatter={(value, name) => {
                  const pct = Math.round((Number(value) / total) * 100);
                  const label =
                    chartConfig[name as keyof typeof chartConfig]?.label ??
                    name;
                  return `${label}: ${pct}%`;
                }}
              />
            }
          />
        )}
        <Pie
          data={pieData}
          dataKey="value"
          nameKey="key"
          innerRadius="56%"
          outerRadius="82%"
          paddingAngle={total > 0 ? 2 : 0}
          strokeWidth={0}
          isAnimationActive={false}
        >
          {pieData.map((d) => (
            <Cell key={d.key} fill={d.fill} fillOpacity={total > 0 ? 1 : 0.15} />
          ))}
          <Label
            content={({ viewBox }) => {
              if (!viewBox || !("cx" in viewBox)) return null;
              const { cx, cy } = viewBox as { cx: number; cy: number };
              return (
                <text x={cx} y={cy} textAnchor="middle">
                  <tspan
                    x={cx}
                    // With nothing to caption, the figure takes the middle.
                    y={topLabel ? cy - (compact ? 2 : 4) : cy}
                    dominantBaseline={topLabel ? undefined : "central"}
                    className={`fill-foreground font-bold ${compact ? "text-base @min-[230px]:text-lg @min-[320px]:text-xl" : "text-xl sm:text-2xl"}`}
                  >
                    {topPct}%
                  </tspan>
                  <tspan
                    x={cx}
                    y={cy + (compact ? 10 : 13)}
                    className={`fill-muted-foreground ${compact ? "text-[9px] @min-[320px]:text-[11px]" : "text-[9px] sm:text-[11px]"}`}
                  >
                    {topLabel}
                  </tspan>
                </text>
              );
            }}
          />
        </Pie>
      </PieChart>
    </ChartContainer>
  );
}

/** Compact rows (macros in grams, then sugars and sodium) beside a small donut. */
export function CompositionSummary({ dateKey }: { dateKey: string }) {
  const { dict } = useI18n();
  const { t, data, total, extraNutrients, gramsFor, targetFor } = useDailyComposition(dateKey);

  // The compact list omits saturated fat and fiber; they're shown in the details only.
  const listNutrients = extraNutrients.filter(
    (n) => n.key !== "saturatedFat" && n.key !== "fiber",
  );

  return (
    // The donut grows with the card's own width, not the screen's: beside the
    // gauge on mid-size screens the card is narrower than on a phone.
    <div className="@container">
    <div className="flex items-center gap-3 sm:gap-4">
      <ul className="flex min-w-0 flex-1 flex-col gap-1 sm:gap-1.5">
        {data.map((d) => (
          <MacroRow key={d.key} slice={d} grams={gramsFor(d.key)} target={targetFor(d.key)} total={total} unitG={t.unitG} ofTarget={dict.energy.macroOf} detailed={false} />
        ))}

        {/* Divider before extra nutrients */}
        <li role="separator" className="border-t border-sidebar-foreground/10" />

        {listNutrients.map((n) => (
          <ExtraRow key={n.key} nutrient={n} detailed={false} />
        ))}
      </ul>

      <CompositionDonut data={data} total={total} t={t} compact className="size-20 @min-[230px]:size-24 @min-[290px]:size-28 @min-[320px]:size-36 @min-[360px]:size-40" />
    </div>
    </div>
  );
}

/** Donut + every nutrient with grams and percentages. */
export function CompositionDetails({ dateKey, days = 1 }: { dateKey: string; days?: number }) {
  const { dict } = useI18n();
  const { t, data, total, extraNutrients, gramsFor, targetFor } = useDailyComposition(dateKey, days);

  return (
    // Reversed: the list reads first and the donut sits to its right, also on
    // phones (where the donut shrinks to leave the list its room).
    <div className="flex flex-row-reverse items-center gap-3 sm:gap-6">
      <CompositionDonut data={data} total={total} t={t} interactive className="h-40 w-40 sm:h-56 sm:w-56" />

      <ul className="flex w-full min-w-0 flex-col gap-1.5 sm:gap-2">
        {data.map((d) => (
          <MacroRow key={d.key} slice={d} grams={gramsFor(d.key)} target={targetFor(d.key)} total={total} unitG={t.unitG} ofTarget={dict.energy.macroOf} detailed />
        ))}

        <li role="separator" className="my-1 border-t border-sidebar-foreground/10" />

        {extraNutrients.map((n) => (
          <ExtraRow key={n.key} nutrient={n} detailed />
        ))}
      </ul>
    </div>
  );
}

type Period = "day" | "week" | "month";
const PERIOD_DAYS: Record<Period, number> = { day: 1, week: 7, month: 30 };
const PERIODS: Period[] = ["day", "week", "month"];

/** Day / Week / Month switch plus the matching composition and day tiles. */
function CompositionPopupContent({ dateKey, isToday }: { dateKey: string; isToday: boolean }) {
  const { dict } = useI18n();
  const t = dict.nutritionUser;
  const [period, setPeriod] = useState<Period>("day");

  const labels: Record<Period, string> = {
    day: t.periodDay,
    week: t.periodWeek,
    month: t.periodMonth,
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const i = PERIODS.indexOf(period);
    let next = i;
    if (e.key === "ArrowRight") next = (i + 1) % PERIODS.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + PERIODS.length) % PERIODS.length;
    else return;
    e.preventDefault();
    setPeriod(PERIODS[next]);
    document.getElementById(`composition-tab-${PERIODS[next]}`)?.focus();
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        role="tablist"
        aria-label={t.periodLabel}
        className="grid grid-cols-3 gap-1 rounded-full bg-sidebar-accent p-1"
      >
        {PERIODS.map((p) => {
          const selected = p === period;
          return (
            <button
              key={p}
              id={`composition-tab-${p}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="composition-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => setPeriod(p)}
              onKeyDown={onKeyDown}
              className={`rounded-full px-3 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlight ${
                selected
                  ? "bg-highlight text-highlight-foreground"
                  : "text-sidebar-foreground/70 hover:text-sidebar-foreground"
              }`}
            >
              {labels[p]}
            </button>
          );
        })}
      </div>

      <div
        id="composition-panel"
        role="tabpanel"
        aria-labelledby={`composition-tab-${period}`}
        className="flex flex-col gap-6"
      >
        {period !== "day" && (
          <p className="-mb-2 text-xs text-sidebar-foreground/60">
            {period === "week" ? t.rangeWeek : t.rangeMonth}
          </p>
        )}
        <CompositionDetails dateKey={dateKey} days={PERIOD_DAYS[period]} />
        {period === "day" && dateKey && <DailyHealthStats dateKey={dateKey} isToday={isToday} />}
        {period !== "day" && dateKey && (
          <PeriodBalance dateKey={dateKey} days={period === "week" ? 7 : 30} />
        )}
      </div>
    </div>
  );
}

// Dashboard card beside the calorie gauge: compact nutrient rows with a small
// donut; tapping anywhere opens the popup with the larger donut, full details
// and the day's health tiles.
export default function DailyCompositionCard({
  dateKey,
  dateLabel,
}: {
  /** Day shown, from the Calories view's navigator. */
  dateKey: string;
  /** Readable date for the popup's subtitle; omitted for today. */
  dateLabel?: string;
}) {
  const { dict } = useI18n();
  const t = dict.nutritionUser;
  const [detailOpen, setDetailOpen] = useState(false);

  return (
    <section
      aria-labelledby="composition-card-title"
      className="relative h-full rounded-3xl bg-sidebar p-3 text-sidebar-foreground shadow-sm sm:p-5"
    >
      {/* Whole-card tap target, painted under the content (which ignores
          pointer events) so the nutrient list stays a real list instead of
          becoming part of the button's accessible name. */}
      <button
        type="button"
        onClick={() => setDetailOpen(true)}
        aria-label={t.viewDetails}
        className="absolute inset-0 rounded-3xl transition hover:bg-sidebar-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlight"
      />

      {/* Centered vertically for when the card stretches to the gauge's
          height beside it on desktop. */}
      <div className="pointer-events-none relative flex h-full flex-col justify-center gap-2">
        <div className="flex items-start justify-between gap-2">
          <h2
            id="composition-card-title"
            className="text-xs font-medium uppercase leading-tight tracking-wide text-sidebar-foreground/60"
          >
            {t.composition}
          </h2>
          <ChevronRight className="h-4 w-4 shrink-0 text-sidebar-foreground/60" aria-hidden="true" />
        </div>
        <div className="flex min-w-0 items-center gap-2 sm:flex-col sm:items-stretch">
          <div className="min-w-0 flex-1">
            <CompositionSummary dateKey={dateKey} />
          </div>
          <PulseShortcut />
        </div>
      </div>

      <Modal
        isOpen={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={t.compositionTitle}
        size="md"
      >
        {dateLabel && (
          <p className="-mt-2 mb-4 text-sm text-sidebar-foreground/60">{dateLabel}</p>
        )}
        <CompositionPopupContent dateKey={dateKey} isToday={!dateLabel} />
      </Modal>
    </section>
  );
}
