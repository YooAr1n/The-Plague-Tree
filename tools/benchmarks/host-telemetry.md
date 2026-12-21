# Host process-tree telemetry

## MIR4 attribution

Only validated executable roots named `Mir4Launcher.exe`, `Mir4G.exe`, or `Mir4S.exe` seed MIR4 trees. Descendants are selected by `Win32_Process.ParentProcessId` traversal from those roots. An `EpicWebHelper.exe` is included only when its PID is actually a descendant of one of those roots in the same process snapshot; its image name alone never enrolls it. Every sampled member is reconciled to a `Get-Process` record by PID and to CIM `CreationDate` by process start time (within one second). A PID whose start identity or parent changes between samples invalidates the affected tree.

## Required for resource completeness

- Process PID, nonempty process name, and process start identity.
- CIM creation time corroborating the process start identity.
- Parent PID; every nonroot member's parent must be inside that root's descendant set.
- Executable path whose file name agrees with the process name.
- Finite, nonnegative CPU delta, working-set bytes, and private-memory bytes for every tree member.
- Complete CIM ancestry snapshot, matching process membership, stable parent/start identity across samples, and a verified MIR4 root executable path and file version.

The benchmark validity layer independently checks the emitted member list, root identity/version, ancestry, per-window process identities, unique union, and resource totals. Missing or inconsistent fields remain invalid; aggregate sums do not substitute for member-level completeness.

Path lookup records the raw CIM field, `Get-Process.Path`, `Get-Process.MainModule.FileName`, and `QueryFullProcessImageNameW(PROCESS_QUERY_LIMITED_INFORMATION)` separately, including timestamps and exceptions. A path is selected only when available sources agree and its image name and process start match CIM. Access denied is recorded as inaccessible; the diagnostic does not infer that a process is protected from that error alone. Collector and process bitness are retained.

## Optional metadata

Command lines are retained when available, but their absence is a metadata warning once executable identity, process start, and parent ancestry are verified. Missing descendant file version is also a warning; the root MIR4 executable version remains required by the existing concurrent-profile validity rule. Version extraction records the raw `FileVersionInfo` string fields and the native version resource. If the string values are empty but a valid `VS_FIXEDFILEINFO` record is present, its numeric file version is used with explicit `fixed-version-only` provenance. If the resource or fixed record is absent, the root remains invalid. These warnings and raw values remain in host telemetry.

## Overlapping trees and totals

Root-specific trees are retained as nested views. A launcher tree may contain both Mir4G trees and their CEF descendants, so root-tree totals must not be added together. Each sample also contains `mir4Unique`, built from a PID set across all validated MIR4 roots; every process contributes once to the campaign-wide CPU and memory totals. Repeated samples and all per-root views remain in raw JSON.

## Native diagnostic

From a normal, non-elevated Windows PowerShell session:

```powershell
Set-Location 'C:\Users\user\OneDrive\Github\YooA HTML\The-Plague-Tree'
.\tools\benchmarks\Test-HostTelemetryNative.ps1
```

The script records current MIR4 trees and launches one headless Edge instance with a unique temporary profile. It writes a timestamped diagnostic under `tools\benchmarks\results` and attempts cleanup only after the Edge PID still proves that exact profile in its command line. It does not start a game benchmark campaign.
