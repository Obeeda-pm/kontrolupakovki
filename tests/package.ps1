# Tests only the release files, no Windows service or network changes.
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$work=Join-Path $root ('out\Kontur-Check-'+[guid]::NewGuid().ToString('N').Substring(0,8))
$setup=Join-Path $root 'dist\Kontur-Server-Setup.exe'
$version=([Diagnostics.FileVersionInfo]::GetVersionInfo($setup)).FileBuildPart
if($version -lt 101){throw 'Version not set on EXE'}
$p=Start-Process -FilePath $setup -ArgumentList @('/verify',('"'+$work+'"')) -PassThru -WindowStyle Hidden -Wait
if($p.ExitCode -ne 0){throw "Unpack failed $($p.ExitCode)"}
$meta=Get-Content (Join-Path $work 'client\downloads\workplace.json') -Raw | ConvertFrom-Json
$exe="Kontur-Workplace-$version.exe"
$embedded=Join-Path $work "client\downloads\$exe"
$dist=Join-Path $root "dist\$exe"
if($version -ne $meta.version -or $version -ne [int](Get-Content (Join-Path $work 'version.txt'))){throw 'Version mismatch'}
if((Get-FileHash $embedded).Hash -ne $meta.sha256 -or (Get-FileHash $dist).Hash -ne $meta.sha256 -or (Get-Item $embedded).Length -ne $meta.bytes){throw 'Workplace hash mismatch'}
$client=[Reflection.Assembly]::Load([IO.File]::ReadAllBytes($dist))
foreach($name in 'Station.html','Tray.ico'){
   if($client.GetManifestResourceStream($name).Length -lt 512){throw "Resource missing: $name"}
}
foreach($file in 'node.exe','server-only.flag','server\service\KonturService.exe','launcher.mjs','local\prepare.mjs','local\backup.mjs','node_modules\wrangler\bin\wrangler.js'){
   if(!(Test-Path -LiteralPath (Join-Path $work $file))){throw "Missing $file"}
}
$bad=Get-ChildItem -LiteralPath $work -Recurse -File -Force | Where-Object {$_.FullName.Substring($work.Length) -match '\\(\.git|backups|\.wrangler|pending|state)\\|\.(dat|sqlite.*|config|bak|log|key|pem)$'}
if($bad){throw 'Local files found in the release'}
Write-Host "Release $version OK. Extracted in $work"
