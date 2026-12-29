import { Square } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import type { ComposerRunControl } from "./composer-action";
import { ComposerPrimaryAction, type ComposerPrimaryActionProps } from "./composer-primary-action";

export function ComposerActionButton(props: ComposerPrimaryActionProps) {
  const stop = props.mode === "stop" || (props.mode === "stop_cooldown" && props.stopping);
  return <ComposerPrimaryAction {...props}
    className={stop ? "bg-danger text-white hover:bg-danger hover:brightness-110" : props.className}
  />;
}

export function RunningDraftStop({ control }: { control: ComposerRunControl }) {
  const { t } = useTranslation("workbench");
  return (
    <Tooltip content={t(control.cancelHeld ? "cancelHeldHint" : "stopCurrentHint")} side="top">
      <Button type="button" variant="ghost" size="iconSm" className="rounded-full text-danger hover:bg-danger-soft"
        key={control.target} data-run-control="" aria-label={t(control.cancelHeld ? "cancelHeld" : "stopCurrent")}
        onMouseDown={event => event.preventDefault()} onClick={control.invoke}>
        <Square className="size-3 fill-current" aria-hidden />
      </Button>
    </Tooltip>
  );
}
