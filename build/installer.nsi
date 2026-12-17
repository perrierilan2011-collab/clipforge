; ClipForge — 100 % custom NSIS installer & uninstaller
; Obsidian / ember branded UI drawn on a single nsDialogs page (no MUI, no
; default pages or buttons visible). The actual install runs in a silent
; worker instance of the same executable that reports its progress through
; shared files while the UI animates and pumps messages.

Unicode true

!include "common.nsh"
!include "nsDialogs.nsh"
!include "LogicLib.nsh"
!include "WinMessages.nsh"
!include "FileFunc.nsh"

; Standalone test builds only (electron-builder injects its own plugin dir).
!ifdef CF_TEST_PLUGINS
  !addplugindir /x86-unicode "${CF_TEST_PLUGINS}"
!endif

!define INSTALL_REGISTRY_KEY "Software\${APP_GUID}"
!define UNINSTALL_REGISTRY_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_APP_KEY}"

BrandingText " "
ShowInstDetails nevershow
ShowUninstDetails nevershow
RequestExecutionLevel user
WindowIcon on

!ifdef MUI_ICON
  Icon "${MUI_ICON}"
!endif
!ifdef MUI_UNICON
  UninstallIcon "${MUI_UNICON}"
!endif

; Palette (SetCtlColors hex is rendered as 0xRRGGBB — verified on screen)
!define CF_BG        0x0F0E12 ; #0F0E12 obsidian
!define CF_CREAM     0xF7F3EE ; #F7F3EE
!define CF_DIM       0xB5ACA1 ; #B5ACA1
!define CF_FAINT     0x847A70 ; #847A70
!define CF_EMBER     0xFF7A45 ; #FF7A45 light ember
!define CF_EMBER_BG  0xEC5C25 ; #EC5C25 strong ember
!define CF_CARD      0x1B1720 ; #1B1720 raised surface
!define CF_LINE      0x2A2328 ; #2A2328 subtle divider

; --- Controls & state -------------------------------------------------------
Var Dialog
Var CFWorker
Var CFUpdated
Var CFDeleteData
Var CFState
Var CFProfile
Var CFQuality
Var CFLaunch
Var CFProgressPath
Var CFResultPath
Var CFMsgPtr
Var CFShownPct
Var CFTargetPct
Var CFLastStatus
Var CFResultText

; Fonts
Var hFBrand
Var hFKick
Var hFTitle
Var hFTitle2
Var hFSub
Var hFCard
Var hFBtn
Var hFHint
Var hFStatus
Var hFPct

; Installer chrome
Var ImgGlow
Var ImgRail
Var ImgHero
Var BrandLbl
Var DivLine

; Installer — welcome
Var WKick
Var WTitle
Var WText
Var WBullets
Var WHint
Var WBtnGo
Var WBtnQuit

; Installer — config
Var CKick
Var CTitle
Var CSub
Var CProfLbl
Var CProf1
Var CProf2
Var CProf3
Var CProf4
Var CProfDesc
Var CQualLbl
Var CQual1
Var CQual2
Var CQual3
Var CQualDesc
Var CBtnBack
Var CBtnInstall

; Installer — install
Var IKick
Var ITitle
Var IStatus
Var ITrack
Var IFill
Var IPct
Var IDetail

; Installer — done
Var DImg
Var DKick
Var DTitle
Var DText
Var DPath
Var DChkBox
Var DChkLbl
Var DBtnFinish
Var DBtnFolder

; Installer — error
Var EImg
Var EKick
Var ETitle
Var EMsg
Var EBtnRetry
Var EBtnClose

; Uninstaller chrome & screens
Var UDlgGlow
Var UDlgRail
Var UDlgHero
Var UBrand
Var UDivLine
Var UcKick
Var UcTitle
Var UcText
Var UcInfo
Var UcBtnGo
Var UcBtnCancel
Var UpKick
Var UpTitle
Var UpStatus
Var UpTrack
Var UpFill
Var UpPct
Var UpDetail
Var UdImg
Var UdImgWarn
Var UdTitle
Var UdText
Var UdBtnClose

; --- Layout helpers ---------------------------------------------------------
!macro CF_LABEL VAR X Y W H TEXT FONT COLOR
  nsDialogs::CreateControl "STATIC" 0x50000000 0 ${X} ${Y} ${W} ${H} "${TEXT}"
  Pop $${VAR}
  SendMessage $${VAR} ${WM_SETFONT} ${FONT} 1
  SetCtlColors $${VAR} ${COLOR} ${CF_BG}
!macroend

!macro CF_BUTTON VAR X Y W H TEXT FONT
  nsDialogs::CreateControl "STATIC" 0x50000301 0 ${X} ${Y} ${W} ${H} "${TEXT}"
  Pop $${VAR}
  SendMessage $${VAR} ${WM_SETFONT} ${FONT} 1
  SetCtlColors $${VAR} ${CF_CREAM} ${CF_CARD}
!macroend

!macro CF_BITMAP VAR X Y W H FILE
  File "/oname=$PLUGINSDIR\${FILE}" "${BUILD_RESOURCES_DIR}\${FILE}"
  System::Call 'user32::LoadImage(p 0, t "$PLUGINSDIR\${FILE}", i 0, i 0, i 0, i 0x10) p .r0'
  nsDialogs::CreateControl "STATIC" 0x5000000E 0 ${X} ${Y} ${W} ${H} ""
  Pop $${VAR}
  SendMessage $${VAR} ${STM_SETIMAGE} 0 $0
!macroend

!macro CF_LOAD_FONTS
  File "/oname=$PLUGINSDIR\Montserrat-Regular.ttf" "${PROJECT_DIR}\resources\fonts\Montserrat-Regular.ttf"
  File "/oname=$PLUGINSDIR\Montserrat-SemiBold.ttf" "${PROJECT_DIR}\resources\fonts\Montserrat-SemiBold.ttf"
  File "/oname=$PLUGINSDIR\Montserrat-ExtraBold.ttf" "${PROJECT_DIR}\resources\fonts\Montserrat-ExtraBold.ttf"
  System::Call 'gdi32::AddFontResourceEx(t "$PLUGINSDIR\Montserrat-Regular.ttf", i 0x10, p 0)'
  System::Call 'gdi32::AddFontResourceEx(t "$PLUGINSDIR\Montserrat-SemiBold.ttf", i 0x10, p 0)'
  System::Call 'gdi32::AddFontResourceEx(t "$PLUGINSDIR\Montserrat-ExtraBold.ttf", i 0x10, p 0)'
!macroend

!macro CF_CREATE_FONTS
  CreateFont $hFBrand "Montserrat ExtraBold" 18 400
  CreateFont $hFKick "Montserrat SemiBold" 9 400
  CreateFont $hFTitle "Montserrat ExtraBold" 24 400
  CreateFont $hFTitle2 "Montserrat ExtraBold" 20 400
  CreateFont $hFSub "Montserrat" 11 400
  CreateFont $hFCard "Montserrat SemiBold" 10 400
  CreateFont $hFBtn "Montserrat SemiBold" 11 400
  CreateFont $hFHint "Montserrat" 9 400
  CreateFont $hFStatus "Montserrat SemiBold" 11 400
  CreateFont $hFPct "Montserrat SemiBold" 10 400
!macroend

