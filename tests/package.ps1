# Tests only the release files, no Windows service or network changes.
param([string]$PreviousFolder)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$work=Join-Path $root ('out\Kontur-Check-'+[guid]::NewGuid().ToString('N').Substring(0,8))
$setup=Join-Path $root 'dist\Kontur-Server-Setup.exe'
$version=([Diagnostics.FileVersionInfo]::GetVersionInfo($setup)).FilePrivatePart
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
$module=$client.GetType("ScannerModule")
$confirm=$module.GetMethod('ConfirmedProduct',[Reflection.BindingFlags]'NonPublic,Static')
foreach($state in 'packed','packed_debt','review','resolved','undone','unbound','unknown',''){
    $result=[Collections.Generic.Dictionary[string,object]]::new()
    $result['status']=$state
    if($state -eq 'unbound'){
        if($confirm.Invoke($null,@($result,'000123'))){throw 'Ambiguous reply discarded'}
        $result['error']='QR required'
    }
    if($confirm.Invoke($null,@($result,'000123')) -ne ($state -notin 'unknown','')){throw "Incorrect outbox decision: $state"}
    if($state -in 'unbound','resolved','undone' -and !$result['error'].Contains('000123')){throw 'Missing rejected sticker'}
}
$focus=$module.GetMethod('ForegroundMatches')
if(!$focus.Invoke($null,@('Test window','chrome','Test')) -or $focus.Invoke($null,@('Other tab','chrome','Test')) -or $focus.Invoke($null,@('Test window','notepad','Test'))){throw 'Scanner focus filter failed'}
Write-Host 'Confirmed and uncertain scan results, sticker display and focus checks OK.'
$relative=$client.GetType("ScannerModule").GetMethod("SheetPath")
foreach($folder in 'C:\Test\Root','\\sklad\exchange\Root\'){
   $full=$folder.TrimEnd('\')+'\Print\one.xlsx'
   if($relative.Invoke($null,@($folder,$full)) -cne 'Root/Print/one.xlsx'){throw 'Incorrect workshop path'}
}
$server=$client.GetType("PackingServer")
$normalize=$server.GetMethod('Origin')
foreach($inputName in 'SKLAD',' sklad ','sklad:8787','http://SKLAD:8787/'){
   if($normalize.Invoke($null,@($inputName)) -cne 'http://sklad:8787'){throw "Incorrect server for $inputName"}
}
if($normalize.Invoke($null,@('USERPC_74')) -cne 'http://userpc_74:8787'){throw 'Device with underscore failed'}
if($normalize.Invoke($null,@('192.168.1.15')) -ne 'http://192.168.1.15:8787'){throw 'IP failed'}
foreach($inputName in '','invalid host','user@host','server:8080','http://server/path','server#other'){
   $rejected=$false
   try{[void]$normalize.Invoke($null,@($inputName))}catch{$rejected=$true}
   if(!$rejected){throw "Invalid server accepted: $inputName"}
}
if(!$server.GetMethod('Matches').Invoke($null,@('http://SKLAD:8787','sklad'))){throw 'Same station not recognized'}
if($server.GetMethod('Matches').Invoke($null,@('http://other:8787','sklad'))){throw 'Station mismatch'}
Write-Host 'Device name, IP, saved station and fixed port 8787 OK.'
foreach($name in 'Station.html','Tray.ico'){
   if($client.GetManifestResourceStream($name).Length -lt 512){throw "Resource missing: $name"}
}
foreach($file in 'node.exe','server-only.flag','server\service\KonturService.exe','launcher.mjs','local\prepare.mjs','local\backup.mjs','node_modules\wrangler\bin\wrangler.js'){
   if(!(Test-Path -LiteralPath (Join-Path $work $file))){throw "Missing $file"}
}
$bad=Get-ChildItem -LiteralPath $work -Recurse -File -Force | Where-Object {$_.FullName.Substring($work.Length) -match '\\(\.git|backups|\.wrangler|pending|state)\\|\.(dat|sqlite.*|config|bak|log|key|pem)$'}
if($bad){throw 'Local files found in the release'}
$update=Join-Path $root 'dist\Kontur-Update.exe'
if(([Diagnostics.FileVersionInfo]::GetVersionInfo($update)).FilePrivatePart -ne $version){throw 'Updater version mismatch'}
if(Test-Path (Join-Path $root 'dist\Kontur-Update.json')){
   & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File (Join-Path $PSScriptRoot 'update.ps1') -Panel (Join-Path $work 'Kontur.exe')
   if($LASTEXITCODE -ne 0){throw 'Signature checks failed'}
}
$upgraded=$work+'-upgrade'
if(!$PreviousFolder){$PreviousFolder=$work}
function Test-KonturUpgrade([string]$Source,[string]$Target,[int]$ExpectedCode){
   $proc=Start-Process -FilePath $update -ArgumentList @('/verify',('"'+$Target+'"'),('"'+$Source+'"')) -PassThru -WindowStyle Hidden -Wait
   if($proc.ExitCode -ne $ExpectedCode){throw "Upgrade verification failed $($proc.ExitCode)"}
}
Test-KonturUpgrade $PreviousFolder $upgraded 0
foreach($file in Get-ChildItem -LiteralPath $work -Recurse -File -Force){
    $rel=$file.FullName.Substring($work.Length+1)
    if((Get-FileHash -LiteralPath $file.FullName).Hash -ne (Get-FileHash -LiteralPath (Join-Path $upgraded $rel)).Hash){throw "Upgrade mismatch $rel"}
}
if((Get-ChildItem $upgraded -Recurse -File -Force).Count -ne (Get-ChildItem $work -Recurse -File -Force).Count){throw 'Additional files after upgrade'}
$invalid=$work+'-invalid-source'
[void][IO.Directory]::CreateDirectory($invalid)
[IO.File]::WriteAllText((Join-Path $invalid 'node.exe'),'invalid runtime')
Test-KonturUpgrade $invalid ($work+'-invalid') 8
Write-Host "Offline upgrade matches the full release. Damaged runtime rejected."
Write-Host "Release $version OK. Extracted in $work"
