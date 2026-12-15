# Use the code embedded in the installed panel under Windows .NET Framework.
# Even with -Online this only reads and verifies bytes. No installer is launched.
param([Parameter(Mandatory)][string]$Panel,[switch]$Online)
$ErrorActionPreference='Stop'
$dist=Join-Path (Split-Path -Parent $PSScriptRoot) 'dist'
$exe=Join-Path $dist 'Kontur-Update.exe'
$json=[IO.File]::ReadAllText((Join-Path $dist 'Kontur-Update.json'))
$assembly=[Reflection.Assembly]::Load([IO.File]::ReadAllBytes($Panel))
$type=$assembly.GetType('OnlineUpdate',$true)
$parse=$type.GetMethod('Parse')
$signed=$parse.Invoke($null,@($json))
$version=[Diagnostics.FileVersionInfo]::GetVersionInfo($Panel)
if($signed.Number -ne $version.FilePrivatePart -or $signed.Label -cne $version.ProductVersion -or
    $signed.Label -cne [Diagnostics.FileVersionInfo]::GetVersionInfo($exe).ProductVersion){throw 'Version mismatch'}
function Assert-KonturRejection([scriptblock]$Test){
    try {& $Test}
    catch {
        if($_.Exception.GetBaseException() -is [IO.InvalidDataException]){return}
        throw
    }
    throw 'Invalid update accepted'
}
$package=[IO.File]::ReadAllBytes($exe)
$signed.Verify($package)
$package[100]=$package[100] -bxor 1
Assert-KonturRejection {$signed.Verify($package)}
foreach($field in 'version','release','sha256','bytes','signature'){
    $bad=$json | ConvertFrom-Json
    switch($field){
        'version' {$bad.version++}
        'bytes' {$bad.bytes--}
        'release' {$bad.release+='0'}
        default {
            $first=if($bad.$field.StartsWith('A')){'B'}else{'A'}
            $bad.$field=$first+$bad.$field.Substring(1)
        }
    }
    $tampered=[string]($bad | ConvertTo-Json -Compress)
    Assert-KonturRejection {$parse.Invoke($null,@($tampered))}
}
Write-Host "Verified signed update $($signed.Label). Changed metadata and EXE rejected."
if($Online){
    $latest=$type.GetMethod('Latest').Invoke($null,$null)
    if($latest.Label -ne $signed.Label){throw "Unexpected latest release $($latest.Label)"}
    $signed.Verify($latest.GetPackage($null))
    Write-Host "Verified latest feed and downloaded EXE from the panel without opening a browser."
}