; --- Installer init ---------------------------------------------------------
Function .onInit
  SetShellVarContext current
  ${If} ${RunningX64}
    SetRegView 64
  ${EndIf}

  StrCpy $CFUpdated "0"
  StrCpy $CFWorker "0"
  StrCpy $CFProfile "balanced"
  StrCpy $CFQuality "1080p"
  StrCpy $CFLaunch "1"
  StrCpy $CFState "welcome"

  ${GetParameters} $R0
  ${GetOptions} $R0 "--updated" $R1
  ${IfNot} ${Errors}
    StrCpy $CFUpdated "1"
  ${EndIf}
  ${GetOptions} $R0 "/CF_WORKER=1" $R1
  ${IfNot} ${Errors}
    StrCpy $CFWorker "1"
  ${EndIf}

  InitPluginsDir

  ; Progress channel: worker inherits the parent's paths through the env.
  ReadEnvStr $R0 "CF_PROGRESS"
  ${If} $R0 != ""
    StrCpy $CFProgressPath $R0
    ReadEnvStr $CFResultPath "CF_RESULT"
  ${Else}
    StrCpy $CFProgressPath "$PLUGINSDIR\cf-progress.txt"
    StrCpy $CFResultPath "$PLUGINSDIR\cf-result.txt"
  ${EndIf}

  ; Install directory: honour /D= (already in $INSTDIR), then the UI parent's
  ; target passed to its worker through the environment, then the previous
  ; install location, then the standard per-user Programs folder.
  ${If} $INSTDIR == ""
    ReadEnvStr $R0 "CF_INSTDIR"
    ${If} $R0 != ""
      StrCpy $INSTDIR $R0
    ${Else}
      ReadRegStr $R0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
      ${If} $R0 != ""
        StrCpy $INSTDIR $R0
      ${Else}
        StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${APP_FILENAME}"
      ${EndIf}
    ${EndIf}
  ${EndIf}
FunctionEnd

Function .onUserAbort
  ${If} $CFState == "install"
    Abort
  ${EndIf}
FunctionEnd

Function CFResizeWin
  System::Call 'user32::GetWindowRect(p $HWNDPARENT, @r0)'
  System::Call '*$0(i.r1, i.r2, i.r3, i.r4)'
  IntOp $R5 $3 - $1
  IntOp $R6 $4 - $2
  System::Call 'user32::GetClientRect(p $HWNDPARENT, @r0)'
  System::Call '*$0(i.r1, i.r2, i.r3, i.r4)'
  IntOp $R5 $R5 - $3
  IntOp $R6 $R6 - $4
  IntOp $R5 $R5 + 760
  IntOp $R6 $R6 + 540
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i 0, i 0, i $R5, i $R6, i 0x0006)'
  ; Hide every default NSIS button (Back / Next / Cancel).
  GetDlgItem $0 $HWNDPARENT 1
  ShowWindow $0 0
  GetDlgItem $0 $HWNDPARENT 2
  ShowWindow $0 0
  GetDlgItem $0 $HWNDPARENT 3
  ShowWindow $0 0
FunctionEnd

Function CFApplyDarkTitle
  System::Alloc 4
  Pop $R0
  System::Call '*$R0(i 1)'
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, p $R0, i 4) i .r1'
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 19, p $R0, i 4) i .r1'
  System::Free $R0
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i 0, i 0, i 0, i 0, i 0x37)'
FunctionEnd

; --- Installer page ---------------------------------------------------------
Page custom CFAppCreate CFAppLeave
Page instfiles
SilentInstall normal

Function CFAppCreate
  InitPluginsDir
  !insertmacro CF_LOAD_FONTS

  nsDialogs::Create 1018
  Pop $Dialog
  ${If} $Dialog == error
    Abort
  ${EndIf}
  Call CFResizeWin
  Call CFApplyDarkTitle
  System::Call 'user32::MoveWindow(p $Dialog, i 0, i 0, i 760, i 540, i 1)'
  SetCtlColors $Dialog "" ${CF_BG}
  !insertmacro CF_CREATE_FONTS

  ; Ambient background pieces (small images — never a full-size overlay).
  !insertmacro CF_BITMAP ImgGlow 340 0 420 330 installerGlow.bmp
  !insertmacro CF_BITMAP ImgRail 0 0 3 540 installerRail.bmp
  !insertmacro CF_BITMAP ImgHero 430 96 282 346 installerHero.bmp

  !insertmacro CF_LABEL BrandLbl 48 25 200 26 "ClipForge" $hFBrand ${CF_CREAM}
  nsDialogs::CreateControl "STATIC" 0x50000000 0 48 70 664 1 ""
  Pop $DivLine
  SetCtlColors $DivLine "" ${CF_LINE}

  ; --- Welcome -------------------------------------------------------------
  !insertmacro CF_LABEL WKick 48 88 362 18 "STUDIO DE CLIPPING LOCAL" $hFKick ${CF_EMBER}
  !insertmacro CF_LABEL WTitle 48 106 372 100 "Bienvenue dans$\r$\nClipForge." $hFTitle ${CF_CREAM}
  !insertmacro CF_LABEL WText 48 210 362 100 "Transformez vos vidéos longues en clips verticaux prêts à publier. Sous-titres IA, recadrage intelligent et montage automatique, 100 % sur votre PC." $hFSub ${CF_DIM}
  !insertmacro CF_LABEL WBullets 48 312 372 86 "•  Vos vidéos restent sur votre ordinateur$\r$\n•  Whisper et IA locale, aucune clé à fournir$\r$\n•  Export 9:16 jusqu’à 1080p, sans filigrane" $hFSub ${CF_DIM}
  !insertmacro CF_LABEL WHint 48 402 362 44 "Installation pour cet utilisateur uniquement — aucun droit administrateur requis." $hFHint ${CF_FAINT}
  !insertmacro CF_BUTTON WBtnGo 48 464 200 44 "Commencer" $hFBtn
  SetCtlColors $WBtnGo ${CF_BG} ${CF_EMBER_BG}
  !insertmacro CF_BUTTON WBtnQuit 260 464 110 44 "Quitter" $hFBtn

  ; --- Configuration -------------------------------------------------------
  !insertmacro CF_LABEL CKick 48 88 362 18 "CONFIGURATION" $hFKick ${CF_EMBER}
  !insertmacro CF_LABEL CTitle 48 108 372 44 "Configurons ClipForge." $hFTitle2 ${CF_CREAM}
  !insertmacro CF_LABEL CSub 48 154 366 56 "Choisissez votre profil et la qualité d’export — modifiable à tout moment." $hFSub ${CF_DIM}
  !insertmacro CF_LABEL CProfLbl 48 214 356 18 "PROFIL D’UTILISATION (MODÈLES IA)" $hFKick ${CF_DIM}
  !insertmacro CF_BUTTON CProf1 48 234 176 36 "Équilibré" $hFCard
  !insertmacro CF_BUTTON CProf2 232 234 176 36 "Rapide (PC léger)" $hFCard
  !insertmacro CF_BUTTON CProf3 48 274 176 36 "Qualité maximale" $hFCard
  !insertmacro CF_BUTTON CProf4 232 274 176 36 "Sans analyse IA" $hFCard
  !insertmacro CF_LABEL CProfDesc 48 314 366 42 "" $hFHint ${CF_DIM}
  !insertmacro CF_LABEL CQualLbl 48 358 356 18 "QUALITÉ MAXIMALE DES CLIPS" $hFKick ${CF_DIM}
  !insertmacro CF_BUTTON CQual1 48 376 108 34 "1080p" $hFCard
  !insertmacro CF_BUTTON CQual2 166 376 108 34 "720p" $hFCard
  !insertmacro CF_BUTTON CQual3 284 376 108 34 "Original" $hFCard
  !insertmacro CF_LABEL CQualDesc 48 414 366 42 "" $hFHint ${CF_FAINT}
  !insertmacro CF_BUTTON CBtnBack 48 464 104 44 "Retour" $hFBtn
  !insertmacro CF_BUTTON CBtnInstall 164 464 212 44 "Installer ClipForge" $hFBtn
  SetCtlColors $CBtnInstall ${CF_BG} ${CF_EMBER_BG}

  ; --- Installation progress ----------------------------------------------
  !insertmacro CF_LABEL IKick 48 88 362 18 "INSTALLATION" $hFKick ${CF_EMBER}
  !insertmacro CF_LABEL ITitle 48 108 372 44 "Installation en cours…" $hFTitle2 ${CF_CREAM}
  !insertmacro CF_LABEL IStatus 48 162 366 26 "Préparation de l’installation…" $hFStatus ${CF_CREAM}
  nsDialogs::CreateControl "STATIC" 0x50000000 0 48 202 366 8 ""
  Pop $ITrack
  SetCtlColors $ITrack "" ${CF_CARD}
  nsDialogs::CreateControl "STATIC" 0x50000000 0 48 202 1 8 ""
  Pop $IFill
  SetCtlColors $IFill "" ${CF_EMBER_BG}
  !insertmacro CF_LABEL IPct 48 218 160 22 "0 %" $hFPct ${CF_DIM}
  !insertmacro CF_LABEL IDetail 48 258 366 64 "ClipForge copie les fichiers de l’application. Cela ne prend que quelques instants." $hFHint ${CF_FAINT}

  ; --- Done ----------------------------------------------------------------
  !insertmacro CF_BITMAP DImg 48 92 72 72 installerSuccess.bmp
  !insertmacro CF_LABEL DKick 48 176 362 18 "INSTALLATION TERMINÉE" $hFKick ${CF_EMBER}
  !insertmacro CF_LABEL DTitle 48 198 366 42 "ClipForge est prêt !" $hFTitle2 ${CF_CREAM}
  !insertmacro CF_LABEL DText 48 246 366 62 "" $hFSub ${CF_DIM}
  !insertmacro CF_LABEL DPath 48 312 366 42 "" $hFHint ${CF_FAINT}
  nsDialogs::CreateControl "STATIC" 0x50000301 0 48 364 20 20 ""
  Pop $DChkBox
  SendMessage $DChkBox ${WM_SETFONT} $hFCard 1
  !insertmacro CF_LABEL DChkLbl 76 364 320 22 "Lancer ClipForge après l’installation" $hFCard ${CF_CREAM}
  !insertmacro CF_BUTTON DBtnFinish 48 464 180 44 "Terminer" $hFBtn
  SetCtlColors $DBtnFinish ${CF_BG} ${CF_EMBER_BG}
  !insertmacro CF_BUTTON DBtnFolder 238 464 168 44 "Ouvrir le dossier" $hFBtn

  ; --- Error ---------------------------------------------------------------
  !insertmacro CF_BITMAP EImg 48 92 64 64 installerWarning.bmp
  !insertmacro CF_LABEL EKick 48 170 362 18 "INSTALLATION" $hFKick ${CF_EMBER}
  !insertmacro CF_LABEL ETitle 48 192 372 42 "Installation interrompue." $hFTitle2 ${CF_CREAM}
  !insertmacro CF_LABEL EMsg 48 240 366 168 "" $hFSub ${CF_DIM}
  !insertmacro CF_BUTTON EBtnRetry 48 464 160 44 "Réessayer" $hFBtn
  SetCtlColors $EBtnRetry ${CF_BG} ${CF_EMBER_BG}
  !insertmacro CF_BUTTON EBtnClose 220 464 120 44 "Fermer" $hFBtn

  ; --- Wire clicks ---------------------------------------------------------
  ${NSD_OnClick} $WBtnGo CFOnGoConfig
  ${NSD_OnClick} $WBtnQuit CFOnQuit
  ${NSD_OnClick} $CProf1 CFOnProf1
  ${NSD_OnClick} $CProf2 CFOnProf2
  ${NSD_OnClick} $CProf3 CFOnProf3
  ${NSD_OnClick} $CProf4 CFOnProf4
  ${NSD_OnClick} $CQual1 CFOnQual1
  ${NSD_OnClick} $CQual2 CFOnQual2
  ${NSD_OnClick} $CQual3 CFOnQual3
  ${NSD_OnClick} $CBtnBack CFOnBack
  ${NSD_OnClick} $CBtnInstall CFOnInstall
  ${NSD_OnClick} $DChkBox CFOnLaunchToggle
  ${NSD_OnClick} $DChkLbl CFOnLaunchToggle
  ${NSD_OnClick} $DBtnFinish CFOnFinish
  ${NSD_OnClick} $DBtnFolder CFOnFolder
  ${NSD_OnClick} $EBtnRetry CFOnRetry
  ${NSD_OnClick} $EBtnClose CFOnQuit

  StrCpy $CFState "welcome"
  StrCpy $CFLaunch "1"
  Call CFUpdateProfileUI
  Call CFUpdateQualityUI
  Call CFUpdateLaunchUI
  Call CFShowState
  nsDialogs::Show
