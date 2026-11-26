[CmdletBinding()]
param(
  [string]$Cwd = (Get-Location).Path,
  [string]$Prompt,
  [string]$PromptFile,
  [string[]]$AllowedPath = @(),
  [string]$Model,
  [string[]]$Skill = @(),
  [string]$RunId,
  [ValidateSet("off", "minimal", "low", "medium", "high", "xhigh", "max")]
  [string]$Thinking,
  [Alias("Continue")]
  [switch]$ContinueRun,
  [ValidateRange(1, 86400)]
  [int]$TimeoutSec = 1800,
  [switch]$Help
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

Import-Module (Join-Path $PSScriptRoot "lib/PiGitEvidence.psm1") -Force -WarningAction SilentlyContinue
Import-Module (Join-Path $PSScriptRoot "lib/PiProcessSupervisor.psm1") -Force -WarningAction SilentlyContinue

function Write-Usage {
  @"
Usage: pwsh .agents/skills/delivery-operations/pi-agent-cli/sdk/scripts/run-pi-agent.ps1 [options]

  -Cwd <path>          Target repository (default: current directory)
  -Prompt <text>       Inline task prompt
  -PromptFile <path>   UTF-8 task prompt file, resolved relative to Cwd
  -AllowedPath <p>     Repository-relative write boundary; one entry or a
                       comma-separated list. Required for write-capable tasks.
  -Model <provider/id> Optional Pi model override
  -Skill <refs>        Canonical Skill refs; pass one or a comma-separated list
  -RunId <id>          Stable task run artifact id
  -Thinking <level>    off|minimal|low|medium|high|xhigh|max
  -Continue            Continue an existing RunId using its Pi session
  -TimeoutSec <n>      Child process timeout in seconds (default: 1800)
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

function Write-BridgeError {
  param([Parameter(Mandatory)][string]$Message)

  [Console]::Error.WriteLine(([ordered]@{
    type = "error"
    source = "pi-agent-bridge"
    message = $Message
  } | ConvertTo-Json -Compress))
}

function Write-FailedResult {
  param(
    [Parameter(Mandatory)][string]$ResultPath,
    [Parameter(Mandatory)][string]$Message
  )

  Write-JsonAtomic -Path $ResultPath -Value ([ordered]@{
    status = "FAILED_CLOSED"
    summary = $Message
    changedFiles = @()
    commands = @()
    evidenceRefs = @()
    nextAction = "STOP"
  })
}

function Resolve-TargetPath {
  param(
    [Parameter(Mandatory)][string]$Path,
    [Parameter(Mandatory)][string]$BasePath
  )

  $candidate = if ([IO.Path]::IsPathRooted($Path)) { $Path } else { Join-Path $BasePath $Path }
  if (!(Test-Path -LiteralPath $candidate -PathType Leaf)) {
    throw "File does not exist: $candidate"
  }
  (Resolve-Path -LiteralPath $candidate).Path
}

function Get-SkillPaths {
  param(
    [string[]]$Refs = @(),
    [Parameter(Mandatory)][string]$TargetRoot
  )

  if (!$Refs -or $Refs.Count -eq 0) { return @() }
  $skillsRoot = (Resolve-Path -LiteralPath (Join-Path $TargetRoot ".agents\skills") -ErrorAction Stop).Path
  $paths = @()
  foreach ($rawRef in $Refs) {
    foreach ($ref in ($rawRef -split "," | ForEach-Object { $_.Trim() } | Where-Object { $_ })) {
      if ($ref -match "(^[A-Za-z]:|^[/\\]|\.\.)") {
        throw "Skill ref must be canonical and relative: $ref"
      }
      $candidate = Join-Path $skillsRoot ($ref -replace "/", "\")
      if (!(Test-Path -LiteralPath (Join-Path $candidate "SKILL.md") -PathType Leaf)) {
        throw "Skill does not exist under .agents/skills: $ref"
      }
      $resolved = (Resolve-Path -LiteralPath $candidate).Path
      $prefix = "$skillsRoot$([IO.Path]::DirectorySeparatorChar)"
      if (!$resolved.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Skill path escapes .agents/skills: $ref"
      }
      $paths += $resolved
    }
  }
  $paths
}

function Test-HasProperty {
  param([Parameter(Mandatory)][object]$Object, [Parameter(Mandatory)][string]$Name)
  $null -ne $Object.PSObject.Properties[$Name]
}

function Test-TaskResult {
  param(
    [Parameter(Mandatory)][object]$Result,
    [Parameter(Mandatory)][AllowEmptyCollection()][string[]]$ObservedChangedFiles,
    [Parameter(Mandatory)][AllowEmptyCollection()][string[]]$AttemptDeltaPaths,
    [Parameter(Mandatory)][int]$DiffCheckExitCode
  )

  $statuses = @("COMPLETED", "PARTIAL_DONE", "BLOCKED", "NEEDS_INPUT", "FAILED_CLOSED")
  $nextActions = @("VERIFY", "CONTINUE", "ASK_USER", "STOP")
  $purposes = @("implementation", "verification")
  foreach ($name in @("status", "summary", "changedFiles", "commands", "evidenceRefs", "nextAction")) {
    if (!(Test-HasProperty -Object $Result -Name $name)) { throw "Task result is missing '$name'." }
  }
  if ($Result.status -notin $statuses) { throw "Invalid task result status: $($Result.status)" }
  if ($Result.nextAction -notin $nextActions) { throw "Invalid task result nextAction: $($Result.nextAction)" }
  if ($Result.summary -isnot [string]) { throw "Task result summary must be a string." }

  $changedFiles = @($Result.changedFiles)
  $observed = @($ObservedChangedFiles)
  $delta = @($AttemptDeltaPaths)
  foreach ($path in $changedFiles) {
    $normalized = Normalize-RepoRelativePath -Path ([string]$path)
    if ($normalized -notin $observed) { throw "changedFiles path is absent from post-run Git status: $normalized" }
    if ($normalized -notin $delta) { throw "changedFiles path has no before/after content delta in the allowed paths for this attempt: $normalized" }
  }
  foreach ($path in @($Result.evidenceRefs)) {
    Normalize-RepoRelativePath -Path ([string]$path) | Out-Null
  }

  foreach ($command in @($Result.commands)) {
    foreach ($name in @("command", "exitCode", "purpose")) {
      if (!(Test-HasProperty -Object $command -Name $name)) { throw "Task result command is missing '$name'." }
    }
    if ($command.command -isnot [string] -or $command.purpose -notin $purposes) {
      throw "Invalid task result command entry."
    }
    if ($command.exitCode -isnot [int] -and $command.exitCode -isnot [long]) {
      throw "Task result command exitCode must be an integer."
    }
  }

  switch ($Result.status) {
    "COMPLETED" {
      $hasChange = $changedFiles.Count -gt 0
      $hasNoChangeReason = (Test-HasProperty -Object $Result -Name "noChangeReason") -and ![string]::IsNullOrWhiteSpace([string]$Result.noChangeReason)
      if (!$hasChange -and !$hasNoChangeReason) { throw "COMPLETED requires changedFiles or noChangeReason with a passing focused verification." }
      if ($hasChange -and $DiffCheckExitCode -ne 0) { throw "git diff --check failed for a COMPLETED task." }
      if ($Result.nextAction -ne "VERIFY") { throw "COMPLETED must route to VERIFY." }
    }
    "PARTIAL_DONE" {
      if ($Result.nextAction -notin @("CONTINUE", "VERIFY")) { throw "PARTIAL_DONE must route to CONTINUE or VERIFY." }
    }
    "BLOCKED" {
      if ($Result.nextAction -ne "STOP") { throw "BLOCKED must route to STOP." }
    }
    "NEEDS_INPUT" {
      if ($Result.nextAction -ne "ASK_USER") { throw "NEEDS_INPUT must route to ASK_USER." }
    }
    "FAILED_CLOSED" {
      if ($Result.nextAction -ne "STOP") { throw "FAILED_CLOSED must route to STOP." }
    }
  }
  if ($Result.nextAction -in @("CONTINUE", "ASK_USER")) {
    if (!(Test-HasProperty -Object $Result -Name "nextPrompt") -or [string]::IsNullOrWhiteSpace([string]$Result.nextPrompt)) {
      throw "Task result nextAction $($Result.nextAction) requires a non-empty nextPrompt."
    }
  }
  $true
}

function Get-NextAttemptName {
  param([Parameter(Mandatory)][string]$AttemptsRoot)

  $max = 0
  if (Test-Path -LiteralPath $AttemptsRoot -PathType Container) {
    foreach ($directory in Get-ChildItem -LiteralPath $AttemptsRoot -Directory) {
      if ($directory.Name -match "^\d{3}$") { $max = [Math]::Max($max, [int]$directory.Name) }
    }
  }
  "{0:D3}" -f ($max + 1)
}

$runDirectory = $null
$attemptDirectory = $null
$resultPath = $null
$targetRoot = $null

try {
  if ($Help) {
    Write-Usage
    exit 0
  }

  $hasPrompt = ![string]::IsNullOrWhiteSpace($Prompt)
  $hasPromptFile = ![string]::IsNullOrWhiteSpace($PromptFile)
  if ($hasPrompt -eq $hasPromptFile) { throw "Provide exactly one of -Prompt or -PromptFile." }
  if (!(Test-Path -LiteralPath $Cwd -PathType Container)) { throw "Target repository does not exist: $Cwd" }

  $targetRoot = (Resolve-Path -LiteralPath $Cwd).Path
  $gitRootResult = Invoke-Git -TargetRoot $targetRoot -Arguments @("rev-parse", "--show-toplevel")
  if ($gitRootResult.ExitCode -ne 0 -or [string]::IsNullOrWhiteSpace($gitRootResult.Text)) {
    throw "Cwd is not a Git repository: $targetRoot"
  }
  $gitRoot = (Resolve-Path -LiteralPath $gitRootResult.Text.Trim()).Path
  if ($gitRoot -ne $targetRoot) { throw "Cwd must be the Git worktree root: $targetRoot" }

  $promptText = if ($hasPrompt) { $Prompt } else { Get-Content -LiteralPath (Resolve-TargetPath -Path $PromptFile -BasePath $targetRoot) -Raw }
  if ([string]::IsNullOrWhiteSpace($promptText)) { throw "Prompt cannot be empty." }

  if ([string]::IsNullOrWhiteSpace($RunId)) {
    if ($ContinueRun) { throw "-Continue requires an explicit -RunId." }
    $RunId = "run-{0}-{1}" -f (Get-Date).ToUniversalTime().ToString("yyyyMMdd-HHmmss"), ([guid]::NewGuid().ToString("N").Substring(0, 8))
  }
  if ($RunId -notmatch "^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$") { throw "RunId contains unsupported characters: $RunId" }

  $normalizedAllowedPaths = @()
  $absoluteAllowedPaths = @()
  foreach ($entry in $AllowedPath) {
    foreach ($path in ($entry -split "," | ForEach-Object { $_.Trim() } | Where-Object { $_ })) {
      $resolved = Resolve-AllowedPath -Path $path -TargetRoot $targetRoot
      $normalizedAllowedPaths += $resolved.Relative
      $absoluteAllowedPaths += $resolved.Full
    }
  }
  $normalizedAllowedPaths = @($normalizedAllowedPaths | Sort-Object -Unique)
  $absoluteAllowedPaths = @($absoluteAllowedPaths | Sort-Object -Unique)
  if ($normalizedAllowedPaths.Count -eq 0) {
    throw "At least one -AllowedPath is required for a write-capable Pi task."
  }

  $skillPaths = @(Get-SkillPaths -Refs $Skill -TargetRoot $targetRoot)
  $node = Get-Command node -ErrorAction Stop |
    Where-Object { $_.CommandType -in @("Application", "ExternalScript") } |
    Select-Object -First 1
  if ($null -eq $node) { throw "Node.js command is unavailable for the Pi SDK runner." }
  $nodePath = if (![string]::IsNullOrWhiteSpace($node.Path)) { $node.Path } else { $node.Source }
  $sdkRunnerPath = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "run-pi-agent-sdk.mjs")).Path

  $runDirectory = Join-Path $targetRoot ".local\runs\pi-agent\$RunId"
  if ($ContinueRun) {
    if (!(Test-Path -LiteralPath $runDirectory -PathType Container)) { throw "RunId does not exist for continuation: $RunId" }
  } elseif (Test-Path -LiteralPath $runDirectory) {
    throw "RunId already exists; use -Continue to resume: $RunId"
  }
  New-Item -ItemType Directory -Force -Path $runDirectory | Out-Null
  $resultPath = Join-Path $runDirectory "result.json"
  $attemptsRoot = Join-Path $runDirectory "attempts"
  $sessionDirectory = Join-Path $runDirectory "session"
  New-Item -ItemType Directory -Force -Path $attemptsRoot, $sessionDirectory | Out-Null

  $baselineStatusPath = Join-Path $runDirectory "baseline-status.txt"
  if (!$ContinueRun) {
    Set-Content -LiteralPath $baselineStatusPath -Value (Get-GitStatusText -TargetRoot $targetRoot) -Encoding utf8
    Set-Content -LiteralPath (Join-Path $runDirectory "prompt.md") -Value $promptText -Encoding utf8
  }
  $baselineStatusText = Get-Content -LiteralPath $baselineStatusPath -Raw
  $baselinePaths = @(Get-ChangedPaths -StatusText $baselineStatusText -TargetRoot $targetRoot)

  $attemptName = Get-NextAttemptName -AttemptsRoot $attemptsRoot
  $attemptDirectory = Join-Path $attemptsRoot $attemptName
  New-Item -ItemType Directory -Force -Path $attemptDirectory | Out-Null
  Set-Content -LiteralPath (Join-Path $attemptDirectory "prompt.md") -Value $promptText -Encoding utf8
  $eventsPath = Join-Path $attemptDirectory "events.jsonl"
  $stderrPath = Join-Path $attemptDirectory "stderr.log"
  $sdkStdoutPath = Join-Path $attemptDirectory "sdk-runner.stdout.log"
  $sdkConfigPath = Join-Path $attemptDirectory "sdk-config.json"
  $attemptResultPath = Join-Path $attemptDirectory "result.json"
  $sessionPath = Join-Path $sessionDirectory "$RunId.jsonl"

  # Before/after content digests scoped to the allowed paths: git porcelain
  # alone cannot attribute this attempt's delta when a path was already dirty.
  $allowedSnapshotBefore = Get-AllowedPathSnapshot -AllowedPaths $normalizedAllowedPaths -TargetRoot $targetRoot
  $beforeSnapshotPath = Join-Path $attemptDirectory "allowed-paths-before.json"
  Write-JsonAtomic -Path $beforeSnapshotPath -Value $allowedSnapshotBefore

  Write-JsonAtomic -Path $sdkConfigPath -Value ([ordered]@{
    cwd = $targetRoot
    prompt = $promptText
    runId = $RunId
    attempt = [int]$attemptName
    continueRun = [bool]$ContinueRun
    allowedPaths = $absoluteAllowedPaths
    allowedPathsRelative = $normalizedAllowedPaths
    sessionDirectory = $sessionDirectory
    sessionPath = $sessionPath
    eventsPath = $eventsPath
    resultPath = $attemptResultPath
    skills = @($skillPaths)
    model = if ([string]::IsNullOrWhiteSpace($Model)) { $null } else { $Model }
    thinking = if ([string]::IsNullOrWhiteSpace($Thinking)) { $null } else { $Thinking }
  })

  $eventsLifecyclePath = Join-Path $attemptDirectory "events.jsonl"
  $lifecycle = [System.Collections.Generic.List[string]]::new()
  $lifecycle.Add(([ordered]@{ at = (Get-Date).ToUniversalTime().ToString("o"); type = "TASK_ACCEPTED"; runId = $RunId; attempt = $attemptName } | ConvertTo-Json -Compress))
  Set-Content -LiteralPath $eventsLifecyclePath -Value $lifecycle -Encoding utf8

  $arguments = "$(Quote-WindowsArgument -Value $sdkRunnerPath) $(Quote-WindowsArgument -Value $sdkConfigPath)"
  $piRun = Invoke-SupervisedProcess -FilePath $nodePath -ArgumentList $arguments -WorkingDirectory $targetRoot -StdoutPath $sdkStdoutPath -StderrPath $stderrPath -TimeoutSeconds $TimeoutSec
  if ($piRun.ExitCode -ne 0 -and !(Test-Path -LiteralPath $attemptResultPath -PathType Leaf)) {
    throw "Pi SDK runner exited with code $($piRun.ExitCode). See $stderrPath"
  }
  if (!(Test-Path -LiteralPath $attemptResultPath -PathType Leaf)) { throw "Pi completed without submit_pi_agent_task_result. See $eventsPath" }

  $postStatusText = Get-GitStatusText -TargetRoot $targetRoot
  Set-Content -LiteralPath (Join-Path $runDirectory "status-after.txt") -Value $postStatusText -Encoding utf8
  $observedChangedFiles = @(Get-ChangedPaths -StatusText $postStatusText -TargetRoot $targetRoot)
  Write-JsonAtomic -Path (Join-Path $runDirectory "changed-files.json") -Value $observedChangedFiles

  $allowedSnapshotAfter = Get-AllowedPathSnapshot -AllowedPaths $normalizedAllowedPaths -TargetRoot $targetRoot
  $afterSnapshotPath = Join-Path $attemptDirectory "allowed-paths-after.json"
  Write-JsonAtomic -Path $afterSnapshotPath -Value $allowedSnapshotAfter
  $attemptDelta = @(Get-AllowedPathDelta -Before $allowedSnapshotBefore -After $allowedSnapshotAfter)
  Write-JsonAtomic -Path (Join-Path $attemptDirectory "attempt-delta.json") -Value $attemptDelta

  $outsidePath = Test-PathsOutsideAllowed -ObservedPaths @($observedChangedFiles) -AllowedPaths $normalizedAllowedPaths -BaselinePaths @($baselinePaths) -TargetRoot $targetRoot
  if ($null -ne $outsidePath) {
    throw "SCOPE_VIOLATION: new delta outside the allowed paths: $outsidePath"
  }

  $diffCheckPath = Join-Path $runDirectory "diff-check.txt"
  New-Item -ItemType File -Force -Path $diffCheckPath | Out-Null
  # git diff --check ignores untracked files; stage allowed-path content
  # temporarily via a dry-run equivalent: check tracked diff plus intent-to-add.
  & git -C $targetRoot diff --check 1> $diffCheckPath 2>&1
  $diffCheckExitCode = $LASTEXITCODE
  # Untracked files inside allowed paths need explicit whitespace validation
  # because git diff --check ignores them.
  foreach ($deltaPath in $attemptDelta) {
    $isTracked = & git -C $targetRoot ls-files --error-unmatch -- $deltaPath 2>$null
    if ($LASTEXITCODE -eq 0) { continue }
    $fullDelta = Join-Path $targetRoot ($deltaPath -replace "/", "\\")
    if (!(Test-Path -LiteralPath $fullDelta -PathType Leaf)) { continue }
    $lines = Get-Content -LiteralPath $fullDelta -ErrorAction SilentlyContinue
    foreach ($line in $lines) {
      if ($line -match "[ \t]+$") {
        Add-Content -LiteralPath $diffCheckPath -Value ("${deltaPath}: trailing whitespace.")
        $diffCheckExitCode = 2
        break
      }
    }
  }

  $result = Get-Content -LiteralPath $attemptResultPath -Raw | ConvertFrom-Json
  Test-TaskResult -Result $result -ObservedChangedFiles @($observedChangedFiles) -AttemptDeltaPaths @($attemptDelta) -DiffCheckExitCode $diffCheckExitCode | Out-Null
  Copy-Item -LiteralPath $attemptResultPath -Destination $resultPath -Force
  if ($result.status -eq "FAILED_CLOSED") {
    Write-BridgeError -Message ([string]$result.summary)
    exit 2
  }
  [Console]::Out.WriteLine(($result | ConvertTo-Json -Depth 30 -Compress))
  exit 0
} catch {
  $message = $_.Exception.Message
  if ($runDirectory) {
    try {
      if ($targetRoot) {
        Set-Content -LiteralPath (Join-Path $runDirectory "status-after.txt") -Value (Get-GitStatusText -TargetRoot $targetRoot) -Encoding utf8
      }
    } catch { }
  }
  if ($resultPath) {
    try { Write-FailedResult -ResultPath $resultPath -Message $message } catch { }
  }
  Write-BridgeError -Message $message
  exit 2
}
