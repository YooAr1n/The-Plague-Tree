param([string]$OutputPath,[string]$BenchmarkUserDataDirectory)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'HostExecutableMetadata.psm1') -Force
$processes = @(Get-Process -ErrorAction Stop)
$processById = @{}; foreach ($p in $processes) { $processById[[int]$p.Id] = $p }
$cimError = $null; $cim = @()
try { $cim = @(Get-CimInstance -ClassName Win32_Process -ErrorAction Stop) }
catch { $cimError = $_.Exception.Message }

$rows = foreach ($w in $cim) {
    $p = $processById[[int]$w.ProcessId]
    $cpuSeconds = $null; $working = $null; $private = $null; $started=$null; $path=$null; $version=$null; $versionError=$null; $pathEvidence=$null; $versionEvidence=$null
    if ($p) {
        try { $cpuSeconds = [double]$p.TotalProcessorTime.TotalSeconds } catch { }
        try { $working = [long]$p.WorkingSet64; $private = [long]$p.PrivateMemorySize64 } catch { }
        try { $started=$p.StartTime.ToUniversalTime().ToString('o') } catch { }
        $pathEvidence=Get-ExecutablePathEvidence -ProcessId ([int]$w.ProcessId) -CimProcess $w -ProcessObject $p
        $path=[string]$pathEvidence.selectedPath
        if($path){$versionEvidence=Get-ExecutableVersionEvidence -Path $path;$version=[string]$versionEvidence.selectedVersion;if(-not $version){$versionError=$versionEvidence.status}}else{$versionError="Executable path $($pathEvidence.status)."}
    }
    [pscustomobject]@{
        processId = [int]$w.ProcessId
        parentProcessId = [int]$w.ParentProcessId
        name = [string]$w.Name
        commandLine = [string]$w.CommandLine
        cpuSeconds = $cpuSeconds
        workingSetBytes = $working
        privateBytes = $private
        processObjectVisible = [bool]$p
        processStartUtc = $started
        executablePath = $path
        fileVersion = $version
        versionError = $versionError
        pathLookupEvidence = $pathEvidence
        fileVersionEvidence = $versionEvidence
    }
}

