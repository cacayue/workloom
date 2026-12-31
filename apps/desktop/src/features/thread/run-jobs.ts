import { createContext, type ReactNode } from "react";
export const RunJobs = createContext<((threadId: string, runId: string) => ReactNode) | null>(null);

export const RevealJobs = createContext<{ threadId: string } | null>(null);
