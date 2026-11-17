[CmdletBinding()]
param(
  [string]$Cwd = (Get-Location).Path,
  [string]$Prompt,
  [string]$PromptFile,
  [switch]$Interactive,
  [switch]$ContinueRun,
  [string]$Conversation,
  [string]$Model,
  [ValidateSet("low", "medium", "high")]
  [string]$Effort,
  [ValidateSet("accept-edits", "plan")]
  [string]$Mode,
  [switch]$Sandbox,
  [switch]$RequireApproval,
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$AgyArgs = @(),
  [string]$AgyCommand = "agy",
  [switch]$Help
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Write-Usage {
  @"
Usage: pwsh .agents/skills/agent-tools/antigravity-agent-cli/scripts/run-agy-agent.ps1 [options]

  -Cwd <path>              Target worktree (default: current directory)
  -Prompt <text>           Task prompt
  -PromptFile <path>       UTF-8 task prompt file, resolved relative to Cwd
  -Interactive             Start a prompt-interactive agy session
  -ContinueRun             Continue the most recent agy conversation
  -Conversation <id>       Resume one agy conversation by ID
  -Model <id>              Forward --model <id>
  -Effort <level>          Forward --effort low|medium|high
  -Mode <mode>             Forward --mode accept-edits|plan
  -Sandbox                 Forward --sandbox
  -RequireApproval         Omit the default --dangerously-skip-permissions
  -AgyArgs <args>          Additional native agy options
  -AgyCommand <path>       agy executable for testing or a custom installation
  -Help                    Show this help
"@ | Write-Output
}

function Resolve-Prompt {
  param(
    [Parameter(Mandatory)][string]$TargetRoot,
    [string]$InlinePrompt,
    [string]$FilePrompt
  )

  $hasInline = ![string]::IsNullOrWhiteSpace($InlinePrompt)
  $hasFile = ![string]::IsNullOrWhiteSpace($FilePrompt)
  if ($hasInline -eq $hasFile) { throw "Provide exactly one of -Prompt or -PromptFile." }
  if ($hasInline) { return $InlinePrompt }

  $candidate = if ([IO.Path]::IsPathRooted($FilePrompt)) { $FilePrompt } else { Join-Path $TargetRoot $FilePrompt }
  if (!(Test-Path -LiteralPath $candidate -PathType Leaf)) { throw "Prompt file does not exist: $candidate" }
  $content = Get-Content -LiteralPath $candidate -Raw
  if ([string]::IsNullOrWhiteSpace($content)) { throw "Prompt file cannot be empty: $candidate" }
  return $content
}

try {
  if ($Help) {
    Write-Usage
    exit 0
  }
  if (!(Test-Path -LiteralPath $Cwd -PathType Container)) { throw "Cwd does not exist: $Cwd" }
  if ($ContinueRun -and ![string]::IsNullOrWhiteSpace($Conversation)) {
    throw "Use either -ContinueRun or -Conversation."
  }

  $targetRoot = (Resolve-Path -LiteralPath $Cwd).Path
  $promptText = Resolve-Prompt -TargetRoot $targetRoot -InlinePrompt $Prompt -FilePrompt $PromptFile
  $agy = Get-Command $AgyCommand -CommandType Application -ErrorAction Stop | Select-Object -First 1

  $nativeArgs = [System.Collections.Generic.List[string]]::new()
  if (!$RequireApproval) { $nativeArgs.Add("--dangerously-skip-permissions") }
  if (![string]::IsNullOrWhiteSpace($Model)) { $nativeArgs.Add("--model"); $nativeArgs.Add($Model) }
  if (![string]::IsNullOrWhiteSpace($Effort)) { $nativeArgs.Add("--effort"); $nativeArgs.Add($Effort) }
  if (![string]::IsNullOrWhiteSpace($Mode)) { $nativeArgs.Add("--mode"); $nativeArgs.Add($Mode) }
  if ($Sandbox) { $nativeArgs.Add("--sandbox") }
  foreach ($argument in $AgyArgs) {
    if (![string]::IsNullOrWhiteSpace($argument)) { $nativeArgs.Add($argument) }
  }
  if ($ContinueRun) { $nativeArgs.Add("--continue") }
  if (![string]::IsNullOrWhiteSpace($Conversation)) { $nativeArgs.Add("--conversation"); $nativeArgs.Add($Conversation) }
  $nativeArgs.Add($(if ($Interactive) { "--prompt-interactive" } else { "--prompt" }))
  $nativeArgs.Add($promptText)

  Write-Output "AGY_CWD: $targetRoot"
  Write-Output "AGY_ARGS: $($nativeArgs -join ' ')"
  Push-Location -LiteralPath $targetRoot
  try {
    & $agy.Source @nativeArgs
    $exitCode = $LASTEXITCODE
  } finally {
    Pop-Location
  }
  Write-Output "AGY_EXIT_CODE: $exitCode"
  exit $exitCode
} catch {
  [Console]::Error.WriteLine(([ordered]@{
    type = "error"
    source = "antigravity-agent-cli"
    message = $_.Exception.Message
  } | ConvertTo-Json -Compress))
  exit 2
}
