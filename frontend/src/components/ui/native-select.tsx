import type { ComponentProps } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "cn";

// Retain native mobile pickers, keyboard typeahead and standard form submission.
export function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return (
    <span
      data-slot="native-select-wrapper"
      className={cn(
        "relative inline-flex min-w-0 max-w-full items-center has-[select:disabled]:opacity-60",
        className?.includes("st-field") && "w-full",
      )}
    >
      <select
        data-slot="native-select"
        className={cn(
          "h-8 w-full min-w-0 appearance-none truncate rounded-lg border border-input bg-card px-2.5 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed",
          className,
          "pr-8",
        )}
        {...props}
      />
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute right-2 size-4 text-muted-foreground"
      />
    </span>
  );
}
