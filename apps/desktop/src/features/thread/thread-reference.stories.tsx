import type { Meta, StoryObj } from "@storybook/react-vite";
import { parseThreadPaste, threadClipboardSchema, threadMarkdown, threadReferenceResultSchema } from "@workloom/contracts";
import { ClipboardPaste, MessageSquare } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CopyThreadReference, ThreadReferenceChip, ThreadReferenceLink } from "./thread-reference";

const source = { threadId: "t-replay", title: "修复登录状态机" };
const clipboard = threadClipboardSchema.parse({ version: 1, records: [{ kind: "thread", ...source, projectId: null }] });
const fixtures = threadReferenceResultSchema.array().parse([
  { status: "active", ...source },
  { status: "settled", threadId: "session", title: "会话续期策略" },
  { status: "archived", threadId: "oauth", title: "旧版 OAuth 登录回调与多端会话过期后的恢复路径" },
  { status: "unavailable" },
]);

function ReferenceScene({ mode }: { mode: "states" | "empty" | "failure" | "loading" | "text" }) {
  const { t } = useTranslation("workbench");
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">(mode === "failure" ? "failed" : "idle");
  const [chips, setChips] = useState(mode === "states" ? fixtures : []);
  const [notice, setNotice] = useState("");
  const editor = useRef<HTMLTextAreaElement>(null);
  function open(id: string) {
    const item = fixtures.find(ref => ref.status !== "unavailable" && ref.threadId === id);
    if (item && item.status !== "unavailable") setNotice(item.title + " · " + t("referenceReadonly"));
  }
  function paste() {
    const [fragment] = parseThreadPaste(mode === "text" ? undefined : JSON.stringify(clipboard), threadMarkdown(source));
    if (fragment?.kind !== "thread") return;
    const item = fixtures.find(ref => ref.status !== "unavailable" && ref.threadId === fragment.threadId);
    if (item && !chips.includes(item)) setChips([...chips, item]);
    setNotice(t("referencePasted"));
    editor.current?.focus();
  }
  function remove(index: number) {
    setChips(chips.filter((_, i) => i !== index));
    setNotice(t("referenceRemoved"));
    editor.current?.focus();
  }
  return <TooltipProvider>
    <main className="min-h-dvh bg-canvas px-4 py-10 text-sm text-primary">
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <header className="flex items-center justify-between gap-2 border-b border-hairline pb-3">
          <h1 className="flex min-w-0 items-center gap-2 font-medium">
            <MessageSquare aria-hidden="true" className="size-4 shrink-0 text-secondary" />
            <span className="truncate">{source.title}</span>
          </h1>
          <CopyThreadReference state={copy} onCopy={() => { setCopy("copied"); setNotice(t("referenceCopied")); }} />
        </header>
        <div className="flex flex-col items-end gap-2">
          {fixtures.map(item => <p key={item.status} className="max-w-full rounded-xl bg-subtle px-3 py-2">
            <ThreadReferenceLink reference={item} onOpen={open} />
          </p>)}
        </div>
        <div>
          <output className="mb-2 block min-h-5 text-xs text-secondary">{notice}</output>
          <div className="rounded-composer border border-hairline bg-elevated p-3 shadow-composer focus-within:border-strong">
            <div className="flex flex-wrap gap-1.5">
              {mode === "loading" && <output>{t("referenceLoading")}</output>}
              {chips.map((item, index) => <ThreadReferenceChip key={item.status} reference={item} onOpen={open} onRemove={() => remove(index)} />)}
            </div>
            <textarea ref={editor} aria-label={t("composer")} className="mt-2 block w-full resize-none rounded-sm bg-transparent p-1"
              defaultValue="请对照这些对话，检查登录过期后的恢复流程。" onKeyDown={event => {
                if (event.key === "Backspace" && chips.length && !event.currentTarget.selectionEnd && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  remove(chips.length - 1);
                }
              }} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button size="sm" variant="outline" onClick={paste} disabled={copy !== "copied" || mode === "loading" || chips.includes(fixtures[0]!)}>
                <ClipboardPaste aria-hidden="true" />{t("referencePaste")}
              </Button>
              {chips.some(item => item.status === "unavailable") && <span className="text-xs text-danger">{t("referenceWarning")}</span>}
            </div>
          </div>
        </div>
      </div>
    </main>
  </TooltipProvider>;
}

const meta = { title: "Features/Thread reference", component: ReferenceScene, parameters: { layout: "fullscreen" } } satisfies Meta<typeof ReferenceScene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const States: Story = { args: { mode: "states" } };
export const Empty: Story = { args: { mode: "empty" } };
export const TextOnly: Story = { args: { mode: "text" } };
export const CopyFailure: Story = { args: { mode: "failure" } };
export const Loading: Story = { args: { mode: "loading" } };
