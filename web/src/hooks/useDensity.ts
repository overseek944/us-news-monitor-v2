import { useEffect, useState } from "react";
import type { Density } from "@/lib/types";

const KEY = "usnm.density";

export function useDensity(): [Density, (d: Density) => void] {
  const [density, setDensity] = useState<Density>(() => {
    if (typeof window === "undefined") return "comfortable";
    const stored = window.localStorage.getItem(KEY);
    return stored === "compact" ? "compact" : "comfortable";
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, density);
    } catch {
      // ignore quota
    }
  }, [density]);
  return [density, setDensity];
}
