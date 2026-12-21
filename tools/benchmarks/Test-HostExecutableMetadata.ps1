$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'HostExecutableMetadata.psm1') -Force
$self=Get-Process -Id $PID -ErrorAction Stop
$cimLike=[pscustomobject]@{ProcessId=[int]$PID;Name=($self.ProcessName+'.exe');ExecutablePath='';CreationDate=$self.StartTime}
$path=Get-ExecutablePathEvidence -ProcessId ([int]$PID) -CimProcess $cimLike -ProcessObject $self
if($path.status -ne 'identity-corroborated'){throw "Independent path API smoke failed: $($path|ConvertTo-Json -Depth 6 -Compress)"}
if($path.selectedSources -notcontains 'QueryFullProcessImageNameW(PROCESS_QUERY_LIMITED_INFORMATION)'){throw 'QueryFullProcessImageName did not independently return the current PowerShell image path.'}
if(-not $path.processBitness -or -not $path.collectorBitness){throw 'Process or collector bitness was unavailable in the path probe.'}
$version=Get-ExecutableVersionEvidence -Path $self.Path
if($version.fileAccessStatus -ne 'readable' -or $version.status -notin @('string-version','fixed-version-only') -or -not $version.selectedVersion){throw "Version-resource smoke failed: $($version|ConvertTo-Json -Depth 6 -Compress)"}
Write-Host "PASS path lookup: QueryFullProcessImageName agrees with process name/start; process=$($path.processBitness)-bit, collector=$($path.collectorBitness)-bit."
Write-Host "PASS version lookup: $($version.selectedVersion) from $($version.selectedSource); status=$($version.status)."
