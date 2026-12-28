import type { AgentPreset, Crew } from "@workloom/contracts";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

export function TargetPicker({
  roles,
  teams,
  onPick,
}: {
  onPick: (target: AgentPreset | Crew) => void;
  roles: readonly AgentPreset[];
  teams: readonly Crew[];
}) {
  const [open, show] = useState(false);
  const [presets, saveRoles] = useState(roles);
  const [crews, saveTeams] = useState(teams);
  const [team, editTeam] = useState<Crew>();
  const [role, editRole] = useState<AgentPreset>();
  const [suggestion, suggest] = useState("");
  const [selected, select] = useState("角色与团队");
  function pick(target: AgentPreset | Crew) {
    onPick(target);
    const name = target.name;
    select(name);
    show(false);
    editTeam(undefined);
    editRole(undefined);
    suggest("");
  }
  const valid = (crew: Crew) =>
    crew.presetIds.length > 0 && crew.presetIds.every((id) => presets.some((p) => p.id === id));
  return (
    <>
      <Button variant="outline" onClick={() => show(true)}>
        {selected}
      </Button>
      <Dialog open={open} title={role?.name ?? team?.name ?? "角色与团队"} onOpenChange={show} size="md">
        {role ? (
          <>
            <label className="block text-sm">
              角色职责
              <textarea
                className="mt-2 block min-h-28 w-full rounded-md border border-hairline bg-canvas p-3"
                value={role.prompt ?? ""}
                onChange={(event) => editRole({ ...role, prompt: event.target.value })}
              />
            </label>
            {!(role.prompt ?? "").trim() && <p role="alert">请填写职责，原角色仍然有效。</p>}
            {suggestion ? (
              <div className="space-y-2 text-sm">
                <p>{suggestion}</p>
                <Button
                  variant="outline"
                  onClick={() => {
                    editRole({ ...role, prompt: suggestion });
                    suggest("");
                  }}
                >
                  应用建议
                </Button>
              </div>
            ) : (
              <Button onClick={() => suggest((role.prompt ?? "").trim() + " 逐项列出复现步骤、影响和修复依据。")}>
                生成建议
              </Button>
            )}
            <div className="flex justify-end gap-2">
              <Button
                onClick={() => {
                  editRole(undefined);
                  suggest("");
                }}
              >
                取消
              </Button>
              <Button
                variant="ink"
                disabled={!(role.prompt ?? "").trim()}
                onClick={() => {
                  saveRoles(presets.map((p) => (p.id === role.id ? role : p)));
                  editRole(undefined);
                  suggest("");
                  if (!team) pick(role);
                }}
              >
                {team ? "保存并返回团队" : "保存并选用"}
              </Button>
            </div>
          </>
        ) : team ? (
          <>
            <p className="text-sm text-secondary">按以下顺序派发，角色职责由引用的角色维护。</p>
            {team.presetIds.map((id, index) => {
              const item = presets.find((p) => p.id === id);
              return (
                <div key={id} className="flex flex-wrap items-center gap-1 text-sm">
                  <span className="mr-auto">
                    {index + 1} · {item?.name ?? "角色已移除"}
                  </span>
                  <Button disabled={!item} onClick={() => editRole(item)}>
                    编辑职责
                  </Button>
                  <Button
                    disabled={!index}
                    onClick={() => {
                      const ids = team.presetIds.slice();
                      ids.splice(index, 1);
                      ids.splice(index - 1, 0, id);
                      editTeam({ ...team, presetIds: ids });
                    }}
                  >
                    上移
                  </Button>
                  <Button
                    onClick={() => editTeam({ ...team, presetIds: team.presetIds.filter((key) => key !== id) })}
                  >
                    移除
                  </Button>
                </div>
              );
            })}
            {presets
              .filter((p) => !team.presetIds.includes(p.id))
              .map((p) => (
                <Button key={p.id} onClick={() => editTeam({ ...team, presetIds: [...team.presetIds, p.id] })}>
                  添加 {p.name}
                </Button>
              ))}
            {!valid(team) && <p role="alert">请移除失效引用并保留至少一个角色。</p>}
            <div className="flex justify-end gap-2">
              <Button onClick={() => editTeam(undefined)}>取消</Button>
              <Button
                variant="ink"
                disabled={!valid(team)}
                onClick={() => {
                  saveTeams(crews.map((c) => (c.id === team.id ? team : c)));
                  pick(team);
                }}
              >
                保存并选用
              </Button>
            </div>
          </>
        ) : (
          <>
            {(
              [
                ["角色", presets],
                ["团队", crews],
              ] as const
            ).map(([label, items]) => (
              <section key={label} className="space-y-1">
                <h3 className="text-xs text-secondary">{label}</h3>
                {items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2">
                    <Button disabled={"presetIds" in item && !valid(item)} onClick={() => pick(item)}>
                      {item.name}
                    </Button>
                    <Button onClick={() => ("presetIds" in item ? editTeam(item) : editRole(item))}>
                      编辑 {item.name}
                    </Button>
                  </div>
                ))}
              </section>
            ))}
          </>
        )}
      </Dialog>
    </>
  );
}
