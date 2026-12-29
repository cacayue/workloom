import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";

export function CrewMemberRow({ name, description, checked, disabled, onChange }: {
  name: string; description: string | null | undefined; checked: boolean; disabled: boolean; onChange: () => void;
}) {
  const { t } = useTranslation("workbench");
  const text = description?.trim() ?? "";
  const first = text.match(/^.{1,64}?[。！？]|^.{1,64}?[.!?](?=\s)|^.{1,64}(?=\n)/u)?.[0];
  const summary = first ?? (Array.from(text).length > 64 ? Array.from(text).slice(0, 64).join("") + "…" : text);
  return <div className={`group relative mb-1 rounded-lg border text-sm ${checked ? "border-strong bg-subtle" : "border-transparent hover:bg-canvas"}`}>
    <label className={`flex min-w-0 items-start gap-3 p-3 pr-12 ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}>
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" checked={checked} disabled={disabled} onChange={onChange} />
      <span className="min-w-0 wrap-anywhere font-medium">{name}
        {text && <span className="mt-1 block text-[13px] leading-5 font-normal text-secondary group-has-[details[open]]:hidden">{summary}</span>}
      </span>
    </label>
    {summary !== text && <details className="text-[13px] text-secondary">
      <summary aria-label={t("crewResponsibilities", { name })}
        className="absolute top-2 right-2 flex cursor-pointer list-none p-2">
        <ChevronDown className="size-4 group-has-[details[open]]:rotate-180" />
      </summary>
      <p className="-mt-2 pr-4 pb-3 pl-10 leading-5 whitespace-pre-wrap wrap-anywhere">{text}</p>
    </details>}
  </div>;
}
