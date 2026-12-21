param(
    [int]$WarmupSeconds = 10,
    [int]$SampleSeconds = 30,
    [int]$DiagnosticSeconds = 10,
    [string]$FixturePath,
    [string]$OutputPath,
    [switch]$CorrectnessCheck,
    [switch]$BulkAttribution,
    [switch]$UiInteraction,
    [switch]$Headed,
    [string]$BrowserPath,
    [int]$RunTimeoutSeconds = 180
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
. (Join-Path $PSScriptRoot 'Profile-PlagueTree.Lifecycle.ps1')
if ($WarmupSeconds -lt 0 -or $WarmupSeconds -gt 600) { throw 'WarmupSeconds must be between 0 and 600.' }
if ($SampleSeconds -lt 5 -or $SampleSeconds -gt 600) { throw 'SampleSeconds must be between 5 and 600.' }
if ($DiagnosticSeconds -lt 1 -or $DiagnosticSeconds -gt 300) { throw 'DiagnosticSeconds must be between 1 and 300.' }
if ($RunTimeoutSeconds -lt 30 -or $RunTimeoutSeconds -gt 1800) { throw 'RunTimeoutSeconds must be between 30 and 1800.' }
if ($CorrectnessCheck -and -not $FixturePath) { throw 'CorrectnessCheck requires a disposable fixture path.' }
if ($BulkAttribution -and -not $FixturePath) { throw 'BulkAttribution requires a disposable fixture path.' }
$repoRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$nodeScript = Join-Path $PSScriptRoot 'profile-plague-tree.cjs'
$node = (Get-Command node -ErrorAction Stop).Source
$pythonCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $pythonCmd) { $pythonCmd = Get-Command py -ErrorAction Stop }
$python = $pythonCmd.Source
$nodeMajor = [int]((& $node --version).Trim().TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 22) { throw "Node.js 22+ is required (found $(& $node --version)); the profiler uses its built-in WebSocket client." }
if (-not (Test-Path $nodeScript)) { throw "Missing profiler helper: $nodeScript" }

