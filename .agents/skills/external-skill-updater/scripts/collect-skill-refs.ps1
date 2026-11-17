param(
  [string]$SkillsRoot = ".agents/skills"
)

$ErrorActionPreference = "Stop"

function Get-SkillDirs([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) {
    return @()
  }

  Get-ChildItem -LiteralPath $Path -Directory |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName "SKILL.md") } |
    Select-Object -ExpandProperty Name |
    Sort-Object
}

function Get-SkillNames([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) {
    return @()
  }

  Get-ChildItem -LiteralPath $Path -File -Filter "SKILL.md" -Recurse |
    Where-Object { $_.FullName -notmatch '(^|[\\/])node_modules([\\/]|$)|[\\/]gstack[\\/](test|\.[^\\/]+)[\\/]' } |
    ForEach-Object {
      $content = Get-Content -LiteralPath $_.FullName -Raw
      if ($content -match '(?m)^name:\s*(?<name>[^\r\n]+)') {
        $matches['name'].Trim().Trim('"', "'")
      }
    } |
    Where-Object { $_ } |
    Sort-Object -Unique
}

function Get-SkillRefs([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) {
    return @()
  }

  $root = (Resolve-Path -LiteralPath $Path).Path.TrimEnd('\', '/')
  Get-ChildItem -LiteralPath $Path -File -Filter "SKILL.md" -Recurse |
    Where-Object { $_.FullName -notmatch '(^|[\\/])node_modules([\\/]|$)|[\\/]gstack[\\/](test|\.[^\\/]+)[\\/]' } |
    ForEach-Object {
      $_.DirectoryName.Substring($root.Length).TrimStart('\', '/').Replace('\', '/')
    } |
    Sort-Object
}

$topLevel = @(Get-SkillDirs $SkillsRoot)
$all = @(Get-SkillRefs $SkillsRoot)
$architecture = @(Get-SkillNames (Join-Path $SkillsRoot "architecture"))
$gstack = @(Get-SkillNames (Join-Path $SkillsRoot "gstack"))
$qiushi = @(Get-SkillNames (Join-Path $SkillsRoot "qiushi-skill"))

[pscustomobject]@{
  topLevel = $topLevel
  all = $all
  architecture = $architecture
  gstack = $gstack
  qiushi = $qiushi
} | ConvertTo-Json -Depth 5