FunctionEnd

Function CFAppLeave
  Abort
FunctionEnd

Function CFSavePrefs
  ${If} $CFUpdated == "1"
    Return
  ${EndIf}
  CreateDirectory "$APPDATA\ClipForge"
  FileOpen $0 "$APPDATA\ClipForge\installer-prefs.json" w
  FileWrite $0 '{"profile":"$CFProfile","quality":"$CFQuality"}'
  FileClose $0
FunctionEnd

; --- Installer UI state -----------------------------------------------------
Function CFShowState
  ; Hide every installer screen first.
  ShowWindow $WKick 0
  ShowWindow $WTitle 0
  ShowWindow $WText 0
  ShowWindow $WBullets 0
  ShowWindow $WHint 0
  ShowWindow $WBtnGo 0
  ShowWindow $WBtnQuit 0
  ShowWindow $CKick 0
  ShowWindow $CTitle 0
  ShowWindow $CSub 0
  ShowWindow $CProfLbl 0
  ShowWindow $CProf1 0
  ShowWindow $CProf2 0
  ShowWindow $CProf3 0
  ShowWindow $CProf4 0
  ShowWindow $CProfDesc 0
  ShowWindow $CQualLbl 0
  ShowWindow $CQual1 0
  ShowWindow $CQual2 0
  ShowWindow $CQual3 0
  ShowWindow $CQualDesc 0
  ShowWindow $CBtnBack 0
  ShowWindow $CBtnInstall 0
  ShowWindow $IKick 0
  ShowWindow $ITitle 0
  ShowWindow $IStatus 0
  ShowWindow $ITrack 0
  ShowWindow $IFill 0
  ShowWindow $IPct 0
  ShowWindow $IDetail 0
  ShowWindow $DImg 0
  ShowWindow $DKick 0
  ShowWindow $DTitle 0
  ShowWindow $DText 0
  ShowWindow $DPath 0
  ShowWindow $DChkBox 0
  ShowWindow $DChkLbl 0
  ShowWindow $DBtnFinish 0
  ShowWindow $DBtnFolder 0
  ShowWindow $EImg 0
  ShowWindow $EKick 0
  ShowWindow $ETitle 0
  ShowWindow $EMsg 0
  ShowWindow $EBtnRetry 0
  ShowWindow $EBtnClose 0

  ${If} $CFState == "welcome"
    ShowWindow $WKick 1
    ShowWindow $WTitle 1
    ShowWindow $WText 1
    ShowWindow $WBullets 1
    ShowWindow $WHint 1
    ShowWindow $WBtnGo 1
    ShowWindow $WBtnQuit 1
  ${ElseIf} $CFState == "config"
    ShowWindow $CKick 1
    ShowWindow $CTitle 1
    ShowWindow $CSub 1
    ShowWindow $CProfLbl 1
    ShowWindow $CProf1 1
    ShowWindow $CProf2 1
    ShowWindow $CProf3 1
    ShowWindow $CProf4 1
    ShowWindow $CProfDesc 1
    ShowWindow $CQualLbl 1
    ShowWindow $CQual1 1
    ShowWindow $CQual2 1
    ShowWindow $CQual3 1
    ShowWindow $CQualDesc 1
    ShowWindow $CBtnBack 1
    ShowWindow $CBtnInstall 1
  ${ElseIf} $CFState == "install"
    ShowWindow $IKick 1
    ShowWindow $ITitle 1
    ShowWindow $IStatus 1
    ShowWindow $ITrack 1
    ShowWindow $IFill 1
    ShowWindow $IPct 1
    ShowWindow $IDetail 1
  ${ElseIf} $CFState == "done"
    ShowWindow $DImg 1
    ShowWindow $DKick 1
    ShowWindow $DTitle 1
    ShowWindow $DText 1
    ShowWindow $DPath 1
    ShowWindow $DChkBox 1
    ShowWindow $DChkLbl 1
    ShowWindow $DBtnFinish 1
    ShowWindow $DBtnFolder 1
  ${ElseIf} $CFState == "error"
    ShowWindow $EImg 1
    ShowWindow $EKick 1
    ShowWindow $ETitle 1
    ShowWindow $EMsg 1
    ShowWindow $EBtnRetry 1
    ShowWindow $EBtnClose 1
  ${EndIf}
  System::Call 'user32::RedrawWindow(p $Dialog, p 0, p 0, i 0x0185)'
