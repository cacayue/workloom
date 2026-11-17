[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Assert-True {
  param([Parameter(Mandatory)][bool]$Condition, [Parameter(Mandatory)][string]$Message)
  if (!$Condition) { throw $Message }
}

function Assert-Contains {
  param([Parameter(Mandatory)][string]$Actual, [Parameter(Mandatory)][string]$Expected)
  Assert-True ($Actual.Contains($Expected)) "Expected '$Expected' in '$Actual'"
}

function Invoke-Bridge {
  param([Parameter(Mandatory)][string[]]$Arguments)
  & $pwshPath -NoProfile -File $bridge @Arguments 2>&1
}

$bridge = Join-Path $PSScriptRoot "run-antigravity-review.ps1"
$pwshPath = (Get-Command pwsh -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$tempRoot = Join-Path ([IO.Path]::GetTempPath()) "agy-wrapper-$PID"
$binRoot = Join-Path $tempRoot "bin"
$targetRoot = Join-Path $tempRoot "target"
$oldPath = $env:PATH

try {
  New-Item -ItemType Directory -Force -Path $binRoot, $targetRoot | Out-Null
  & git init -q $targetRoot
  & git -C $targetRoot config user.email "agy-test@example.invalid"
  & git -C $targetRoot config user.name "Agy Test"
  Set-Content -LiteralPath (Join-Path $targetRoot "README.md") -Value "baseline" -Encoding utf8
  & git -C $targetRoot add README.md
  & git -C $targetRoot commit -qm baseline

  $stubResponse = '{"verdict":"layout is consistent","summary":"static review","findings":[{"severity":"P2","title":"spacing drift","evidence":"Page.vue:42","recommendation":"use tokens"}],"evidenceLimits":["static evidence only"]}'
  $stubScript = Join-Path $tempRoot "stub-agy.ps1"
  Set-Content -LiteralPath $stubScript -Encoding utf8 -Value @"
`$args2 = `$args
if (`$args2 -contains '--version') { Write-Output 'agy 1.1.22'; exit 0 }
if (`$args2 -contains '--help') { Write-Output '--output-format --json-schema --sandbox --input-format'; exit 0 }
if (`$args2[0] -eq 'models') { Write-Output "gemini-3.8-flash-high`tGemini"; exit 0 }
[Console]::In.ReadToEnd() | Out-Null
Write-Output '$stubResponse'
exit ([int]`$env:STUB_AGY_EXIT)
"@

  if ($IsWindows) {
    $stubAgy = Join-Path $binRoot "agy.cmd"
    Set-Content -LiteralPath $stubAgy -Encoding ascii -Value @(
      "@echo off",
      'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\stub-agy.ps1" %*'
    )
    # copy stub next to cmd for relative resolution
    Copy-Item -LiteralPath $stubScript -Destination (Join-Path $binRoot "stub-agy.ps1") -Force
  } else {
    $stubAgy = Join-Path $binRoot "agy"
    Set-Content -LiteralPath $stubAgy -Encoding utf8 -Value @(
      "#!/usr/bin/env bash",
      "exec pwsh -NoProfile -File `"$stubScript`" `"`$@`""
    )
    & chmod +x $stubAgy
  }

  $env:PATH = "$binRoot$([IO.Path]::PathSeparator)$oldPath"

  $help = Invoke-Bridge -Arguments @("-Help")
  Assert-Contains ($help -join ([Environment]::NewLine)) "-EvidenceFile"
  Assert-Contains ($help -join ([Environment]::NewLine)) "gemini-3.8-flash-high"
  Assert-True ($LASTEXITCODE -eq 0) "Help should exit 0."

  $promptFile = Join-Path $tempRoot "review-prompt.md"
  Set-Content -LiteralPath $promptFile -Value "review prompt" -Encoding utf8
  $evidenceFile = Join-Path $tempRoot "evidence.md"
  Set-Content -LiteralPath $evidenceFile -Value "evidence bundle" -Encoding utf8

  $env:STUB_AGY_EXIT = "0"
  $output = Invoke-Bridge -Arguments @(
    "-PromptFile", $promptFile,
    "-EvidenceFile", $evidenceFile,
    "-Mode", "combined",
    "-RunId", "wrapper-test",
    "-Cwd", $targetRoot
  )
  Assert-True ($LASTEXITCODE -eq 0) "Valid stub review should exit 0."
  $result = ($output | Select-Object -Last 1 | ConvertFrom-Json)
  Assert-True ($result.status -eq "COMPLETED") "Result status should be COMPLETED."
  Assert-True ($result.adapter -eq "antigravity") "Adapter should be antigravity."
  Assert-True (@($result.changedFiles).Count -eq 0) "changedFiles must be empty."
  Assert-True (@($result.evidenceRefs).Count -ge 1) "evidenceRefs must be present."
  Assert-True (@($result.limitations).Count -ge 1) "limitations must be present."
  Assert-True ($result.nextAction -eq "VERIFY") "COMPLETED must route to VERIFY."

  $runRoot = Join-Path $targetRoot ".gos\runs\antigravity-frontend-review\wrapper-test"
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "attempts\001\raw-result.json") -PathType Leaf) "raw-result artifact should exist."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "attempts\001\capability.json") -PathType Leaf) "capability artifact should exist."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "attempts\001\prompt.md") -PathType Leaf) "prompt artifact should exist."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "attempts\001\evidence.md") -PathType Leaf) "evidence artifact should exist."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "attempts\001\events.jsonl") -PathType Leaf) "events artifact should exist."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "result.json") -PathType Leaf) "run-level result should exist."

  $env:STUB_AGY_EXIT = "3"
  $nonzero = Invoke-Bridge -Arguments @(
    "-PromptFile", $promptFile, "-EvidenceFile", $evidenceFile, "-RunId", "wrapper-fail", "-Cwd", $targetRoot
  )
  Assert-True ($LASTEXITCODE -eq 2) "Nonzero agy exit should exit 2."
  $failResult = ($nonzero | Select-Object -Last 1 | ConvertFrom-Json)
  Assert-True ($failResult.status -eq "FAILED_CLOSED") "Nonzero exit must be FAILED_CLOSED."
  Assert-True ($failResult.failureCode -eq "PROCESS_EXITED") "Nonzero exit must map PROCESS_EXITED."

  $missingEvidence = Invoke-Bridge -Arguments @(
    "-PromptFile", $promptFile, "-EvidenceFile", (Join-Path $tempRoot "missing.md"), "-RunId", "wrapper-missing", "-Cwd", $targetRoot
  )
  Assert-True ($LASTEXITCODE -eq 2) "Missing evidence file should fail closed."
  Assert-Contains ($missingEvidence -join ([Environment]::NewLine)) "does not exist"

  Write-Output "PASS: antigravity review wrapper contract"
} finally {
  $env:PATH = $oldPath
  if ($null -ne (Get-Item Env:STUB_AGY_EXIT -ErrorAction SilentlyContinue)) { Remove-Item Env:STUB_AGY_EXIT -ErrorAction SilentlyContinue }
  if (Test-Path -LiteralPath $tempRoot) { Remove-Item -LiteralPath $tempRoot -Recurse -Force }
}
