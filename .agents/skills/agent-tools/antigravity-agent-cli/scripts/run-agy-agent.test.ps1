[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Assert-True {
  param([Parameter(Mandatory)][bool]$Condition, [Parameter(Mandatory)][string]$Message)
  if (!$Condition) { throw $Message }
}

function Assert-Equal {
  param([Parameter(Mandatory)][string]$Actual, [Parameter(Mandatory)][string]$Expected)
  Assert-True ($Actual -eq $Expected) "Expected '$Expected'; received '$Actual'."
}

function Invoke-Bridge {
  param([Parameter(Mandatory)][string[]]$Arguments)
  & $pwshPath -NoProfile -File $bridge @Arguments 2>&1
}

function Invoke-BridgeWithNativeArgs {
  $child = @'
& $env:AGY_BRIDGE -Cwd $env:AGY_TARGET_ROOT -Prompt "implement focused fix" -Model "gemini-3.8-flash-high" -Effort high -Mode accept-edits -Sandbox -AgyCommand $env:AGY_STUB -AgyArgs @("--add-dir", "../shared")
'@
  & $pwshPath -NoProfile -Command $child 2>&1
}

$bridge = Join-Path $PSScriptRoot "run-agy-agent.ps1"
$pwshPath = (Get-Command pwsh -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$tempRoot = Join-Path ([IO.Path]::GetTempPath()) "agy-agent-cli-$PID"
$targetRoot = Join-Path $tempRoot "target"
$stub = Join-Path $tempRoot "agy"
$argsPath = Join-Path $tempRoot "agy-args.txt"
$cwdPath = Join-Path $tempRoot "agy-cwd.txt"
$oldArgsPath = $env:AGY_ARGS_PATH
$oldCwdPath = $env:AGY_CWD_PATH
$oldExit = $env:AGY_STUB_EXIT
$oldBridge = $env:AGY_BRIDGE
$oldTargetRoot = $env:AGY_TARGET_ROOT
$oldStub = $env:AGY_STUB

try {
  New-Item -ItemType Directory -Force -Path $targetRoot | Out-Null
  & git init -q $targetRoot
  Set-Content -LiteralPath $stub -Encoding utf8 -Value @(
    "#!/usr/bin/env bash",
    'printf "%s\\n" "$@" > "$AGY_ARGS_PATH"',
    'printf "%s\\n" "$PWD" > "$AGY_CWD_PATH"',
    'echo AGY_STUB_OUTPUT',
    'exit "${AGY_STUB_EXIT:-0}"'
  )
  & chmod +x $stub
  $env:AGY_ARGS_PATH = $argsPath
  $env:AGY_CWD_PATH = $cwdPath
  $env:AGY_STUB_EXIT = "0"
  $env:AGY_BRIDGE = $bridge
  $env:AGY_TARGET_ROOT = $targetRoot
  $env:AGY_STUB = $stub

  $help = Invoke-Bridge -Arguments @("-Help")
  Assert-True ($LASTEXITCODE -eq 0) "Help should exit 0."
  Assert-True (($help -join [Environment]::NewLine).Contains("-RequireApproval")) "Help should document native approval mode."

  $output = Invoke-Bridge -Arguments @(
    "-Cwd", $targetRoot,
    "-Prompt", "implement focused fix",
    "-Model", "gemini-3.8-flash-high",
    "-Effort", "high",
    "-Mode", "accept-edits",
    "-Sandbox",
    "-AgyCommand", $stub
  )
  Assert-True ($LASTEXITCODE -eq 0) "Default invocation should pass through the stub exit code. Output: $($output -join [Environment]::NewLine)"
  Assert-True (($output -join [Environment]::NewLine).Contains("AGY_EXIT_CODE: 0")) "Exit code should be reported."
  $actualArgs = @(Get-Content -LiteralPath $argsPath)
  $expectedArgs = @(
    "--dangerously-skip-permissions", "--model", "gemini-3.8-flash-high",
    "--effort", "high", "--mode", "accept-edits", "--sandbox", "--prompt", "implement focused fix"
  )
  Assert-Equal ($actualArgs -join "`n") ($expectedArgs -join "`n")
  Assert-Equal (Get-Content -LiteralPath $cwdPath -Raw).Trim() $targetRoot

  $passthrough = Invoke-BridgeWithNativeArgs
  Assert-True ($LASTEXITCODE -eq 0) "Native agy options should pass through the wrapper. Output: $($passthrough -join [Environment]::NewLine)"
  $passthroughArgs = @(Get-Content -LiteralPath $argsPath)
  $passthroughExpected = @(
    "--dangerously-skip-permissions", "--model", "gemini-3.8-flash-high",
    "--effort", "high", "--mode", "accept-edits", "--sandbox",
    "--add-dir", "../shared", "--prompt", "implement focused fix"
  )
  Assert-Equal ($passthroughArgs -join "`n") ($passthroughExpected -join "`n")

  $approval = Invoke-Bridge -Arguments @(
    "-Cwd", $targetRoot, "-Prompt", "inspect", "-RequireApproval", "-AgyCommand", $stub
  )
  Assert-True ($LASTEXITCODE -eq 0) "Native approval invocation should pass through the stub exit code."
  $approvalArgs = @(Get-Content -LiteralPath $argsPath)
  Assert-Equal ($approvalArgs -join "`n") (@("--prompt", "inspect") -join "`n")

  $continued = Invoke-Bridge -Arguments @(
    "-Cwd", $targetRoot, "-Prompt", "continue", "-Interactive", "-ContinueRun", "-AgyCommand", $stub
  )
  Assert-True ($LASTEXITCODE -eq 0) "Interactive continuation should pass through the stub exit code."
  $continuedArgs = @(Get-Content -LiteralPath $argsPath)
  Assert-Equal ($continuedArgs -join "`n") (@(
    "--dangerously-skip-permissions", "--continue", "--prompt-interactive", "continue"
  ) -join "`n")

  $invalid = Invoke-Bridge -Arguments @(
    "-Cwd", $targetRoot, "-Prompt", "conflict", "-ContinueRun", "-Conversation", "c-1", "-AgyCommand", $stub
  )
  Assert-True ($LASTEXITCODE -eq 2) "Conflicting continuation selectors should fail."
  Assert-True (($invalid -join [Environment]::NewLine).Contains("either -ContinueRun or -Conversation")) "Conflict should explain the required choice."

  Write-Output "PASS: antigravity agent CLI wrapper"
} finally {
  if ($null -eq $oldArgsPath) { Remove-Item Env:AGY_ARGS_PATH -ErrorAction SilentlyContinue } else { $env:AGY_ARGS_PATH = $oldArgsPath }
  if ($null -eq $oldCwdPath) { Remove-Item Env:AGY_CWD_PATH -ErrorAction SilentlyContinue } else { $env:AGY_CWD_PATH = $oldCwdPath }
  if ($null -eq $oldExit) { Remove-Item Env:AGY_STUB_EXIT -ErrorAction SilentlyContinue } else { $env:AGY_STUB_EXIT = $oldExit }
  if ($null -eq $oldBridge) { Remove-Item Env:AGY_BRIDGE -ErrorAction SilentlyContinue } else { $env:AGY_BRIDGE = $oldBridge }
  if ($null -eq $oldTargetRoot) { Remove-Item Env:AGY_TARGET_ROOT -ErrorAction SilentlyContinue } else { $env:AGY_TARGET_ROOT = $oldTargetRoot }
  if ($null -eq $oldStub) { Remove-Item Env:AGY_STUB -ErrorAction SilentlyContinue } else { $env:AGY_STUB = $oldStub }
  if (Test-Path -LiteralPath $tempRoot) { Remove-Item -LiteralPath $tempRoot -Recurse -Force }
}
