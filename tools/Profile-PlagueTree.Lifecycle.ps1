function ConvertTo-WindowsCommandLineArgument {
    param([AllowEmptyString()][string]$Argument)

    if ($Argument.Length -gt 0 -and $Argument -notmatch '[\s"]') { return $Argument }
    $builder = [System.Text.StringBuilder]::new()
    $null = $builder.Append([char]34)
    $backslashes = 0
    foreach ($character in $Argument.ToCharArray()) {
        if ($character -eq [char]92) { $backslashes++; continue }
        if ($character -eq [char]34) {
            $null = $builder.Append([char]92, (2 * $backslashes) + 1)
            $null = $builder.Append([char]34)
        } else {
            if ($backslashes -gt 0) { $null = $builder.Append([char]92, $backslashes) }
            $null = $builder.Append($character)
        }
        $backslashes = 0
    }
    if ($backslashes -gt 0) { $null = $builder.Append([char]92, 2 * $backslashes) }
    $null = $builder.Append([char]34)
    return $builder.ToString()
}

function Test-ProfilerFiniteNumber {
    param([double]$Value)
    return (-not [double]::IsNaN($Value) -and -not [double]::IsInfinity($Value))
}

function Start-ProfilerHelper {
    param(
        [Parameter(Mandatory)] [string]$FilePath,
        [Parameter(Mandatory)] [string[]]$Arguments,
        [Parameter(Mandatory)] [string]$StandardOutputPath,
        [Parameter(Mandatory)] [string]$StandardErrorPath
    )

    $startInfo = [System.Diagnostics.ProcessStartInfo]::new()
    $startInfo.FileName = $FilePath
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    # ProcessStartInfo.ArgumentList is unavailable in Windows PowerShell/.NET Framework.
    # Use the long-supported Arguments string with Windows argv quoting instead.
    $startInfo.Arguments = (($Arguments | ForEach-Object { ConvertTo-WindowsCommandLineArgument -Argument ([string]$_) }) -join ' ')

    $process = [System.Diagnostics.Process]::new()
    $process.StartInfo = $startInfo
    $stdoutFile = $null
    $stderrFile = $null

    try {
        if (-not $process.Start()) { throw 'Process.Start() returned false.' }
        $stdoutFile = [System.IO.File]::Create($StandardOutputPath)
        $stderrFile = [System.IO.File]::Create($StandardErrorPath)
        # Drain both redirected pipes asynchronously using .NET tasks; do not invoke PowerShell
        # event scriptblocks on worker threads (they have no PowerShell runspace).
        $stdoutTask = $process.StandardOutput.BaseStream.CopyToAsync($stdoutFile)
        $stderrTask = $process.StandardError.BaseStream.CopyToAsync($stderrFile)
        $process | Add-Member -NotePropertyName ProfilerStdoutFile -NotePropertyValue $stdoutFile
        $process | Add-Member -NotePropertyName ProfilerStderrFile -NotePropertyValue $stderrFile
        $process | Add-Member -NotePropertyName ProfilerStdoutTask -NotePropertyValue $stdoutTask
        $process | Add-Member -NotePropertyName ProfilerStderrTask -NotePropertyValue $stderrTask
        return $process
    }
    catch {
        try { if (-not $process.HasExited) { $process.Kill(); $null = $process.WaitForExit(3000) } } catch { }
        if ($stdoutFile) { $stdoutFile.Dispose() }
        if ($stderrFile) { $stderrFile.Dispose() }
        $process.Dispose()
        throw "Could not start profiler helper '$FilePath': $($_.Exception.Message)"
    }
}

