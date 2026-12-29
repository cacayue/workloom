import { MaterialPortal } from "@/components/ui/material-portal";
import { Input } from "@base-ui/react/input";
import { Menu } from "@base-ui/react/menu";
import { Check, ListFilter, Search, SquarePen, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button";
import { popoverSurfaceClass } from "../ui/popover-surface";
import { Tooltip } from "../ui/tooltip";
import { menuAria, workbenchShortcuts } from "./workbench-shortcuts";

const menuPopupStyle = popoverSurfaceClass("max-h-[var(--available-height)] min-w-[164px] overflow-auto p-1");
const menuItemStyle = "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] text-primary data-highlighted:bg-hover";

export type ThreadFilter = "all" | "running" | "archived";

export function SidebarFilters({ search, setSearch, groupByProject, setGroupByProject, scope, setScope, openNew }: {
  search: string; setSearch: (value: string) => void;
  groupByProject: boolean; setGroupByProject: (value: boolean) => void;
  scope: ThreadFilter; setScope: (value: ThreadFilter) => void;
  openNew: (withProject: boolean) => void;
}) {
  const { t } = useTranslation("workbench");
  return <div className="flex h-10 shrink-0 items-center gap-1 border-b border-hairline px-2.5">
    <div className="relative min-w-0 flex-1">
      <Search className="pointer-events-none absolute top-1/2 left-1.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
      <Input
        type="search"
        aria-label={t("searchThreads")}
        placeholder={t("search")}
        value={search}
        onValueChange={setSearch}
        onKeyDown={event => {
          if (event.key !== "Escape") return;
          if (window.matchMedia("(width < 768px)").matches) return;
          event.preventDefault();
          if (search) setSearch("");
          else event.currentTarget.blur();
        }}
        className="h-7 w-full rounded-sm border border-transparent bg-transparent pr-6 pl-6 text-[12px] placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
      />
      {search && <Button size="iconSm" aria-label={t("clearSearch")} className="absolute right-0.5 top-0.5 size-6" onClick={() => setSearch("")}><X className="size-3" /></Button>}
    </div>
    <Menu.Root onOpenChange={(open, details) => {
      details.trigger?.removeAttribute("data-menu-opening");
      // Mouse opening is deferred by a frame. Escape may already have closed the drawer.
      if (open && details.trigger?.closest("[inert]")) details.cancel();
    }}>
      <Menu.Trigger
        onMouseDownCapture={event => {
          // Cover the gap before Base UI publishes aria-expanded and moves focus.
          if (event.button === 0 && event.currentTarget.getAttribute("aria-expanded") !== "true") {
            event.currentTarget.setAttribute("data-menu-opening", "");
          }
        }}
        aria-label={t("menu")}
        title={t("menu")}
        render={
          <Button
            size="iconSm"
            data-active={scope !== "all" || !groupByProject || undefined}
            className="relative data-active:bg-active data-active:text-primary"
          />
        }
      >
        <ListFilter aria-hidden="true" />
        {scope !== "all" && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-blue" aria-hidden="true" />}
      </Menu.Trigger>
      <MaterialPortal as={Menu.Portal}>
        <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-30">
          <Menu.Popup aria-label={t("menu")} className={menuPopupStyle}>
            <Menu.RadioGroup aria-label={t("group")} value={groupByProject} onValueChange={setGroupByProject}>
              <Menu.RadioItem className={menuItemStyle} value={true}>
                {t("byProject")}<Menu.RadioItemIndicator><Check className="size-3.5" aria-hidden="true" /></Menu.RadioItemIndicator>
              </Menu.RadioItem>
              <Menu.RadioItem className={menuItemStyle} value={false}>
                {t("byTime")}<Menu.RadioItemIndicator><Check className="size-3.5" aria-hidden="true" /></Menu.RadioItemIndicator>
              </Menu.RadioItem>
            </Menu.RadioGroup>
            <Menu.Separator className="my-1 border-t border-hairline" />
            <Menu.RadioGroup aria-label={t("filter")} value={scope} onValueChange={setScope}>
              <Menu.RadioItem closeOnClick className={menuItemStyle} value="all">
                {t("all")}<Menu.RadioItemIndicator><Check className="size-3.5" aria-hidden="true" /></Menu.RadioItemIndicator>
              </Menu.RadioItem>
              <Menu.RadioItem closeOnClick className={menuItemStyle} value="running">
                {t("runningOnly")}<Menu.RadioItemIndicator><Check className="size-3.5" aria-hidden="true" /></Menu.RadioItemIndicator>
              </Menu.RadioItem>
              <Menu.RadioItem closeOnClick className={menuItemStyle} value="archived">
                {t("archivedThreads")}<Menu.RadioItemIndicator><Check className="size-3.5" aria-hidden="true" /></Menu.RadioItemIndicator>
              </Menu.RadioItem>
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </MaterialPortal>
    </Menu.Root>
    <Tooltip
      content={t("newHint")}
      shortcut={workbenchShortcuts.newThread.join("+")}
      side="bottom"
      className="max-w-[var(--available-width)] [&_kbd]:shrink-0"
    >
      <Button size="iconSm" aria-label={t("newThread")} aria-keyshortcuts={menuAria("new")} onClick={event => openNew(event.shiftKey)}>
        <SquarePen aria-hidden="true" />
      </Button>
    </Tooltip>
  </div>;
}
