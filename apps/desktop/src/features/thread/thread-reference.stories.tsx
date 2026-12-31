import type { Meta, StoryObj } from "@storybook/react-vite";
import { EditorContent, useEditor } from "@tiptap/react";
import { parseThreadPaste, threadReferenceResultSchema } from "@workloom/contracts";
import { ArrowUp, Paperclip } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { COMPOSER_EDITOR_EXTENSIONS, ThreadPreviewContext } from "./composer-chip-extension";
import { ThreadReferenceLink } from "./thread-reference";

const activeSource = { status: "active" as const, threadId: "t-replay", title: "skill体系的审查安排" };
const archivedSource = { status: "archived" as const, threadId: "oauth", title: "旧版 OAuth 登录回调恢复" };
const activeRef = threadReferenceResultSchema.parse(activeSource);
const archivedRef = threadReferenceResultSchema.parse(archivedSource);
const unavailableRef = threadReferenceResultSchema.parse({ status: "unavailable" });

const previews = new Map([
  [activeSource.threadId, threadReferenceResultSchema.parse({
    ...activeSource,
    messages: [{ role: "user", text: "请核对技能发现入口和项目级覆盖规则，给我一份能复现问题的配置。" }],
  })],
  [archivedSource.threadId, threadReferenceResultSchema.parse({ ...archivedSource, messages: [] })],
  ["missing", unavailableRef],
  ["long", threadReferenceResultSchema.parse({
    status: "settled", threadId: "long", title: "OAuth callback recovery · 登录回调恢复与跨窗口会话一致性检查",
    messages: [{ role: "user", text: "redirect_uri".repeat(13) }],
  })],
]);

function InlineComposerPreview({ mode }: { mode: "draft" | "conversation" | "edge" | "long" }) {
  const { t } = useTranslation("workbench");
  const initialContent =
    mode !== "edge"
      ? {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "composerChip", attrs: { kind: "thread", label: activeSource.title, value: mode === "long" ? "long" : activeSource.threadId, status: "active" } },
                { type: "text", text: " 顺便核对一下里面的结论，确认当前优先级。" },
              ],
            },
          ],
        }
      : {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "对照 " },
                {
                  type: "composerChip",
                  attrs: { kind: "thread", label: archivedSource.title, value: archivedSource.threadId, status: "archived", meta: t("referenceArchived") },
                },
                { type: "text", text: " 和 " },
                { type: "composerChip", attrs: { kind: "thread", label: t("referenceUnavailable"), value: "missing", status: "unavailable" } },
                { type: "text", text: " 再发。" },
              ],
            },
          ],
        };

  const editor = useEditor({
    extensions: COMPOSER_EDITOR_EXTENSIONS,
    content: initialContent,
    editorProps: {
      attributes: {
        "aria-label": t("composer"),
        class: "min-h-[52px] w-full text-[13.5px]/6 text-primary outline-none",
      },
      handlePaste(view, event) {
        const mime = event.clipboardData?.getData("application/x-workloom-context");
        const plain = event.clipboardData?.getData("text/plain") ?? "";
        const fragments = parseThreadPaste(mime || undefined, plain);
        if (!fragments.some(fragment => fragment.kind === "thread")) return false;
        event.preventDefault();
        const nodes = fragments.map(fragment =>
          fragment.kind === "thread"
            ? view.state.schema.nodes.composerChip!.create({
                kind: "thread",
                label: fragment.title || fragment.threadId,
                value: fragment.threadId,
                status: "active",
              })
            : view.state.schema.text(fragment.text),
        );
        view.dispatch(view.state.tr.replaceSelectionWith(nodes[0]!));
        for (let i = 1; i < nodes.length; i += 1) {
          view.dispatch(view.state.tr.insert(view.state.selection.to, nodes[i]!));
        }
        return true;
      },
    },
  });

  return (
    <TooltipProvider>
      <main className="flex min-h-dvh flex-col justify-end bg-canvas px-4 py-8 text-[13.5px]/6 text-primary">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
          {mode !== "draft" && <div className="flex flex-col gap-3">
            <div className="ml-auto max-w-[85%] rounded-2xl bg-subtle px-3.5 py-2.5 text-primary">
              <span>结合 </span>
              <ThreadReferenceLink reference={mode === "conversation" ? activeRef : archivedRef} onOpen={() => {}} />
              <span> 的结论，整理下一步执行顺序。</span>
              {mode === "edge" && (
                <>
                  <span>（失效引用：</span>
                  <ThreadReferenceLink reference={unavailableRef} onOpen={() => {}} />
                  <span>）</span>
                </>
              )}
            </div>
            <p className="max-w-[85%] px-1 text-secondary">
              已只读关联来源线程上下文；点击行内引用可跳回原对话，输入框内光标按 Backspace 可整块删除芯片。
            </p>
          </div>}

          <div className="rounded-composer border border-hairline bg-elevated px-3.5 pt-3 pb-2.5 shadow-composer focus-within:border-strong">
            <ThreadPreviewContext.Provider value={mode === "draft" ? null : previews}>
              <EditorContent editor={editor} />
            </ThreadPreviewContext.Provider>
            <div className="mt-2 flex items-center justify-between">
              <Button size="iconSm" variant="ghost" aria-label={t("composer")}>
                <Paperclip className="size-4 text-secondary" aria-hidden="true" />
              </Button>
              <div className="flex items-center gap-2">
                {mode === "edge" && <span className="text-xs text-danger">{t("referenceWarning")}</span>}
                <Button size="iconSm" className="rounded-full bg-accent text-white hover:bg-accent/90" aria-label="Send">
                  <ArrowUp className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </TooltipProvider>
  );
}

const meta = {
  title: "Features/Thread reference",
  component: InlineComposerPreview,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof InlineComposerPreview>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Draft: Story = { args: { mode: "draft" } };
export const InConversation: Story = { args: { mode: "conversation" } };
export const UnavailableAndArchived: Story = { args: { mode: "edge" } };

export const LongPreview: Story = { args: { mode: "long" } };
