$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Profile-PlagueTree.Lifecycle.ps1')
$parseTokens = $null
$parseErrors = $null
[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'Profile-PlagueTree.ps1'), [ref]$parseTokens, [ref]$parseErrors) | Out-Null
if ($parseErrors.Count -gt 0) { throw "Profiler wrapper is not parseable in this PowerShell: $($parseErrors[0].Message)" }

$node = (Get-Command node -ErrorAction Stop).Source
$testRoot = Join-Path $env:TEMP ("plague lifecycle test_" + [guid]::NewGuid().ToString('N'))
$fixturePath = Join-Path $testRoot 'child.cjs'
New-Item -ItemType Directory -Path $testRoot | Out-Null
$childSource = @'
const fs = require('node:fs');
const [mode, output, ...forwarded] = process.argv.slice(2);
process.stdout.write(`child-stdout:${mode}:${JSON.stringify(forwarded)}\n`);
process.stderr.write(`child-stderr:${mode}\n`);
if (mode === 'nonzero') process.exit(7);
if (mode === 'malformed') fs.writeFileSync(output, '{ malformed');
if (mode === 'success') fs.writeFileSync(output, JSON.stringify({
  status: 'ok', browser: { product: 'test' },
  page: { vueVersion: '2.7.16', rootMounted: true, canvas: true, visibleLayerCount: 8 },
  progressionCheck: { baselineTimePlayedDelta: 4 },
  baseline: { completedUpdates: 123, updatesPerSecond: 30.75, actualWallSeconds: 4, timePlayedSeconds: 4, cdpDelta: {}, animationFramePacing: {} },
  diagnostic: { drawTree: { calls: 2, ms: 1 }, functions: {}, domIdLookupsInDraw: 10, rectReadsInDraw: 8 }
}));
process.exit(0);
'@
[IO.File]::WriteAllText($fixturePath, $childSource, [Text.UTF8Encoding]::new($false))