FunctionEnd

Function CFUpdateProfileUI
  SetCtlColors $CProf1 ${CF_DIM} ${CF_CARD}
  SetCtlColors $CProf2 ${CF_DIM} ${CF_CARD}
  SetCtlColors $CProf3 ${CF_DIM} ${CF_CARD}
  SetCtlColors $CProf4 ${CF_DIM} ${CF_CARD}
  ${If} $CFProfile == "fast"
    SetCtlColors $CProf2 ${CF_BG} ${CF_EMBER_BG}
    System::Call 'user32::SetWindowText(p $CProfDesc, t "Whisper Base + Qwen 2.5 1,5B · ≈ 3,2 Go — rapide, idéal pour les PC légers.")'
  ${ElseIf} $CFProfile == "max"
    SetCtlColors $CProf3 ${CF_BG} ${CF_EMBER_BG}
    System::Call 'user32::SetWindowText(p $CProfDesc, t "Whisper Large v3 + Mistral 7B · ≈ 9,3 Go — précision maximale pour les PC puissants.")'
  ${ElseIf} $CFProfile == "local"
    SetCtlColors $CProf4 ${CF_BG} ${CF_EMBER_BG}
    System::Call 'user32::SetWindowText(p $CProfDesc, t "Sans analyse IA · ≈ 0,8 Go — transcription et détection de visages uniquement.")'
  ${Else}
    SetCtlColors $CProf1 ${CF_BG} ${CF_EMBER_BG}
    System::Call 'user32::SetWindowText(p $CProfDesc, t "Recommandé — Whisper Small + Qwen 2.5 3B · ≈ 4,5 Go, le plus polyvalent.")'
  ${EndIf}
FunctionEnd

Function CFUpdateQualityUI
  SetCtlColors $CQual1 ${CF_DIM} ${CF_CARD}
  SetCtlColors $CQual2 ${CF_DIM} ${CF_CARD}
  SetCtlColors $CQual3 ${CF_DIM} ${CF_CARD}
  ${If} $CFQuality == "720p"
    SetCtlColors $CQual2 ${CF_BG} ${CF_EMBER_BG}
    System::Call 'user32::SetWindowText(p $CQualDesc, t "720p (léger) — environ 7 Mo par clip, idéal pour les connexions lentes.")'
  ${ElseIf} $CFQuality == "original"
    SetCtlColors $CQual3 ${CF_BG} ${CF_EMBER_BG}
    System::Call 'user32::SetWindowText(p $CQualDesc, t "Original — conserve la définition de la vidéo source, environ 35 Mo ou plus.")'
  ${Else}
    SetCtlColors $CQual1 ${CF_BG} ${CF_EMBER_BG}
    System::Call 'user32::SetWindowText(p $CQualDesc, t "1080p (recommandé) — environ 16 Mo par clip, le meilleur rendu pour les réseaux.")'
  ${EndIf}
FunctionEnd

Function CFUpdateLaunchUI
  ${If} $CFLaunch == "1"
    SetCtlColors $DChkBox ${CF_CREAM} ${CF_EMBER_BG}
    System::Call 'user32::SetWindowText(p $DChkBox, t "✓")'
  ${Else}
    SetCtlColors $DChkBox "" ${CF_LINE}
    System::Call 'user32::SetWindowText(p $DChkBox, t "")'
  ${EndIf}
  System::Call 'user32::InvalidateRect(p $DChkBox, p 0, i 1)'
FunctionEnd

Function CFOnGoConfig
  ${If} $CFState != "welcome"
    Return
  ${EndIf}
  StrCpy $CFState "config"
  Call CFUpdateProfileUI
  Call CFUpdateQualityUI
  Call CFShowState
FunctionEnd

Function CFOnQuit
  ${If} $CFState == "install"
    Return
  ${EndIf}
  SendMessage $HWNDPARENT ${WM_COMMAND} 2 0
FunctionEnd

Function CFOnBack
  ${If} $CFState != "config"
    Return
  ${EndIf}
  StrCpy $CFState "welcome"
  Call CFShowState
FunctionEnd

Function CFOnProf1
  ${If} $CFState != "config"
    Return
  ${EndIf}
  StrCpy $CFProfile "balanced"
  Call CFUpdateProfileUI
  System::Call 'user32::RedrawWindow(p $Dialog, p 0, p 0, i 0x0185)'
FunctionEnd

Function CFOnProf2
  ${If} $CFState != "config"
    Return
  ${EndIf}
  StrCpy $CFProfile "fast"
  Call CFUpdateProfileUI
  System::Call 'user32::RedrawWindow(p $Dialog, p 0, p 0, i 0x0185)'
FunctionEnd

Function CFOnProf3
  ${If} $CFState != "config"
    Return
  ${EndIf}
  StrCpy $CFProfile "max"
  Call CFUpdateProfileUI
  System::Call 'user32::RedrawWindow(p $Dialog, p 0, p 0, i 0x0185)'
FunctionEnd

Function CFOnProf4
  ${If} $CFState != "config"
    Return
  ${EndIf}
  StrCpy $CFProfile "local"
  Call CFUpdateProfileUI
  System::Call 'user32::RedrawWindow(p $Dialog, p 0, p 0, i 0x0185)'
FunctionEnd

Function CFOnQual1
  ${If} $CFState != "config"
    Return
  ${EndIf}
  StrCpy $CFQuality "1080p"
  Call CFUpdateQualityUI
  System::Call 'user32::RedrawWindow(p $Dialog, p 0, p 0, i 0x0185)'
FunctionEnd

Function CFOnQual2
  ${If} $CFState != "config"
    Return
  ${EndIf}
  StrCpy $CFQuality "720p"
  Call CFUpdateQualityUI
  System::Call 'user32::RedrawWindow(p $Dialog, p 0, p 0, i 0x0185)'
FunctionEnd

Function CFOnQual3
  ${If} $CFState != "config"
    Return
  ${EndIf}
  StrCpy $CFQuality "original"
  Call CFUpdateQualityUI
  System::Call 'user32::RedrawWindow(p $Dialog, p 0, p 0, i 0x0185)'
FunctionEnd

Function CFOnLaunchToggle
  ${If} $CFState != "done"
    Return
  ${EndIf}
  ${If} $CFLaunch == "1"
    StrCpy $CFLaunch "0"
  ${Else}
    StrCpy $CFLaunch "1"
  ${EndIf}
  Call CFUpdateLaunchUI
FunctionEnd

Function CFOnFinish
  !ifdef CF_DEBUG_LOG
    FileOpen $9 "$TEMP\cf-debug-finish.log" w
    FileWrite $9 "CFOnFinish state=$CFState launch=$CFLaunch"
    FileClose $9
  !endif
  ${If} $CFState != "done"
    Return
  ${EndIf}
  ${If} $CFLaunch == "1"
    SetOutPath "$INSTDIR"
    Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
  ${EndIf}
  SendMessage $HWNDPARENT ${WM_COMMAND} 2 0
FunctionEnd

Function CFOnFolder
  ${If} $CFState != "done"
    Return
  ${EndIf}
  ExecShell "open" "$INSTDIR"
FunctionEnd

Function CFOnRetry
  ${If} $CFState != "error"
    Return
  ${EndIf}
  Call CFOnInstall
FunctionEnd

