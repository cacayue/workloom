import { createContext } from "react";
import type { InspectionOrigin, InspectionSource } from "./run-evidence";

export const OpenInspection = createContext<((origin: InspectionOrigin, returnToReview: boolean) => void) | null>(null);
export const LocateOriginal = createContext<((source: InspectionSource, origin: InspectionOrigin) => void) | null>(null);
