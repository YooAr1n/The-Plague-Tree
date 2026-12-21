if (-not ('PlagueTreeHostNative' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

public static class PlagueTreeHostNative {
    [DllImport("kernel32.dll", SetLastError=true)]
    private static extern IntPtr OpenProcess(uint access, bool inherit, uint processId);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    private static extern bool QueryFullProcessImageNameW(IntPtr process, uint flags, StringBuilder name, ref uint size);
    [DllImport("kernel32.dll", SetLastError=true)]
    private static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError=true, EntryPoint="IsWow64Process2")]
    private static extern bool IsWow64Process2(IntPtr process, out ushort processMachine, out ushort nativeMachine);
    [DllImport("version.dll", CharSet=CharSet.Unicode, EntryPoint="GetFileVersionInfoSizeW", SetLastError=true)]
    private static extern uint GetFileVersionInfoSize(string fileName, out uint handle);
    [DllImport("version.dll", CharSet=CharSet.Unicode, EntryPoint="GetFileVersionInfoW", SetLastError=true)]
    private static extern bool GetFileVersionInfo(string fileName, uint handle, uint length, IntPtr data);
    [DllImport("version.dll", CharSet=CharSet.Unicode, EntryPoint="VerQueryValueW", SetLastError=true)]
    private static extern bool VerQueryValue(IntPtr block, string subBlock, out IntPtr value, out uint length);

    [StructLayout(LayoutKind.Sequential)]
    private struct VS_FIXEDFILEINFO {
        public uint signature, structVersion, fileVersionMS, fileVersionLS, productVersionMS, productVersionLS;
        public uint flagsMask, flags, operatingSystem, fileType, fileSubtype, dateMS, dateLS;
    }
    public sealed class PathResult { public bool Succeeded; public string Path; public int ErrorCode; public string ErrorMessage; public int? ProcessBitness; public string ProcessMachine; public string NativeMachine; public string BitnessError; }
    public sealed class FixedVersionResult { public bool ResourcePresent; public bool ReadSucceeded; public bool FixedInfoPresent; public string FileVersion; public string ProductVersion; public uint ResourceSize; public int ErrorCode; public string ErrorMessage; }

    public static PathResult QueryImagePath(uint processId) {
        var result = new PathResult(); IntPtr h = OpenProcess(0x1000, false, processId);
        if (h == IntPtr.Zero) { result.ErrorCode=Marshal.GetLastWin32Error(); result.ErrorMessage=new Win32Exception(result.ErrorCode).Message; return result; }
        try {
            var b=new StringBuilder(32768); uint n=(uint)b.Capacity; result.Succeeded=QueryFullProcessImageNameW(h,0,b,ref n); if(result.Succeeded) result.Path=b.ToString(); else {result.ErrorCode=Marshal.GetLastWin32Error();result.ErrorMessage=new Win32Exception(result.ErrorCode).Message;}
            try { ushort pm,nm; if(IsWow64Process2(h,out pm,out nm)){result.ProcessMachine=String.Format("0x{0:X4}",pm);result.NativeMachine=String.Format("0x{0:X4}",nm);ushort effective=pm==0?nm:pm;result.ProcessBitness=(effective==0x014c?32:((effective==0x8664||effective==0xAA64)?64:(int?)null));} else {int e=Marshal.GetLastWin32Error();result.BitnessError=new Win32Exception(e).Message;} }
            catch(EntryPointNotFoundException ex){result.BitnessError=ex.GetType().FullName+": "+ex.Message;}
        }
        finally { CloseHandle(h); }
        return result;
    }
    public static FixedVersionResult ReadFixedVersion(string path) {
        var r=new FixedVersionResult(); uint ignored; r.ResourceSize=GetFileVersionInfoSize(path,out ignored);
        if(r.ResourceSize==0){r.ErrorCode=Marshal.GetLastWin32Error();r.ErrorMessage=new Win32Exception(r.ErrorCode).Message;return r;}
        r.ResourcePresent=true; IntPtr data=Marshal.AllocHGlobal((int)r.ResourceSize);
        try { r.ReadSucceeded=GetFileVersionInfo(path,0,r.ResourceSize,data); if(!r.ReadSucceeded){r.ErrorCode=Marshal.GetLastWin32Error();r.ErrorMessage=new Win32Exception(r.ErrorCode).Message;return r;}
            IntPtr value; uint length; if(!VerQueryValue(data,"\\",out value,out length)||length<(uint)Marshal.SizeOf(typeof(VS_FIXEDFILEINFO))) return r;
            var v=(VS_FIXEDFILEINFO)Marshal.PtrToStructure(value,typeof(VS_FIXEDFILEINFO)); if(v.signature!=0xFEEF04BD) return r;
            r.FixedInfoPresent=true; r.FileVersion=String.Format("{0}.{1}.{2}.{3}",v.fileVersionMS>>16,v.fileVersionMS&65535,v.fileVersionLS>>16,v.fileVersionLS&65535);
            r.ProductVersion=String.Format("{0}.{1}.{2}.{3}",v.productVersionMS>>16,v.productVersionMS&65535,v.productVersionLS>>16,v.productVersionLS&65535); return r;
        } finally { Marshal.FreeHGlobal(data); }
    }
}
'@
}

