; Per-user Windows x64 installer for NesoMochi Cursor (no administrator rights required).
; Build with Inno Setup 6:
;   iscc /DSourceDir=<extracted-NesoMochiCursor-dir> /DOutputDir=build /DAppVersion=1.0.0-beta windows\installer.iss

#ifndef AppVersion
  #define AppVersion "1.0.0-beta"
#endif
#ifndef SourceDir
  #define SourceDir "..\build\win-stage\NesoMochiCursor"
#endif
#ifndef OutputDir
  #define OutputDir "..\build"
#endif

[Setup]
AppId={{9B7C5E4D-61B4-4F8A-B6D0-7E3A85A7F4C1}
AppName=NesoMochi Cursor
AppVersion={#AppVersion}
AppPublisher=NesoMochi Cursor Contributors
DefaultDirName={autopf}\NesoMochi Cursor
DefaultGroupName=NesoMochi Cursor
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DisableProgramGroupPage=yes
SetupIconFile=Fuwa.ico
UninstallDisplayIcon={app}\NesoMochiCursor.exe
LicenseFile=..\LICENSE
OutputDir={#OutputDir}
OutputBaseFilename=NesoMochiCursor-{#AppVersion}-Setup-x64
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: unchecked

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\NesoMochi Cursor\NesoMochi Cursor"; Filename: "{app}\NesoMochiCursor.exe"
Name: "{autoprograms}\NesoMochi Cursor\NesoMochi Cursor (Software 3D)"; Filename: "{app}\Software3D.cmd"; IconFilename: "{app}\NesoMochiCursor.exe"
Name: "{autoprograms}\NesoMochi Cursor\Self-Test"; Filename: "{app}\SelfTest.cmd"
Name: "{autoprograms}\NesoMochi Cursor\Uninstall NesoMochi Cursor"; Filename: "{uninstallexe}"
Name: "{autodesktop}\NesoMochi Cursor"; Filename: "{app}\NesoMochiCursor.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\NesoMochiCursor.exe"; Description: "Launch NesoMochi Cursor"; Flags: nowait postinstall skipifsilent
