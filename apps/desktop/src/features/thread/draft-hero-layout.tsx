import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export interface DraftHeroLayoutProps {
  active: boolean;
  banners?: ReactNode;
  conversation: ReactNode;
  composerLead?: ReactNode;
  composer: ReactNode;
  projectName?: string | undefined;
  fallbackProject?: { id: string; name: string } | undefined;
  contextDisabled?: boolean;
  onSelectProject?: (projectId: string | null) => void;
  onStarterPrompt?: (text: string) => void;
}

export function DraftHeroLayout({
  active,
  banners,
  conversation,
  composerLead,
  composer,
  projectName,
  fallbackProject,
  contextDisabled = false,
  onSelectProject,
  onStarterPrompt,
}: DraftHeroLayoutProps) {
  const { t } = useTranslation("workbench");
  const layoutRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const prevRef = useRef<{ active: boolean; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = anchorRef.current;
    if (!el) return;
    const nextTop = el.getBoundingClientRect().top;
    const prev = prevRef.current;
    prevRef.current = { active, top: nextTop };
    if (active && el.parentElement) {
      const viewport = el.parentElement;
      const measure = () => { prevRef.current = { active, top: el.getBoundingClientRect().top }; };
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      observer.observe(viewport);
      viewport.addEventListener("scroll", measure);
      return () => { observer.disconnect(); viewport.removeEventListener("scroll", measure); };
    }
    const layout = layoutRef.current;
    if (!layout) return;
    const measure = () => layout.style.setProperty("--composer-inset", `${el.offsetHeight + 24}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    const deltaY = prev?.active ? prev.top - nextTop : 0;
    if (Math.abs(deltaY) >= 2 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.animate?.([{ transform: `translate3d(0, ${deltaY}px, 0)` }, { transform: "translate3d(0, 0, 0)" }],
        { duration: 180, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    }
    return () => observer.disconnect();
  }, [active]);
  const starterPrompts = projectName
    ? [
        { key: "branch", text: t("starterProjectBranch", { project: projectName }) },
        { key: "structure", text: t("starterProjectStructure", { project: projectName }) },
        { key: "debug", text: t("starterProjectDebug") },
      ]
    : [
        { key: "design", text: t("starterGeneralDesign") },
        { key: "compare", text: t("starterGeneralCompare") },
        { key: "error", text: t("starterGeneralError") },
      ];

  return (
    <div ref={layoutRef} className="relative flex min-h-0 flex-1 flex-col">
      <div className={active && banners ? "shrink-0 px-4 pt-4 sm:px-6" : "hidden"}>
        <div className="mx-auto max-w-[760px] space-y-2">{active ? banners : null}</div>
      </div>

      <div className={active ? "hidden" : "relative flex min-h-0 flex-1"}>
        {!active ? conversation : null}
      </div>

      <div
        className={cn(
          active
            ? "flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-6 pb-6 sm:px-6 before:block before:min-h-[4.5rem] before:shrink before:grow-0 before:basis-[max(0px,calc(50%-6rem))] [@media(max-height:34rem)]:before:min-h-[3.5rem] [@media(max-height:34rem)]:before:basis-0"
            : "pointer-events-none absolute inset-x-0 bottom-0 z-20 px-4 pt-1 pb-3.5 sm:px-6",
        )}
      >
        <div ref={anchorRef} className={cn("pointer-events-auto relative mx-auto w-full max-w-[760px]", active && "shrink-0")}>
          {active ? (
            <header className="absolute inset-x-0 bottom-full pb-5 text-center">
              <h1 className="text-[20px]/7 font-semibold tracking-tight text-primary">
                {projectName ? t("draftHeadingInProject", { project: projectName }) : t("draftHeading")}
              </h1>
              {projectName ? (
                onSelectProject ? (
                  <button
                    type="button"
                    disabled={contextDisabled}
                    onClick={() => onSelectProject(null)}
                    className="mt-1 text-[12px] text-muted motion-interactive hover:text-primary disabled:opacity-50"
                  >
                    {t("draftSwitchGeneral")}
                  </button>
                ) : null
              ) : fallbackProject && onSelectProject ? (
                <button
                  type="button"
                  disabled={contextDisabled}
                  onClick={() => onSelectProject(fallbackProject.id)}
                  className="mt-1 text-[12px] text-muted motion-interactive hover:text-primary disabled:opacity-50"
                >
                  {t("draftBindProject", { project: fallbackProject.name })}
                </button>
              ) : null}
            </header>
          ) : null}

          {!active ? composerLead : null}

          {composer}

          {active && onStarterPrompt ? (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
              {starterPrompts.map(({ key, text }) => (
                <button
                  key={key}
                  type="button"
                  disabled={contextDisabled}
                  onClick={() => onStarterPrompt(text)}
                  className="rounded-md border border-hairline bg-surface px-2.5 py-1 text-[12px] text-secondary motion-interactive hover:border-strong hover:bg-hover hover:text-primary"
                >
                  {text}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}


export function ReturnToBottom({ unread, onReturn }: { unread: boolean; onReturn: () => void }) {
  const { t } = useTranslation("workbench");
  return <Button className="rounded-full border border-hairline bg-surface/85 px-3 shadow-popover backdrop-blur-xl hover:bg-surface" onClick={onReturn}>
    <ChevronDown aria-hidden="true" />{unread && t("streamUnread")}{t("streamBottom")}
  </Button>;
}
