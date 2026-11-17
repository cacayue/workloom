[CmdletBinding()]
param(
  [string]$PromptFile,
  [string]$EvidenceFile,
  [ValidateSet("page-static", "page-visual", "architecture", "combined")]
  [string]$Mode = "combined",
  [string]$Model,
  [ValidateRange(1, 86400)]
  [int]$TimeoutSec = 900,
  [string]$RunId,
  [string]$Cwd = (Get-Location).Path,
  [switch]$Help
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Write-Usage {
  @"
Usage: pwsh .agents/skills/agent-tools/antigravity-frontend-review/scripts/run-antigravity-review.ps1

  -PromptFile <path>   Review prompt file (see references/review-prompt-template.md)
  -EvidenceFile <path> Sanitized evidence bundle produced by the primary agent
  -Mode <mode>         page-static|page-visual|architecture|combined (default: combined)
  -Model <model>       Reviewer model (default: gemini-3.8-flash-high)
  -TimeoutSec <n>      agy timeout in seconds (default: 900)
  -RunId <id>          Stable run artifact id
  -Cwd <path>          Repository root used for the status guard (default: current)
  -Help                Show this help
"@ | Write-Output
}

function Write-JsonAtomic {
  param(
    [Parameter(Mandatory)][string]$Path,
    [Parameter(Mandatory)][object]$Value
  )

  $temporaryPath = "$Path.$PID.tmp"
  ($Value | ConvertTo-Json -Depth 30 | Out-String) | Set-Content -LiteralPath $temporaryPath -Encoding utf8
  Move-Item -LiteralPath $temporaryPath -Destination $Path -Force
}

try {
  if ($Help) {
    Write-Usage
    exit 0
  }
  if ([string]::IsNullOrWhiteSpace($PromptFile)) { throw "-PromptFile is required." }
  if ([string]::IsNullOrWhiteSpace($EvidenceFile)) { throw "-EvidenceFile is required." }
  if ([string]::IsNullOrWhiteSpace($RunId)) { throw "-RunId is required." }
  if (!(Test-Path -LiteralPath $PromptFile -PathType Leaf)) { throw "Prompt file does not exist: $PromptFile" }
  if (!(Test-Path -LiteralPath $EvidenceFile -PathType Leaf)) { throw "Evidence file does not exist: $EvidenceFile" }
  if (!(Test-Path -LiteralPath $Cwd -PathType Container)) { throw "Cwd does not exist: $Cwd" }
  $targetRoot = (Resolve-Path -LiteralPath $Cwd).Path

  $runnerPath = Join-Path $PSScriptRoot "..\runtime\review-runner.mjs"
  $config = [ordered]@{
    mode = $Mode
    promptFile = (Resolve-Path -LiteralPath $PromptFile).Path
    evidenceFile = (Resolve-Path -LiteralPath $EvidenceFile).Path
    runId = $RunId
    attempt = 1
    model = if ([string]::IsNullOrWhiteSpace($Model)) { $null } else { $Model }
    timeoutSec = $TimeoutSec
    cwd = $targetRoot
    repoRoot = $targetRoot
  }
  $configPath = Join-Path $targetRoot ".gos\runs\antigravity-frontend-review\$RunId\attempt-config.json"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $configPath) | Out-Null
  Write-JsonAtomic -Path $configPath -Value $config

  $node = Get-Command node -ErrorAction Stop | Select-Object -First 1
  $output = & $node.Source $runnerPath $configPath 2>&1
  $exitCode = $LASTEXITCODE
  $lastLine = ($output | Select-Object -Last 1)
  try { $envelope = $lastLine | ConvertFrom-Json } catch { $envelope = $null }
  if ($null -eq $envelope -or $null -eq $envelope.status) {
    [Console]::Error.WriteLine("Antigravity review runner produced no ResultEnvelope. See $configPath")
    exit 2
  }
  [Console]::Out.WriteLine(($envelope | ConvertTo-Json -Depth 30 -Compress))
  exit ($envelope.status -eq "FAILED_CLOSED" ? 2 : 0)
} catch {
  [Console]::Error.WriteLine(([ordered]@{
    type = "error"
    source = "antigravity-review-bridge"
    message = $_.Exception.Message
  } | ConvertTo-Json -Compress))
  exit 2
}
