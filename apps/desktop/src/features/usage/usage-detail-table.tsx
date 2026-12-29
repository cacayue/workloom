import { useTranslation } from "react-i18next";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { type DetailTableProps, useUsageRows } from "./usage-values";

export function UsageDetailTable(props: DetailTableProps) {
  const { t } = useTranslation("workbench");
  const rows = useUsageRows(props);
  const { metric, detail } = props;
  const other = metric === "costUsd" ? "totalTokens" : "costUsd";
  const labels = { costUsd: t("usageCost"), totalTokens: "token" };

  return <div className="@container">
    <table className="w-full text-right tabular-nums">
      <thead className="text-secondary">
        <tr className="[&>th]:pb-1 [&>th]:font-medium">
          <th scope="col" className="w-4 text-left">#</th>
          <th scope="col" className="text-left">{t(detail === "model" ? "usageModel" : "usageDay")}</th>
          <th scope="col" className="hidden w-1/5 min-w-28 @md:table-cell">{labels[other]}</th>
          <th scope="col" className="w-[30%] text-primary @md:w-1/5 @md:min-w-28">{labels[metric]}</th>
          <th scope="col" className="w-11 @md:w-20">{t("usageShare")}</th>
        </tr>
      </thead>
      <tbody>{rows.map((row, index) => <tr key={row.key} className="align-top [&>*]:py-1.5">
        <td className="pr-1 text-left font-mono whitespace-nowrap text-secondary">{index + 1}</td>
        <th scope="row" className="pr-1 text-left font-medium">
          <span className={detail === "day" ? "font-mono whitespace-nowrap" : "line-clamp-2 text-balance"} title={row.label}>{row.label}</span>
          {row.driver && <span className="-ml-4 flex items-start gap-1 font-mono text-meta text-secondary">
            <ProviderGlyph driver={row.driver} className="mt-0.5 size-3 shrink-0" />
            <span className="line-clamp-2" title={row.provider}>{row.provider}</span>
          </span>}
        </th>
        <td className="hidden font-mono break-keep text-secondary [overflow-wrap:normal] @md:table-cell">{row[other]}</td>
        <td className={row.costKind === "itemized" ? "w-2/5 font-mono break-keep [overflow-wrap:normal] @md:w-1/5 @md:pl-2" : "font-mono whitespace-nowrap"}>
          <div className="font-semibold">{row[metric]}</div>
          <div className="text-secondary @md:hidden">
            {other === "totalTokens" ? <span className="whitespace-nowrap">{row.totalTokens}<span className="font-sans"> token</span></span>
              : <>{row.costKind === "unknown" && <span className="font-sans">{t("usageCost")} </span>}{row.costUsd}</>}
          </div>
        </td>
        <td className="pl-1.5 font-mono whitespace-nowrap text-secondary">
          {row.percentage}
          {row.percentage !== "—" && <span className="mt-1.5 block h-1 rounded-full bg-subtle">
            <span className="block h-full rounded-full bg-sage" style={{ width: row.percentage }} />
          </span>}
        </td>
      </tr>)}</tbody>
    </table>
  </div>;
}
