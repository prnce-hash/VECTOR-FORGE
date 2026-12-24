param(
    [Parameter(Mandatory = $true)][string]$ZXPSignCmd,
    [Parameter(Mandatory = $true)][string]$CertificatePath,
    [string]$OutputPath = "dist\VectorForgeAE.zxp",
    [System.Security.SecureString]$Password
)

$ErrorActionPreference = "Stop"
$sourceRoot = [System.IO.Path]::GetFullPath($PSScriptRoot)
$sourceRootPrefix = $sourceRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar, [System.IO.Path]::AltDirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar

if (!(Test-Path -LiteralPath $ZXPSignCmd -PathType Leaf)) {
    throw "ZXPSignCmd executable not found: $ZXPSignCmd"
}
if (!(Test-Path -LiteralPath $CertificatePath -PathType Leaf)) {
    throw "Signing certificate not found: $CertificatePath"
}

$signerPath = (Resolve-Path -LiteralPath $ZXPSignCmd).Path
$certificate = [System.IO.Path]::GetFullPath((Resolve-Path -LiteralPath $CertificatePath).Path)
if ($certificate.StartsWith($sourceRootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Keep the signing certificate outside the extension source folder."
}

if (![System.IO.Path]::IsPathRooted($OutputPath)) {
    $OutputPath = Join-Path $PSScriptRoot $OutputPath
}
$output = [System.IO.Path]::GetFullPath($OutputPath)
if ([System.IO.Path]::GetExtension($output) -ne ".zxp") {
    throw "OutputPath must end in .zxp."
}
if (Test-Path -LiteralPath $output) {
    throw "Output already exists; choose a new OutputPath or move the existing package first: $output"
}

if (!$Password) {
    $Password = Read-Host "Signing certificate password" -AsSecureString
}
if (!$Password -or $Password.Length -eq 0) {
    throw "A signing certificate password is required."
}

$outputDirectory = Split-Path -Parent $output
if (!(Test-Path -LiteralPath $outputDirectory -PathType Container)) {
    New-Item -ItemType Directory -Path $outputDirectory | Out-Null
}

$stage = Join-Path $env:TEMP ("VectorForgeAE-ZXP-" + [Guid]::NewGuid().ToString("N"))
$temporaryOutput = Join-Path $outputDirectory ("." + [System.IO.Path]::GetFileNameWithoutExtension($output) + "." + [Guid]::NewGuid().ToString("N") + ".tmp.zxp")
$passwordPointer = [IntPtr]::Zero
$plainPassword = $null

try {
    New-Item -ItemType Directory -Path $stage | Out-Null
    foreach ($folder in @("CSXS", "client", "host")) {
        $source = Join-Path $PSScriptRoot $folder
        if (!(Test-Path -LiteralPath $source -PathType Container)) {
            throw "Required extension folder is missing: $folder"
        }
        Copy-Item -LiteralPath $source -Destination (Join-Path $stage $folder) -Recurse
    }

    $bridge = Join-Path $PSScriptRoot "CSInterface.js"
    if (!(Test-Path -LiteralPath $bridge -PathType Leaf)) {
        throw "Required CEP bridge is missing: CSInterface.js"
    }
    Copy-Item -LiteralPath $bridge -Destination $stage

    $passwordPointer = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($Password)
    $plainPassword = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    & $signerPath -sign $stage $temporaryOutput $certificate $plainPassword
    if ($LASTEXITCODE -ne 0) {
        throw "ZXPSignCmd failed with exit code $LASTEXITCODE."
    }
    if (!(Test-Path -LiteralPath $temporaryOutput -PathType Leaf) -or (Get-Item -LiteralPath $temporaryOutput).Length -eq 0) {
        throw "ZXPSignCmd reported success but did not create a non-empty package."
    }
    Move-Item -LiteralPath $temporaryOutput -Destination $output
    Write-Host "Created signed ZXP: $output"
}
finally {
    if ($passwordPointer -ne [IntPtr]::Zero) {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    }
    $plainPassword = $null
    if (Test-Path -LiteralPath $stage -PathType Container) {
        Remove-Item -LiteralPath $stage -Recurse -Force
    }
    if (Test-Path -LiteralPath $temporaryOutput -PathType Leaf) {
        Remove-Item -LiteralPath $temporaryOutput -Force
    }
}
