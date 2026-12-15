import { createContext, type ReactNode } from "react";
import type { ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { TaskControls } from "./delegation-inline-card";

export const DelegationContext = createContext<(TaskControls &
  NonNullable<ThreadSnapshotWithHistory["delegations"]> & { dock: ReactNode }) | null>(null);