; --- Installer: start worker + animate progress -----------------------------
Function CFOnInstall
  ${If} $CFState != "config"
  ${AndIf} $CFState != "error"
    Return
  ${EndIf}
  StrCpy $CFState "install"
  StrCpy $CFShownPct 0
  StrCpy $CFTargetPct 0
  StrCpy $CFLastStatus ""
  Call CFSavePrefs

  System::Call 'user32::SetWindowText(p $IStatus, t "Préparation de l’installation…")'
  System::Call 'user32::SetWindowText(p $IPct, t "0 %")'
  System::Call 'user32::MoveWindow(p $IFill, i 48, i 202, i 1, i 8, i 1)'
  Delete "$CFProgressPath"
  Delete "$CFProgressPath.msg"
  Delete "$CFResultPath"
  Call CFShowState

  System::Call 'kernel32::SetEnvironmentVariable(t "CF_PROGRESS", t "$CFProgressPath")'
  System::Call 'kernel32::SetEnvironmentVariable(t "CF_RESULT", t "$CFResultPath")'
  System::Call 'kernel32::SetEnvironmentVariable(t "CF_INSTDIR", t "$INSTDIR")'
  Exec '"$EXEPATH" /CF_WORKER=1 /S'

  ; Grey out the close button while the worker runs.
  System::Call 'user32::GetSystemMenu(p $HWNDPARENT, i 0) p .r0'
  StrCpy $R8 $0
  System::Call 'user32::EnableMenuItem(p $R8, i 0xF060, i 3)'

  System::Alloc 64
  Pop $CFMsgPtr
  StrCpy $R4 0
  StrCpy $CFResultText ""

  CFInstallLoop:
    ; Target percent written by the worker.
    ClearErrors
    FileOpen $0 "$CFProgressPath" r
    ${IfNot} ${Errors}
      FileRead $0 $1
      FileClose $0
      ${If} $1 != ""
        StrCpy $CFTargetPct $1
      ${EndIf}
    ${EndIf}

    ; Status message written by the worker.
    ClearErrors
    FileOpen $0 "$CFProgressPath.msg" r
    ${IfNot} ${Errors}
      FileRead $0 $1
      FileClose $0
      ${If} $1 != ""
      ${AndIf} $1 != $CFLastStatus
        StrCpy $CFLastStatus $1
        System::Call 'user32::SetWindowText(p $IStatus, t "$1")'
      ${EndIf}
    ${EndIf}

    ; Smoothly animate the bar toward the target.
    ${If} $CFShownPct < $CFTargetPct
      IntOp $2 $CFTargetPct - $CFShownPct
      IntOp $2 $2 / 5
      ${If} $2 < 1
        StrCpy $2 1
      ${EndIf}
      IntOp $CFShownPct $CFShownPct + $2
      ${If} $CFShownPct > $CFTargetPct
        StrCpy $CFShownPct $CFTargetPct
      ${EndIf}
      IntOp $3 $CFShownPct * 366
      IntOp $3 $3 / 100
      ${If} $3 < 6
        StrCpy $3 6
      ${EndIf}
      System::Call 'user32::MoveWindow(p $IFill, i 48, i 202, i $3, i 8, i 1)'
      System::Call 'user32::SetWindowText(p $IPct, t "$CFShownPct %")'
    ${EndIf}

    ; Pump the Win32 message queue so the page keeps repainting.
    System::Call 'user32::PeekMessage(p $CFMsgPtr, p 0, i 0, i 0, i 1) i .r0'
    ${If} $0 != 0
      System::Call 'user32::TranslateMessage(p $CFMsgPtr)'
      System::Call 'user32::DispatchMessage(p $CFMsgPtr)'
    ${EndIf}

    ${If} ${FileExists} "$CFResultPath"
      Goto CFInstallFinished
    ${EndIf}
    IntOp $R4 $R4 + 1
    ${If} $R4 > 9000
      StrCpy $CFResultText "ERR:L’installation a pris trop de temps. Réessayez."
      Goto CFInstallFinished
    ${EndIf}
    Sleep 35
    Goto CFInstallLoop

  CFInstallFinished:
    System::Free $CFMsgPtr
    System::Call 'user32::EnableMenuItem(p $R8, i 0xF060, i 0)'
    System::Call 'user32::DrawMenuBar(p $HWNDPARENT)'
    ClearErrors
    FileOpen $0 "$CFResultPath" r
    ${IfNot} ${Errors}
      FileRead $0 $CFResultText
      FileClose $0
    ${EndIf}

    ${If} $CFResultText == "OK"
      System::Call 'user32::MoveWindow(p $IFill, i 48, i 202, i 366, i 8, i 1)'
      System::Call 'user32::SetWindowText(p $IPct, t "100 %")'
      System::Call 'user32::SetWindowText(p $IStatus, t "Installation terminée.")'
      ${If} $CFProfile == "fast"
        StrCpy $R0 "Rapide"
      ${ElseIf} $CFProfile == "max"
        StrCpy $R0 "Qualité maximale"
      ${ElseIf} $CFProfile == "local"
        StrCpy $R0 "Sans analyse IA"
      ${Else}
        StrCpy $R0 "Équilibré"
      ${EndIf}
      ${If} $CFQuality == "720p"
        StrCpy $R1 "720p"
      ${ElseIf} $CFQuality == "original"
        StrCpy $R1 "Original"
      ${Else}
        StrCpy $R1 "1080p"
      ${EndIf}
      System::Call 'user32::SetWindowText(p $DText, t "L’application a été installée avec succès. Profil : $R0 · Qualité : $R1.")'
      System::Call 'user32::SetWindowText(p $DPath, t "Installé dans : $INSTDIR")'
      StrCpy $CFState "done"
      Call CFShowState
    ${Else}
      ; Drop the "ERR:" prefix written by the worker.
      StrCpy $R0 $CFResultText 4
      ${If} $R0 == "ERR:"
        StrCpy $R2 $CFResultText "" 4
      ${Else}
        StrCpy $R2 $CFResultText
      ${EndIf}
      ${If} $R2 == ""
        StrCpy $R2 "Une erreur inattendue est survenue pendant la copie des fichiers."
      ${EndIf}
      System::Call 'user32::SetWindowText(p $EMsg, t "L’installation n’a pas pu se terminer : $R2$\r$\n$\r$\nVérifiez qu’aucune autre version de ClipForge n’est ouverte, puis réessayez.")'
      StrCpy $CFState "error"
      Call CFShowState
    ${EndIf}
FunctionEnd

; --- Installer worker -------------------------------------------------------
Function CFWriteProgress
  ${If} $CFProgressPath != ""
    FileOpen $0 "$CFProgressPath" w
    FileWrite $0 "$R2"
    FileClose $0
    FileOpen $0 "$CFProgressPath.msg" w
    FileWrite $0 "$R3"
    FileClose $0
  ${EndIf}
FunctionEnd

Function CFWriteResult
  ${If} $CFResultPath != ""
    FileOpen $0 "$CFResultPath" w
    FileWrite $0 "$R2"
    FileClose $0
  ${EndIf}
FunctionEnd