function Get-ExecutablePathEvidence {
    [CmdletBinding()]
    param([Parameter(Mandatory)][int]$ProcessId,[object]$CimProcess,[object]$ProcessObject)
    $lookups=[System.Collections.Generic.List[object]]::new()
    $add={param($source,$raw,$exception,$nativeError)
        $status='available';if($exception){$status='error';if($nativeError -eq 5 -or ($exception -is [ComponentModel.Win32Exception] -and $exception.NativeErrorCode -eq 5)){$status='inaccessible'}}elseif([string]::IsNullOrWhiteSpace([string]$raw)){$status='unavailable'}
        $lookups.Add([pscustomobject]@{source=$source;timestampUtc=[DateTime]::UtcNow.ToString('o');status=$status;rawValue=$(if($raw){[string]$raw}else{''});exceptionType=$(if($exception){$exception.GetType().FullName}else{$null});exceptionMessage=$(if($exception){$exception.Message}else{$null});win32Error=$nativeError})
    }
    $cimPath=if($CimProcess){[string]$CimProcess.ExecutablePath}else{$null}
    & $add 'CIM.Win32_Process.ExecutablePath' $cimPath $null $null
    $processPath=$null;$processPathError=$null
    if($ProcessObject){try{$processPath=[string]$ProcessObject.Path}catch{$processPathError=$_.Exception}}
    else{$processPathError=[InvalidOperationException]::new('Get-Process object unavailable at lookup time.')}
    & $add 'Get-Process.Path' $processPath $processPathError $null
    $modulePath=$null;$moduleError=$null
    if($ProcessObject){try{$modulePath=[string]$ProcessObject.MainModule.FileName}catch{$moduleError=$_.Exception}}
    else{$moduleError=[InvalidOperationException]::new('Get-Process object unavailable at lookup time.')}
    & $add 'Get-Process.MainModule.FileName' $modulePath $moduleError $null
    $native=[PlagueTreeHostNative]::QueryImagePath([uint32]$ProcessId)
    $nativeException=$null
    if(-not $native.Succeeded){$nativeException=[ComponentModel.Win32Exception]::new([int]$native.ErrorCode,[string]$native.ErrorMessage)}
    & $add 'QueryFullProcessImageNameW(PROCESS_QUERY_LIMITED_INFORMATION)' $native.Path $nativeException $(if($native.Succeeded){$null}else{$native.ErrorCode})
    $available=@($lookups|Where-Object status -eq 'available'|ForEach-Object{try{[IO.Path]::GetFullPath($_.rawValue)}catch{$_.rawValue}}|Select-Object -Unique)
    $disagreements=@();if($available.Count -gt 1){$disagreements=$available}
    $selected=if($available.Count -eq 1){$available[0]}else{$null}
    $processName=if($ProcessObject){[string]$ProcessObject.ProcessName}else{$null};$cimName=if($CimProcess){[string]$CimProcess.Name}else{$null}
    $start=$null;$cimStart=$null
    if($ProcessObject){try{$start=$ProcessObject.StartTime.ToUniversalTime().ToString('o')}catch{}}
    if($CimProcess){try{if($CimProcess.CreationDate){$cimStart=([datetime]$CimProcess.CreationDate).ToUniversalTime().ToString('o')}}catch{}}
    $leaf=if($selected){[IO.Path]::GetFileName($selected)}else{''}
    $nameMatches=($leaf -and $cimName -and $leaf -ieq $cimName -and $processName -and [IO.Path]::GetFileNameWithoutExtension($leaf) -ieq $processName)
    $startMatches=$false
    if($start -and $cimStart){try{$startMatches=[Math]::Abs(([datetime]$start-[datetime]$cimStart).TotalSeconds)-le 1}catch{}}
    $inaccessibleCount=@($lookups|Where-Object status -eq 'inaccessible').Count;$errorCount=@($lookups|Where-Object status -eq 'error').Count
    $status=if($available.Count -gt 1){'conflicting-sources'}elseif(-not $selected){if($inaccessibleCount -gt 0 -and $errorCount -eq 0){'inaccessible'}elseif($errorCount -gt 0){'error'}else{'unavailable'}}elseif($nameMatches -and $startMatches){'identity-corroborated'}else{'path-found-identity-unconfirmed'}
    [pscustomobject]@{processId=$ProcessId;status=$status;selectedPath=$selected;selectedSources=@($lookups|Where-Object{ $_.status -eq 'available' -and $selected -and [IO.Path]::GetFullPath($_.rawValue) -ieq $selected }|ForEach-Object source);sourceDisagreements=$disagreements;lookups=@($lookups);processName=$processName;cimName=$cimName;processStartUtc=$start;cimCreationTimeUtc=$cimStart;startTimeMatchesCim=$startMatches;imageNameMatchesPath=$nameMatches;processBitness=$native.ProcessBitness;processMachine=$native.ProcessMachine;nativeMachine=$native.NativeMachine;bitnessError=$native.BitnessError;collectorBitness=[IntPtr]::Size*8;collectorArchitecture=$env:PROCESSOR_ARCHITECTURE}
}

