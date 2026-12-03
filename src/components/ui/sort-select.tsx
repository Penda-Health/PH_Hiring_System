"use client";

// "Sort by" dropdown shared by the Candidates, Work Trials and Reference
// Checks lists. The choice is remembered per page in this browser.
import * as React from "react";
import { ArrowUpDown } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { SortOption } from "@/lib/sorting";

export function useRememberedSort<K extends string>(storageKey: string, options: SortOption<K>[], fallback: K) {
  const [sort, setSort] = React.useState<K>(fallback);
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved && options.some((o) => o.value === saved)) setSort(saved as K);
    } catch {
      /* storage blocked: keep the default */
    }
    // options are module constants; only re-read if the key changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);
  const update = React.useCallback(
    (next: K) => {
      setSort(next);
      try {
        localStorage.setItem(storageKey, next);
      } catch {
        /* not remembered, still applied */
      }
    },
    [storageKey]
  );
  return [sort, update] as const;
}

export function SortSelect<K extends string>({
  value,
  onChange,
  options,
  className = "h-8 w-44 text-sm",
}: {
  value: K;
  onChange: (value: K) => void;
  options: SortOption<K>[];
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as K)}>
      <SelectTrigger className={className} aria-label="Sort by">
        <span className="flex items-center gap-1.5 truncate">
          <ArrowUpDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
          <SelectValue placeholder="Sort by" />
        </span>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