Function CFWorkerInstall
  ; Save default preferences when the installer runs silently without prior UI.
  ${If} $CFUpdated != "1"
    ${IfNot} ${FileExists} "$APPDATA\ClipForge\installer-prefs.json"
      Call CFSavePrefs
    ${EndIf}
  ${EndIf}

  StrCpy $R2 2
  StrCpy $R3 "Préparation de l’installation…"
  Call CFWriteProgress

  ; Close a running ClipForge instance (graceful, then forced).
  StrCpy $R2 5
  StrCpy $R3 "Fermeture de ClipForge si nécessaire…"
  Call CFWriteProgress
  nsExec::ExecToStack 'taskkill /IM ClipForge.exe'
  Pop $0
  Pop $1
  Sleep 600
  nsExec::ExecToStack 'taskkill /F /IM ClipForge.exe'
  Pop $0
  Pop $1
  Sleep 150

  ; Uninstall the previous version silently, keeping user data and prefs.
  StrCpy $R2 12
  StrCpy $R3 "Suppression de l’ancienne version…"
  Call CFWriteProgress
  ReadRegStr $R0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${If} $R0 != ""
    ${If} ${FileExists} "$R0\${UNINSTALL_FILENAME}"
      CopyFiles /SILENT "$R0\${UNINSTALL_FILENAME}" "$PLUGINSDIR"
      Rename "$PLUGINSDIR\${UNINSTALL_FILENAME}" "$PLUGINSDIR\cf-old-uninstaller.exe"
      ExecWait '"$PLUGINSDIR\cf-old-uninstaller.exe" /S /KEEP_APP_DATA /currentuser --updated _?=$R0' $R1
      Sleep 250
    ${EndIf}
  ${EndIf}

  ; Extract the application archive.
  StrCpy $R2 22
  StrCpy $R3 "Installation des fichiers de ClipForge…"
  Call CFWriteProgress
  CreateDirectory "$INSTDIR"
  SetOutPath "$INSTDIR"
  !ifdef APP_64
    SetCompress off
    File /oname=$PLUGINSDIR\app-64.${COMPRESSION_METHOD} "${APP_64}"
    SetCompress auto
    Nsis7z::Extract "$PLUGINSDIR\app-64.${COMPRESSION_METHOD}"
  !endif

  ${IfNot} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    StrCpy $R2 "ERR:Les fichiers de l’application n’ont pas pu être extraits."
    Call CFWriteResult
    Return
  ${EndIf}

  StrCpy $R2 86
  StrCpy $R3 "Finalisation de l’installation…"
  Call CFWriteProgress

  ; Embed the custom uninstaller.
  WriteUninstaller "$INSTDIR\${UNINSTALL_FILENAME}"

  ; Shortcuts (Start menu + desktop) with the ClipForge AppUserModelID.
  StrCpy $R2 90
  StrCpy $R3 "Création des raccourcis…"
  Call CFWriteProgress
  SetShellVarContext current
  CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0 "" "" "${PRODUCT_NAME}"
  WinShell::SetLnkAUMI "$DESKTOP\${SHORTCUT_NAME}.lnk" "${APP_ID}"
  CreateShortCut "$SMPROGRAMS\${SHORTCUT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0 "" "" "${PRODUCT_NAME}"
  WinShell::SetLnkAUMI "$SMPROGRAMS\${SHORTCUT_NAME}.lnk" "${APP_ID}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'

  ; Uninstall registry entries (compatible with electron-builder layout).
  StrCpy $R2 95
  StrCpy $R3 "Enregistrement de ClipForge…"
  Call CFWriteProgress
  WriteRegStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$INSTDIR"
  WriteRegStr HKCU "${INSTALL_REGISTRY_KEY}" KeepShortcuts "true"
  WriteRegStr HKCU "${INSTALL_REGISTRY_KEY}" ShortcutName "${SHORTCUT_NAME}"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" DisplayName "${UNINSTALL_DISPLAY_NAME}"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" InstallLocation "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" DisplayVersion "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" Publisher "${PRODUCT_NAME}"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" DisplayIcon "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" UninstallString '"$INSTDIR\${UNINSTALL_FILENAME}" /currentuser'
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" QuietUninstallString '"$INSTDIR\${UNINSTALL_FILENAME}" /currentuser /S'
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" Comments "${APP_DESCRIPTION}"
  !ifdef UNINSTALL_URL_HELP
    WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" HelpLink "${UNINSTALL_URL_HELP}"
  !endif
  !ifdef UNINSTALL_URL_INFO_ABOUT
    WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" URLInfoAbout "${UNINSTALL_URL_INFO_ABOUT}"
  !endif
  !ifdef UNINSTALL_URL_UPDATE_INFO
    WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" URLUpdateInfo "${UNINSTALL_URL_UPDATE_INFO}"
  !endif
  !ifdef UNINSTALL_URL_README
    WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" Readme "${UNINSTALL_URL_README}"
  !endif
  WriteRegDWORD HKCU "${UNINSTALL_REGISTRY_KEY}" NoModify 1
  WriteRegDWORD HKCU "${UNINSTALL_REGISTRY_KEY}" NoRepair 1
  !ifdef ESTIMATED_SIZE
    WriteRegDWORD HKCU "${UNINSTALL_REGISTRY_KEY}" EstimatedSize ${ESTIMATED_SIZE}
  !endif

  StrCpy $R2 100
  StrCpy $R3 "Installation terminée."
  Call CFWriteProgress
  StrCpy $R2 "OK"
  Call CFWriteResult
FunctionEnd

Section "Install"
  Call CFWorkerInstall
SectionEnd

; ============================================================================
;  UNINSTALLER — custom confirm / progress / done screens, silent worker
; ============================================================================
UninstPage custom un.CFUninstCreate un.CFUninstLeave
UninstPage instfiles

Function un.onInit
  SetShellVarContext current
  ${If} ${RunningX64}
    SetRegView 64
  ${EndIf}

  StrCpy $CFWorker "0"
  StrCpy $CFDeleteData "0"
  StrCpy $CFState "confirm"
  StrCpy $CFProfile "balanced"
  StrCpy $CFQuality "1080p"
  StrCpy $CFLaunch "1"

  ${GetParameters} $R0
  ${GetOptions} $R0 "/CF_WORKER=1" $R1
  ${IfNot} ${Errors}
    StrCpy $CFWorker "1"
  ${EndIf}
  ${GetOptions} $R0 "--delete-app-data" $R1
  ${IfNot} ${Errors}
    StrCpy $CFDeleteData "1"
  ${EndIf}

  InitPluginsDir

  ReadEnvStr $R0 "CF_PROGRESS"
  ${If} $R0 != ""
    StrCpy $CFProgressPath $R0
    ReadEnvStr $CFResultPath "CF_RESULT"
  ${Else}
    StrCpy $CFProgressPath "$PLUGINSDIR\cf-progress.txt"
    StrCpy $CFResultPath "$PLUGINSDIR\cf-result.txt"
  ${EndIf}

  ReadRegStr $R0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${If} $R0 != ""
    StrCpy $INSTDIR $R0
  ${ElseIf} $INSTDIR == ""
    StrCpy $INSTDIR $EXEDIR
  ${EndIf}
FunctionEnd

Function un.onUserAbort
  ${If} $CFState == "uprogress"
    Abort
  ${EndIf}
FunctionEnd

Function un.CFResizeWin
  System::Call 'user32::GetWindowRect(p $HWNDPARENT, @r0)'
  System::Call '*$0(i.r1, i.r2, i.r3, i.r4)'
  IntOp $R5 $3 - $1
  IntOp $R6 $4 - $2
  System::Call 'user32::GetClientRect(p $HWNDPARENT, @r0)'
  System::Call '*$0(i.r1, i.r2, i.r3, i.r4)'
  IntOp $R5 $R5 - $3
  IntOp $R6 $R6 - $4
  IntOp $R5 $R5 + 760
  IntOp $R6 $R6 + 540
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i 0, i 0, i $R5, i $R6, i 0x0006)'
  GetDlgItem $0 $HWNDPARENT 1
  ShowWindow $0 0
  GetDlgItem $0 $HWNDPARENT 2
  ShowWindow $0 0
  GetDlgItem $0 $HWNDPARENT 3
  ShowWindow $0 0
FunctionEnd

Function un.CFApplyDarkTitle
  System::Alloc 4
  Pop $R0
  System::Call '*$R0(i 1)'
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, p $R0, i 4) i .r1'
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 19, p $R0, i 4) i .r1'
  System::Free $R0
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i 0, i 0, i 0, i 0, i 0x37)'
FunctionEnd