function Get-ExecutableVersionEvidence {
    [CmdletBinding()]
    param([Parameter(Mandatory)][string]$Path)
    $timestamp=[DateTime]::UtcNow.ToString('o');$file=$null;$fileError=$null;$fileItem=$null;$fileAccessStatus='unknown';$fileAccessError=$null
    try{$fileItem=Get-Item -LiteralPath $Path -ErrorAction Stop;$stream=[IO.File]::Open($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete);try{$null=$stream.ReadByte();$fileAccessStatus='readable'}finally{$stream.Dispose()}}catch{$fileAccessError=$_.Exception;$fileAccessStatus=if($_.Exception -is [UnauthorizedAccessException] -or ($_.Exception -is [IO.IOException] -and $_.Exception.HResult -band 0x80070005)){'inaccessible'}elseif($_.Exception -is [IO.FileNotFoundException] -or $_.Exception -is [IO.DirectoryNotFoundException]){'missing'}else{'error'}}
    try{$file=[Diagnostics.FileVersionInfo]::GetVersionInfo($Path)}catch{$fileError=$_.Exception}
    $fixed=$null;$fixedError=$null
    try{$fixed=[PlagueTreeHostNative]::ReadFixedVersion($Path)}catch{$fixedError=$_.Exception}
    $raw=[ordered]@{FileVersion=$(if($file){$file.FileVersion}else{$null});ProductVersion=$(if($file){$file.ProductVersion}else{$null});FileDescription=$(if($file){$file.FileDescription}else{$null});ProductName=$(if($file){$file.ProductName}else{$null});CompanyName=$(if($file){$file.CompanyName}else{$null});OriginalFilename=$(if($file){$file.OriginalFilename}else{$null});Language=$(if($file){$file.Language}else{$null})}
    $selected=$null;$source=$null;$status='unavailable'
    if(-not [string]::IsNullOrWhiteSpace([string]$raw.FileVersion)){$selected=[string]$raw.FileVersion;$source='FileVersionInfo.FileVersion';$status='string-version'}
    elseif(-not [string]::IsNullOrWhiteSpace([string]$raw.ProductVersion)){$selected=[string]$raw.ProductVersion;$source='FileVersionInfo.ProductVersion';$status='string-version'}
    elseif($fixed -and $fixed.FixedInfoPresent -and -not [string]::IsNullOrWhiteSpace($fixed.FileVersion)){$selected=[string]$fixed.FileVersion;$source='version.dll VS_FIXEDFILEINFO.dwFileVersion';$status='fixed-version-only'}
    elseif($fileAccessStatus -eq 'missing'){$status='file-missing'}
    elseif($fileAccessStatus -eq 'inaccessible'){$status='inaccessible'}
    elseif($fileAccessStatus -eq 'error' -or $fileError -or $fixedError -or ($fixed -and $fixed.ErrorCode -ne 0 -and $fixed.ErrorCode -notin @(1812,1813))){$status='error'}
    elseif($fixed -and $fixed.ResourceSize -eq 0 -and $fixed.ErrorCode -in @(1812,1813)){$status='version-resource-absent'}
    elseif($fixed -and $fixed.ResourcePresent -and $fixed.ReadSucceeded -and -not $fixed.FixedInfoPresent){$status='version-resource-present-fixed-record-absent'}
    else{$status='version-metadata-unavailable'}
    [pscustomobject]@{path=$Path;lookupTimestampUtc=$timestamp;fileAccessStatus=$fileAccessStatus;fileLength=$(if($fileItem){[long]$fileItem.Length}else{$null});fileLastWriteUtc=$(if($fileItem){$fileItem.LastWriteTimeUtc.ToString('o')}else{$null});fileAccessExceptionType=$(if($fileAccessError){$fileAccessError.GetType().FullName}else{$null});fileAccessExceptionMessage=$(if($fileAccessError){$fileAccessError.Message}else{$null});status=$status;selectedVersion=$selected;selectedSource=$source;fileVersionInfoRaw=$raw;fileVersionInfoExceptionType=$(if($fileError){$fileError.GetType().FullName}else{$null});fileVersionInfoExceptionMessage=$(if($fileError){$fileError.Message}else{$null});nativeVersionResource=$fixed;nativeExceptionType=$(if($fixedError){$fixedError.GetType().FullName}else{$null});nativeExceptionMessage=$(if($fixedError){$fixedError.Message}else{$null})}
}

Export-ModuleMember -Function Get-ExecutablePathEvidence,Get-ExecutableVersionEvidence
