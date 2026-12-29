# PiGitEvidence — allowed-path snapshots, SHA-256 digests, and post-run scope
# checks for Pi agent attempts. Read-only against the repository: status, diff,
# and hash queries only. Never resets, checks out, cleans, commits, or stashes.

Set-StrictMode -Version Latest

function Invoke-Git {
  param(
    [Parameter(Mandatory)][string]$TargetRoot,
    [Parameter(Mandatory)][string[]]$Arguments
  )

  $text = (& git -C $TargetRoot @Arguments 2>&1 | Out-String).TrimEnd()
  $exitCode = $LASTEXITCODE
  [pscustomobject]@{ Text = $text; ExitCode = $exitCode }
}

function Get-GitStatusText {
  param([Parameter(Mandatory)][string]$TargetRoot)

  $result = Invoke-Git -TargetRoot $TargetRoot -Arguments @("status", "--porcelain=v1")
  if ($result.ExitCode -ne 0) {
    throw "git status failed with code $($result.ExitCode): $($result.Text)"
  }
  $result.Text
}

function Normalize-RepoRelativePath {
  param([Parameter(Mandatory)][string]$Path)

  if ([string]::IsNullOrWhiteSpace($Path) -or [IO.Path]::IsPathRooted($Path)) {
    throw "Path must be a non-empty repository-relative path: $Path"
  }
  $normalized = $Path -replace "\\", "/"
  if ($normalized -match "(^|/)\.\.?(/|$)") {
    throw "Path escapes the repository: $Path"
  }
  $normalized
}

function Get-ChangedPaths {
  param(
    [Parameter(Mandatory)][string]$StatusText,
    [Parameter(Mandatory)][string]$TargetRoot
  )

  $paths = @()
  $rootFull = [IO.Path]::GetFullPath($TargetRoot)
  foreach ($line in ($StatusText -split "`r?`n" | Where-Object { $_ })) {
    if ($line.Length -lt 4) { throw "Unexpected git status line: $line" }
    $path = $line.Substring(3)
    if ($path -match " -> ") { $path = ($path -split " -> ")[-1] }
    $normalized = Normalize-RepoRelativePath -Path $path
    # Untracked directories collapse to `dir/`; expand to their actual files.
    if ($normalized.EndsWith("/") -and (Test-Path -LiteralPath (Join-Path $TargetRoot $normalized) -PathType Container)) {
      $paths += @(Get-ChildItem -LiteralPath (Join-Path $TargetRoot $normalized) -Recurse -File -Force | ForEach-Object {
        Normalize-RepoRelativePath -Path ($_.FullName.Substring($rootFull.Length + 1))
      })
    } else {
      $paths += $normalized
    }
  }
  @($paths | Sort-Object -Unique)
}

function Resolve-AllowedPath {
  param(
    [Parameter(Mandatory)][string]$Path,
    [Parameter(Mandatory)][string]$TargetRoot
  )

  if ([string]::IsNullOrWhiteSpace($Path)) { throw "Allowed path cannot be empty." }
  $normalized = Normalize-RepoRelativePath -Path $Path
  $full = [IO.Path]::GetFullPath((Join-Path $TargetRoot $normalized))
  $rootFull = [IO.Path]::GetFullPath($TargetRoot)
  if (!$full.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase)) {
    throw "Allowed path escapes the worktree: $Path"
  }
  [pscustomobject]@{ Relative = $normalized; Full = $full }
}

function Get-AllowedPathSnapshot {
  param(
    [Parameter(Mandatory)][string[]]$AllowedPaths,
    [Parameter(Mandatory)][string]$TargetRoot
  )

  $entries = @()
  $rootFull = [IO.Path]::GetFullPath($TargetRoot)
  foreach ($relative in $AllowedPaths) {
    $resolved = Resolve-AllowedPath -Path $relative -TargetRoot $TargetRoot
    $files = @()
    if (Test-Path -LiteralPath $resolved.Full -PathType Container) {
      $files = @(Get-ChildItem -LiteralPath $resolved.Full -Recurse -File -Force -ErrorAction SilentlyContinue | ForEach-Object {
        $hash = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash
        [pscustomobject]@{ Path = (Normalize-RepoRelativePath -Path ($_.FullName.Substring($rootFull.Length + 1))); Sha256 = $hash }
      })
    } elseif (Test-Path -LiteralPath $resolved.Full -PathType Leaf) {
      $hash = (Get-FileHash -LiteralPath $resolved.Full -Algorithm SHA256).Hash
      $files = @([pscustomobject]@{ Path = $resolved.Relative; Sha256 = $hash })
    }
    $entries += [pscustomobject]@{ AllowedPath = $resolved.Relative; Files = $files }
  }
  $entries
}

function Get-AllowedPathDelta {
  param(
    [Parameter(Mandatory)][object]$Before,
    [Parameter(Mandatory)][object]$After
  )

  $beforeMap = @{}
  foreach ($entry in $Before) {
    foreach ($file in @($entry.Files)) { $beforeMap[$file.Path] = $file.Sha256 }
  }
  $afterMap = @{}
  foreach ($entry in $After) {
    foreach ($file in @($entry.Files)) { $afterMap[$file.Path] = $file.Sha256 }
  }
  $delta = @()
  foreach ($path in ($afterMap.Keys | Sort-Object)) {
    if (!$beforeMap.ContainsKey($path) -or $beforeMap[$path] -ne $afterMap[$path]) {
      $delta += $path
    }
  }
  @($delta)
}

function Test-PathsOutsideAllowed {
  param(
    [Parameter(Mandatory)][AllowEmptyCollection()][string[]]$ObservedPaths,
    [Parameter(Mandatory)][string[]]$AllowedPaths,
    [Parameter(Mandatory)][AllowEmptyCollection()][string[]]$BaselinePaths,
    [Parameter(Mandatory)][string]$TargetRoot
  )

  $allowed = @($AllowedPaths | ForEach-Object { (Resolve-AllowedPath -Path $_ -TargetRoot $TargetRoot).Relative })
  foreach ($path in $ObservedPaths) {
    $insideAllowed = $false
    foreach ($entry in $allowed) {
      if ($path -eq $entry -or $path.StartsWith($entry + [IO.Path]::DirectorySeparatorChar) -or $path.StartsWith($entry + [IO.Path]::AltDirectorySeparatorChar)) {
        $insideAllowed = $true
        break
      }
    }
    if ($insideAllowed) { continue }
    if ($path -in @($BaselinePaths)) { continue }  # pre-existing dirty path: preserve as-is
    if ($path -like ".local/*" -or $path -like ".local\*") { continue }
    return $path
  }
  return $null
}

Export-ModuleMember -Function Invoke-Git, Get-GitStatusText, Normalize-RepoRelativePath, Get-ChangedPaths, Resolve-AllowedPath, Get-AllowedPathSnapshot, Get-AllowedPathDelta, Test-PathsOutsideAllowed