function Start-TestHelper([string]$Mode, [string]$OutputPath) {
    $stdout = Join-Path $testRoot "$Mode.stdout"
    $stderr = Join-Path $testRoot "$Mode.stderr"
    return Start-ProfilerHelper -FilePath $node -Arguments @($fixturePath, $Mode, $OutputPath, 'argument with spaces', 'embedded"quote', 'trailing\') -StandardOutputPath $stdout -StandardErrorPath $stderr
}

try {
    $outputDirectory = Join-Path $testRoot 'output files'
    New-Item -ItemType Directory -Path $outputDirectory | Out-Null
    $validPath = Join-Path $outputDirectory 'success result.json'
    $successProcess = Start-TestHelper 'success' $validPath
    $success = Read-ProfilerHelperResult -Process $successProcess -ResultPath $validPath -WaitTimeoutSeconds 5
    Assert-ProfilerResultStructure -Result $success
    if ($success.status -ne 'ok' -or $success.baseline.completedUpdates -ne 123) { throw 'Success case returned unexpected JSON.' }
    $success | Add-Member NoteProperty processTree -Value ([pscustomobject][ordered]@{
        sampleCount = 4; sampledWallSeconds = 4.0; cpuMs = 100.0; cpuPercentOfOneCore = 2.5
        averageWorkingSetMiB = 100.0; peakWorkingSetMiB = 110.0
        averagePrivateMiB = 90.0; peakPrivateMiB = 95.0
    })
    Assert-ProfilerResultStructure -Result $success
    $roundTrip = $success | ConvertTo-Json -Depth 10 | ConvertFrom-Json
    if ($roundTrip.processTree.sampleCount -ne 4 -or $roundTrip.processTree.cpuMs -ne 100) { throw 'Process-tree measurements did not survive validation and JSON serialization.' }
    Write-Host 'PASS: processTree emitted as PSCustomObject passes the wrapper validator and survives JSON round-trip.'
    $successStdout = Get-Content (Join-Path $testRoot 'success.stdout') -Raw
    $successStderr = Get-Content (Join-Path $testRoot 'success.stderr') -Raw
    if ($successStdout -notmatch 'child-stdout:success' -or $successStdout -notmatch 'argument with spaces' -or $successStdout -notmatch 'embedded.*quote' -or $successStdout -notmatch 'trailing') { throw 'Node stdout capture or Windows command-line argument quoting failed.' }
    if ($successStderr -notmatch 'child-stderr:success') { throw 'Node stderr capture failed.' }
    Write-Host 'PASS: real Node child via Start-ProfilerHelper; stdout/stderr captured, spaced/quoted arguments preserved, exit 0 and JSON validated.'

    $nonzeroPath = Join-Path $testRoot 'nonzero.json'
    $nonzeroProcess = Start-TestHelper 'nonzero' $nonzeroPath
    try {
        $null = Read-ProfilerHelperResult -Process $nonzeroProcess -ResultPath $nonzeroPath -WaitTimeoutSeconds 5
        throw 'Nonzero case was incorrectly accepted.'
    } catch {
        if ($_.Exception.Message -notmatch 'nonzero code 7') { throw }
    }
    $nonzeroStdout = Get-Content (Join-Path $testRoot 'nonzero.stdout') -Raw
    $nonzeroStderr = Get-Content (Join-Path $testRoot 'nonzero.stderr') -Raw
    if ($nonzeroStdout -notmatch 'child-stdout:nonzero' -or $nonzeroStderr -notmatch 'child-stderr:nonzero') { throw 'Node output was not captured for the nonzero child.' }
    Write-Host 'PASS: real Node child exit code 7 is reported and its stdout/stderr are captured.'

    $missingPath = Join-Path $testRoot 'missing.json'
    $missingProcess = Start-TestHelper 'missing' $missingPath
    try {
        $null = Read-ProfilerHelperResult -Process $missingProcess -ResultPath $missingPath -WaitTimeoutSeconds 5
        throw 'Missing JSON case was incorrectly accepted.'
    } catch {
        if ($_.Exception.Message -notmatch 'did not create its result file') { throw }
    }
    Write-Host 'PASS: exit 0 without a result file is rejected.'

    $malformedPath = Join-Path $testRoot 'malformed.json'
    $malformedProcess = Start-TestHelper 'malformed' $malformedPath
    try {
        $null = Read-ProfilerHelperResult -Process $malformedProcess -ResultPath $malformedPath -WaitTimeoutSeconds 5
        throw 'Malformed JSON case was incorrectly accepted.'
    } catch {
        if ($_.Exception.Message -notmatch 'invalid JSON') { throw }
    }
    Write-Host 'PASS: exit 0 plus malformed JSON is rejected explicitly.'

    $unstarted = [System.Diagnostics.Process]::new()
    try {
        $null = Get-ProfilerHelperExitCode -Process $unstarted -WaitTimeoutSeconds 1
        throw 'Unavailable exit-status case was incorrectly accepted.'
    } catch {
        if ($_.Exception.Message -notmatch 'process handle is unavailable') { throw }
    } finally { $unstarted.Dispose() }
    Write-Host 'PASS: unavailable process handle is reported explicitly; it is not treated as success or exit code 0.'

    $evidencePath = Join-Path $testRoot 'baseline.json'
    $existingUnverified = Join-Path $testRoot 'baseline.unverified-fixed-id.json'
    [IO.File]::WriteAllText($evidencePath, '{"diagnostic":"raw"}')
    [IO.File]::WriteAllText($existingUnverified, 'previous evidence')
    $preserved = Save-UnverifiedProfilerArtifact -SourcePath $evidencePath -PreferredOutputPath $evidencePath -RunId 'fixed-id' -DefaultDirectory $testRoot
    if ($preserved -eq $existingUnverified -or (Get-Content $existingUnverified -Raw) -ne 'previous evidence' -or (Get-Content $preserved -Raw) -ne '{"diagnostic":"raw"}') {
        throw 'Unverified artifact preservation overwrote or corrupted existing evidence.'
    }
    Write-Host 'PASS: unverified result is copied to a unique artifact without overwriting retained evidence.'
}
finally {
    foreach ($process in @($successProcess, $nonzeroProcess, $missingProcess, $malformedProcess)) {
        if ($process) {
            try { if (-not $process.HasExited) { $process.Kill(); $null = $process.WaitForExit(3000) } } catch { }
            try { $process.Dispose() } catch { }
        }
    }
    Remove-Item -LiteralPath $testRoot -Recurse -Force -ErrorAction SilentlyContinue
}
