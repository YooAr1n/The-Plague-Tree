param(
    [Parameter(Mandatory)][string]$StopFile,
    [Parameter(Mandatory)][string]$OutputPath,
    [int]$SampleIntervalMilliseconds = 1000,
    [int]$MaximumSeconds = 1800
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'HostExecutableMetadata.psm1') -Force
$rows = [System.Collections.Generic.List[object]]::new()
$previous = @{}
$initial = @{}
$identityHistory = @{}
$executableEvidenceCache = @{}
$cimAvailable = $true
$cimError = $null
$watch = [Diagnostics.Stopwatch]::StartNew()
$lastSeconds = 0.0
[Console]::WriteLine('READY')
while (-not (Test-Path -LiteralPath $StopFile) -and $watch.Elapsed.TotalSeconds -lt $MaximumSeconds) {
    Start-Sleep -Milliseconds $SampleIntervalMilliseconds
    $now = $watch.Elapsed.TotalSeconds
    $elapsed = [Math]::Max(0.001, $now - $lastSeconds)
    try { $cim = @(Get-CimInstance Win32_Process -ErrorAction Stop) }
    catch {
        $cim = @(); $cimAvailable = $false
        if (-not $cimError) { $cimError = $_.Exception.Message }
    }
    $byId = @{}; foreach ($entry in $cim) { $byId[[int]$entry.ProcessId] = $entry }
    $harnessPids = [System.Collections.Generic.HashSet[int]]::new([int[]]@($PID))
    if ($byId.ContainsKey($PID) -and $byId[$PID].ParentProcessId) { [void]$harnessPids.Add([int]$byId[$PID].ParentProcessId) }
    $addedHarness = $true
    while ($addedHarness) {
        $addedHarness = $false
        foreach ($entry in $cim) {
            $cid = [int]$entry.ProcessId; $cpid = [int]$entry.ParentProcessId
            if ($harnessPids.Contains($cpid) -and -not $harnessPids.Contains($cid)) { [void]$harnessPids.Add($cid); $addedHarness = $true }
        }
    }
    $current = @(Get-Process -ErrorAction SilentlyContinue)
    $processById = @{}; foreach ($p in $current) { $processById[[int]$p.Id] = $p }
    $cpuById = @{}; foreach ($p in $current) { if ($null -ne $p.CPU) { $cpuById[[int]$p.Id] = [double]$p.CPU } }
    $rowsForSample = [System.Collections.Generic.List[object]]::new()
    foreach ($p in $current) {
        if ($null -eq $p.CPU) { continue }
        $id = [int]$p.Id; $cpu = [double]$p.CPU
        $startUtc = $null; try { $startUtc = $p.StartTime.ToUniversalTime().ToString('o') } catch { }
        $identityKey = "$id|$startUtc"
        $old = if ($startUtc -and $previous.ContainsKey($identityKey)) { $previous[$identityKey] } else { $cpu }
        if ($startUtc -and -not $initial.ContainsKey($identityKey)) { $initial[$identityKey] = $cpu }
        $cores = [Math]::Max(0, ($cpu - $old) / $elapsed)
        $item = $byId[$id]
        $name = [string]$p.ProcessName
        $isMir4 = $name -match '(?i)^mir4(?:launcher|g|s)$'
        $isBrowser = $name -match '(?i)^msedge$'
        $isEpicWebHelper = $name -match '(?i)^epicwebhelper$'
        $profileMatch = if($item -and $item.CommandLine){[regex]::Match([string]$item.CommandLine,'(?i)--user-data-dir=(?:"([^"]*plague_tree_profile_[0-9a-f]{32}[^\"]*)"|([^\s"]*plague_tree_profile_[0-9a-f]{32}[^\s"]*))')}else{$null}
        $profilePath = if($profileMatch -and $profileMatch.Success){if($profileMatch.Groups[1].Success){$profileMatch.Groups[1].Value}else{$profileMatch.Groups[2].Value}}else{$null}
        $isOwned = -not [string]::IsNullOrWhiteSpace($profilePath)
        $parentId = if($item){[int]$item.ParentProcessId}else{$null}
        $exePath = if($item -and -not [string]::IsNullOrWhiteSpace([string]$item.ExecutablePath)){[string]$item.ExecutablePath}else{try{[string]$p.Path}catch{$null}}
        $cimStartUtc = $null
        try { if($item -and $item.CreationDate){$cimStartUtc=([datetime]$item.CreationDate).ToUniversalTime().ToString('o')} } catch { }
        $identityIssue = $null
        if($identityHistory.ContainsKey($id)){
            $priorIdentity=$identityHistory[$id]
            if($priorIdentity.start -ne $startUtc){$identityIssue='PID reused between samples; process start identity changed.'}
            elseif($priorIdentity.parent -ne $parentId){$identityIssue='Parent process relationship changed for the same process start identity.'}
        }
        $identityHistory[$id]=@{start=$startUtc;parent=$parentId}
        $row = [ordered]@{ pid=$id; processStartUtc=$startUtc; cimProcessStartUtc=$cimStartUtc; parentProcessId=$parentId; name=$name; executablePath=$exePath; cores=$cores; cpuSeconds=$cpu; workingSetBytes=[double]$p.WorkingSet64; privateBytes=[double]$p.PrivateMemorySize64; owned=[bool]$isOwned; harness=[bool]$harnessPids.Contains($id); mir4=[bool]$isMir4; identityIssue=$identityIssue }
        if ($isMir4 -or $isBrowser -or $isEpicWebHelper) {
            $row.commandLine = if($item){[string]$item.CommandLine}else{$null}
            if($startUtc){
                if(-not $executableEvidenceCache.ContainsKey($identityKey)){
                    $pathEvidence=Get-ExecutablePathEvidence -ProcessId $id -CimProcess $item -ProcessObject $p
                    $versionEvidence=if($pathEvidence.selectedPath){Get-ExecutableVersionEvidence -Path $pathEvidence.selectedPath}else{$null}
                    $executableEvidenceCache[$identityKey]=@{path=$pathEvidence;version=$versionEvidence}
                }
                $cached=$executableEvidenceCache[$identityKey];$exePath=[string]$cached.path.selectedPath
                $row.pathLookupEvidence=$cached.path;$row.fileVersionEvidence=$cached.version;$row.executablePath=$exePath
                $row.version=if($cached.version){[string]$cached.version.selectedVersion}else{$null}
                $row.versionError=if($cached.version -and -not $cached.version.selectedVersion){[string]$cached.version.status}else{$null}
            }else{$row.pathLookupEvidence=$null;$row.fileVersionEvidence=$null;$row.executablePath=$null;$row.version=$null;$row.versionError='Process start identity unavailable; executable lookup cannot be safely cached.'}
        }
        if ($isOwned) { $row.benchmarkUserDataDirectory=$profilePath; $row.browserFileVersion=$row.version; $row.browserVersionEvidence=$row.fileVersionEvidence }
        $rowsForSample.Add([pscustomobject]$row)
        if($startUtc){$previous[$identityKey] = $cpu}
    }
    $processBySampleId = @{}; foreach ($r in $rowsForSample) { $processBySampleId[[int]$r.pid] = $r }
    $mir4Roots = @($cim | Where-Object { [string]$_.Name -match '(?i)^Mir4(?:Launcher|G|S)\.exe$' })
    $sampleTrees = [System.Collections.Generic.List[object]]::new()
    $mir4Union = [System.Collections.Generic.HashSet[int]]::new()
    foreach ($root in $mir4Roots) {
        $ids = [System.Collections.Generic.HashSet[int]]::new(); [void]$ids.Add([int]$root.ProcessId)
        do { $added=$false; foreach ($entry in $cim) { if ($ids.Contains([int]$entry.ParentProcessId) -and $ids.Add([int]$entry.ProcessId)) { $added=$true } } } while ($added)
        foreach ($id in $ids) { [void]$mir4Union.Add($id) }
        $missing=@(foreach($id in $ids){ if(-not $processBySampleId.ContainsKey($id)){[int]$id} })
        $treeRows=@(foreach($id in $ids){if($processBySampleId.ContainsKey($id)){$processBySampleId[$id]}})
        $reasons=[System.Collections.Generic.List[string]]::new();$warnings=[System.Collections.Generic.List[string]]::new()
        if(-not $cimAvailable){$reasons.Add('CIM process ancestry unavailable.')}
        if($missing.Count){$reasons.Add('CIM descendant absent from contemporaneous Get-Process snapshot.')}
        if(@($treeRows|Where-Object{$null -eq $_.cores -or [double]::IsNaN([double]$_.cores) -or [double]::IsInfinity([double]$_.cores)}).Count){$reasons.Add('CPU delta unavailable for one or more descendants.')}
        if(@($treeRows|Where-Object{$null -eq $_.workingSetBytes -or $null -eq $_.privateBytes}).Count){$reasons.Add('Memory measurement unavailable for one or more descendants.')}
        if(@($treeRows|Where-Object{[string]::IsNullOrWhiteSpace($_.processStartUtc) -or [string]::IsNullOrWhiteSpace($_.cimProcessStartUtc)}).Count){$reasons.Add('Process start identity or CIM creation-time corroboration unavailable.')}
        foreach($member in $treeRows){if($member.processStartUtc -and $member.cimProcessStartUtc){try{if([Math]::Abs(([datetime]$member.processStartUtc-[datetime]$member.cimProcessStartUtc).TotalSeconds)-gt 1){$reasons.Add("Process start identity disagrees with CIM creation time for PID $($member.pid).")}}catch{$reasons.Add("Process start identity could not be reconciled for PID $($member.pid).")}}}
        if(@($treeRows|Where-Object{$_.identityIssue}).Count){$reasons.Add('PID reuse or parent relationship changed between samples.')}
        if(@($treeRows|Where-Object{$_.parentProcessId -le 0}).Count){$reasons.Add('Parent process identity unavailable.')}
        foreach($id in $ids){if($id -ne [int]$root.ProcessId -and -not $ids.Contains([int]$processBySampleId[$id].parentProcessId)){$reasons.Add("Descendant parent is outside the validated root tree: $id.")}}
        $rootRow=if($processBySampleId.ContainsKey([int]$root.ProcessId)){$processBySampleId[[int]$root.ProcessId]}else{$null}
        $rootLeaf=if($rootRow -and $rootRow.executablePath){[IO.Path]::GetFileName($rootRow.executablePath)}else{''}
        if(-not $rootRow -or $rootLeaf -ine [string]$root.Name){$reasons.Add('MIR4 root executable path does not corroborate its CIM executable name.')}
        if(-not $rootRow.version -or -not $rootRow.fileVersionEvidence -or $rootRow.fileVersionEvidence.status -notin @('string-version','fixed-version-only')){$reasons.Add('MIR4 root executable version unavailable or unproven.')}
        if(-not $rootRow.pathLookupEvidence -or $rootRow.pathLookupEvidence.status -ne 'identity-corroborated'){$reasons.Add('MIR4 root path sources do not corroborate executable and start identity.')}
        foreach($member in $treeRows){$leaf=if($member.executablePath){[IO.Path]::GetFileName($member.executablePath)}else{''};if(-not $leaf -or $leaf -ine "$($member.name).exe"){$reasons.Add("Process executable path/name mismatch for PID $($member.pid).")};if(-not $member.pathLookupEvidence -or $member.pathLookupEvidence.status -ne 'identity-corroborated'){$reasons.Add("Executable path sources do not corroborate PID $($member.pid).")}}
        if(@($treeRows|Where-Object{$_.identityIssue}).Count){$reasons.Add('Process identity or parent changed during sampling.')}
        foreach($member in $treeRows){if([string]::IsNullOrWhiteSpace($member.commandLine)){$warnings.Add("Command line unavailable for PID $($member.pid); resource accounting uses validated parent ancestry and process-start identity.")}}
        $treeMembers=@(foreach($id in $ids){$cimMember=$byId[$id];$procMember=$processBySampleId[$id];if($procMember){[pscustomobject]@{pid=[int]$id;processStartUtc=$procMember.processStartUtc;cimProcessStartUtc=$procMember.cimProcessStartUtc;parentProcessId=$procMember.parentProcessId;name=$procMember.name;executablePath=$procMember.executablePath;pathLookupEvidence=$procMember.pathLookupEvidence;fileVersion=$procMember.version;fileVersionEvidence=$procMember.fileVersionEvidence;commandLine=$(if($cimMember){[string]$cimMember.CommandLine}else{$null});cpuMs=[Math]::Round($procMember.cores*$elapsed*1000,2);workingSetBytes=$procMember.workingSetBytes;privateBytes=$procMember.privateBytes}}})
        $sampleTrees.Add([pscustomobject]@{available=$cimAvailable;rootPid=[int]$root.ProcessId;rootParentProcessId=[int]$root.ParentProcessId;rootIdentity=([IO.Path]::GetFileNameWithoutExtension([string]$root.Name));rootExecutablePath=$(if($rootRow){$rootRow.executablePath}else{$null});rootPathLookupEvidence=$(if($rootRow){$rootRow.pathLookupEvidence}else{$null});rootVersion=$(if($rootRow){$rootRow.version}else{$null});rootVersionEvidence=$(if($rootRow){$rootRow.fileVersionEvidence}else{$null});pids=@($ids);processCount=$ids.Count;processes=$treeMembers;complete=($cimAvailable -and $reasons.Count -eq 0);incompleteReasons=@($reasons|Select-Object -Unique);metadataWarnings=@($warnings|Select-Object -Unique)})
    }
    $uniqueRows=@(foreach($id in $mir4Union){if($processBySampleId.ContainsKey($id)){$processBySampleId[$id]}})
    $uniqueComplete=($cimAvailable -and $sampleTrees.Count -gt 0 -and @($sampleTrees|Where-Object{-not $_.complete}).Count -eq 0)
    $uniqueCpuMs=if($uniqueComplete){[Math]::Round((($uniqueRows|Measure-Object -Property cores -Sum).Sum)*$elapsed*1000,2)}else{$null}
    $uniqueWorking=if($uniqueComplete){[long](($uniqueRows|Measure-Object -Property workingSetBytes -Sum).Sum)}else{$null}
    $uniquePrivate=if($uniqueComplete){[long](($uniqueRows|Measure-Object -Property privateBytes -Sum).Sum)}else{$null}
    $edgeRoots=@($rowsForSample|Where-Object{$_.owned -and $_.commandLine -notmatch '(?i)(?:^|\s)--type='})
    $edgeTrees=[System.Collections.Generic.List[object]]::new()
    foreach($edgeRoot in $edgeRoots){$ids=[System.Collections.Generic.HashSet[int]]::new();[void]$ids.Add([int]$edgeRoot.pid);do{$added=$false;foreach($entry in $cim){if($ids.Contains([int]$entry.ParentProcessId)-and $ids.Add([int]$entry.ProcessId)){$added=$true}}}while($added);$members=@(foreach($id in $ids){if($processBySampleId.ContainsKey($id)){$processBySampleId[$id]}});$missing=@(foreach($id in $ids){if(-not $processBySampleId.ContainsKey($id)){[int]$id}});$why=[System.Collections.Generic.List[string]]::new();if(-not $cimAvailable){$why.Add('CIM process ancestry unavailable.')};if($missing.Count){$why.Add('CIM descendant absent from contemporaneous Get-Process snapshot.')};if(@($members|Where-Object{[string]::IsNullOrWhiteSpace($_.processStartUtc)}).Count){$why.Add('Process start identity unavailable.')};if(@($members|Where-Object{$null -eq $_.workingSetBytes -or $null -eq $_.privateBytes -or $null -eq $_.cpuSeconds}).Count){$why.Add('CPU or memory telemetry missing.')};$edgeTrees.Add([pscustomobject]@{rootPid=[int]$edgeRoot.pid;parentProcessId=$edgeRoot.parentProcessId;processStartUtc=$edgeRoot.processStartUtc;executablePath=$edgeRoot.executablePath;fileVersion=$edgeRoot.browserFileVersion;userDataDirectory=$edgeRoot.benchmarkUserDataDirectory;processCount=$ids.Count;pids=@($ids);processes=$members;complete=($cimAvailable -and $why.Count -eq 0);incompleteReasons=$why.ToArray()})}
    $sample = [ordered]@{ atUtc=[DateTime]::UtcNow.ToString('o'); seconds=$elapsed; processTreeAvailable=($cim.Count -gt 0); processes=@($rowsForSample); mir4=@($rowsForSample | Where-Object mir4 | ForEach-Object pid); mir4Trees=@($sampleTrees); mir4Unique=[ordered]@{complete=$uniqueComplete;processCount=$mir4Union.Count;pids=@($mir4Union);cpuMs=$uniqueCpuMs;workingSetBytes=$uniqueWorking;privateBytes=$uniquePrivate;incompleteReasons=@($sampleTrees|Where-Object{-not $_.complete}|ForEach-Object{$_.incompleteReasons})};benchmarkEdgeTrees=@($edgeTrees) }
    $rows.Add([pscustomobject]$sample)
    $lastSeconds = $now
}

