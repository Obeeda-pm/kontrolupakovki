# Windows x64, Windows PowerShell 5.1 or PowerShell 7
param([switch]$SignUpdate)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$runtime=Join-Path $root 'runtime\Kontur-Runtime-x64.zip'
if(!(Test-Path -LiteralPath $runtime)){throw 'Place Kontur-Runtime-x64.zip from release v101 in runtime\ before building.'}
$runtimeHash=(Get-FileHash $runtime -Algorithm SHA256).Hash
if($runtimeHash -ne (Get-Content installer\runtime.sha256 -Raw).Trim()){throw 'Runtime checksum mismatch'}
$server=Get-Content app\server\index.js -Raw
$version=[int]([regex]::Match($server,'const KONTUR_VERSION=(\d+);').Groups[1].Value)
$series=[regex]::Match($server,"const KONTUR_RELEASE='(\d+\.\d+\.\d+)';").Groups[1].Value
if($version -lt 101 -or $version -gt 65534 -or !$series){throw 'Invalid release version'}
$label=$series+':'+$version
$dist=Join-Path $root 'dist'
$out=Join-Path $root ('out\build-'+[guid]::NewGuid().ToString('N').Substring(0,8))
$stage=Join-Path $out 'app'
$scanner='app\server\scanner-app'
$files=Join-Path $stage 'client\downloads'
foreach($dir in @($out,$files,$dist)){[void][IO.Directory]::CreateDirectory($dir)}
$csc=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$release=Join-Path $out 'Release.cs'
function Write-Release([string]$Digest){
    $content=@"
[assembly:System.Reflection.AssemblyVersion("$series.$version")]
[assembly:System.Reflection.AssemblyInformationalVersion("$label")]
[assembly:System.Reflection.AssemblyProduct("Kontur")]
internal static class Release {
    public const int Number=$version;
    public const string Label="$label";
    public const string RuntimeHash="$runtimeHash";
    public const string AppHash="$Digest";
}
"@
    [IO.File]::WriteAllText($release,$content)
}
function Build-Kontur([string]$Path,[string]$Class,[string[]]$Files){
    & $csc /nologo /target:winexe /optimize+ /codepage:65001 /win32icon:app\kontur.ico /reference:System.Drawing.dll,System.Security.dll,System.Windows.Forms.dll,System.Web.Extensions.dll,System.ServiceProcess.dll,System.IO.Compression.dll,System.IO.Compression.FileSystem.dll,Microsoft.CSharp.dll "/out:$Path" "/main:$Class" $release installer\Common.cs @Files
    if($LASTEXITCODE -ne 0){throw "Compilation failed $Class"}
}
Write-Release ''
$workplace=Join-Path $files "Kontur-Workplace-$version.exe"
Build-Kontur $workplace Workplace @('installer\Workplace.cs',"$scanner\ScannerModule.cs","$scanner\BrowserStation.cs","$scanner\Pending.cs","/resource:$scanner\Station.html,Station.html","/resource:$scanner\kontur-tray.ico,Tray.ico")
$details=@{version=$version;sha256=(Get-FileHash $workplace -Algorithm SHA256).Hash;bytes=(Get-Item $workplace).Length}
[IO.File]::WriteAllText((Join-Path $files 'workplace.json'),($details | ConvertTo-Json -Compress))
$base=(Get-Item app).FullName
foreach($file in Get-ChildItem app -Recurse -File -Force){
    $rel=$file.FullName.Substring($base.Length+1)
    if($rel -match '^server\\scanner-app\\|^server\\service\\|^client\\downloads\\|vinext-server\.json$'){continue}
    if($rel -match '(^|\\)(\.wrangler|node_modules|\.git|backups|state)\\|\.(log|bak|sqlite.*|config|dat|zip|pem|exe|key|pfx)$|(^|\\)\.env'){throw "Unexpected file: $rel"}
    $dest=Join-Path $stage $rel
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))
    Copy-Item -LiteralPath $file.FullName -Destination $dest
}
$service=Join-Path $stage 'server\service\KonturService.exe'
[void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($service))
& $csc /nologo /target:exe /optimize+ /codepage:65001 /reference:System.ServiceProcess.dll "/out:$service" app\server\service\KonturService.cs
if($LASTEXITCODE -ne 0){throw 'Compilation failed: Windows service'}
Build-Kontur (Join-Path $stage 'Kontur.exe') PanelWindow @('installer\Panel.cs','installer\OnlineUpdate.cs','/resource:installer\update-public.xml,update-public.xml','/platform:x64')
[IO.File]::WriteAllText((Join-Path $stage 'version.txt'),$version.ToString())
$manual='Инструкция.txt'
[IO.File]::WriteAllText((Join-Path $stage $manual),[IO.File]::ReadAllText((Join-Path $root 'README.md')),[Text.Encoding]::UTF8)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$payload=Join-Path $out 'application.zip'
[IO.Compression.ZipFile]::CreateFromDirectory($stage,$payload,[IO.Compression.CompressionLevel]::Optimal,$false,[Text.Encoding]::UTF8)
Write-Release (Get-FileHash $payload -Algorithm SHA256).Hash
$exe=Join-Path $dist 'Kontur-Server-Setup.exe'
Build-Kontur $exe Setup @('installer\Setup.cs','installer\Engine.cs',"/resource:$runtime,runtime.zip","/resource:$payload,application.zip",'/platform:x64')
# A small, offline upgrade EXE reuses the already installed runtime. Hash the
# pristine input archive entries, never the active installation on the build PC.
$manifest=Join-Path $out 'runtime.sha256'
$archive=[IO.Compression.ZipFile]::OpenRead($runtime)
$sha=[Security.Cryptography.SHA256]::Create()
try {
    $entries=foreach($entry in $archive.Entries) {
        if(!$entry.Name){continue}
        $stream=$entry.Open()
        try {([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-','')+'  '+$entry.FullName}
        finally {$stream.Dispose()}
    }
    [IO.File]::WriteAllLines($manifest,[string[]]$entries,[Text.UTF8Encoding]::new($false))
} finally {$archive.Dispose();$sha.Dispose()}
$update=Join-Path $dist 'Kontur-Update.exe'
Build-Kontur $update Setup @('installer\Setup.cs','installer\Engine.cs','/define:UPDATE_ONLY',"/resource:$manifest,runtime.sha256","/resource:$payload,application.zip",'/platform:x64')
Copy-Item -LiteralPath $workplace -Destination $dist -Force
$artifacts=@($exe,$update,$workplace)
$feed=Join-Path $dist 'Kontur-Update.json'
if(Test-Path -LiteralPath $feed){Remove-Item -LiteralPath $feed}
if($SignUpdate){
    # The release key stays in the Windows profile. Never create a new key on a build.
    $params=[Security.Cryptography.CspParameters]::new(24)
    $params.KeyContainerName='KonturPacking.UpdateSigning.1'
    $params.Flags=[Security.Cryptography.CspProviderFlags]::UseExistingKey
    $rsa=[Security.Cryptography.RSACryptoServiceProvider]::new($params)
    try {
        if($rsa.ToXmlString($false) -cne (Get-Content installer\update-public.xml -Raw).Trim()){throw 'Incorrect update signing key'}
        $hash=(Get-FileHash $update -Algorithm SHA256).Hash
        $bytes=(Get-Item $update).Length
        $message=[Text.Encoding]::ASCII.GetBytes("Kontur-Update.exe|$series|$version|$bytes|$hash")
        $signature=[Convert]::ToBase64String($rsa.SignData($message,'SHA256'))
        $info=@{release=$series;version=$version;bytes=$bytes;sha256=$hash;signature=$signature}
        [IO.File]::WriteAllText($feed,($info|ConvertTo-Json -Compress))
        $artifacts+=$feed
    } finally {$rsa.Dispose()}
}
$hashes=foreach($p in $artifacts){(Get-FileHash $p -Algorithm SHA256).Hash+'  '+[IO.Path]::GetFileName($p)}
$hashes|Set-Content (Join-Path $dist SHA256.txt) -Encoding ascii
$hashes
