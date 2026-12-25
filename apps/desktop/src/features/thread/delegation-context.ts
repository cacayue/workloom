import { createContext, type ReactNode } from "react";
import type { BoardView, DelegationMemberSummary, ThreadSnapshotWithHistory } from "@workloom/contracts";
import type { TaskControls } from "./delegation-inline-card";
import type { MemberIdentityMeta } from "./member-projection";
import type { RespondProposalFn } from "./proposal-card";

export const DelegationContext = createContext<(TaskControls &
  NonNullable<ThreadSnapshotWithHistory["delegations"]> & {
    dock: ReactNode;
    decisions?: { deliveries: ReactNode };
    originalMemberAccess?: { restricted: Pick<ReadonlySet<string>, "has">; revoke: (id: string) => void };
    members?: readonly DelegationMemberSummary[] | undefined;
    identityByChild?: ReadonlyMap<string, MemberIdentityMeta> | undefined;
    unreadByChild?: Readonly<Record<string, number>> | undefined;
    activeMemberChildId?: string | null | undefined;
    board?: {
      view: BoardView | "loading" | "error";
      onRespondProposal?: RespondProposalFn | undefined;
      onConflictRefresh?: (() => void) | undefined;
      readOnly?: boolean | undefined;
    } | undefined;
  }) | null>(null);
