import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClientProvider } from "@tanstack/react-query";
import type { JSONContent } from "@tiptap/core";
import { attachmentRefSchema, projectsContract, providersContract, type ModelSelection, type RuntimeMode } from "@workloom/contracts";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "@/api/orpc-client";
import { composerApi } from "./api";
import { TooltipProvider } from "@/components/ui/tooltip";
import { project, provider, slot } from "@/stories/workbench/story-data";
import { storyTransport } from "@/stories/workbench/story-transport";
import { PERMISSION_PROJECTS, PERMISSION_PROVIDERS } from "@/stories/workbench/unified-permissions-fixtures";
import { serializeComposerDocText } from "./composer-ergonomics";
import { InlineRecoveryComposer, type ComposerIssue } from "./composer-inline-recovery";
import { inputPermissionLabel } from "./permission-copy";
import { ProjectDirectoryControl } from "./project-directory-action";
import { ReferenceScope } from "./reference-scope";
import { threadViews } from "./thread-store";
import type { ComposerFocusHandle } from "./tiptap-composer";
import { useAttachmentInput } from "./use-attachment-input";

const projects = projectsContract.list["~orpc"].outputSchema!.parse([
  { ...project, repositoryIdentity: project.workspaceRoot + "/.git" }, ...PERMISSION_PROJECTS,
]);
const slots = projectsContract.listWorktreeSlots["~orpc"].outputSchema!.parse([slot]);
const targets = projects.map(item => ({ id: item.id, project: item.name, branch: "main", path: item.workspaceRoot }));
const alternative = PERMISSION_PROVIDERS[0]!;
const catalog = providersContract.list["~orpc"].outputSchema!;
const original = catalog.parse({ providers: [provider, alternative] }).providers;
const signedOut = catalog.parse({ providers: [{ ...provider, status: "error",
  auth: { status: "unauthenticated" }, models: [] }, alternative] }).providers;
const attachment = attachmentRefSchema.parse({ id: "pending-invoice", name: "invoice.csv", mimeType: "text/csv",
  kind: "file", sizeBytes: 1536, sha256: "0".repeat(64) });
const scenarios = ["normal", "checking", "readFailed", "missing", "moved", "noTargets", "confirmFailed",
  "model", "login", "permission", "sameSource", "concurrent", "reference", "referenceFailed",
  "delayedList", "unconfirmed", "locked", "long"] as const;
type Scene = typeof scenarios[number];
const delay = () => new Promise<void>(resolve => window.setTimeout(resolve, 650));

function useDraftFocus() {
  const draft = useRef<ComposerFocusHandle>(null);
  const restore = () => requestAnimationFrame(() => draft.current?.focus());
  return { draft, restore };
}