function Get-ProfilerHelperExitCode {
    param(
        [Parameter(Mandatory)]
        [System.Diagnostics.Process]$Process,
        [int]$WaitTimeoutSeconds = 5
    )

    if ($WaitTimeoutSeconds -lt 1) { throw 'WaitTimeoutSeconds must be at least 1.' }
    try { $exited = $Process.WaitForExit($WaitTimeoutSeconds * 1000) }
    catch { throw "Profiler helper process handle is unavailable: $($_.Exception.Message)" }
    if (-not $exited) { throw "Profiler helper did not exit within $WaitTimeoutSeconds seconds after the monitoring loop ended." }

    # WaitForExit() flushes redirected output; Refresh() repopulates the cached ExitCode.
    $Process.WaitForExit()
    foreach ($taskName in @('ProfilerStdoutTask', 'ProfilerStderrTask')) {
        $taskProperty = $Process.PSObject.Properties[$taskName]
        if ($taskProperty -and $taskProperty.Value) {
            try {
                if (-not $taskProperty.Value.Wait(5000)) { throw "Timed out draining redirected helper stream '$taskName'." }
                $null = $taskProperty.Value.GetAwaiter().GetResult()
            } catch { throw "Profiler helper exited, but redirected output could not be finalized: $($_.Exception.Message)" }
        }
    }
    foreach ($fileName in @('ProfilerStdoutFile', 'ProfilerStderrFile')) {
        $fileProperty = $Process.PSObject.Properties[$fileName]
        if ($fileProperty -and $fileProperty.Value) { try { $fileProperty.Value.Flush(); $fileProperty.Value.Dispose() } catch { } }
    }
    $Process.Refresh()
    if (-not $Process.HasExited) { throw 'Profiler helper completion could not be confirmed after WaitForExit().' }

    try { $exitCode = $Process.ExitCode }
    catch { throw "Profiler helper exited, but its exit code could not be read: $($_.Exception.Message)" }
    if ($null -eq $exitCode) { throw 'Profiler helper exited, but Windows returned no exit code after process completion was confirmed.' }
    return [int]$exitCode
}

function Read-ProfilerHelperResult {
    param(
        [Parameter(Mandatory)]
        [System.Diagnostics.Process]$Process,
        [Parameter(Mandatory)]
        [string]$ResultPath,
        [int]$WaitTimeoutSeconds = 5
    )

    $exitCode = Get-ProfilerHelperExitCode -Process $Process -WaitTimeoutSeconds $WaitTimeoutSeconds
    if ($exitCode -ne 0) { throw "Profiler helper exited with nonzero code $exitCode." }
    if (-not (Test-Path -LiteralPath $ResultPath -PathType Leaf)) { throw 'Profiler helper exited with code 0 but did not create its result file.' }

    try { return (Get-Content -LiteralPath $ResultPath -Raw | ConvertFrom-Json -ErrorAction Stop) }
    catch { throw "Profiler helper exited with code 0 but its result file is invalid JSON: $($_.Exception.Message)" }
}