$mir4Groups = @($rows | ForEach-Object { $_.processes | Where-Object mir4 } | Group-Object pid)
$finalRowsById = @{}; if($rows.Count){foreach($entry in $rows[-1].processes){$finalRowsById[[int]$entry.pid]=$entry}}
$mir4 = foreach ($group in $mir4Groups) {
    $entries = @($group.Group); $last = $entries[-1]; $pidValue = [int]$group.Name
    $descendants = [System.Collections.Generic.HashSet[int]]::new(); [void]$descendants.Add($pidValue)
    do { $added=$false; foreach ($p in $cim) { if ($descendants.Contains([int]$p.ParentProcessId) -and $descendants.Add([int]$p.ProcessId)) { $added=$true } } } while ($added)
    $treeCpu = 0.0
    foreach ($id in $descendants) { if ($cpuById.ContainsKey($id) -and $finalRowsById.ContainsKey($id)) { $key="$id|$($finalRowsById[$id].processStartUtc)"; if($initial.ContainsKey($key)){$treeCpu += [Math]::Max(0, $cpuById[$id] - $initial[$key])} } }
    $treeWorking=0L; $treePrivate=0L; $treeComplete=$cimAvailable; $missingIds=[System.Collections.Generic.List[int]]::new(); $missingCpu=[System.Collections.Generic.List[int]]::new(); $missingMemory=[System.Collections.Generic.List[int]]::new(); $missingStart=[System.Collections.Generic.List[int]]::new()
    foreach ($id in $descendants) {
        if($processById.ContainsKey($id)){$treeWorking += [long]$processById[$id].WorkingSet64;$treePrivate += [long]$processById[$id].PrivateMemorySize64}else{$treeComplete=$false;$missingIds.Add($id)}
        $cpuKey=if($finalRowsById.ContainsKey($id)){"$id|$($finalRowsById[$id].processStartUtc)"}else{$null}
        if(-not $cpuById.ContainsKey($id) -or -not $cpuKey -or -not $initial.ContainsKey($cpuKey)){$treeComplete=$false;$missingCpu.Add($id)}
        if(-not $processById.ContainsKey($id) -or $null -eq $processById[$id].WorkingSet64 -or $null -eq $processById[$id].PrivateMemorySize64){$treeComplete=$false;$missingMemory.Add($id)}
        if(-not $finalRowsById.ContainsKey($id) -or [string]::IsNullOrWhiteSpace($finalRowsById[$id].processStartUtc) -or [string]::IsNullOrWhiteSpace($finalRowsById[$id].cimProcessStartUtc)){$treeComplete=$false;$missingStart.Add($id)}
        elseif($finalRowsById[$id].processStartUtc -and $finalRowsById[$id].cimProcessStartUtc){try{if([Math]::Abs(([datetime]$finalRowsById[$id].processStartUtc-[datetime]$finalRowsById[$id].cimProcessStartUtc).TotalSeconds)-gt 1){$treeComplete=$false;$missingStart.Add($id)}}catch{$treeComplete=$false;$missingStart.Add($id)}}
    }
    $treeMembers=@(foreach($id in $descendants){if($processById.ContainsKey($id) -and $finalRowsById.ContainsKey($id)){$p=$processById[$id];$sampleRow=$finalRowsById[$id];$key="$id|$($sampleRow.processStartUtc)";[pscustomobject]@{pid=$id;processStartUtc=$sampleRow.processStartUtc;cimProcessStartUtc=$sampleRow.cimProcessStartUtc;parentProcessId=$sampleRow.parentProcessId;name=$sampleRow.name;executablePath=$sampleRow.executablePath;pathLookupEvidence=$sampleRow.pathLookupEvidence;fileVersion=$sampleRow.version;fileVersionEvidence=$sampleRow.fileVersionEvidence;commandLine=$sampleRow.commandLine;identityIssue=$sampleRow.identityIssue;cpuMs=$(if($initial.ContainsKey($key)){[Math]::Round(([double]$p.CPU-$initial[$key])*1000,2)}else{$null});workingSetBytes=[long]$p.WorkingSet64;privateBytes=[long]$p.PrivateMemorySize64}}})
    $treeReasons=[System.Collections.Generic.List[string]]::new();if(-not $cimAvailable){$treeReasons.Add('CIM process ancestry unavailable.')};if($missingIds.Count){$treeReasons.Add('CIM descendants absent from final Get-Process snapshot.')};if($missingCpu.Count){$treeReasons.Add('CPU time missing for one or more descendants.')};if($missingMemory.Count){$treeReasons.Add('Working-set or private-memory value missing for one or more descendants.')};if($missingStart.Count){$treeReasons.Add('Process start identity missing or disagrees with CIM creation time.')};$rootLeaf=if($last.executablePath){[IO.Path]::GetFileName($last.executablePath)}else{''};if(-not $rootLeaf -or $rootLeaf -ine "$($last.name).exe" -or -not $last.version -or -not $last.fileVersionEvidence -or $last.fileVersionEvidence.status -notin @('string-version','fixed-version-only')){$treeComplete=$false;$treeReasons.Add('MIR4 root executable path or version unavailable/inconsistent/unproven.')};if(-not $last.pathLookupEvidence -or $last.pathLookupEvidence.status -ne 'identity-corroborated'){$treeComplete=$false;$treeReasons.Add('MIR4 root executable path sources do not corroborate process identity.')};if(@($treeMembers|Where-Object{[string]::IsNullOrWhiteSpace($_.executablePath) -or [string]::IsNullOrWhiteSpace($_.name) -or $_.parentProcessId -le 0 -or [IO.Path]::GetFileName($_.executablePath) -ine "$($_.name).exe" -or $_.pathLookupEvidence.status -ne 'identity-corroborated'}).Count){$treeComplete=$false;$treeReasons.Add('Process executable identity or parent ancestry incomplete.')};foreach($member in $treeMembers){if($member.pid -ne $pidValue -and -not $descendants.Contains([int]$member.parentProcessId)){$treeComplete=$false;$treeReasons.Add("Descendant parent outside validated tree: $($member.pid).")};if($member.identityIssue){$treeComplete=$false;$treeReasons.Add('PID reuse or parent relationship changed during sampling.')}}
    $warnings=@(foreach($member in $treeMembers){if(-not $member.commandLine){"Command line unavailable for PID $($member.pid); retained as an optional metadata warning."}})
    [pscustomobject]@{ pid=$pidValue; identity=$last.name; version=$last.version; executablePath=$last.executablePath; pathLookupEvidence=$last.pathLookupEvidence; fileVersionEvidence=$last.fileVersionEvidence; versionError=$last.versionError; processStartUtc=$last.processStartUtc; parentProcessId=$last.parentProcessId; cpuMs=[Math]::Round((($entries[-1].cpuSeconds - $entries[0].cpuSeconds)*1000),1); privateBytes=$last.privateBytes; workingSetBytes=$last.workingSetBytes; commandLine=$last.commandLine; processTree=@{available=$cimAvailable;complete=$treeComplete;rootPid=$pidValue;rootParentProcessId=$last.parentProcessId;rootIdentity=$last.name;rootExecutablePath=$last.executablePath;rootPathLookupEvidence=$last.pathLookupEvidence;rootVersion=$last.version;rootVersionEvidence=$last.fileVersionEvidence;incompleteReasons=@($treeReasons|Select-Object -Unique);metadataWarnings=$warnings;missingProcessIds=@($missingIds);missingCpuIds=@($missingCpu);missingMemoryIds=@($missingMemory);missingStartIdentityIds=@($missingStart);processCount=$(if($cimAvailable){$descendants.Count}else{$null});pids=$(if($cimAvailable){@($descendants)}else{@()});processes=$treeMembers;cpuMs=$(if($cimAvailable){[Math]::Round($treeCpu*1000,1)}else{$null});workingSetBytes=$(if($treeComplete){$treeWorking}else{$null});privateBytes=$(if($treeComplete){$treePrivate}else{$null})} }
}
$result = [ordered]@{ complete=($watch.Elapsed.TotalSeconds -lt $MaximumSeconds -and $cimAvailable -and $rows.Count -gt 0); processTreeAvailable=$cimAvailable; processTreeError=$cimError; sampledWallSeconds=[Math]::Round($watch.Elapsed.TotalSeconds,3); sampleCount=$rows.Count; samples=@($rows); mir4=@($mir4); method='One-second Get-Process CPU deltas and memory snapshots; Win32_Process identity/tree where available; collector runs outside game process.' }
$json = $result | ConvertTo-Json -Depth 12
$partial = "$OutputPath.$([guid]::NewGuid().ToString('N')).partial"
[IO.File]::WriteAllText($partial,$json,[Text.UTF8Encoding]::new($false)); $null=Get-Content -LiteralPath $partial -Raw | ConvertFrom-Json -ErrorAction Stop
if (Test-Path -LiteralPath $OutputPath) { throw "Refusing to overwrite host telemetry: $OutputPath" }
[IO.File]::Move($partial,$OutputPath)
