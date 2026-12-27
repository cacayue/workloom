import type { Ref } from "react";
import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DelegationMemberSummary, DelegationSummary } from "@workloom/contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { MemberIdentityMeta } from "@/features/thread/member-projection";

// A member's current handle identifies the latest task, not every tab for that member.
export function memberTaskIdentity(
  member: DelegationMemberSummary,
  meta: MemberIdentityMeta,
  task: Pick<DelegationSummary, "handle">,
) {
  const { displayName, disambiguator } = meta;
  const byHandle = disambiguator === member.latestHandle;
  const useTask = member.taskCount > 1 || byHandle;
  const title = useTask ? `${task.handle} · ${displayName}` : meta.tabTitle;
  const role = byHandle ? undefined : disambiguator;
  const subtitle = useTask ? role : meta.duplicated ? task.handle : role ?? task.handle;
  return { title, subtitle, displayName, badge: role ?? (useTask ? task.handle : undefined), handle: task.handle };
}

export function MemberTaskHeading({ identity, ref }: {
  identity: ReturnType<typeof memberTaskIdentity>;
  ref?: Ref<HTMLHeadingElement>;
}) {
  const { title, displayName, handle, badge } = identity;
  return <header className="flex min-h-8 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-hairline bg-subtle/60 px-3 py-1 text-[11px] text-secondary">
    <h2 data-member-return="" data-overlay-initial-focus="" ref={ref} tabIndex={-1} data-i18n-preserve aria-label={title}
      className="min-w-0 truncate rounded-sm font-medium text-primary" title={displayName}>{displayName}</h2>
    {badge && <Badge tone="neutral"><span data-i18n-preserve>{badge}</span></Badge>}
    {handle !== badge && <span className="ml-auto font-mono text-muted">{handle}</span>}
  </header>;
}

export function MemberTaskLink({ task, inspect, name }: {
  task: DelegationSummary;
  inspect: (id: string) => void;
  name?: string;
}) {
  const { t } = useTranslation("workbench");
  const summary = task.taskSummary || t(task.followUpInputId ? "decisionFollow" : "decisionOriginal");
  return <Button onClick={() => inspect(task.id)}
    className="h-auto min-h-[30px] w-full items-start justify-start gap-2 px-2 py-1.5 text-left">
    <span data-i18n-preserve className="shrink-0 font-mono-code text-muted">{task.handle}</span>
    <span data-i18n-preserve className="min-w-0 flex-1 [overflow-wrap:anywhere]">{name && `${name} · `}{summary}</span>
    <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted" />
  </Button>;
}
