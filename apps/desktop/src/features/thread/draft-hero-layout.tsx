import { Weave } from "@/components/ui/weave";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export interface DraftHeroLayoutProps {
  active: boolean;
  continuityId?: string | null | undefined;
  banners?: ReactNode;
  conversation: ReactNode;
  composerLead?: ReactNode;
  composer: ReactNode;
  runningThreads?: number;
  projectName?: string | undefined;
  fallbackProject?: { id: string; name: string } | undefined;
  contextDisabled?: boolean;
  onSelectProject?: ((projectId: string | null) => void) | undefined;
}

export function DraftHeroLayout({
  active,
  continuityId,
  banners,
  conversation,
  composerLead,
  composer,
  runningThreads = 0, projectName,
  fallbackProject,
  contextDisabled = false,
  onSelectProject,
}: DraftHeroLayoutProps) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const briefRef = useRef<HTMLDivElement>(null);
  const farewell = useRef<{ node: HTMLElement; rect: DOMRect } | null>(null);
  const prevRef = useRef<{ active: boolean; continuityId: typeof continuityId; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = anchorRef.current;
    if (!el) return;
    const prev = prevRef.current;
    // A normal conversation remount has no draft taking off. Its editor
    // geometry is irrelevant to the promotion animation.
    if (!active && (!prev?.active || !continuityId || prev.continuityId !== continuityId)) {
      prevRef.current = null;
      return;
    }
    const nextTop = el.getBoundingClientRect().top;
    prevRef.current = { active, continuityId, top: nextTop };
    if (active && el.parentElement) {
      const viewport = el.parentElement.parentElement!;
      const measure = () => {
        const brief = briefRef.current;
        if (brief) farewell.current = { node: brief.cloneNode(true) as HTMLElement, rect: brief.getBoundingClientRect() };
        prevRef.current = { active, continuityId, top: el.getBoundingClientRect().top }; };
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      observer.observe(el.parentElement);
      observer.observe(viewport);
      viewport.addEventListener("scroll", measure);
      return () => { observer.disconnect(); viewport.removeEventListener("scroll", measure); };
    }
    const deltaY = prev?.active && continuityId && prev.continuityId === continuityId ? prev.top - nextTop : 0;
    if (Math.abs(deltaY) >= 2 && !el.closest('html.no-transitions, [data-resizing="true"]') && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const ghost = farewell.current;
      farewell.current = null;
      if (ghost) {
        ghost.node.inert = true;
        ghost.node.setAttribute("aria-hidden", "true");
        Object.assign(ghost.node.style, { position: "fixed", pointerEvents: "none", top: ghost.rect.top+"px", left: ghost.rect.left+"px", width: ghost.rect.width+"px", zIndex: "21" });
        el.ownerDocument.body.append(ghost.node);
        ghost.node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: "forwards" }).finished.then(() => ghost.node.remove());
      }
      const animation = el.animate?.([{ transform: `translate3d(0, ${deltaY}px, 0)` }, { transform: "translate3d(0, 0, 0)" }],
        { duration: 260, easing: "cubic-bezier(0.2, 0.75, 0.22, 1)" });
      return () => { animation?.cancel(); ghost?.node.remove(); };
    }
  }, [active, continuityId]);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className={active && banners ? "shrink-0 px-4 pt-4 sm:px-6" : "hidden"}>
        <div className="mx-auto max-w-[760px] space-y-2">{active ? banners : null}</div>
      </div>

      <div data-conversation-frame className={active ? "hidden" : "relative flex min-h-0 flex-1"}>
        {!active ? conversation : null}
      </div>

      <div
        className={cn(

          active
            ? "flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-6 pb-6 sm:px-6 "
            : "relative z-20 shrink-0 bg-canvas px-4 pt-2 pb-3 sm:px-6",
          active && "sm:pb-[10vh]",
        )}
      >
        <div className={cn("relative mx-auto w-full max-w-[760px]", active && "my-auto shrink-0")}>
          {active ? (
            <div ref={briefRef}><LiveWorkspaceBrief {...{projectName, runningThreads, fallbackProject, contextDisabled, onSelectProject}} /></div>
          ) : null}

          {!active ? composerLead : null}

          <div ref={anchorRef}>{composer}</div>


        </div>
      </div>
    </div>
  );
}


function LiveWorkspaceBrief({ projectName, runningThreads, fallbackProject, contextDisabled, onSelectProject }: Pick<DraftHeroLayoutProps, "runningThreads" | "projectName" | "fallbackProject" | "contextDisabled" | "onSelectProject">) {
  const { t } = useTranslation("workbench");
  return (<header className="min-w-0 pb-5 text-center [overflow-wrap:anywhere]">
              {!projectName && <span className="mx-auto mb-2 flex w-fit items-center gap-1.5 text-sm font-semibold tracking-[-0.025em] text-secondary"><Weave size={16} />Workloom</span>}
              <h1 className="text-balance text-heading tracking-tight text-primary sm:text-display">
                {projectName ? t("draftHeadingInProject", { project: projectName }) : t("draftHeading")}
              </h1>
              {projectName && !!runningThreads && <p className="mt-1 text-xs text-signal">{t("runningThreads", { count: runningThreads })}</p>}
              {projectName ? (
                onSelectProject ? (
                  <button
                    type="button"
                    disabled={contextDisabled}
                    onClick={() => onSelectProject(null)}
                    className="motion-interactive mt-1 inline-flex min-h-6 items-center gap-1.5 rounded-md px-2 text-xs text-secondary hover:bg-hover hover:text-primary disabled:opacity-50"
                  >
                    <MessageCircle aria-hidden className="size-3.5" />
                    {t("draftFreeAction")}
                  </button>
                ) : null
              ) : fallbackProject && onSelectProject ? (
                <button
                  type="button"
                  disabled={contextDisabled}
                  onClick={() => onSelectProject(fallbackProject.id)}
                  className="motion-interactive mt-1 inline-flex min-h-6 items-center gap-1.5 rounded-md px-2 text-xs text-secondary hover:bg-hover hover:text-primary disabled:opacity-50"
                >
                  {t("draftProjectAction", { project: fallbackProject.name })}
                </button>
              ) : null}
            </header>);
}

export function ReturnToBottom({ unread, onReturn }: { unread: boolean; onReturn: () => void }) {
  const { t } = useTranslation("workbench");
  return <Button className="rounded-full border border-hairline bg-surface/85 px-3 shadow-popover backdrop-blur-xl hover:bg-surface" onClick={onReturn}>
    <ChevronDown aria-hidden="true" />{unread && t("streamUnread")}{t("streamBottom")}
  </Button>;
}
