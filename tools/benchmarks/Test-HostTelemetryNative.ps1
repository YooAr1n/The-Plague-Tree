param([string]$EdgePath = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
Import-Module (Join-Path $here 'HostExecutableMetadata.psm1') -Force
$results = Join-Path $here 'results'
New-Item -ItemType Directory -Path $results -Force | Out-Null
$stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfffZ')
$output = Join-Path $results "native-host-diagnostic-$stamp.json"
$profile = Join-Path $env:TEMP "plague_tree_profile_native_$([guid]::NewGuid().ToString('N'))"
$edge = $null
$edgeRootPid = $null
$result = [ordered]@{ collectedUtc=[DateTime]::UtcNow.ToString('o'); testKind='read-only-native-host-diagnostic'; profileDirectory=$profile; cimAvailable=$false; mir4=$null; edge=$null; notes=@() }
try {
    $cimError = $null
    try { $cim = @(Get-CimInstance -ClassName Win32_Process -ErrorAction Stop); $result.cimAvailable = ($cim.Count -gt 0) }
    catch { $cimError = $_.Exception.Message; $cim = @() }
    if (-not $result.cimAvailable) { throw "Native CIM enumeration unavailable: $cimError" }
    $accessPath = Join-Path $here 'Test-LocalHostAccess.ps1'
    $accessJson = & $accessPath | Out-String
    $access = $accessJson | ConvertFrom-Json -ErrorAction Stop
    $mir4Rows = @($access.processTrees | Where-Object { $_.rootName -match '(?i)mir4' })
    $launcher = @($mir4Rows | Where-Object { $_.rootName -match '(?i)mir4launcher' } | Select-Object -First 1)
    $mir4g = @($mir4Rows | Where-Object { $_.rootName -match '(?i)^mir4g' })
    $mir4s = @($mir4Rows | Where-Object { $_.rootName -match '(?i)^mir4s' })
    $epic = @($launcher | Where-Object { $_.commandLines.name -match '(?i)epicwebhelper' })
    $result.mir4 = [ordered]@{ processCounts=$access.targetProcessCounts; launcherTrees=$launcher; mir4gTreeCount=$mir4g.Count; mir4sTrees=$mir4s; epicWebHelperDescendantCount=@($launcher.commandLines | Where-Object name -match '(?i)epicwebhelper').Count; uniqueCampaignSnapshot=$access.mir4Unique; overlappingPidCount=0 }
    if ($launcher.Count -and $mir4g.Count -ge 2) {
        $nested = [System.Collections.Generic.HashSet[int]]::new()
        foreach($tree in @($launcher)+@($mir4g)){foreach($id in $tree.processIds){[void]$nested.Add([int]$id)}}
        $sumCounts = (@($launcher)+@($mir4g) | Measure-Object processCount -Sum).Sum
        $result.mir4.overlappingPidCount = [int]$sumCounts - $nested.Count
        if ($result.mir4.overlappingPidCount -le 0) { throw 'Expected nested launcher/Mir4G tree overlap was not observed.' }
    } else { $result.notes += 'MIR4 launcher with two Mir4G processes was not present during this diagnostic.' }
    if (-not (Test-Path -LiteralPath $EdgePath -PathType Leaf)) { throw "Edge executable not found: $EdgePath" }
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0); $listener.Start(); $port = ([Net.IPEndPoint]$listener.LocalEndpoint).Port; $listener.Stop()
    New-Item -ItemType Directory -Path $profile | Out-Null
    $args = @("--remote-debugging-port=$port", "--user-data-dir=`"$profile`"", '--no-first-run', '--no-default-browser-check', '--headless=new', 'about:blank')
    $edge = Start-Process -FilePath $EdgePath -ArgumentList $args -PassThru -WindowStyle Hidden
    $deadline = [DateTime]::UtcNow.AddSeconds(20)
    $edgeCim = @()
    do {
        Start-Sleep -Milliseconds 250
        $all = @(Get-CimInstance -ClassName Win32_Process -ErrorAction Stop)
        $edgeCim = @($all | Where-Object { $_.Name -match '(?i)^msedge\.exe$' -and $_.CommandLine -and $_.CommandLine.IndexOf($profile,[StringComparison]::OrdinalIgnoreCase) -ge 0 })
        $root = @($edgeCim | Where-Object { $_.CommandLine -notmatch '(?i)(?:^|\s)--type=' } | Select-Object -First 1)
        if ($root.Count) { $edgeRootPid = [int]$root[0].ProcessId; break }
    } while ([DateTime]::UtcNow -lt $deadline)
    if (-not $edgeRootPid) { throw 'Could not identify the launched Edge root by its exact disposable --user-data-dir.' }
    $treeIds = [System.Collections.Generic.HashSet[int]]::new(); [void]$treeIds.Add($edgeRootPid)
    do { $added=$false; foreach($p in $all){if($treeIds.Contains([int]$p.ParentProcessId)-and $treeIds.Add([int]$p.ProcessId)){$added=$true}} } while($added)
    $edgeRows = foreach($id in $treeIds){
        $w=@($all|Where-Object{[int]$_.ProcessId -eq $id}|Select-Object -First 1);$p=Get-Process -Id $id -ErrorAction SilentlyContinue
        $start=$null;$cimStart=$null;$cpu=$null;$working=$null;$private=$null;$path=$null;$version=$null;$pathEvidence=$null;$versionEvidence=$null;$missing=[System.Collections.Generic.List[string]]::new();$warnings=[System.Collections.Generic.List[string]]::new()
        if(-not $p){$missing.Add('Get-Process object unavailable (terminated or inaccessible).')}else{try{$start=$p.StartTime.ToUniversalTime().ToString('o')}catch{$missing.Add('Process start identity unavailable.')};try{$cpu=[double]$p.TotalProcessorTime.TotalSeconds}catch{$missing.Add('CPU unavailable.')};try{$working=[long]$p.WorkingSet64;$private=[long]$p.PrivateMemorySize64}catch{$missing.Add('Memory unavailable.')}}
        if($w.Count){$pathEvidence=Get-ExecutablePathEvidence -ProcessId $id -CimProcess $w[0] -ProcessObject $p;$path=[string]$pathEvidence.selectedPath;$cimStart=$pathEvidence.cimCreationTimeUtc;if($pathEvidence.status -ne 'identity-corroborated'){$missing.Add("Executable identity lookup status: $($pathEvidence.status).")};if(-not $cimStart){$missing.Add('CIM process creation time unavailable.')};if([int]$w[0].ProcessId -eq $edgeRootPid){if([string]::IsNullOrWhiteSpace([string]$w[0].CommandLine)-or$w[0].CommandLine.IndexOf($profile,[StringComparison]::OrdinalIgnoreCase)-lt 0){$missing.Add('Root command line is unavailable or does not contain exact disposable profile path.')}}elseif([string]::IsNullOrWhiteSpace([string]$w[0].CommandLine)){$warnings.Add('Command line unavailable; descendant is attributed through its validated parent chain and start identity.')}}else{$missing.Add('CIM process row disappeared during snapshot.')}
        if($path){$versionEvidence=Get-ExecutableVersionEvidence -Path $path;$version=[string]$versionEvidence.selectedVersion;if($versionEvidence.status -notin @('string-version','fixed-version-only')){$missing.Add("Executable version status: $($versionEvidence.status).")}}else{$missing.Add('Executable path unavailable.')}
        [pscustomobject]@{pid=$id;parentProcessId=$(if($w.Count){[int]$w[0].ParentProcessId}else{$null});name=$(if($w.Count){$w[0].Name}else{$null});processStartUtc=$start;cimProcessStartUtc=$cimStart;executablePath=$path;pathLookupEvidence=$pathEvidence;fileVersion=$version;fileVersionEvidence=$versionEvidence;cpuSeconds=$cpu;workingSetBytes=$working;privateBytes=$private;metadataWarnings=$warnings.ToArray();missing=$missing.ToArray()}
    }
    foreach($processRow in $edgeRows){if($processRow.pid -ne $edgeRootPid -and -not $treeIds.Contains([int]$processRow.parentProcessId)){$processRow.missing=@($processRow.missing+'Parent PID is outside the validated disposable Edge tree.')}}
    $rootRow=@($edgeRows|Where-Object pid -eq $edgeRootPid|Select-Object -First 1)
    $result.edge=[ordered]@{ rootPid=$edgeRootPid;parentProcessId=$rootRow[0].parentProcessId;executablePath=$rootRow[0].executablePath;fileVersion=$rootRow[0].fileVersion;processStartUtc=$rootRow[0].processStartUtc;userDataDirectory=$profile;devToolsPort=$port;processCount=$treeIds.Count;processes=@($edgeRows);complete=(@($edgeRows|Where-Object{$_.missing.Count}).Count -eq 0);matchingCimRows=$edgeCim.Count }
    if(-not $result.edge.complete){$result.notes += 'Disposable Edge tree was identified but one or more per-process fields were unavailable; inspect each missing[] list.'}
} catch {
    $result.error = $_.Exception.Message
} finally {
    if($edge){
        $ownedRoot=if($edgeRootPid){$edgeRootPid}else{$edge.Id}
        try {
            $stillOwned=Get-CimInstance -ClassName Win32_Process -Filter "ProcessId=$ownedRoot" -ErrorAction Stop
            if($stillOwned -and $stillOwned.CommandLine -and $stillOwned.CommandLine.IndexOf($profile,[StringComparison]::OrdinalIgnoreCase)-ge 0){& taskkill.exe /PID $ownedRoot /T /F 2>$null | Out-Null}
            else{$result.notes += 'Edge cleanup skipped because the tracked PID no longer proves the unique disposable profile identity.'}
        } catch {$result.notes += "Edge cleanup skipped because current process identity could not be verified: $($_.Exception.Message)"}
    }
    if(Test-Path -LiteralPath $profile){Remove-Item -LiteralPath $profile -Recurse -Force -ErrorAction SilentlyContinue}
}
$json=$result|ConvertTo-Json -Depth 20
if(Test-Path -LiteralPath $output){throw "Refusing to overwrite diagnostic evidence: $output"}
[IO.File]::WriteAllText($output,$json,[Text.UTF8Encoding]::new($false))
Write-Host "Native host diagnostic retained: $output"
$json
if($result.error){exit 1}
