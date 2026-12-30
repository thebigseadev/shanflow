; electron-builder's NSIS include (picked up from build/ by name).
!include FileFunc.nsh
!include LogicLib.nsh

!define REOPENED_KEY "Software\ShanFlow Update"

; B-139: electron-builder's own check for a running app starts powershell.exe, which Sophos and others stop as malicious.
; These two macros replace it and start no program. Like the original, they look at every program in the install folder,
; not only ShanFlow.exe: a claude.exe or codex.exe left running there would keep its file in use.

; $R0 = how many programs run from the install folder, this one and the uninstaller left out. _END = 1 also ends them.
!macro installFolderPrograms _END
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  Push $8
  Push $9
  StrCpy $R0 0
  StrLen $6 "$INSTDIR\"
  System::Call 'kernel32::GetCurrentProcessId() i .r7'
  System::Alloc 65536
  Pop $1
  System::Call 'psapi::EnumProcesses(p r1, i 65536, *i .r2)'
  IntOp $2 $2 / 4
  StrCpy $3 0
  ${While} $3 < $2
    IntOp $4 $3 * 4
    IntOp $4 $4 + $1
    System::Call '*$4(i .r4)'
    IntOp $3 $3 + 1
    ; PROCESS_QUERY_LIMITED_INFORMATION: enough for the path, also of a program that runs as administrator
    System::Call 'kernel32::OpenProcess(i 0x1000, i 0, i r4) p .r5'
    ${If} $5 <> 0
      System::Call 'kernel32::QueryFullProcessImageNameW(p r5, i 0, w .r8, *i ${NSIS_MAX_STRLEN}) i .r9'
      System::Call 'kernel32::CloseHandle(p r5)'
      ${If} $9 = 0
        StrCpy $8 ""
      ${EndIf}
      StrCpy $9 $8 $6
      ${If} $9 == "$INSTDIR\"
      ${AndIf} $8 != "$INSTDIR\${UNINSTALL_FILENAME}"
      ${AndIf} $4 <> $7
        IntOp $R0 $R0 + 1
        !if ${_END} == 1
          ; PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION | SYNCHRONIZE
          System::Call 'kernel32::OpenProcess(i 0x101001, i 0, i r4) p .r5'
          ${If} $5 <> 0
            ${If} $8 == "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
            ${AndIf} ${isUpdated}
              ; for customInstall: when the last-started ShanFlow that an update ended had started
              System::Call 'kernel32::GetProcessTimes(p r5, *l .r8, *l 0, *l 0, *l 0)'
              ReadRegStr $9 HKCU "${REOPENED_KEY}" "started"
              ${If} $8 L> $9
                WriteRegStr HKCU "${REOPENED_KEY}" "started" $8
              ${EndIf}
              ClearErrors
            ${EndIf}
            System::Call 'kernel32::TerminateProcess(p r5, i 1)'
            System::Call 'kernel32::WaitForSingleObject(p r5, i 5000)'
            System::Call 'kernel32::CloseHandle(p r5)'
          ${EndIf}
        !endif
      ${EndIf}
    ${EndIf}
  ${EndWhile}
  System::Free $1
  Pop $9
  Pop $8
  Pop $7
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
!macroend

; The installer and the uninstaller both run this before they touch a file. Same questions and waits as the original.
!macro customCheckAppRunning
  ${If} ${isUpdated}
    ; the app is quitting to install the update: let it finish
    Sleep 300
  ${EndIf}
  !insertmacro installFolderPrograms 0
  ${If} $R0 > 0
    ${If} ${isUpdated}
      Sleep 1000
    ${ElseIf} ${Cmd} `MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDCANCEL`
      Quit
    ${EndIf}
    DetailPrint "$(appClosing)"
    StrCpy $R1 0
    ${Do}
      !insertmacro installFolderPrograms 1
      Sleep 300
      !insertmacro installFolderPrograms 0
      ${If} $R0 = 0
        ${ExitDo}
      ${EndIf}
      IntOp $R1 $R1 + 1
      ${If} $R1 > 2
      ${AndIf} ${Cmd} `MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDCANCEL`
        Quit
      ${EndIf}
      Sleep 1000
    ${Loop}
  ${EndIf}
!macroend

; #441: an update installed as ShanFlow was closed leaves it closed. If the user opens it again meanwhile, this installer
; ends it, or the old version's uninstaller does, and the new version opens in its place. Two things show that it was
; opened again: the app's log, which ShanFlow writes to as it starts and the one that quit wrote to last before it started
; this installer; and the note both programs leave when they end one (#447), as it may not have written to its log yet.
; $1 is how long after the installer's own start, in 100 ns; the first half second is left to the app that quit.
!macro customInstall
  ReadRegStr $6 HKCU "${REOPENED_KEY}" "started"
  DeleteRegKey HKCU "${REOPENED_KEY}"
  ${If} ${isUpdated}
  ${AndIf} ${Silent}
  ${AndIfNot} ${isForceRun}
    StrCpy $1 0
    ClearErrors
    FileOpen $0 "$APPDATA\ShanFlow\logs\main.log" r
    ${IfNot} ${Errors}
      System::Call 'kernel32::GetFileTime(p r0, p 0, p 0, *l .r1)'
      FileClose $0
    ${EndIf}
    ${If} $6 L> $1
      StrCpy $1 $6
    ${EndIf}
    System::Call 'kernel32::GetProcessTimes(p -1, *l .r2, *l .r3, *l .r4, *l .r5)'
    System::Int64Op $1 - $2
    Pop $1
    ${If} $1 L> 5000000
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "--updated"
    ${EndIf}
  ${EndIf}
!macroend

; FR-108: on a real uninstall, ask why on shanflow.dev. An update or a reinstall runs this uninstaller with /S and
; --updated, and a silent uninstall passes /S: neither opens the page. It runs in the uninstall section, because the
; one-click uninstaller ends that section with Quit and no un.onUninstSuccess ever runs. It checks the /S switch, not
; ${Silent}: the one-click un.onInit turns silent mode on for a real uninstall too.
!macro customUnInstall
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/S" $R1
  ${If} ${Errors}
    ClearErrors
    ${GetOptions} $R0 "--updated" $R1
    ${If} ${Errors}
      ExecShell "open" "https://shanflow.dev/feedback/uninstall?version=${VERSION}"
    ${EndIf}
  ${EndIf}

  ; B-237: Windows can keep a program's files in use after it was ended: for a moment, or half a minute on a busy PC. The
  ; removal that follows this macro tries once and skips them. So move them to the temp folder, which Windows allows, with
  ; the function an update uses, and delete them there as soon as they are free. A reinstall (--updated) has its own retry.
  ${IfNot} ${isUpdated}
    SetOutPath $TEMP
    ${For} $R1 1 20
      RMDir /r $INSTDIR
      ${IfNot} ${FileExists} "$INSTDIR\*.*"
        ${ExitFor}
      ${EndIf}
      CreateDirectory "$PLUGINSDIR\old-install"
      Push ""
      Call un.atomicRMDir
      Pop $R0
      Sleep 500
    ${Next}
    ${For} $R1 1 120
      RMDir /r "$PLUGINSDIR\old-install"
      ${IfNot} ${FileExists} "$PLUGINSDIR\old-install\*.*"
        ${ExitFor}
      ${EndIf}
      Sleep 500
    ${Next}
  ${EndIf}
!macroend
