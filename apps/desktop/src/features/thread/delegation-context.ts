import { createContext, type ReactNode } from "react";
import type { DelegationMemberSummary, ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { TaskControls } from "./delegation-inline-card";

export const DelegationContext = createContext<(TaskControls &
  NonNullable<ThreadSnapshotWithHistory["delegations"]> & {
    dock: ReactNode;
    members?: readonly DelegationMemberSummary[] | undefined;
  }) | null>(null);
