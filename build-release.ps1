param([string]$SeedInstaller='')
$ErrorActionPreference='Stop'
# The runtime comes from the last installer built (named Fspy-Setup.exe before the rename to Fovea).
if(-not $SeedInstaller){$SeedInstaller=@('Fovea-Setup.exe','Fspy-Setup.exe' | ForEach-Object { Join-Path (Split-Path $PSScriptRoot) $_ } | Where-Object { Test-Path $_ })[0]}
$work=Join-Path $PSScriptRoot ('build-'+[guid]::NewGuid().ToString('N'))
New-Item $work -ItemType Directory | Out-Null
$app=Join-Path $work 'app'
$proc=Start-Process $SeedInstaller -ArgumentList ('/stage "'+$app+'"') -PassThru -Wait -WindowStyle Hidden
if($proc.ExitCode -ne 0){throw 'Runtime extraction failed'}
# Brand the app: the runtime exe becomes Fovea.exe; icon.py redraws Fspy.ico and mark.png and writes the icon group and version block into it
# (taskbar, uninstall entry); the Start shortcut reads resources\icon.ico.
$exe=Join-Path $app 'Fovea.exe'
if(-not (Test-Path $exe)){Rename-Item (Join-Path $app 'fSpy.exe') 'Fovea.exe'}
python (Join-Path $PSScriptRoot 'icon.py') $exe
if($LASTEXITCODE){throw 'Icon update failed'}
Copy-Item (Join-Path $PSScriptRoot 'Fspy.ico') (Join-Path $app 'resources\icon.ico') -Force
Copy-Item (Join-Path $PSScriptRoot 'icon.svg') (Join-Path $app 'resources\icon.svg') -Force
Copy-Item (Join-Path $PSScriptRoot 'mark.png') (Join-Path $app 'resources\icon.png') -Force
# Local UX test MCP server; it runs on Fovea.exe itself with ELECTRON_RUN_AS_NODE=1.
Copy-Item (Join-Path $PSScriptRoot 'fspy-ux-mcp.js') (Join-Path $app 'resources\fspy-ux-mcp.js') -Force
# Blender add-on, shipped with the app (Help > Blender add-on) and next to the installer.
Add-Type -AssemblyName System.IO.Compression.FileSystem
$addonDir=Join-Path $PSScriptRoot 'blender/fspy_workbench'
Get-ChildItem $addonDir -Recurse -Directory -Filter __pycache__ | Remove-Item -Recurse -Force
$addonZip=Join-Path $app 'resources/Fovea-Blender-1.0.1.zip'
# Python's zipfile writes forward-slash entry names (.NET Framework writes backslashes, which
# break the add-on on macOS and Linux).
$zipScript='import os,sys,zipfile
src,dst=sys.argv[1],sys.argv[2]
with zipfile.ZipFile(dst,''w'',zipfile.ZIP_DEFLATED) as z:
    for f in sorted(os.listdir(src)):
        p=os.path.join(src,f)
        if os.path.isfile(p):z.write(p,''fspy_workbench/''+f)'
python -c $zipScript $addonDir $addonZip
if($LASTEXITCODE -ne 0){throw 'Blender add-on zip failed'}
Copy-Item $addonZip (Join-Path $work 'Fovea-Blender-1.0.1.zip')
node (Join-Path $PSScriptRoot 'build.js') (Join-Path $PSScriptRoot 'base') (Join-Path $app 'resources/app.asar')
if($LASTEXITCODE){throw 'Build failed'}
node (Join-Path $PSScriptRoot 'verify.js') $app
if($LASTEXITCODE){throw 'Solver test failed'}
node (Join-Path $PSScriptRoot 'verify-ui.js') $app
if($LASTEXITCODE){throw 'UI test failed'}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$bundle=Join-Path $work 'program.zip'
[IO.Compression.ZipFile]::CreateFromDirectory($app,$bundle)
$out=Join-Path $work 'Fovea-Setup.exe'
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /reference:System.Windows.Forms.dll /reference:Microsoft.CSharp.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll "/win32icon:$PSScriptRoot\Fspy.ico" "/resource:$bundle,program.zip" "/resource:$PSScriptRoot\splash-art.jpg,art.jpg" "/resource:$PSScriptRoot\mark.png,mark.png" "/resource:$app\LICENSE-Fspy.txt,LICENSE.txt" /reference:System.Drawing.dll "/out:$out" "$PSScriptRoot\Setup.cs"
if($LASTEXITCODE){throw 'Installer compilation failed'}
# Checksum published next to the installer: Fovea's updater refuses a download that does not match it.
$hash=(Get-FileHash $out -Algorithm SHA256).Hash.ToLower()
[IO.File]::WriteAllText($out+'.sha256',$hash+'  Fovea-Setup.exe'+"`n")
Write-Output $out
