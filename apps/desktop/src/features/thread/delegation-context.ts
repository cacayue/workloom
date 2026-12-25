import { createContext, type ReactNode } from "react";
import type { DelegationMemberSummary, ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { TaskControls } from "./delegation-inline-card";

export const DelegationContext = createContext<(TaskControls &
  NonNullable<ThreadSnapshotWithHistory["delegations"]> & {
    dock: ReactNode;
    decisions?: { deliveries: ReactNode };
    originalMemberAccess?: { restricted: ReadonlySet<string>; revoke: (id: string) => void };
    members?: readonly DelegationMemberSummary[] | undefined;
  }) | null>(null);
