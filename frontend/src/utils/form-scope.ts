import { createContext } from "react";
import type { LucideIcon } from "lucide-react";

export const SettingsScope = createContext<LucideIcon | null>(null);
