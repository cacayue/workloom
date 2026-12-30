import { Link2 } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CollapsibleUserBubble } from "./assistant-turn-footer";
import { CopyText } from "./code-block";

type Props = ComponentProps<typeof CollapsibleUserBubble> & {
  sentAt?: string | undefined;
  copyText: string;
  messageUrl?: string | undefined;
  editAction?: ReactNode;
  badges?: ReactNode;
};

export function PromptActions({ sentAt, copyText, messageUrl, editAction, badges, ...bubble }: Props) {
  const { t, i18n } = useTranslation("workbench");
  const parsedTime = sentAt ? new Date(sentAt) : null;
  const time = parsedTime && !Number.isNaN(parsedTime.getTime()) ? parsedTime : null;
  return <div className="group/prompt" data-prompt-actions="">
    <CollapsibleUserBubble {...bubble} />
    {badges && <div className="mt-1.5">{badges}</div>}
    <div className="flex min-h-12 flex-wrap items-start justify-end gap-0.5 pt-1 text-secondary transition-opacity duration-150 motion-reduce:transition-none [@media(hover:hover)]:opacity-0 group-hover/prompt:opacity-100 group-focus-within/prompt:opacity-100 has-[[role=alert]]:opacity-100">
      {time && sentAt && <time dateTime={sentAt} title={time.toLocaleString(i18n.language)} className="mr-1 text-xs leading-7 tabular-nums">
        {time.toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit" })}
      </time>}
      {editAction}
      {copyText && <CopyText compact text={copyText} label={t("streamCopyMessage")} />}
      {messageUrl && <CopyText compact icon={<Link2 aria-hidden />} text={messageUrl} label={t("promptCopyLink")} />}
    </div>
  </div>;
}
