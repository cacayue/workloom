param(
  [string]$SkillsRoot = ".agents/skills",
  [string]$Filter = "gstack-*"
)

$ErrorActionPreference = "Stop"

$root = Resolve-Path -LiteralPath $SkillsRoot
$targets = @(Get-ChildItem -LiteralPath $root.Path -Directory -Filter $Filter)

foreach ($target in $targets) {
  $resolved = Resolve-Path -LiteralPath $target.FullName
  if (-not $resolved.Path.StartsWith($root.Path, [StringComparison]::OrdinalIgnoreCase)) {
    throw "bad delete target: $($resolved.Path)"
  }
}

foreach ($target in $targets) {
  Remove-Item -LiteralPath $target.FullName -Recurse -Force
}

[pscustomobject]@{
  removed = @($targets | Select-Object -ExpandProperty Name)
  count = $targets.Count
} | ConvertTo-Json -Depth 3
