import { Popover } from "@base-ui/react/popover";
import { Clock3, TriangleAlert } from "lucide-react";
import { useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { MaterialPortal } from "@/components/ui/material-portal";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { UnifiedComposer } from "./composer";
import { ComposerControl } from "./composer-control";
import type { ComposerFocusHandle } from "./tiptap-composer";
import { WorkspaceRecovery, type RecoveryTarget } from "./workspace-recovery";

type ObjectKey = "project" | "workspace" | "model" | "permission";
export interface ComposerIssue {
  object: ObjectKey;
  source: string;
  label: string;
  reason: string;
  detail?: string;
  checking?: boolean;
  keepOpen?: boolean;
  retry?: () => void;
  login?: () => void;
  relocate?: ReactNode;
  canRebind?: boolean;
}

type ComposerProps = ComponentProps<typeof UnifiedComposer>;
type RecoveryProps<T extends RecoveryTarget> = ComposerProps & {
  issues: readonly ComposerIssue[];
  workspace: Omit<ComponentProps<typeof WorkspaceRecovery<T>>, "open" | "onOpenChange" | "finalFocus"> & {
    onChoose?: () => void;
    onCancel?: () => void;
  };
  receipt?: { check: () => void; checking: boolean };
  permissionReason?: string | undefined;
  referenceReason?: string | undefined;
  locked?: boolean;
};

function IssueActions({ issue, rebind, locked }: {
  issue: ComposerIssue; rebind: () => void; locked: boolean;
}) {
  const { t } = useTranslation("workbench");
  return <div className="space-y-2 p-3 text-xs [overflow-wrap:anywhere]">
    <strong data-i18n-preserve>{issue.label}</strong>
    <output className="block">{issue.reason}</output>
    {issue.detail && <code data-i18n-preserve className="block break-all text-secondary">{issue.detail}</code>}
    {!issue.checking && <div className="flex flex-wrap items-center gap-2">
      {issue.retry && !locked && <Button size="xs" variant="outline" onClick={issue.retry}>{t("inspectRetry")}</Button>}
      {issue.login && !locked && <Button size="xs" variant="ink" onClick={issue.login}>{t("inlineSignIn")}</Button>}
      {!locked && issue.object === "project" && issue.relocate}
      {!locked && issue.canRebind && <Button size="xs" variant="ink" onClick={rebind}>{t("inlineRebind")}</Button>}
    </div>}
    {locked && <p className="text-secondary">{t("inlineLocked")}</p>}
  </div>;
}

function IssueControl({ issue, open, change, children }: {
  issue: ComposerIssue; open: boolean; change: (open: boolean) => void; children: ReactNode;
}) {
  const Icon = issue.checking ? Clock3 : TriangleAlert;
  return <Popover.Root open={open} onOpenChange={(next, details) => {
    if (!next && issue.keepOpen && details.reason === "focus-out") return;
    change(next);
  }}>
    <Popover.Trigger aria-label={issue.label + " · " + issue.reason}
      render={<ComposerControl className={issue.checking ? "max-w-full" : "max-w-full text-amber"} />}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span data-i18n-preserve className="truncate">{issue.label}</span>
    </Popover.Trigger>
    <MaterialPortal as={Popover.Portal}>
      <Popover.Positioner side="top" align={issue.object === "permission" ? "end" : "start"} sideOffset={5} className="z-20">
        <Popover.Popup className={popoverSurfaceClass("max-h-[var(--available-height)] w-[min(304px,calc(100vw-24px))] overflow-auto")}>
          <Popover.Title className="sr-only">{issue.label}</Popover.Title>
          {children}
        </Popover.Popup>
      </Popover.Positioner>
    </MaterialPortal>
  </Popover.Root>;
}

export function InlineRecoveryComposer<T extends RecoveryTarget>({
  issues, receipt, permissionReason, referenceReason, workspace, locked = false, editor, picker, context, primary, ...rest
}: RecoveryProps<T>) {
  const { t } = useTranslation("workbench");
  const localEditor = useRef<ComposerFocusHandle>(null);
  const draft = editor.editorRef ?? localEditor;
  const root = useRef<HTMLDivElement>(null);
  const check = useRef<HTMLButtonElement>(null);
  const [active, setActive] = useState<ObjectKey | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const controls: NonNullable<NonNullable<ComposerProps["context"]>["recoveryControls"]> = {};
  const sources = new Set<string>();
  let model: ComposerProps["picker"]["recovery"];
  const frozen = locked || !!receipt;
  for (const issue of issues) {
    if (sources.has(issue.source)) continue;
    sources.add(issue.source);
    const content = <IssueActions issue={issue} locked={frozen} rebind={() => {
      setActive(null);
      setAttempt(value => value + 1);
      workspace.onChoose?.();
      setChoosing(true);
    }} />;
    if (issue.object === "model") {
      model = { label: issue.label, reason: issue.reason, content };
    } else {
      controls[issue.object] = <IssueControl issue={issue} open={active === issue.object}
        change={open => setActive(previous => open ? issue.object : previous === issue.object ? null : previous)}>
        {content}
      </IssueControl>;
    }
  }

  const first = issues[0];
  const reason = receipt ? t("inlineUnknown") : first ? first.label + " · " + first.reason : permissionReason ?? referenceReason;
  function locate() {
    if (receipt) check.current?.focus();
    else if (first?.object === "model") picker.setOpen(true);
    else if (first) setActive(first.object);
    else if (permissionReason) root.current?.querySelector<HTMLButtonElement>('[data-composer-permission]')?.focus();
    else root.current?.querySelector<HTMLButtonElement>(
      'button[data-inline-ref-invalid], button[data-inline-ref-state="failed"], button[data-inline-ref-state="checking"], button[data-inline-ref-state="paused"]',
    )?.focus();
  }
  const canChoose = choosing && !frozen && (workspace.pending || issues.some(issue => issue.canRebind));
  return <div ref={root} className="min-w-0">
    <UnifiedComposer {...rest}
      inputFeedback={<>{rest.inputFeedback}{receipt && <ComposerControl ref={check} aria-busy={receipt.checking}
        aria-label={t("inlineUnknown")} className="max-w-full text-amber" onClick={() => {
          if (!receipt.checking) receipt.check();
        }}><Clock3 aria-hidden /><span className="truncate">{t(receipt.checking ? "loading" : "recoveryCheckReceipt")}</span></ComposerControl>}</>}
      editor={{ ...editor, editorRef: draft, ...(reason && { onSubmit: locate }) }}
      primary={reason && primary.mode !== "stop" && primary.mode !== "stop_cooldown"
        ? { mode: "blocked", blockedReason: reason, onLocateBlocker: locate } : primary}
      picker={{ ...picker, recovery: model, disabled: picker.disabled || frozen }}
      {...(context && { context: { ...context, recoveryControls: controls,
        contextDisabled: context.contextDisabled || frozen, permissionDisabled: frozen || (context.permissionDisabled ?? context.contextDisabled) } })}
    />
    <WorkspaceRecovery key={attempt} {...workspace} open={canChoose} onOpenChange={open => {
      if (!open) workspace.onCancel?.();
      setChoosing(open);
    }}
      finalFocus={() => { draft.current?.focus(); return false; }} />
  </div>;
}
