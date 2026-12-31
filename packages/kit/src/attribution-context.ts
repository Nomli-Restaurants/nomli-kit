import { createContext } from "react";
import type { Attribution } from "./attribution.ts";

export const AttributionContext = createContext<Attribution | null>(null);
