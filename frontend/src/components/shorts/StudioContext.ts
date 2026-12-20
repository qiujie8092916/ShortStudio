import { createContext, useContext } from "react";
import type { Plan } from "./model";
import type { Studio } from "./studio";

export const StudioContext = createContext<{
  studio: Studio;
  resetLayout: () => void;
  useAsset: (change: Partial<Plan>) => boolean;
  back: () => void;
  backLabel: string;
} | null>(null);
export const useWorkspace = () => useContext(StudioContext);