function Assert-ProfilerResultStructure {
    param([Parameter(Mandatory)]$Result)

    if ($Result -isnot [pscustomobject] -or $Result.status -ne 'ok') { throw 'Profiler JSON must be an object with status="ok".' }
    foreach ($sectionName in @('browser', 'page', 'progressionCheck', 'baseline', 'diagnostic')) {
        $section = $Result.PSObject.Properties[$sectionName]
        if (-not $section -or $section.Value -isnot [pscustomobject]) { throw "Profiler JSON is missing object section '$sectionName'." }
    }
    if ($Result.baseline.cdpDelta -isnot [pscustomobject] -or $Result.baseline.animationFramePacing -isnot [pscustomobject]) {
        throw 'Profiler JSON is missing browser metric deltas or animation-frame pacing data.'
    }
    if ($Result.diagnostic.drawTree -isnot [pscustomobject] -or $Result.diagnostic.functions -isnot [pscustomobject]) {
        throw 'Profiler JSON is missing drawTree or function-attribution diagnostics.'
    }
    if ([string]::IsNullOrWhiteSpace([string]$Result.page.vueVersion) -or -not $Result.page.rootMounted -or -not $Result.page.canvas -or $Result.page.visibleLayerCount -le 0) {
        throw 'Profiler JSON does not confirm Vue, the mounted game root, canvas, and tree layers.'
    }

    $numericChecks = @(
        [pscustomobject]@{ name = 'baseline.completedUpdates'; value = $Result.baseline.completedUpdates; minimum = 1.0 },
        [pscustomobject]@{ name = 'baseline.updatesPerSecond'; value = $Result.baseline.updatesPerSecond; minimum = 0.0 },
        [pscustomobject]@{ name = 'baseline.actualWallSeconds'; value = $Result.baseline.actualWallSeconds; minimum = 0.001 },
        [pscustomobject]@{ name = 'baseline.timePlayedSeconds'; value = $Result.baseline.timePlayedSeconds; minimum = 0.001 },
        [pscustomobject]@{ name = 'progressionCheck.baselineTimePlayedDelta'; value = $Result.progressionCheck.baselineTimePlayedDelta; minimum = 0.001 },
        [pscustomobject]@{ name = 'diagnostic.drawTree.calls'; value = $Result.diagnostic.drawTree.calls; minimum = 0.0 },
        [pscustomobject]@{ name = 'diagnostic.drawTree.ms'; value = $Result.diagnostic.drawTree.ms; minimum = 0.0 },
        [pscustomobject]@{ name = 'diagnostic.domIdLookupsInDraw'; value = $Result.diagnostic.domIdLookupsInDraw; minimum = 0.0 },
        [pscustomobject]@{ name = 'diagnostic.rectReadsInDraw'; value = $Result.diagnostic.rectReadsInDraw; minimum = 0.0 }
    )
    foreach ($check in $numericChecks) {
        if ($null -eq $check.value -or $check.value -is [bool] -or $check.value -isnot [ValueType]) { throw "Profiler JSON field '$($check.name)' is missing or nonnumeric." }
        $number = [double]$check.value
        if (-not (Test-ProfilerFiniteNumber $number) -or $number -lt $check.minimum) { throw "Profiler JSON field '$($check.name)' is nonfinite or below $($check.minimum)." }
    }
    if ($Result.PSObject.Properties['processTree']) {
        $tree = $Result.processTree
        foreach ($name in @('sampleCount', 'sampledWallSeconds', 'cpuMs', 'cpuPercentOfOneCore', 'averageWorkingSetMiB', 'peakWorkingSetMiB', 'averagePrivateMiB', 'peakPrivateMiB')) {
            $property = $tree.PSObject.Properties[$name]
            if (-not $property -or $null -eq $property.Value -or $property.Value -is [bool] -or $property.Value -isnot [ValueType] -or -not (Test-ProfilerFiniteNumber ([double]$property.Value)) -or [double]$property.Value -lt 0) {
                throw "Profiler JSON processTree field '$name' is missing, nonfinite, or negative."
            }
        }
        if ($tree.sampleCount -lt 1 -or $tree.sampledWallSeconds -le 0) { throw 'Profiler JSON processTree has no valid samples.' }
    }
}

function Save-UnverifiedProfilerArtifact {
    param([string]$SourcePath, [string]$PreferredOutputPath, [string]$RunId, [string]$DefaultDirectory)
    if (-not (Test-Path -LiteralPath $SourcePath -PathType Leaf)) { return $null }
    if ($PreferredOutputPath) {
        $preferred = [IO.Path]::GetFullPath($PreferredOutputPath)
        $directory = Split-Path -Parent $preferred
        $stem = [IO.Path]::GetFileNameWithoutExtension($preferred)
    } else {
        $directory = $DefaultDirectory
        $stem = 'plague-tree-profile'
    }
    if (-not (Test-Path -LiteralPath $directory)) { New-Item -ItemType Directory -Path $directory | Out-Null }
    $candidate = Join-Path $directory "$stem.unverified-$RunId.json"
    while (Test-Path -LiteralPath $candidate) { $candidate = Join-Path $directory "$stem.unverified-$RunId-$([guid]::NewGuid().ToString('N')).json" }
    [IO.File]::Copy($SourcePath, $candidate, $false)
    return $candidate
}
