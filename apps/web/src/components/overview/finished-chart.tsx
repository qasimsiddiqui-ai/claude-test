"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

const config = {
  finished: { label: "Finished", theme: { light: "oklch(0.696 0.17 162.48)", dark: "oklch(0.765 0.177 163.223)" } },
} satisfies ChartConfig;

function weekLabel(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function FinishedChart({ data }: { data: { week: string; finished: number }[] }) {
  const max = Math.max(0, ...data.map((d) => d.finished));
  return (
    <ChartContainer config={config} className="aspect-auto h-[220px] w-full">
      <BarChart data={data} margin={{ top: 8, right: 4, left: -20, bottom: 0 }} barCategoryGap="22%">
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis
          dataKey="week"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={24}
          tickFormatter={weekLabel}
        />
        <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={44} domain={[0, Math.max(4, max)]} />
        <ChartTooltip
          cursor={{ fill: "var(--muted)", opacity: 0.6 }}
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => {
                const week = payload?.[0]?.payload?.week as string | undefined;
                return week ? `Week of ${weekLabel(week)}` : "";
              }}
            />
          }
        />
        <Bar dataKey="finished" fill="var(--color-finished)" radius={[4, 4, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ChartContainer>
  );
}
