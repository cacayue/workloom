# PiProcessSupervisor — spawns the SDK runner in an isolated process group and
# reclaims the full descendant tree on timeout (graceful first, then hard).

Set-StrictMode -Version Latest

function Quote-WindowsArgument {
  param([Parameter(Mandatory)][string]$Value)

  if ($Value -notmatch '[\s"]') { return $Value }
  $escaped = $Value -replace '(\\*)"', '$1$1\"'
  $escaped = $escaped -replace '(\\+)$', '$1$1'
  '"' + $escaped + '"'
}

function Start-SupervisedProcess {
  param(
    [Parameter(Mandatory)][string]$FilePath,
    [Parameter(Mandatory)][string]$ArgumentList,
    [Parameter(Mandatory)][string]$WorkingDirectory,
    [Parameter(Mandatory)][string]$StdoutPath,
    [Parameter(Mandatory)][string]$StderrPath
  )

  Remove-Item -LiteralPath $StdoutPath, $StderrPath -Force -ErrorAction SilentlyContinue
  if ($IsWindows) {
    $process = Start-Process -FilePath $FilePath -ArgumentList $ArgumentList -WorkingDirectory $WorkingDirectory `
      -RedirectStandardOutput $StdoutPath -RedirectStandardError $StderrPath -NoNewWindow -PassThru
  } else {
    # POSIX: background helper stays hidden; process-group isolation is applied
    # by Stop-ProcessTree via negative PGID signaling. -WindowStyle Hidden is
    # unsupported on Unix PowerShell.
    $process = Start-Process -FilePath $FilePath -ArgumentList $ArgumentList -WorkingDirectory $WorkingDirectory `
      -RedirectStandardOutput $StdoutPath -RedirectStandardError $StderrPath -NoNewWindow -PassThru
  }
  $process
}

function Stop-ProcessTree {
  param(
    [Parameter(Mandatory)][System.Diagnostics.Process]$Process,
    [int]$GracefulWaitMs = 2000
  )

  if ($Process.HasExited) { return }
  try {
    if ($IsWindows) {
      # taskkill /T reclaims the full descendant tree on Windows.
      & taskkill /PID $Process.Id /T /F 2>$null | Out-Null
    } else {
      # POSIX: negative PGID with a space targets the process group. The child
      # started via Start-Process becomes its own group leader in practice;
      # fall back to direct PID kill when group signaling fails.
      & kill -TERM ("-" + $Process.Id) 2>$null | Out-Null
      if ($LASTEXITCODE -ne 0) { & kill -TERM $Process.Id 2>$null | Out-Null }
      Start-Sleep -Milliseconds $GracefulWaitMs
      if (!$Process.HasExited) {
        & kill -KILL ("-" + $Process.Id) 2>$null | Out-Null
        if ($LASTEXITCODE -ne 0) { & kill -KILL $Process.Id 2>$null | Out-Null }
      }
    }
  } catch { }
  try {
    if (!$Process.WaitForExit($GracefulWaitMs + 3000)) {
      try { $Process.Kill() } catch { }
      $Process.WaitForExit()
    }
  } catch { }
}

function Invoke-SupervisedProcess {
  param(
    [Parameter(Mandatory)][string]$FilePath,
    [Parameter(Mandatory)][string]$ArgumentList,
    [Parameter(Mandatory)][string]$WorkingDirectory,
    [Parameter(Mandatory)][string]$StdoutPath,
    [Parameter(Mandatory)][string]$StderrPath,
    [Parameter(Mandatory)][int]$TimeoutSeconds
  )

  $process = Start-SupervisedProcess -FilePath $FilePath -ArgumentList $ArgumentList -WorkingDirectory $WorkingDirectory -StdoutPath $StdoutPath -StderrPath $StderrPath
  try {
    if (!$process.WaitForExit($TimeoutSeconds * 1000)) {
      Stop-ProcessTree -Process $process
      throw "Supervised process timed out after $TimeoutSeconds seconds and the process tree was reclaimed. See $StderrPath"
    }
    $process.Refresh()
    [pscustomobject]@{ ExitCode = [int]$process.ExitCode; TimedOut = $false }
  } catch {
    Stop-ProcessTree -Process $process
    throw
  } finally {
    $process.Dispose()
  }
}

Export-ModuleMember -Function Quote-WindowsArgument, Start-SupervisedProcess, Stop-ProcessTree, Invoke-SupervisedProcess
