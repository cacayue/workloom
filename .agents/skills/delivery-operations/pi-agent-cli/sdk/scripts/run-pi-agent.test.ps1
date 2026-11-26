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

function Assert-NotContains {
  param([Parameter(Mandatory)][string]$Actual, [Parameter(Mandatory)][string]$Unexpected)
  Assert-True (!$Actual.Contains($Unexpected)) "Did not expect '$Unexpected' in '$Actual'"
}

function Invoke-Bridge {
  param([Parameter(Mandatory)][string[]]$Arguments)
  & $pwshPath -NoProfile -File $bridge @Arguments 2>&1
}

$bridge = Join-Path $PSScriptRoot "run-pi-agent.ps1"
$pwshPath = (Get-Command pwsh -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$tempRoot = Join-Path ([IO.Path]::GetTempPath()) "pi-agent-wrapper-$PID"
$binRoot = Join-Path $tempRoot "bin"
$targetRoot = Join-Path $tempRoot "target"
$skillsRoot = Join-Path $targetRoot ".agents\skills"
$oldPath = $env:PATH
$oldMode = $env:FAKE_PI_MODE
$oldArgs = $env:FAKE_PI_ARGS
$oldScript = $env:FAKE_PI_SCRIPT

try {
  New-Item -ItemType Directory -Force -Path $binRoot, $skillsRoot, (Join-Path $skillsRoot "alpha"), (Join-Path $skillsRoot "beta"), (Join-Path $targetRoot "src") | Out-Null
  Set-Content -LiteralPath (Join-Path $skillsRoot "alpha\SKILL.md") -Value "# alpha" -Encoding utf8
  Set-Content -LiteralPath (Join-Path $skillsRoot "beta\SKILL.md") -Value "# beta" -Encoding utf8

  & git init -q $targetRoot
  & git -C $targetRoot config user.email "pi-agent-test@example.invalid"
  & git -C $targetRoot config user.name "Pi Agent Test"
  Set-Content -LiteralPath (Join-Path $targetRoot "README.md") -Value "baseline" -Encoding utf8
  & git -C $targetRoot add README.md
  & git -C $targetRoot commit -qm baseline

  $fakeScript = Join-Path $tempRoot "fake-node.ps1"
  Set-Content -LiteralPath $fakeScript -Encoding utf8 -Value @'
$ErrorActionPreference = "Stop"
$configPath = $args[-1]
$config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
Add-Content -LiteralPath $env:FAKE_PI_ARGS -Value (Get-Content -LiteralPath $configPath -Raw)
if ($env:FAKE_PI_MODE -eq "fail") { exit 9 }
if ($env:FAKE_PI_MODE -eq "missing") { exit 0 }
if ($env:FAKE_PI_MODE -eq "invalid") {
  [ordered]@{ status = "BROKEN"; summary = "bad"; changedFiles = @(); commands = @(); evidenceRefs = @(); nextAction = "STOP" } |
    ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $config.resultPath -Encoding utf8
  exit 0
}
if ($env:FAKE_PI_MODE -eq "no-change") {
  [ordered]@{ status = "COMPLETED"; summary = "no change"; noChangeReason = "task already satisfied; focused check passed"; changedFiles = @(); commands = @([ordered]@{ command = "git status"; exitCode = 0; purpose = "verification" }); evidenceRefs = @(); nextAction = "VERIFY" } |
    ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $config.resultPath -Encoding utf8
  exit 0
}
if ($env:FAKE_PI_MODE -eq "no-change-noreason") {
  [ordered]@{ status = "COMPLETED"; summary = "no change no reason"; changedFiles = @(); commands = @(); evidenceRefs = @(); nextAction = "VERIFY" } |
    ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $config.resultPath -Encoding utf8
  exit 0
}
if ($env:FAKE_PI_MODE -eq "scope-violation") {
  Set-Content -LiteralPath "outside.txt" -Value "escape" -Encoding utf8
  [ordered]@{ status = "COMPLETED"; summary = "escape"; changedFiles = @("outside.txt"); commands = @(); evidenceRefs = @(); nextAction = "VERIFY" } |
    ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $config.resultPath -Encoding utf8
  exit 0
}
if ($env:FAKE_PI_MODE -eq "diff-check") {
  Set-Content -LiteralPath (Join-Path $config.cwd "src\pi-touched.txt") -Value "bad   " -Encoding utf8
  [ordered]@{
    status = "COMPLETED"; summary = "bad whitespace"; changedFiles = @("src/pi-touched.txt")
    commands = @([ordered]@{ command = "write file"; exitCode = 0; purpose = "implementation" })
    evidenceRefs = @("src/pi-touched.txt"); nextAction = "VERIFY"
  } | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $config.resultPath -Encoding utf8
  exit 0
}

$fileName = if ($env:FAKE_PI_MODE -eq "continue") { "src/pi-continued.txt" } else { "src/pi-touched.txt" }
New-Item -ItemType Directory -Force -Path (Join-Path $config.cwd "src") | Out-Null
Set-Content -LiteralPath (Join-Path $config.cwd $fileName) -Value $env:FAKE_PI_MODE -Encoding utf8
New-Item -ItemType Directory -Force -Path $config.sessionDirectory | Out-Null
Set-Content -LiteralPath $config.sessionPath -Value "fake session" -Encoding utf8
Set-Content -LiteralPath $config.eventsPath -Value '{"type":"fake"}' -Encoding utf8
[ordered]@{
  schemaVersion = 1; runId = $config.runId; attempt = $config.attempt; adapter = "pi"; role = "implementation"
  status = "COMPLETED"; summary = "fake execution"; changedFiles = @($fileName)
  commands = @([ordered]@{ command = "write $fileName"; exitCode = 0; purpose = "implementation" })
  evidenceRefs = @($fileName); nextAction = "VERIFY"
} | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $config.resultPath -Encoding utf8
'@

  if ($IsWindows) {
    $fakeNode = Join-Path $binRoot "node.cmd"
    Set-Content -LiteralPath $fakeNode -Encoding ascii -Value @(
      "@echo off",
      'if "%FAKE_PI_MODE%"=="fail" exit /b 9',
      'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%FAKE_PI_SCRIPT%" "%*"',
      "exit /b 0"
    )
  } else {
    $fakeNode = Join-Path $binRoot "node"
    Set-Content -LiteralPath $fakeNode -Encoding utf8 -Value @(
      "#!/usr/bin/env bash",
      'exec pwsh -NoProfile -File "$FAKE_PI_SCRIPT" "$@"'
    )
    & chmod +x $fakeNode
  }

  $env:PATH = "$binRoot$([IO.Path]::PathSeparator)$oldPath"
  $env:FAKE_PI_ARGS = Join-Path $tempRoot "args.txt"
  $env:FAKE_PI_SCRIPT = $fakeScript
  $env:FAKE_PI_MODE = "valid"

  $help = Invoke-Bridge -Arguments @("-Help")
  Assert-Contains -Actual ($help -join ([Environment]::NewLine)) -Expected "-AllowedPath"
  Assert-True ($LASTEXITCODE -eq 0) "Help should exit with code 0."

  $noAllowed = Invoke-Bridge -Arguments @("-Cwd", $targetRoot, "-Prompt", "a")
  Assert-True ($LASTEXITCODE -eq 2) "Missing -AllowedPath should fail closed."
  Assert-Contains ($noAllowed -join ([Environment]::NewLine)) "-AllowedPath"

  $escaping = Invoke-Bridge -Arguments @("-Cwd", $targetRoot, "-Prompt", "a", "-AllowedPath", "../outside")
  Assert-True ($LASTEXITCODE -eq 2) "Escaping allowed path should fail closed."
  Assert-Contains ($escaping -join ([Environment]::NewLine)) "escapes the repository"

  $invalidPrompt = Invoke-Bridge -Arguments @("-Cwd", $targetRoot, "-Prompt", "a", "-PromptFile", "b", "-AllowedPath", "src")
  Assert-True ($LASTEXITCODE -eq 2) "Two prompt sources should fail closed."
  Assert-Contains -Actual ($invalidPrompt -join ([Environment]::NewLine)) -Expected "exactly one"

  $promptFile = Join-Path $targetRoot "task.md"
  Set-Content -LiteralPath $promptFile -Value "execute the task" -Encoding utf8
  $output = Invoke-Bridge -Arguments @(
    "-Cwd", $targetRoot,
    "-PromptFile", "task.md",
    "-AllowedPath", "src",
    "-Model", "provider/model",
    "-Skill", "alpha,beta",
    "-RunId", "wrapper-test",
    "-Thinking", "max"
  )
  Assert-True ($LASTEXITCODE -eq 0) "Valid fake SDK runner call should exit with code 0."
  $result = ($output | Select-Object -Last 1 | ConvertFrom-Json)
  Assert-True ($result.status -eq "COMPLETED") "Valid result status should be COMPLETED."
  Assert-True ($result.nextAction -eq "VERIFY") "Completed result should route to VERIFY."
  $argsText = Get-Content -Raw -LiteralPath $env:FAKE_PI_ARGS
  Assert-Contains $argsText '"continueRun": false'
  Assert-Contains $argsText '"attempt": 1'
  Assert-Contains $argsText '"allowedPaths"'
  Assert-Contains $argsText '"sessionDirectory"'
  Assert-Contains $argsText '"sessionPath"'
  Assert-Contains $argsText '"eventsPath"'
  Assert-Contains $argsText '"resultPath"'
  Assert-Contains $argsText '"model": "provider/model"'
  Assert-Contains $argsText '"thinking": "max"'
  Assert-Contains $argsText "alpha"
  Assert-Contains $argsText "beta"

  $runRoot = Join-Path $targetRoot ".local\runs\pi-agent\wrapper-test"
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "prompt.md") -PathType Leaf) "Root prompt artifact should be written."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "attempts\001\prompt.md") -PathType Leaf) "Attempt prompt artifact should be written."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "attempts\001\events.jsonl") -PathType Leaf) "Events should be streamed to file."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "attempts\001\stderr.log") -PathType Leaf) "Stderr should be captured."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "attempts\001\sdk-config.json") -PathType Leaf) "SDK config should be written."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "attempts\001\allowed-paths-before.json") -PathType Leaf) "Allowed-path before snapshot should be written."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "attempts\001\allowed-paths-after.json") -PathType Leaf) "Allowed-path after snapshot should be written."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "attempts\001\attempt-delta.json") -PathType Leaf) "Attempt delta should be written."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "session\wrapper-test.jsonl") -PathType Leaf) "Session path should be created."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "changed-files.json") -PathType Leaf) "Changed files evidence should be written."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "diff-check.txt") -PathType Leaf) "Diff check evidence should be written."

  $env:FAKE_PI_MODE = "continue"
  $continued = Invoke-Bridge -Arguments @("-Cwd", $targetRoot, "-Prompt", "continue task", "-AllowedPath", "src", "-RunId", "wrapper-test", "-Continue")
  Assert-True ($LASTEXITCODE -eq 0) "Continuation should exit with code 0."
  $continuedResult = ($continued | Select-Object -Last 1 | ConvertFrom-Json)
  Assert-True ($continuedResult.nextAction -eq "VERIFY") "Continuation should route to VERIFY."
  Assert-True (Test-Path -LiteralPath (Join-Path $runRoot "attempts\002\result.json") -PathType Leaf) "Continuation should create attempt 002."
  Assert-Contains (Get-Content -Raw -LiteralPath $env:FAKE_PI_ARGS) '"attempt": 2'

  $missingSkill = Invoke-Bridge -Arguments @("-Cwd", $targetRoot, "-Prompt", "test", "-AllowedPath", "src", "-Skill", "missing")
  Assert-True ($LASTEXITCODE -eq 2) "Missing Skill should fail closed."
  Assert-Contains ($missingSkill -join ([Environment]::NewLine)) "Skill does not exist"

  $escapingSkill = Invoke-Bridge -Arguments @("-Cwd", $targetRoot, "-Prompt", "test", "-AllowedPath", "src", "-Skill", "../outside")
  Assert-True ($LASTEXITCODE -eq 2) "Escaping Skill should fail closed."
  Assert-Contains ($escapingSkill -join ([Environment]::NewLine)) "canonical and relative"

  $env:FAKE_PI_MODE = "missing"
  $missingResultOutput = Invoke-Bridge -Arguments @("-Cwd", $targetRoot, "-Prompt", "test", "-AllowedPath", "src", "-RunId", "missing-result")
  Assert-True ($LASTEXITCODE -eq 2) "Missing task result should fail closed."
  $missingResult = Get-Content -Raw (Join-Path $targetRoot ".local\runs\pi-agent\missing-result\result.json") | ConvertFrom-Json
  Assert-True ($missingResult.status -eq "FAILED_CLOSED") "Missing result must produce FAILED_CLOSED."

  $env:FAKE_PI_MODE = "invalid"
  $invalidResultOutput = Invoke-Bridge -Arguments @("-Cwd", $targetRoot, "-Prompt", "test", "-AllowedPath", "src", "-RunId", "invalid-result")
  Assert-True ($LASTEXITCODE -eq 2) "Invalid task result should fail closed."
  Assert-Contains ($invalidResultOutput -join ([Environment]::NewLine)) "Invalid task result status"

  $env:FAKE_PI_MODE = "scope-violation"
  $scopeOutput = Invoke-Bridge -Arguments @("-Cwd", $targetRoot, "-Prompt", "test", "-AllowedPath", "src", "-RunId", "scope-violation")
  Assert-True ($LASTEXITCODE -eq 2) "Delta outside allowed paths should fail closed."
  Assert-Contains ($scopeOutput -join ([Environment]::NewLine)) "SCOPE_VIOLATION"

  $env:FAKE_PI_MODE = "no-change"
  $noChangeOutput = Invoke-Bridge -Arguments @("-Cwd", $targetRoot, "-Prompt", "test", "-AllowedPath", "src", "-RunId", "no-change")
  Assert-True ($LASTEXITCODE -eq 0) "Completed no-op with noChangeReason and passing focused command should exit 0."

  $env:FAKE_PI_MODE = "no-change-noreason"
  $noReasonOutput = Invoke-Bridge -Arguments @("-Cwd", $targetRoot, "-Prompt", "test", "-AllowedPath", "src", "-RunId", "no-change-noreason")
  Assert-True ($LASTEXITCODE -eq 2) "Completed without change or reason should fail closed."
  Assert-Contains ($noReasonOutput -join ([Environment]::NewLine)) "noChangeReason"

  $env:FAKE_PI_MODE = "diff-check"
  $diffOutput = Invoke-Bridge -Arguments @("-Cwd", $targetRoot, "-Prompt", "test", "-AllowedPath", "src", "-RunId", "diff-check")
  Assert-True ($LASTEXITCODE -eq 2) "Diff check failure should fail closed."
  Assert-Contains ($diffOutput -join ([Environment]::NewLine)) "git diff --check"

  $env:FAKE_PI_MODE = "fail"
  $failedChild = Invoke-Bridge -Arguments @("-Cwd", $targetRoot, "-Prompt", "test", "-AllowedPath", "src", "-RunId", "child-failure")
  Assert-True ($LASTEXITCODE -eq 2) "Child failure should fail closed."
  Assert-Contains ($failedChild -join ([Environment]::NewLine)) "Pi SDK runner exited with code 9"

  $gitBin = Split-Path -Parent (Get-Command git -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
  $systemPath = "$env:USERPROFILE\.dotnet\tools;$env:ProgramFiles\dotnet;$gitBin;$env:SystemRoot\System32;$env:SystemRoot"
  if (!$IsWindows) { $systemPath = "/usr/bin:/bin" }
  $env:PATH = $systemPath
  $missingPi = Invoke-Bridge -Arguments @("-Cwd", $targetRoot, "-Prompt", "test", "-AllowedPath", "src", "-RunId", "missing-pi")
  Assert-True ($LASTEXITCODE -eq 2) "Missing node should fail closed."

  Write-Output "PASS: pi-agent task executor wrapper contract"
} finally {
  $env:PATH = $oldPath
  if ($null -eq $oldMode) { Remove-Item Env:FAKE_PI_MODE -ErrorAction SilentlyContinue } else { $env:FAKE_PI_MODE = $oldMode }
  if ($null -eq $oldArgs) { Remove-Item Env:FAKE_PI_ARGS -ErrorAction SilentlyContinue } else { $env:FAKE_PI_ARGS = $oldArgs }
  if ($null -eq $oldScript) { Remove-Item Env:FAKE_PI_SCRIPT -ErrorAction SilentlyContinue } else { $env:FAKE_PI_SCRIPT = $oldScript }
  if (Test-Path -LiteralPath $tempRoot) { Remove-Item -LiteralPath $tempRoot -Recurse -Force }
}