Function un.CFUninstCreate
  InitPluginsDir
  !insertmacro CF_LOAD_FONTS

  nsDialogs::Create 1018
  Pop $Dialog
  ${If} $Dialog == error
    Abort
  ${EndIf}
  Call un.CFResizeWin
  Call un.CFApplyDarkTitle
  System::Call 'user32::MoveWindow(p $Dialog, i 0, i 0, i 760, i 540, i 1)'
  SetCtlColors $Dialog "" ${CF_BG}
  !insertmacro CF_CREATE_FONTS

  !insertmacro CF_BITMAP UDlgGlow 340 0 420 330 installerGlow.bmp
  !insertmacro CF_BITMAP UDlgRail 0 0 3 540 installerRail.bmp
  !insertmacro CF_BITMAP UDlgHero 430 96 282 346 installerHero.bmp

  !insertmacro CF_LABEL UBrand 48 25 200 26 "ClipForge" $hFBrand ${CF_CREAM}
  nsDialogs::CreateControl "STATIC" 0x50000000 0 48 70 664 1 ""
  Pop $UDivLine
  SetCtlColors $UDivLine "" ${CF_LINE}

  ; --- Confirm -------------------------------------------------------------
  !insertmacro CF_BITMAP UdImgWarn 48 92 64 64 installerWarning.bmp
  !insertmacro CF_LABEL UcKick 48 170 362 18 "DÉSINSTALLATION" $hFKick ${CF_EMBER}
  !insertmacro CF_LABEL UcTitle 48 192 372 42 "Désinstaller ClipForge ?" $hFTitle2 ${CF_CREAM}
  !insertmacro CF_LABEL UcText 48 240 366 130 "ClipForge et ses raccourcis seront supprimés de cet ordinateur.$\r$\n$\r$\nVos vidéos, vos projets, vos clips exportés et vos réglages sont conservés." $hFSub ${CF_DIM}
  !insertmacro CF_LABEL UcInfo 48 376 366 42 "L’application sera fermée automatiquement si elle est ouverte." $hFHint ${CF_FAINT}
  !insertmacro CF_BUTTON UcBtnGo 48 464 180 44 "Désinstaller" $hFBtn
  SetCtlColors $UcBtnGo ${CF_BG} ${CF_EMBER_BG}
  !insertmacro CF_BUTTON UcBtnCancel 240 464 110 44 "Annuler" $hFBtn

  ; --- Progress ------------------------------------------------------------
  !insertmacro CF_LABEL UpKick 48 88 362 18 "DÉSINSTALLATION" $hFKick ${CF_EMBER}
  !insertmacro CF_LABEL UpTitle 48 108 372 44 "Désinstallation…" $hFTitle2 ${CF_CREAM}
  !insertmacro CF_LABEL UpStatus 48 162 366 26 "Préparation de la désinstallation…" $hFStatus ${CF_CREAM}
  nsDialogs::CreateControl "STATIC" 0x50000000 0 48 202 366 8 ""
  Pop $UpTrack
  SetCtlColors $UpTrack "" ${CF_CARD}
  nsDialogs::CreateControl "STATIC" 0x50000000 0 48 202 1 8 ""
  Pop $UpFill
  SetCtlColors $UpFill "" ${CF_EMBER_BG}
  !insertmacro CF_LABEL UpPct 48 218 160 22 "0 %" $hFPct ${CF_DIM}
  !insertmacro CF_LABEL UpDetail 48 258 366 64 "ClipForge supprime ses fichiers et ses raccourcis. Vos projets restent enregistrés." $hFHint ${CF_FAINT}

  ; --- Done ----------------------------------------------------------------
  !insertmacro CF_BITMAP UdImg 48 92 72 72 installerSuccess.bmp
  !insertmacro CF_LABEL UdTitle 48 198 372 42 "ClipForge désinstallé." $hFTitle2 ${CF_CREAM}
  !insertmacro CF_LABEL UdText 48 246 366 170 "Vos vidéos, vos projets et vos réglages sont conservés. Vous pouvez fermer cette fenêtre." $hFSub ${CF_DIM}
  !insertmacro CF_BUTTON UdBtnClose 48 464 160 44 "Fermer" $hFBtn
  SetCtlColors $UdBtnClose ${CF_BG} ${CF_EMBER_BG}

  ${NSD_OnClick} $UcBtnGo un.CFOnUninstGo
  ${NSD_OnClick} $UcBtnCancel un.CFOnUninstCancel
  ${NSD_OnClick} $UdBtnClose un.CFOnUninstClose

  StrCpy $CFState "confirm"
  Call un.CFShowState
  nsDialogs::Show
FunctionEnd

Function un.CFUninstLeave
  Abort
FunctionEnd

Function un.CFShowState
  ShowWindow $UDlgGlow 1
  ShowWindow $UDlgRail 1
  ShowWindow $UDlgHero 1
  ShowWindow $UBrand 1
  ShowWindow $UDivLine 1
  ShowWindow $UdImgWarn 0
  ShowWindow $UcKick 0
  ShowWindow $UcTitle 0
  ShowWindow $UcText 0
  ShowWindow $UcInfo 0
  ShowWindow $UcBtnGo 0
  ShowWindow $UcBtnCancel 0
  ShowWindow $UpKick 0
  ShowWindow $UpTitle 0
  ShowWindow $UpStatus 0
  ShowWindow $UpTrack 0
  ShowWindow $UpFill 0
  ShowWindow $UpPct 0
  ShowWindow $UpDetail 0
  ShowWindow $UdImg 0
  ShowWindow $UdTitle 0
  ShowWindow $UdText 0
  ShowWindow $UdBtnClose 0

  ${If} $CFState == "confirm"
    ShowWindow $UdImgWarn 1
    ShowWindow $UcKick 1
    ShowWindow $UcTitle 1
    ShowWindow $UcText 1
    ShowWindow $UcInfo 1
    ShowWindow $UcBtnGo 1
    ShowWindow $UcBtnCancel 1
  ${ElseIf} $CFState == "uprogress"
    ShowWindow $UpKick 1
    ShowWindow $UpTitle 1
    ShowWindow $UpStatus 1
    ShowWindow $UpTrack 1
    ShowWindow $UpFill 1
    ShowWindow $UpPct 1
    ShowWindow $UpDetail 1
  ${ElseIf} $CFState == "udone"
    ShowWindow $UdImg 1
    ShowWindow $UdTitle 1
    ShowWindow $UdText 1
    ShowWindow $UdBtnClose 1
  ${EndIf}
  System::Call 'user32::RedrawWindow(p $Dialog, p 0, p 0, i 0x0185)'
FunctionEnd

Function un.CFOnUninstCancel
  ${If} $CFState == "uprogress"
    Return
  ${EndIf}
  SendMessage $HWNDPARENT ${WM_COMMAND} 2 0
FunctionEnd

Function un.CFOnUninstClose
  !ifdef CF_DEBUG_LOG
    FileOpen $9 "$TEMP\cf-debug-unclose.log" w
    FileWrite $9 "CFOnUninstClose instdir=$INSTDIR exepath=$EXEPATH temp=$TEMP"
    FileClose $9
  !endif
  ; If the UI runs from the installation folder, schedule its own removal.
  ${If} ${FileExists} "$INSTDIR\${UNINSTALL_FILENAME}"
    !ifdef CF_DEBUG_LOG
      FileOpen $9 "$TEMP\cf-debug-unclose.log" a
      FileWrite $9 " | fileexists-branch"
      FileClose $9
    !endif
    FileOpen $0 "$TEMP\cf-uninst-cleanup.bat" w
    FileWrite $0 '@echo off$\r$\nping -n 3 127.0.0.1 >NUL$\r$\ndel /F /Q "$INSTDIR\${UNINSTALL_FILENAME}" >NUL 2>&1$\r$\nrmdir "$INSTDIR" >NUL 2>&1$\r$\ndel "%~f0" >NUL 2>&1'
    FileClose $0
    ExecShell "open" "$TEMP\cf-uninst-cleanup.bat" SW_HIDE
  ${EndIf}
  SendMessage $HWNDPARENT ${WM_COMMAND} 2 0
FunctionEnd