function Candidate({ scene }: { scene: Scene }) {
  const { t, i18n } = useTranslation("workbench");
  const { draft, restore } = useDraftFocus();
  const anchor = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<JSONContent | undefined>(() => ({ type: "doc", content: [{ type: "paragraph", content: [
    { type: "text", text: i18n.language.startsWith("en") ? "Check the refund limit in " : "核对退款上限，参考 " },
    { type: "composerChip", attrs: { kind: "file", label: "refund.md", value: "archive/refund.md", status: "active" } },
  ] }] }));
  const [text, setText] = useState(() => serializeComposerDocText(doc));
  const [attachments, change] = useState([attachment]);
  const upload = useAttachmentInput(attachments, change, false, () => draft.current?.focus());
  const [binding, bind] = useState(projects[0]!);
  const [path, setPath] = useState<string | null>(null);
  const [mode, setMode] = useState<RuntimeMode>("approval-required");
  const [selection, select] = useState<ModelSelection>({ instanceId: provider.instanceId, model: provider.models[0]!.slug });
  const [open, setOpen] = useState(false);
  const [sends, sent] = useState(0);
  const [receipt, setReceipt] = useState(scene === "unconfirmed");
  const [checkingReceipt, checkReceipt] = useState(false);
  const [problem, setProblem] = useState<Scene>(scene);
  const [pending, setPending] = useState(false);
  const [reviewing, review] = useState(false);
  const [failed, fail] = useState(false);
  const rejectedOnce = useRef(false);
  const [model, setModel] = useState(["model", "login", "concurrent"].includes(scene));
  const [loginRequired, promptLogin] = useState(false);
  const [policy, setPolicy] = useState(scene === "permission" || scene === "concurrent");
  const [invalid, setInvalid] = useState(scene === "reference" || scene === "concurrent");
  const [filesFailed, setFilesFailed] = useState(scene === "referenceFailed");
  const [retrying, retry] = useState<string[]>([]);
  const delayed = problem === "delayedList";
  const missing = ["missing", "noTargets", "confirmFailed", "concurrent", "unconfirmed", "locked", "long"].includes(problem);
  const moved = problem === "moved";
  const [worktree, setWorktree] = useState(!moved && !delayed);
  const branch = scene === "long" ? "fix/partial-refund-and-transaction-settlement-for-international-orders" : slot.git.branch;
  const location = worktree ? slot.checkoutPath : binding.workspaceRoot;
  const login = scene === "login";
  const sameSource = problem === "sameSource";
  const hasFile = doc?.content?.some(block => block.content?.some(node => node.attrs?.value === "archive/refund.md"));
  useEffect(() => {
    if (!delayed && problem !== "checking") return;
    const timer = window.setTimeout(() => setProblem("normal"), 4000);
    return () => window.clearTimeout(timer);
  }, [delayed, problem]);

  const readPolicy = () => api.threads.snapshot({ params: { threadId: "refund" }, query: { includeHistory: "false" } });
  const readFiles = (cwd: string) => composerApi.workspace({ instanceId: selection.instanceId, cwd,
    files: hasFile ? ["archive/refund.md"] : [], references: [] }, new AbortController().signal);
  const readers = {
    projects: () => api.projects.list(),
    slots: () => api.projects.listWorktreeSlots({ params: { projectId: binding.id } }),
    policy: readPolicy,
    providers: () => api.providers.list(),
    files: () => readFiles(location),
  };
  async function recheck(source: keyof typeof readers, apply: () => void) {
    retry(current => [...current, source]);
    try {
      await Promise.all([delay(), readers[source]()]);
      apply();
      if (source !== "providers" || !login) restore();
    } catch {
      // Keep the original issue and its retry action when the read fails.
      return;
    } finally {
      retry(current => current.filter(item => item !== source));
    }
  }

  const projectIssue: ComposerIssue | null = delayed || moved || problem === "readFailed" ? {
    object: "project", source: "projects", label: binding.name, detail: binding.workspaceRoot,
    checking: delayed || retrying.includes("projects"),
    reason: delayed || retrying.includes("projects") ? t("inlineDelayed") : t(moved ? "inlineMoved" : "inlineRetryList"),
    retry: () => void recheck("projects", () => { if (!moved) setProblem("normal"); }),
    canRebind: moved,
    relocate: moved && <ProjectDirectoryControl project={binding} recovery path={path} setPath={setPath}
      pending={pending} choose={() => setPath("/workspace/moved/66Cafe")} confirm={next => {
        bind({ ...binding, workspaceRoot: next });
        setProblem("normal");
        restore();
      }} />,
  } : null;
  const checking = reviewing || problem === "checking" || retrying.includes("slots");
  const workspaceIssue: ComposerIssue | null = missing || sameSource || problem === "checking" || reviewing ? {
    object: "workspace", source: "slots", label: worktree ? branch : "main", detail: location,
    checking, reason: t(reviewing ? "inlineReviewing" : checking ? "inlineChecking" : sameSource ? "gitSlotsFailed" : "inlineMissing"),
    canRebind: missing, retry: () => void recheck("slots", () => setProblem("normal")),
  } : null;
  const modelIssue: ComposerIssue | null = model ? {
    object: "model", source: "providers", label: selection.instanceId + " · " + selection.model,
    checking: retrying.includes("providers"),
    reason: t(retrying.includes("providers") ? "loading" : loginRequired ? "inlineSignedOut" : login ? "inlineLogin" : "inlineUnavailable"),
    retry: () => void recheck("providers", () => {
      if (login) promptLogin(true);
      else { setModel(false); setOpen(false); }
    }),
    ...(login && { login: () => void recheck("providers", () => { setModel(false); setOpen(false); restore(); }) }),
  } : null;
  const permissionIssue: ComposerIssue | null = policy || sameSource ? {
    object: "permission", source: sameSource ? "slots" : "policy",
    label: t(inputPermissionLabel(mode, true)), reason: t(retrying.includes("policy") ? "policyTitle" : "inlinePolicy"),
    checking: retrying.includes("policy"), retry: () => void recheck("policy", () => setPolicy(false)),
  } : null;

  const issues = [projectIssue, workspaceIssue, modelIssue, permissionIssue].filter(issue => issue !== null);

  return <main className="flex min-h-dvh flex-col justify-end bg-canvas px-3 py-4 text-primary">
    <div ref={anchor} className="mx-auto w-full max-w-[760px]">
      <div className="mb-4 flex flex-wrap justify-between gap-2 text-meta text-secondary">
        <code data-i18n-preserve className="break-all">{location}</code>
        <output>{scene === "unconfirmed" && !receipt && !sends ? t("inlineAccepted") : t("inlineSimulated", { total: sends })}</output>
      </div>
      {upload.picker}
      <ReferenceScope.Provider value={{ enabled: true, scopeKey: location, projectId: binding.id,
        slot: worktree ? slot.id : null, cwd: location, status: "ready",
        fileStatus: reviewing ? "checking" : filesFailed ? "failed" : "ready",
        invalidFiles: invalid ? ["archive/refund.md"] : [], invalidSkillKeys: [],
        retrying: retrying.includes("files"), onRetry: () => void recheck("files", () => setFilesFailed(false)) }}>
        <InlineRecoveryComposer issues={issues} locked={scene === "locked"}
          referenceReason={hasFile && (invalid || filesFailed) ? t("inlineReference") : undefined}
          {...(receipt && { receipt: { checking: checkingReceipt, check: async () => {
            checkReceipt(true);
            await delay();
            setReceipt(false);
            checkReceipt(false);
            restore();
          } } })}
          workspace={{ targets: problem === "noTargets" ? [] : moved ? targets.slice(1) : targets,
            onCancel: () => fail(false), pending, error: failed ? t("inlineRejected") : undefined,
            onConfirm: async target => {
              fail(false);
              setPending(true);
              await delay();
              setPending(false);
              if (problem === "confirmFailed" && !rejectedOnce.current) {
                rejectedOnce.current = true;
                fail(true);
                return false;
              }
              bind(projects.find(item => item.id === target.id)!);
              setWorktree(false);
              setProblem("normal");
              review(true);
              const [files, permissions] = await Promise.allSettled([
                readFiles(target.path), readPolicy(),
                api.threads.gitDiffSummary({ params: { threadId: "refund" }, query: { scope: "working" } }),
                delay(),
              ]);
              if (files.status === "fulfilled") setInvalid(files.value.invalidFiles.includes("archive/refund.md"));
              setFilesFailed(files.status === "rejected");
              if (permissions.status === "rejected") setPolicy(true);
              review(false);
              return true;
            } }}
          editor={{ editorRef: draft, value: text, chipDoc: doc, ...upload.props, fileState: { status: "unbound" },
            onChange: (value, next) => { setText(value); setDoc(next); },
            onSubmit: submission => { if (submission.prompt.trim() && !upload.blocksSubmission) sent(count => count + 1); } }}
          primary={{ mode: upload.blocksSubmission || !text.trim() ? "blocked" : "send" }}
          picker={{ anchor, open, setOpen, providers: model ? login ? signedOut : [alternative] : original, selection,
            capabilities: { preference: "queue", restore: value => value },
            onChange: value => { select(value); setModel(false); }, disabled: false, loading: false }}
          context={{ project: delayed ? undefined : binding, projects: delayed ? [] : projects, projectsRead: !delayed, selectedProjectId: binding.id,
            slots: worktree && !missing ? slots : [], selectedSlotId: worktree ? slot.id : null, slotsLoading: false,
            contextDisabled: scene !== "delayedList", permissionDisabled: policy || sameSource || reviewing, sending: false, mode,
            supported: provider.supportedRuntimeModes!, allowed: provider.supportedRuntimeModes!,
            onProject: id => { const next = projects.find(item => item.id === id); if (next) bind(next); },
            onSlot: id => setWorktree(!!id), onMode: setMode,
            branchControl: { locked: true, projectGit: { isGit: true, branch: "main", head: null, dirty: false },
              branches: [], isolateInWorktree: false, isolateBaseBranch: null,
              onSelectBranch: () => {}, onSetIsolate: () => {} } }}
        />
      </ReferenceScope.Provider>
    </div>
  </main>;
}

function Page({ scene }: { scene: Scene }) {
  return <QueryClientProvider client={threadViews}><TooltipProvider>
    <Candidate key={scene} scene={scene} />
  </TooltipProvider></QueryClientProvider>;
}

export default {
  title: "Design-Only/Composer Inline Recovery", component: Page, parameters: { layout: "fullscreen" },
  beforeEach: ({ id, args }) => storyTransport(id, "sidebar", { jointReview: true, projectInput: true, composerReview: args.scene === "concurrent" ? "missing" : "ready" }),
  argTypes: { scene: { control: "select", options: scenarios } },
} satisfies Meta<typeof Page>;
type Story = StoryObj<typeof Page>;
export const Review: Story = { args: { scene: "missing" } };
export const RetryConfirmation: Story = { args: { scene: "confirmFailed" } };
export const Concurrent: Story = { args: { scene: "concurrent" } };
export const Login: Story = { args: { scene: "login" } };
export const Receipt: Story = { args: { scene: "unconfirmed" } };
