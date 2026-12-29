import { createContext, type ReactNode } from "react";
export const RunJobs = createContext<((threadId: string, runId: string) => ReactNode) | null>(null);
