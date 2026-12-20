import { createContext, useContext, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { tr } from "@/i18n/studioText";
import { formatCurrencyAmount } from "@/utils/providers/cost-format";
import { useUsagePreference } from "./usage-preferences";

export const ReportingRate = createContext<number | undefined>(undefined);
export const useReportingRate = () => useContext(ReportingRate);
const valid = (n: unknown): n is number => typeof n === "number" && n >= 0.000001 && n <= 1000000;
export const useSavedRate = () => useUsagePreference<number>("usdCny", 7, (v) => (valid(v) ? v : 7));

export function reportedCost(cost: Record<string, number>, rate?: number) {
  const amounts = { ...cost };
  if (rate && amounts.CNY != null) {
    amounts.USD = (amounts.USD ?? 0) + amounts.CNY / rate;
    delete amounts.CNY;
  }
  return Object.entries(amounts)
    .map(([unit, value]) => formatCurrencyAmount(unit, value, { maximumFractionDigits: 6 }))
    .join(" + ");
}
export function RateControl({ rate, save }: { rate: number; save: (rate: number) => void }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(String(rate));
  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        setValue(String(rate));
      }}
    >
      <PopoverTrigger render={<Button size="sm" variant="outline" />}>
        {tr("参考汇率")} · 1 USD = {rate} CNY
      </PopoverTrigger>
      <PopoverContent align="end" className="max-w-[94vw]">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid(Number(value))) {
              save(Number(value));
              setOpen(false);
            }
          }}
        >
          <label className="block text-sm">
            1 USD ={" "}
            <input
              aria-label={tr("参考汇率")}
              type="number"
              step="any"
              min="0.000001"
              max="1000000"
              required
              className="w-28 rounded-md border bg-background px-2 py-1"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />{" "}
            CNY
          </label>
          <p className="text-xs text-muted-foreground">
            {tr("仅用于本机美元估算和排序，原币账单保持不变。")}
          </p>
          <Button type="submit" size="sm" disabled={!valid(Number(value))}>
            {tr("保存")}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