$matching = @($rows | Where-Object { $_.name -match '(?i)(^msedge\.exe$|mir4|epicwebhelper)' })
$trees = foreach ($root in $matching) {
    $ids = [System.Collections.Generic.HashSet[int]]::new(); [void]$ids.Add([int]$root.processId)
    do {
        $added = $false
        foreach ($candidate in $rows) {
            if ($ids.Contains([int]$candidate.parentProcessId) -and $ids.Add([int]$candidate.processId)) { $added = $true }
        }
    } while ($added)
    $members = @($rows | Where-Object { $ids.Contains([int]$_.processId) })
    $incompleteMembers = @($members | ForEach-Object {
        $missing = [System.Collections.Generic.List[string]]::new()
        if (-not $_.processObjectVisible) { $missing.Add('Get-Process object unavailable (process may have exited or access was denied).') }
        if ([string]::IsNullOrWhiteSpace($_.name)) { $missing.Add('Process name unavailable.') }
        if ($null -eq $_.parentProcessId -or [int]$_.parentProcessId -le 0) { $missing.Add('Parent process identity unavailable.') }
        if ([string]::IsNullOrWhiteSpace($_.processStartUtc) -or [string]::IsNullOrWhiteSpace($_.pathLookupEvidence.cimCreationTimeUtc) -or $_.pathLookupEvidence.startTimeMatchesCim -ne $true) { $missing.Add('Process start identity unavailable or not corroborated by CIM creation time.') }
        if ($_.pathLookupEvidence.status -ne 'identity-corroborated' -or [string]::IsNullOrWhiteSpace($_.executablePath) -or [IO.Path]::GetFileName([string]$_.executablePath) -ine [string]$_.name) { $missing.Add('Executable identity/path unavailable or inconsistent across lookup sources.') }
        if ($null -eq $_.cpuSeconds -or [double]::IsNaN([double]$_.cpuSeconds) -or [double]::IsInfinity([double]$_.cpuSeconds)) { $missing.Add('CPU time unavailable or non-finite.') }
        if ($null -eq $_.workingSetBytes -or [long]$_.workingSetBytes -lt 0) { $missing.Add('Working set unavailable.') }
        if ($null -eq $_.privateBytes -or [long]$_.privateBytes -lt 0) { $missing.Add('Private memory unavailable.') }
        if ($missing.Count) { [pscustomobject]@{ processId=$_.processId; name=$_.name; parentProcessId=$_.parentProcessId; missing=$missing.ToArray() } }
    })
    $metadataWarnings = @($members | Where-Object { [string]::IsNullOrWhiteSpace($_.commandLine) } | ForEach-Object { [pscustomobject]@{ processId=$_.processId; name=$_.name; warning='Command line unavailable; not required for resource accounting when executable identity, start identity and ancestry are validated.' } })
    $treeParentErrors = @($members | Where-Object { $_.processId -ne $root.processId -and -not $ids.Contains([int]$_.parentProcessId) } | ForEach-Object { "PID $($_.processId) has parent PID $($_.parentProcessId) outside its root-descendant set." })
    $rootVersionMissing = [string]::IsNullOrWhiteSpace([string]$root.fileVersion) -or $root.fileVersionEvidence.status -notin @('string-version','fixed-version-only')
    $treeMembers = @($members | Select-Object processId,parentProcessId,name,processStartUtc,executablePath,fileVersion,fileVersionEvidence,pathLookupEvidence,cpuSeconds,workingSetBytes,privateBytes,commandLine,processObjectVisible)
    [pscustomobject]@{
        rootProcessId = $root.processId
        rootName = $root.name
        processIds = @($members.processId)
        processCount = $members.Count
        members = $treeMembers
        commandLines = @($members | Select-Object processId,name,commandLine)
        cpuSeconds = [Math]::Round((($members | Measure-Object cpuSeconds -Sum).Sum),3)
        workingSetBytes = [long](($members | Measure-Object workingSetBytes -Sum).Sum)
        privateBytes = [long](($members | Measure-Object privateBytes -Sum).Sum)
        complete = ($members.Count -gt 0 -and $incompleteMembers.Count -eq 0 -and $treeParentErrors.Count -eq 0 -and -not $rootVersionMissing)
        resourceComplete = ($members.Count -gt 0 -and $incompleteMembers.Count -eq 0 -and $treeParentErrors.Count -eq 0 -and -not $rootVersionMissing)
        metadataWarnings = @($metadataWarnings)
        identityMetadataComplete = ($metadataWarnings.Count -eq 0)
        ancestryErrors = @($treeParentErrors)
        rootVersionMissing = $rootVersionMissing
        incompleteMembers = @($incompleteMembers)
    }
}
$mir4Roots = @($matching | Where-Object name -match '(?i)mir4')
$mir4UniqueIds = [System.Collections.Generic.HashSet[int]]::new()
foreach($tree in @($trees | Where-Object { $_.rootName -match '(?i)mir4' })) { foreach($id in $tree.processIds) { [void]$mir4UniqueIds.Add([int]$id) } }
$mir4Unique = @($rows | Where-Object { $mir4UniqueIds.Contains([int]$_.processId) })
$benchmarkEdge = @($rows | Where-Object {
    $_.name -match '(?i)^msedge\.exe$' -and $_.commandLine -match '(?i)(?:^|\s)--user-data-dir=.?[^\s"]*plague_tree_profile_[0-9a-f]{32}'
})
if($BenchmarkUserDataDirectory){$benchmarkEdge=@($benchmarkEdge|Where-Object{$_.commandLine.IndexOf($BenchmarkUserDataDirectory,[StringComparison]::OrdinalIgnoreCase)-ge 0})}
$result = [ordered]@{
    collectedUtc = [DateTime]::UtcNow.ToString('o')
    identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    sessionId = (Get-Process -Id $PID).SessionId
    userInteractive = [Environment]::UserInteractive
    tempPath = $env:TEMP
    cimAvailable = ($null -eq $cimError -and $cim.Count -gt 0)
    cimError = $cimError
    processObjectCount = $processes.Count
    visibleProcessObjectCount = $processById.Count
    targetProcessCounts = [ordered]@{
        edge = @($matching | Where-Object name -match '(?i)^msedge\.exe$').Count
        mir4 = @($matching | Where-Object name -match '(?i)mir4').Count
        epicWebHelper = @($matching | Where-Object name -match '(?i)epicwebhelper').Count
    }
    targetProcessRows = $matching
    processTrees = @($trees)
    accounting = [ordered]@{
        processRows = 'Root-only observations; CPU is process lifetime TotalProcessorTime.'
        processTrees = 'Full descendant trees; nested MIR4G trees overlap their launcher tree and must not be summed together.'
        mir4Unique = 'Union of all MIR4 descendants by PID for this single snapshot; each process counted once.'
    }
    mir4Unique = [ordered]@{
        processIds = @($mir4UniqueIds)
        processCount = $mir4Unique.Count
        cpuSeconds = [Math]::Round((($mir4Unique | Measure-Object cpuSeconds -Sum).Sum),3)
        workingSetBytes = [long](($mir4Unique | Measure-Object workingSetBytes -Sum).Sum)
        privateBytes = [long](($mir4Unique | Measure-Object privateBytes -Sum).Sum)
    }
    benchmarkEdgeProcesses = $benchmarkEdge
    requestedBenchmarkUserDataDirectory = $BenchmarkUserDataDirectory
    limitations = if ($cimError) { @('CIM process enumeration failed; no process-tree result can be trusted.', 'Get-Process-only data is not equivalent because it has no parent PID or process command line.') } else { @() }
}
$json = $result | ConvertTo-Json -Depth 12
if ($OutputPath) {
    $full = [IO.Path]::GetFullPath($OutputPath)
    if (Test-Path -LiteralPath $full) { throw "Refusing to overwrite $full" }
    [IO.File]::WriteAllText($full,$json,[Text.UTF8Encoding]::new($false))
}
$json
