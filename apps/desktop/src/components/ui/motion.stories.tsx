import { Collapsible } from "@base-ui/react/collapsible";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Check, ChevronRight, Copy, LoaderCircle, Moon, Sparkles, Sun } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { Button } from "./button";
import { CollapsiblePanel } from "./collapsible-panel";
import { Dialog } from "./dialog";
import {
  AnimatedHeight,
  AnimatedWidth,
  MotionMenuHighlight,
  MotionPopup,
  anchorToDocumentClock,
  usePanelNavigationSuppression,
} from "./motion";
import { popoverSurfaceClass } from "./popover-surface";
import { Tooltip } from "./tooltip";

const MENU_ITEMS = [
  "src/features/thread/composer.tsx",
  "src/components/ui/motion.tsx",
  "packages/contracts/src/index.ts",
];

function MotionPrimitivesDemo() {
  const [trayOpen, setTrayOpen] = useState(true);
  const [menuOpen, setMenuOpen] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [collapseOpen, setCollapseOpen] = useState(true);
  const [active, setActive] = useState(0);
  const [chips, setChips] = useState(["composer.tsx", "motion.tsx", "draft-store.ts"]);
  const [compactWide, setCompactWide] = useState(false);
  const [badgeVisible, setBadgeVisible] = useState(true);
  const [copied, setCopied] = useState(false);
  const [blocks, setBlocks] = useState(["首条历史消息（切换线程时应静默）"]);
  const [threadKey, setThreadKey] = useState("thread-a");
  const [shimmerKey, setShimmerKey] = useState(0);
  const [resizingDemo, setResizingDemo] = useState(false);
  const [panelWidth, setPanelWidth] = useState(280);
  const [themeDemo, setThemeDemo] = useState<"dark" | "light">(() =>
    document.documentElement.dataset.theme === "light" ? "light" : "dark",
  );
  const suppressed = usePanelNavigationSuppression(threadKey);

  function toggleThemeInstant() {
    const next = themeDemo === "dark" ? "light" : "dark";
    const root = document.documentElement;
    root.classList.add("no-transitions");
    root.dataset.theme = next;
    void root.offsetHeight;
    requestAnimationFrame(() => root.classList.remove("no-transitions"));
    setThemeDemo(next);
  }

  return (
    <div className="mx-auto max-w-[680px] space-y-6 p-4 text-[13px] text-primary">
      <section aria-label="1. 交互反馈（Feedback）" className="space-y-2 rounded-lg border border-hairline bg-surface p-3">
        <h2 className="text-section">1. 交互反馈（Feedback · 100–150ms）</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ink">主操作按压</Button>
          <Button size="sm" variant="outline">次级交互</Button>
          <Tooltip content="Tooltip 使用 motion-popover + shadow-popover" side="top" shortcut="⌘K">
            <Button size="sm" variant="ghost">悬停查看 Tooltip</Button>
          </Tooltip>
          <div className="group relative flex items-center gap-2 rounded-md border border-hairline px-2.5 py-1 hover:bg-hover motion-interactive">
            <span>悬停显隐行（motion-crossfade）</span>
            <Button
              size="iconSm"
              aria-label="行内操作"
              className="pointer-events-none opacity-0 motion-crossfade group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </section>

      <section aria-label="2. 浮层进出（Overlay）" className="space-y-2 rounded-lg border border-hairline bg-surface p-3">
        <h2 className="text-section">2. 浮层进出（Overlay · popoverSurfaceClass + Dialog）</h2>
        <div className="flex flex-wrap gap-2">
          <Button size="xs" variant="outline" onClick={() => setMenuOpen(v => !v)}>
            {menuOpen ? "关闭菜单浮层" : "打开菜单浮层"}
          </Button>
          <Button size="xs" variant="outline" onClick={() => setDialogOpen(true)}>
            打开 Dialog
          </Button>
        </div>
        <MotionPopup open={menuOpen} className={popoverSurfaceClass("p-1")}>
          <ul aria-label="候选文件" className="space-y-0.5">
            {MENU_ITEMS.map((item, index) => (
              <li key={item}>
                <button
                  type="button"
                  aria-pressed={active === index}
                  onMouseEnter={() => setActive(index)}
                  onFocus={() => setActive(index)}
                  onClick={() => setActive(index)}
                  className="relative flex w-full items-center rounded-md px-2.5 py-1.5 text-left font-mono-code text-[12px]"
                >
                  {active === index && <MotionMenuHighlight layoutId="demo-menu-highlight" />}
                  <span className="relative z-10 truncate">{item}</span>
                </button>
              </li>
            ))}
          </ul>
        </MotionPopup>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen} title="Dialog 进出场示例" description="Backdrop 使用 motion-backdrop，主体使用 motion-popover + shadow-popover。">
          <p className="text-xs text-secondary">按下 Esc 或点击关闭按钮退场。</p>
        </Dialog>
      </section>

      <section aria-label="3. 几何伸缩（Geometry）" className="space-y-3 rounded-lg border border-hairline bg-surface p-3">
        <h2 className="text-section">3. 几何伸缩（Geometry · CollapsiblePanel / AnimatedHeight / AnimatedWidth）</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="xs" variant="outline" onClick={() => setTrayOpen(v => !v)}>
            {trayOpen ? "收起 AnimatedHeight" : "展开 AnimatedHeight"}
          </Button>
          <Button size="xs" variant="outline" onClick={() => setChips(list => [...list, `file-${list.length + 1}.ts`])}>
            添加胶囊（不裁焦点环）
          </Button>
          <Button size="xs" variant="ink" onClick={() => setCompactWide(v => !v)}>
            <AnimatedWidth>
              <span className="inline-flex items-center gap-1.5">
                <LoaderCircle className="size-3.5" aria-hidden="true" />
                <span>{compactWide ? "继续执行排队任务" : "发送"}</span>
              </span>
            </AnimatedWidth>
          </Button>
          <div className="inline-flex items-center gap-1.5">
            <Button size="xs" variant="outline" onClick={() => setBadgeVisible(v => !v)}>
              {badgeVisible ? "清空零宽徽标（→ 0px）" : "恢复徽标（0px →）"}
            </Button>
            <AnimatedWidth data-testid="animated-width-nullable">
              {badgeVisible ? (
                <span className="inline-flex items-center rounded border border-hairline bg-subtle px-2 py-0.5 text-[11px] text-secondary">
                  排队中 · 2
                </span>
              ) : null}
            </AnimatedWidth>
          </div>
        </div>

        <AnimatedHeight open={trayOpen}>
          <div className="rounded-lg border border-hairline bg-canvas p-2.5">
            <div className="flex flex-wrap gap-1.5">
              {chips.map(chip => (
                <span
                  key={chip}
                  className="motion-pop inline-flex items-center gap-1 rounded border border-hairline bg-subtle px-2 py-0.5 font-mono-code text-[12px]"
                >
                  <span>@{chip}</span>
                  <button
                    type="button"
                    aria-label={`移除 ${chip}`}
                    onClick={() => setChips(list => list.filter(x => x !== chip))}
                    className="inline-grid size-4 place-items-center rounded text-muted hover:text-primary"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>
        </AnimatedHeight>

        <Collapsible.Root open={collapseOpen} onOpenChange={setCollapseOpen}>
          <Collapsible.Trigger className="motion-interactive flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-secondary hover:bg-hover hover:text-primary">
            <ChevronRight className={cn("size-3.5 motion-chevron", collapseOpen && "rotate-90")} aria-hidden="true" />
            <span>CollapsiblePanel 过程折叠区</span>
          </Collapsible.Trigger>
          <CollapsiblePanel className="mt-1 space-y-1 border-l border-hairline pl-3 text-xs text-secondary">
            <p>读取 packages/contracts/src/index.ts</p>
            <p>验证 token 同步与抑制闸门</p>
          </CollapsiblePanel>
        </Collapsible.Root>
      </section>

      <section aria-label="4. 内容事件（Presence）" className="space-y-2 rounded-lg border border-hairline bg-surface p-3">
        <h2 className="text-section">4. 内容事件（Presence · motion-enter / motion-pop）</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="xs" variant="outline" onClick={() => setBlocks(prev => [...prev, `流式新块 #${prev.length + 1}`])}>
            追加新块（motion-enter）
          </Button>
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1200);
            }}
          >
            {copied ? <Check className="size-3.5 motion-pop text-sage" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
            <span>{copied ? "已复制（motion-pop）" : "复制状态切换"}</span>
          </Button>
        </div>
        <div key={threadKey} data-motion-suppressed={suppressed ? "true" : undefined} className="space-y-1">
          {blocks.map((block, index) => (
            <div key={`${threadKey}-${index}`} className="motion-enter rounded-md border border-hairline bg-canvas px-2.5 py-1.5 text-xs">
              {block}
            </div>
          ))}
        </div>
      </section>

      <section aria-label="5. 持续状态（Ambient）" className="space-y-2 rounded-lg border border-hairline bg-surface p-3">
        <h2 className="text-section">5. 持续状态（Ambient · motion-shimmer + anchorToDocumentClock + motion-pulse）</h2>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-block size-2 rounded-full bg-sage motion-pulse" aria-hidden="true" />
            <span className="text-xs text-secondary">同拍文档时钟扫光：</span>
          </div>
          <Button size="xs" variant="outline" onClick={() => setShimmerKey(k => k + 1)}>
            重挂第二行验证同拍
          </Button>
        </div>
        <div className="space-y-1 rounded-md border border-hairline bg-canvas p-2">
          <p className="motion-shimmer truncate text-xs font-medium" onAnimationStart={e => anchorToDocumentClock(e, "motion-shimmer")}>
            正在执行工作流任务 A · 修复工作区交互闭环
          </p>
          <p key={shimmerKey} className="motion-shimmer truncate text-xs font-medium" onAnimationStart={e => anchorToDocumentClock(e, "motion-shimmer")}>
            正在执行工作流任务 B · 后挂载仍与任务 A 同拍扫光
          </p>
        </div>
      </section>

      <section aria-label="四道抑制闸门演示" className="space-y-2 rounded-lg border border-hairline bg-surface p-3">
        <h2 className="text-section">四道抑制闸门（.no-transitions / data-resizing / 首 2 帧抑制 / reduced-motion）</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="xs" variant="outline" onClick={toggleThemeInstant}>
            {themeDemo === "dark" ? <Sun className="size-3.5" aria-hidden="true" /> : <Moon className="size-3.5" aria-hidden="true" />}
            <span>.no-transitions 切主题（当前 {themeDemo}）</span>
          </Button>
          <Button size="xs" variant="outline" onClick={() => setThreadKey(k => (k === "thread-a" ? "thread-b" : "thread-a"))}>
            切换线程首 2 帧抑制（当前 {threadKey}）
          </Button>
          <Button
            size="xs"
            variant={resizingDemo ? "ink" : "outline"}
            onClick={() => {
              setResizingDemo(v => !v);
              setPanelWidth(w => (w === 280 ? 380 : 280));
            }}
          >
            {resizingDemo ? "data-resizing=true（零过渡）" : "data-resizing=false（150ms 宽度过渡）"}
          </Button>
        </div>
        <div data-resizing={resizingDemo ? "true" : undefined}>
          <div
            style={{ width: panelWidth }}
            className="motion-width max-w-full rounded-md border border-hairline bg-canvas px-3 py-1.5 text-xs text-secondary"
          >
            面板宽度：{panelWidth}px
          </div>
        </div>
        <p className="text-meta text-muted">
          系统启用 <code>prefers-reduced-motion: reduce</code> 时，所有位移/缩放与循环扫光自动清除并降级为柔和透明过渡。
        </p>
      </section>
    </div>
  );
}

const meta = {
  title: "UI/MotionPrimitives",
  component: MotionPrimitivesDemo,
} satisfies Meta<typeof MotionPrimitivesDemo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {};