$browserCandidates = @(
    (Get-Command msedge -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
    'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
    'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
    'C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe',
    (Join-Path $env:LOCALAPPDATA 'BraveSoftware\Brave-Browser\Application\brave.exe')
) | Where-Object { $_ -and (Test-Path $_) }
if ($BrowserPath) {
    $browser = [IO.Path]::GetFullPath($BrowserPath)
    if (-not (Test-Path -LiteralPath $browser -PathType Leaf)) { throw "Requested Chromium browser executable does not exist: $browser" }
} else {
    if (-not $browserCandidates) { throw 'Microsoft Edge or Brave was not found. Supply -BrowserPath with an already-installed Chromium executable.' }
    $browser = $browserCandidates[0]
}

function Get-FreeLoopbackPort {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
    $listener.Start()
    $port = ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
    $listener.Stop()
    return $port
}

function Stop-TrackedBrowserProcesses([System.Collections.Generic.HashSet[int]]$ProcessIds) {
    $killers = [System.Collections.Generic.List[System.Diagnostics.Process]]::new()
    foreach ($processId in $ProcessIds) {
        $liveProcess = Get-Process -Id $processId -ErrorAction SilentlyContinue
        if ($liveProcess) {
            try { $killers.Add((Start-Process -FilePath 'taskkill.exe' -ArgumentList @('/PID', "$processId", '/T', '/F') -PassThru -WindowStyle Hidden)) }
            catch { }
        }
    }
    $cleanupDeadline = [DateTime]::UtcNow.AddSeconds(5)
    foreach ($killer in $killers) {
        $remaining = [Math]::Max(0, [int]($cleanupDeadline - [DateTime]::UtcNow).TotalMilliseconds)
        if ($remaining -gt 0) { $null = $killer.WaitForExit($remaining) }
        if (-not $killer.HasExited) { Stop-Process -Id $killer.Id -Force -ErrorAction SilentlyContinue }
    }
}

$httpPort = Get-FreeLoopbackPort
$debugPort = Get-FreeLoopbackPort
while ($debugPort -eq $httpPort) { $debugPort = Get-FreeLoopbackPort }
$runId = [guid]::NewGuid().ToString('N')
$tempRoot = Join-Path $env:TEMP "plague_tree_profile_$runId"
$profileDir = Join-Path $tempRoot 'browser_profile'
$statePath = Join-Path $tempRoot 'phase.json'
$resultPath = Join-Path $tempRoot 'result.json'
$helperOut = Join-Path $tempRoot 'helper.out'
$helperErr = Join-Path $tempRoot 'helper.err'
$browserOut = Join-Path $tempRoot 'browser.out'
$browserErr = Join-Path $tempRoot 'browser.err'
$serverOut = Join-Path $tempRoot 'server.out'
$serverErr = Join-Path $tempRoot 'server.err'
$fixtureArg = @()
$preserveTempRootOnFailure = $false

New-Item -ItemType Directory -Path $tempRoot | Out-Null
try {
    Write-Host "[PlagueTree profiler] Preparing loopback server and disposable browser profile."
    if ($FixturePath) {
        if (-not (Test-Path -LiteralPath $FixturePath -PathType Leaf)) { throw "Fixture not found: $FixturePath" }
        $fixture = Get-Content -LiteralPath $FixturePath -Raw | ConvertFrom-Json
        if ($fixture.player) { $fixturePlayer = $fixture.player; $fixtureOptions = $fixture.options }
        else { $fixturePlayer = $fixture; $fixtureOptions = $null }
        $seed = [ordered]@{ player = $fixturePlayer; options = $fixtureOptions } | ConvertTo-Json -Depth 100 -Compress
        $seedPath = Join-Path $tempRoot 'fixture.json'
        [System.IO.File]::WriteAllText($seedPath, $seed, [System.Text.UTF8Encoding]::new($false))
        $fixtureArg = @('--fixture', $seedPath)
    }

    # Start-Process joins ArgumentList values into one command-line string, so quote paths containing spaces.
    $pyCode = "import functools, http.server; H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=r'$repoRoot'); H.extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8'}; http.server.ThreadingHTTPServer(('127.0.0.1', $httpPort), H).serve_forever()"
    $serverArgs = @('-c', "`"$pyCode`"")
    if ((Split-Path $python -Leaf) -eq 'py.exe') { $serverArgs = @('-3') + $serverArgs }
    $server = Start-Process -FilePath $python -ArgumentList $serverArgs -WorkingDirectory $repoRoot -PassThru -WindowStyle Hidden -RedirectStandardOutput $serverOut -RedirectStandardError $serverErr
    Write-Host "[PlagueTree profiler] Static server starting at http://127.0.0.1:$httpPort/ (loopback only)."
    $httpDeadline = (Get-Date).AddSeconds(10)
    $httpReady = $false
    while ((Get-Date) -lt $httpDeadline) {
        if ($server.HasExited) { throw "Static server exited early (code $($server.ExitCode))." }
        try { Invoke-WebRequest "http://127.0.0.1:$httpPort/index.html" -UseBasicParsing -TimeoutSec 1 | Out-Null; $httpReady = $true; break }
        catch { Start-Sleep -Milliseconds 250 }
    }
    if (-not $httpReady) {
        $serverLog = if (Test-Path $serverErr) { (Get-Content $serverErr -Tail 15) -join "`n" } else { '(no server stderr captured)' }
        throw "Static server did not serve index.html within 10 seconds. Check loopback access and the Python installation. Server stderr: $serverLog"
    }

    $browserArgs = @(
        "--remote-debugging-port=$debugPort", "--user-data-dir=`"$profileDir`"",
        '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-features=msImplicitSignIn,msAutoSignIn', '--disable-sync'
    )
    if ($Headed) { $browserArgs += '--start-maximized' }
    else { $browserArgs += @('--headless=new', '--window-size=1280,800') }
    $browserWindowStyle = if ($Headed) { 'Normal' } else { 'Hidden' }
    $browserLaunchUtc = [DateTime]::UtcNow
    $browserProcess = Start-Process -FilePath $browser -ArgumentList $browserArgs -PassThru -WindowStyle $browserWindowStyle -RedirectStandardOutput $browserOut -RedirectStandardError $browserErr
    $browserCommandLineRequested = '"' + $browser + '" ' + ($browserArgs -join ' ')
    Write-Host "[PlagueTree profiler] Launching $([IO.Path]::GetFileName($browser)) with a fresh profile; waiting up to 20 seconds for DevTools."

    $deadline = (Get-Date).AddSeconds(20)
    $devtoolsReady = $false
    while ((Get-Date) -lt $deadline) {
        try { Invoke-RestMethod "http://127.0.0.1:$debugPort/json/version" -TimeoutSec 1 | Out-Null; $devtoolsReady = $true; break }
        catch { Start-Sleep -Milliseconds 250 }
    }
    if (-not $devtoolsReady) {
        $browserLog = if (Test-Path $browserErr) { (Get-Content $browserErr -Tail 20) -join "`n" } else { '(no browser stderr captured)' }
        $browserCommandLine = $null
        try { $browserCommandLine = (Get-CimInstance Win32_Process -Filter "ProcessId=$($browserProcess.Id)" -ErrorAction Stop).CommandLine } catch { }
        if (-not $browserCommandLine) { $browserCommandLine = $browserCommandLineRequested + ' (actual command line unavailable)' }
        $startupElapsed = [Math]::Round(([DateTime]::UtcNow - $browserLaunchUtc).TotalSeconds, 2)
        throw "Chromium DevTools did not start within the 20-second deadline (elapsed $startupElapsed sec; browser exited: $($browserProcess.HasExited); PID $($browserProcess.Id)). Command line: $browserCommandLine. Browser stdout: $(if(Test-Path $browserOut){(Get-Content $browserOut -Tail 10) -join "`n"}else{'(none)'}). Browser stderr: $browserLog"
    }
    if ($Headed) {
        if (-not ('PlagueTreeWin32Focus' -as [type])) {
            Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class PlagueTreeWin32Focus {
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd); [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
    public static void Focus(IntPtr hWnd) {
        if (hWnd == IntPtr.Zero) return;
        IntPtr fg = GetForegroundWindow();
        uint dummy;
        uint fgThread = GetWindowThreadProcessId(fg, out dummy);
        uint curThread = GetCurrentThreadId();
        if (fgThread != 0 && fgThread != curThread) AttachThreadInput(curThread, fgThread, true);
        ShowWindow(hWnd, 3);
        keybd_event(0x12, 0, 0, UIntPtr.Zero); SetForegroundWindow(hWnd); keybd_event(0x12, 0, 2, UIntPtr.Zero);
        if (fgThread != 0 && fgThread != curThread) AttachThreadInput(curThread, fgThread, false);
    }
}
"@
        }
        $focusDeadline = (Get-Date).AddSeconds(5)
        while ((Get-Date) -lt $focusDeadline) {
            $edgePids = @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($profileDir) } | Select-Object -ExpandProperty ProcessId); $edgeWin = Get-Process -Id $edgePids -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1
            if ($edgeWin) {
                [PlagueTreeWin32Focus]::Focus($edgeWin.MainWindowHandle)
                Start-Sleep -Milliseconds 200
                break
            }
            Start-Sleep -Milliseconds 150
        }
    }
    Write-Host '[PlagueTree profiler] DevTools endpoint is responding; starting the CDP profiler.'

    $helperArgs = @(
        $nodeScript, '--debug-port', "$debugPort", '--state', $statePath,
        '--game-url', "http://127.0.0.1:$httpPort/index.html",
        '--result', $resultPath, '--warmup', "$WarmupSeconds", '--sample', "$SampleSeconds",
        '--diagnostic', "$DiagnosticSeconds"
    ) + $fixtureArg
    if ($CorrectnessCheck) { $helperArgs += '--correctness-check' }
    if ($BulkAttribution) { $helperArgs += '--bulk-attribution' }
    if ($UiInteraction) { $helperArgs += '--ui-interaction' }
    if ($Headed) { $helperArgs += '--headed' }
    $helper = Start-ProfilerHelper -FilePath $node -Arguments $helperArgs -StandardOutputPath $helperOut -StandardErrorPath $helperErr

    $samples = [System.Collections.Generic.List[object]]::new()
    $previousCpu = @{}
$browserTreeTelemetryComplete = $true
    $observedBrowserIds = [System.Collections.Generic.HashSet[int]]::new()
    [void]$observedBrowserIds.Add([int]$browserProcess.Id)
    $runTimeout = [Math]::Max($RunTimeoutSeconds, $WarmupSeconds + $SampleSeconds + $DiagnosticSeconds + 90)
    $helperDeadline = (Get-Date).AddSeconds($runTimeout)
    $lastPhase = $null
    $helperTimedOut = $false
    Write-Host "[PlagueTree profiler] Profiling helper running; hard timeout is $runTimeout seconds."
    while (-not $helper.HasExited) {
        if ((Get-Date) -ge $helperDeadline) { $helperTimedOut = $true; break }
        try { $allProcesses = Get-CimInstance Win32_Process -ErrorAction Stop }
        catch { $allProcesses = @(); $browserTreeTelemetryComplete = $false }
        $ids = [System.Collections.Generic.HashSet[int]]::new()
        [void]$ids.Add([int]$browserProcess.Id)
        $changed = $true
        while ($changed) {
            $changed = $false
            foreach ($proc in $allProcesses) {
                if ($ids.Contains([int]$proc.ParentProcessId) -and $ids.Add([int]$proc.ProcessId)) { $changed = $true }
            }
        }
        foreach ($processId in $ids) { [void]$observedBrowserIds.Add([int]$processId) }
        $cpuDelta = 0.0; $mainCpuDelta = 0.0; $mainWorkingBytes = 0L; $mainPrivateBytes = 0L; $workingBytes = 0L; $privateBytes = 0L; $alive = 0
        foreach ($procId in $ids) {
            $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
            if (-not $p) { continue }
            $alive++
            $cpuNow = [double]$p.TotalProcessorTime.TotalMilliseconds
            if ($previousCpu.ContainsKey($procId)) { $processCpuDelta = [Math]::Max(0, $cpuNow - $previousCpu[$procId]) }
            else { $processCpuDelta = $cpuNow }
            $cpuDelta += $processCpuDelta
            if ($procId -eq [int]$browserProcess.Id) { $mainCpuDelta = $processCpuDelta; $mainWorkingBytes = $p.WorkingSet64; $mainPrivateBytes = $p.PrivateMemorySize64 }
            $previousCpu[$procId] = $cpuNow
            $workingBytes += $p.WorkingSet64
            $privateBytes += $p.PrivateMemorySize64
        }
        $phase = 'startup'
        if (Test-Path $statePath) {
            try { $phase = (Get-Content $statePath -Raw | ConvertFrom-Json).phase } catch { }
        }
        if ($phase -ne $lastPhase) { Write-Host "[PlagueTree profiler] Phase: $phase"; $lastPhase = $phase }
        if ($phase -eq 'error') {
            Start-Sleep -Milliseconds 250
            $helper.Refresh()
            if (-not $helper.HasExited) { $helper.Kill(); $null = $helper.WaitForExit(3000) }
            break
        }
        $samples.Add([pscustomobject]@{ at = (Get-Date).ToUniversalTime().ToString('o'); phase = $phase; cpuDeltaMs = $cpuDelta; mainCpuDeltaMs = $mainCpuDelta; mainWorkingBytes = $mainWorkingBytes; mainPrivateBytes = $mainPrivateBytes; workingBytes = $workingBytes; privateBytes = $privateBytes; processes = $alive })
        Start-Sleep -Seconds 1
        $helper.Refresh()
    }

    if ($helperTimedOut) {
        $phase = if ($lastPhase) { $lastPhase } else { 'unknown' }
        try { if (-not $helper.HasExited) { $helper.Kill(); $null = $helper.WaitForExit(3000) } } catch { }
        $helper.Refresh()
        $unverifiedArtifact = $null
        try { $unverifiedArtifact = Save-UnverifiedProfilerArtifact -SourcePath $resultPath -PreferredOutputPath $OutputPath -RunId $runId -DefaultDirectory $PSScriptRoot } catch { }
        $details = if (Test-Path $helperErr) { (Get-Content $helperErr -Tail 25) -join "`n" } else { '(no helper stderr captured)' }
        $artifactText = if ($unverifiedArtifact) { " Unverified diagnostic artifact preserved at: $unverifiedArtifact" } else { ' No result artifact was available to preserve.' }
        throw "Profiler exceeded its $runTimeout-second deadline during '$phase'.$artifactText Helper stderr: $details"
    }

    try {
        $result = Read-ProfilerHelperResult -Process $helper -ResultPath $resultPath -WaitTimeoutSeconds 5
        Assert-ProfilerResultStructure -Result $result
        $baselineSamples = @($samples | Where-Object phase -eq 'baseline')
        if ($baselineSamples.Count -eq 0 -or @($baselineSamples | Where-Object processes -gt 0).Count -eq 0) {
            throw 'No live browser process-tree samples were collected during the baseline.'
        }
        $result | Add-Member NoteProperty processTree -Value ([pscustomobject][ordered]@{
            complete = [bool]$browserTreeTelemetryComplete
            sampleCount = $baselineSamples.Count
            sampledWallSeconds = $result.baseline.actualWallSeconds
            cpuMs = [Math]::Round((($baselineSamples | Measure-Object cpuDeltaMs -Sum).Sum), 1)
            cpuPercentOfOneCore = [Math]::Round((($baselineSamples | Measure-Object cpuDeltaMs -Sum).Sum) / $result.baseline.actualWallSeconds / 10, 1)
            averageWorkingSetMiB = [Math]::Round((($baselineSamples | Measure-Object workingBytes -Average).Average) / 1MB, 1)
            peakWorkingSetMiB = [Math]::Round((($baselineSamples | Measure-Object workingBytes -Maximum).Maximum) / 1MB, 1)
            averagePrivateMiB = [Math]::Round((($baselineSamples | Measure-Object privateBytes -Average).Average) / 1MB, 1)
            peakPrivateMiB = [Math]::Round((($baselineSamples | Measure-Object privateBytes -Maximum).Maximum) / 1MB, 1)
            note = 'Coarse 1-second process-tree samples; values near the phase boundaries may include a partial neighboring interval.'
        })
        $result | Add-Member NoteProperty browserMainProcess -Value ([pscustomobject][ordered]@{
            processId = [int]$browserProcess.Id
            cpuMs = [Math]::Round((($baselineSamples | Measure-Object mainCpuDeltaMs -Sum).Sum), 1)
            cpuMsPerSecond = [Math]::Round((($baselineSamples | Measure-Object mainCpuDeltaMs -Sum).Sum) / $result.baseline.actualWallSeconds, 2)
            averageWorkingSetMiB = [Math]::Round((($baselineSamples | Measure-Object mainWorkingBytes -Average).Average) / 1MB, 1)
            peakWorkingSetMiB = [Math]::Round((($baselineSamples | Measure-Object mainWorkingBytes -Maximum).Maximum) / 1MB, 1)
            averagePrivateMiB = [Math]::Round((($baselineSamples | Measure-Object mainPrivateBytes -Average).Average) / 1MB, 1)
            peakPrivateMiB = [Math]::Round((($baselineSamples | Measure-Object mainPrivateBytes -Maximum).Maximum) / 1MB, 1)
            note = 'Root browser process only; separate from the browser descendant process tree.'
        })
        Assert-ProfilerResultStructure -Result $result
    }
    catch {
        $validationError = $_.Exception.Message
        $unverifiedArtifact = $null
        try { $unverifiedArtifact = Save-UnverifiedProfilerArtifact -SourcePath $resultPath -PreferredOutputPath $OutputPath -RunId $runId -DefaultDirectory $PSScriptRoot }
        catch { $validationError += " Artifact preservation also failed: $($_.Exception.Message)" }
        $details = if (Test-Path $helperErr) { (Get-Content $helperErr -Tail 30) -join "`n" } else { '(no helper stderr captured)' }
        $browserDetails = if (Test-Path $browserErr) { (Get-Content $browserErr -Tail 15) -join "`n" } else { '' }
        $artifactText = if ($unverifiedArtifact) { " Unverified diagnostic artifact preserved at: $unverifiedArtifact" } else { ' No result artifact was available to preserve.' }
        throw "Browser profiler completion/validation failed: $validationError.$artifactText Helper stderr: $details Browser stderr (diagnostic only; not used to determine helper status): $browserDetails"
    }
    $result | Add-Member NoteProperty conditions -Value ([ordered]@{
        entry = 'index.html'
        url = "http://127.0.0.1:$httpPort/index.html"
        browser = $browser
        browserMode = if ($Headed) { 'headed Chromium, disposable profile' } else { 'headless Chromium, disposable profile' }
        viewport = $result.page.viewport
        headed = [bool]$Headed
        browserProcessId = [int]$browserProcess.Id
        browserCommandLineRequested = $browserCommandLineRequested
        effectiveBrowserArgs = @($browserArgs | Where-Object { $_ -notmatch '^--(remote-debugging-port|user-data-dir)=' })
        warmupSeconds = $WarmupSeconds
        sampleSeconds = $SampleSeconds
        diagnosticSeconds = $DiagnosticSeconds
        fixture = [bool]$FixturePath
        serverBind = '127.0.0.1 only'
        environment = [ordered]@{
            os = [Environment]::OSVersion.VersionString
            processorCount = [Environment]::ProcessorCount
            powerShell = $PSVersionTable.PSVersion.ToString()
            node = (& $node --version).Trim()
            python = (& $python --version 2>&1 | Out-String).Trim()
        }
        sampledProcessDetails = @($samples | Select-Object -Last 1)
    })
    $gitCmd = Get-Command git -ErrorAction SilentlyContinue
    if ($gitCmd) {
        $result | Add-Member NoteProperty sourceState -Value ([ordered]@{
            commit = (& $gitCmd.Source -C $repoRoot rev-parse HEAD 2>$null)
            status = @(& $gitCmd.Source -C $repoRoot status --short 2>$null)
            hashes = @('index.html','js/game.js','js/technical/temp.js','js/technical/canvas.js','js/technical/break_eternity.js' | ForEach-Object {
                $file = Join-Path $repoRoot $_
                [pscustomobject]@{ path = $_; sha256 = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash }
            })
        })
    }
    $jsonOutput = $result | ConvertTo-Json -Depth 30
    $null = $jsonOutput | ConvertFrom-Json -ErrorAction Stop
    if ($OutputPath) {
        $fullOutputPath = [IO.Path]::GetFullPath($OutputPath)
        if (Test-Path -LiteralPath $fullOutputPath) { throw "Output file already exists; choose a new path so prior benchmark evidence is preserved: $fullOutputPath" }
        $outputDirectory = Split-Path -Parent $fullOutputPath
        if (-not (Test-Path -LiteralPath $outputDirectory)) { New-Item -ItemType Directory -Path $outputDirectory | Out-Null }
        $partialOutputPath = "$fullOutputPath.$runId.partial"
        [IO.File]::WriteAllText($partialOutputPath, $jsonOutput, [Text.UTF8Encoding]::new($false))
        $null = Get-Content -LiteralPath $partialOutputPath -Raw | ConvertFrom-Json -ErrorAction Stop
        [IO.File]::Move($partialOutputPath, $fullOutputPath)
        Write-Host "[PlagueTree profiler] Valid JSON saved to $fullOutputPath"
    }
    Write-Host '[PlagueTree profiler] Completed successfully; emitting valid JSON.'
    $jsonOutput
}
catch {
    $preserveTempRootOnFailure = $true
    Write-Host "[PlagueTree profiler] Run failed; preserving startup, browser and helper diagnostics under $tempRoot"
    throw
}
finally {
    Write-Host '[PlagueTree profiler] Cleaning up helper, isolated browser profile, and loopback server.'
    if ($helper) {
        try {
            if (-not $helper.HasExited) { $helper.Kill(); $null = $helper.WaitForExit(5000) }
        } catch { }
        try { $helper.Dispose() } catch { }
    }
    if ($observedBrowserIds) { Stop-TrackedBrowserProcesses $observedBrowserIds }
    elseif ($browserProcess) { Stop-TrackedBrowserProcesses ([System.Collections.Generic.HashSet[int]]::new([int[]]@($browserProcess.Id))) }
    if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
    if ($partialOutputPath -and (Test-Path -LiteralPath $partialOutputPath)) { Remove-Item -LiteralPath $partialOutputPath -Force -ErrorAction SilentlyContinue }
    if ($preserveTempRootOnFailure) {
        Remove-Item -LiteralPath $profileDir -Recurse -Force -ErrorAction SilentlyContinue
        Write-Host "[PlagueTree profiler] Cleanup finished; diagnostic logs retained at $tempRoot"
    } else {
        Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
        Write-Host '[PlagueTree profiler] Cleanup finished.'
    }
}
