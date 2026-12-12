param(
  [string]$SkillsRoot = ".agents/skills"
)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path -LiteralPath $SkillsRoot).Path.TrimEnd('\', '/')
$themes = @(Get-ChildItem -LiteralPath $root -Directory | Select-Object -ExpandProperty Name | Sort-Object)
$all = @(Get-ChildItem -LiteralPath $root -File -Filter "SKILL.md" -Recurse |
  ForEach-Object { $_.DirectoryName.Substring($root.Length).TrimStart('\', '/').Replace('\', '/') } |
  Sort-Object)

[pscustomobject]@{
  themes = $themes
  all = $all
} | ConvertTo-Json -Depth 5