Function un.CFOnUninstGo
  ${If} $CFState != "confirm"
    Return
  ${EndIf}
  StrCpy $CFState "uprogress"
  StrCpy $CFShownPct 0
  StrCpy $CFTargetPct 0
  StrCpy $CFLastStatus ""
  System::Call 'user32::SetWindowText(p $UpStatus, t "Préparation de la désinstallation…")'
  System::Call 'user32::SetWindowText(p $UpPct, t "0 %")'
  System::Call 'user32::MoveWindow(p $UpFill, i 48, i 202, i 1, i 8, i 1)'
  Delete "$CFProgressPath"
  Delete "$CFProgressPath.msg"
  Delete "$CFResultPath"
  Call un.CFShowState

  System::Call 'kernel32::SetEnvironmentVariable(t "CF_PROGRESS", t "$CFProgressPath")'
  System::Call 'kernel32::SetEnvironmentVariable(t "CF_RESULT", t "$CFResultPath")'
  ${GetFileName} "$EXEPATH" $0
  CopyFiles /SILENT "$EXEPATH" "$PLUGINSDIR"
  Rename "$PLUGINSDIR\$0" "$PLUGINSDIR\cf-uninst-worker.exe"
  Exec '"$PLUGINSDIR\cf-uninst-worker.exe" /CF_WORKER=1 /S'

  System::Call 'user32::GetSystemMenu(p $HWNDPARENT, i 0) p .r0'
  StrCpy $R8 $0
  System::Call 'user32::EnableMenuItem(p $R8, i 0xF060, i 3)'

  System::Alloc 64
  Pop $CFMsgPtr
  StrCpy $R4 0
  StrCpy $CFResultText ""

  un.CFUninstLoop:
    ClearErrors
    FileOpen $0 "$CFProgressPath" r
    ${IfNot} ${Errors}
      FileRead $0 $1
      FileClose $0
      ${If} $1 != ""
        StrCpy $CFTargetPct $1
      ${EndIf}
    ${EndIf}

    ClearErrors
    FileOpen $0 "$CFProgressPath.msg" r
    ${IfNot} ${Errors}
      FileRead $0 $1
      FileClose $0
      ${If} $1 != ""
      ${AndIf} $1 != $CFLastStatus
        StrCpy $CFLastStatus $1
        System::Call 'user32::SetWindowText(p $UpStatus, t "$1")'
      ${EndIf}
    ${EndIf}

    ${If} $CFShownPct < $CFTargetPct
      IntOp $2 $CFTargetPct - $CFShownPct
      IntOp $2 $2 / 5
      ${If} $2 < 1
        StrCpy $2 1
      ${EndIf}
      IntOp $CFShownPct $CFShownPct + $2
      ${If} $CFShownPct > $CFTargetPct
        StrCpy $CFShownPct $CFTargetPct
      ${EndIf}
      IntOp $3 $CFShownPct * 366
      IntOp $3 $3 / 100
      ${If} $3 < 6
        StrCpy $3 6
      ${EndIf}
      System::Call 'user32::MoveWindow(p $UpFill, i 48, i 202, i $3, i 8, i 1)'
      System::Call 'user32::SetWindowText(p $UpPct, t "$CFShownPct %")'
    ${EndIf}

    System::Call 'user32::PeekMessage(p $CFMsgPtr, p 0, i 0, i 0, i 1) i .r0'
    ${If} $0 != 0
      System::Call 'user32::TranslateMessage(p $CFMsgPtr)'
      System::Call 'user32::DispatchMessage(p $CFMsgPtr)'
    ${EndIf}

    ${If} ${FileExists} "$CFResultPath"
      Goto un.CFUninstFinished
    ${EndIf}
    IntOp $R4 $R4 + 1
    ${If} $R4 > 4500
      StrCpy $CFResultText "ERR:La désinstallation a pris trop de temps."
      Goto un.CFUninstFinished
    ${EndIf}
    Sleep 35
    Goto un.CFUninstLoop

  un.CFUninstFinished:
    System::Free $CFMsgPtr
    System::Call 'user32::EnableMenuItem(p $R8, i 0xF060, i 0)'
    System::Call 'user32::DrawMenuBar(p $HWNDPARENT)'
    ClearErrors
    FileOpen $0 "$CFResultPath" r
    ${IfNot} ${Errors}
      FileRead $0 $CFResultText
      FileClose $0
    ${EndIf}
    ${If} $CFResultText == "OK"
      System::Call 'user32::MoveWindow(p $UpFill, i 48, i 202, i 366, i 8, i 1)'
      System::Call 'user32::SetWindowText(p $UpPct, t "100 %")'
      System::Call 'user32::SetWindowText(p $UpStatus, t "Désinstallation terminée.")'
      StrCpy $CFState "udone"
    ${Else}
      StrCpy $R0 $CFResultText 4
      ${If} $R0 == "ERR:"
        StrCpy $R2 $CFResultText "" 4
      ${Else}
        StrCpy $R2 $CFResultText
      ${EndIf}
      ${If} $R2 == ""
        StrCpy $R2 "Une erreur inattendue est survenue."
      ${EndIf}
      System::Call 'user32::SetWindowText(p $UdTitle, t "Échec de l’opération.")'
      System::Call 'user32::SetWindowText(p $UdText, t "$R2$\r$\n$\r$\nVous pouvez fermer cette fenêtre et réessayer depuis le Panneau de configuration.")'
      StrCpy $CFState "udone"
    ${EndIf}
    Call un.CFShowState
FunctionEnd

Function un.CFWriteProgress
  ${If} $CFProgressPath != ""
    FileOpen $0 "$CFProgressPath" w
    FileWrite $0 "$R2"
    FileClose $0
    FileOpen $0 "$CFProgressPath.msg" w
    FileWrite $0 "$R3"
    FileClose $0
  ${EndIf}
FunctionEnd

Function un.CFWriteResult
  ${If} $CFResultPath != ""
    FileOpen $0 "$CFResultPath" w
    FileWrite $0 "$R2"
    FileClose $0
  ${EndIf}
FunctionEnd

Function un.CFWorkerUninstall
  StrCpy $R2 4
  StrCpy $R3 "Préparation de la désinstallation…"
  Call un.CFWriteProgress

  SetShellVarContext current

  ; Close the app if it is still running.
  nsExec::ExecToStack 'taskkill /IM ClipForge.exe'
  Pop $0
  Pop $1
  Sleep 300

  StrCpy $R2 14
  StrCpy $R3 "Suppression des raccourcis…"
  Call un.CFWriteProgress
  ${If} ${FileExists} "$DESKTOP\${SHORTCUT_NAME}.lnk"
    WinShell::UninstShortcut "$DESKTOP\${SHORTCUT_NAME}.lnk"
  ${EndIf}
  Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
  ${If} ${FileExists} "$SMPROGRAMS\${SHORTCUT_NAME}.lnk"
    WinShell::UninstShortcut "$SMPROGRAMS\${SHORTCUT_NAME}.lnk"
  ${EndIf}
  Delete "$SMPROGRAMS\${SHORTCUT_NAME}.lnk"
  WinShell::UninstAppUserModelId "${APP_ID}"

  StrCpy $R2 34
  StrCpy $R3 "Suppression des fichiers de l’application…"
  Call un.CFWriteProgress
  SetOutPath "$TEMP"
  RMDir /r "$INSTDIR"

  StrCpy $R2 68
  StrCpy $R3 "Suppression des entrées d’installation…"
  Call un.CFWriteProgress
  DeleteRegKey HKCU "${UNINSTALL_REGISTRY_KEY}"
  !ifdef UNINSTALL_REGISTRY_KEY_2
    DeleteRegKey HKCU "${UNINSTALL_REGISTRY_KEY_2}"
  !endif
  DeleteRegKey HKCU "${INSTALL_REGISTRY_KEY}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'

  ${If} $CFDeleteData == "1"
    StrCpy $R2 82
    StrCpy $R3 "Suppression des projets et réglages…"
    Call un.CFWriteProgress
    RMDir /r "$APPDATA\${PRODUCT_FILENAME}"
    !ifdef APP_PRODUCT_FILENAME
      RMDir /r "$APPDATA\${APP_PRODUCT_FILENAME}"
    !endif
    !ifdef APP_PACKAGE_NAME
      RMDir /r "$APPDATA\${APP_PACKAGE_NAME}"
    !endif
  ${EndIf}

  StrCpy $R2 100
  StrCpy $R3 "Désinstallation terminée."
  Call un.CFWriteProgress
  StrCpy $R2 "OK"
  Call un.CFWriteResult
FunctionEnd

Section "Uninstall"
  Call un.CFWorkerUninstall
SectionEnd
