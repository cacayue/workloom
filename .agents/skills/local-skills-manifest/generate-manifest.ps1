param()

$ErrorActionPreference = "Stop"
$Root = $env:CLAUDE_PROJECT_DIR
if ([string]::IsNullOrWhiteSpace($Root)) { $Root = $env:CWD }
if ([string]::IsNullOrWhiteSpace($Root)) { $Root = (Get-Location).Path }

function Get-SkillNamesFromDir {
  param(
    [string]$BaseDir
  )

  if ([string]::IsNullOrWhiteSpace($BaseDir) -or !(Test-Path $BaseDir)) {
    return @()
  }

  # Installed dependencies are runtime artifacts, not repository-local skills.
  $skillFiles = Get-ChildItem -Path $BaseDir -Recurse -Force -Filter "SKILL.md" -File |
    Where-Object { $_.FullName -notmatch '(^|[\\/])node_modules([\\/]|$)' }
  $names = New-Object System.Collections.Generic.List[string]

  foreach ($skillFile in $skillFiles) {
    if ($skillFile.FullName -match '[\\/]gstack[\\/](test|\.[^\\/]+)[\\/]') { continue }
    $name = $null
    $previewLines = Get-Content $skillFile.FullName -TotalCount 20

    foreach ($line in $previewLines) {
      if ($line -match '^\s*name:\s*(.+?)\s*$') {
        $name = $Matches[1].Trim().Trim('"''')
        break
      }
    }

    if ([string]::IsNullOrWhiteSpace($name)) {
      foreach ($line in $previewLines) {
        if ($line -match '^#\s+(.+?)\s*$') {
          $name = $Matches[1].Trim()
          break
        }
      }
    }

    if ([string]::IsNullOrWhiteSpace($name)) {
      $name = Split-Path $skillFile.DirectoryName -Leaf
    }

    if (![string]::IsNullOrWhiteSpace($name)) {
      $names.Add($name)
    }
  }

  return $names
}

$AgentSkillsDir = Join-Path $Root ".agents\skills"
$AgentPolicies = Join-Path $Root ".agents\policies"
$AgentTxt = Join-Path $AgentPolicies "local-skill-allowlist.txt"
$AgentJson = Join-Path $AgentPolicies "local-skill-allowlist.json"

$skills = @(
  Get-SkillNamesFromDir -BaseDir $AgentSkillsDir
) |
  Where-Object { ![string]::IsNullOrWhiteSpace($_) } |
  Sort-Object -Unique

New-Item -ItemType Directory -Force $AgentPolicies | Out-Null

$skills | Set-Content -Encoding UTF8 $AgentTxt

$generatedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
$obj = [ordered]@{
  generated_at = $generatedAt
  root         = $Root
  skills       = @($skills)
}
($obj | ConvertTo-Json -Depth 4) | Set-Content -Encoding UTF8 $AgentJson

Write-Host "[local-skills-manifest] OK"
Write-Host "  skills: $($skills.Count)"
Write-Host "  agent txt: $AgentTxt"
Write-Host "  agent json:$AgentJson"
