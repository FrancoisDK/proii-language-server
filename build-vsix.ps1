<#
.SYNOPSIS
  Build a .vsix package for the PRO/II Language Server extension without needing vsce or Node 14+.
  Compiles TypeScript first (requires Node 12+), then manually assembles the zip-based vsix.
#>

param(
    [string]$Version = "1.0.5",
    [string]$OutDir  = $PSScriptRoot
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# VS Code's VSIX installer expects JSON without a UTF-8 BOM.
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$root    = $PSScriptRoot
$staging = Join-Path $root "_vsix_build"

function Remove-StagingDirectory {
    param([string]$Path)

    if (-not (Test-Path $Path)) { return }

    for ($attempt = 1; $attempt -le 10; $attempt++) {
        try {
            Remove-Item $Path -Recurse -Force -ErrorAction Stop
            return
        } catch {
            Start-Sleep -Milliseconds 300
        }
    }

    # Node_modules can briefly hold file handles on Windows. Retry cleanup with
    # the native directory remover instead of failing an otherwise valid build.
    & cmd.exe /d /c "rmdir /s /q `"$Path`"" | Out-Null
    if (Test-Path $Path) {
        Write-Warning "Could not remove staging directory: $Path"
        Write-Warning "Delete it manually before the next build if it remains."
    }
}

# ─── 1. Compile TypeScript ────────────────────────────────────────────────────
Write-Host "Compiling server..." -ForegroundColor Cyan
& node "$root\server\node_modules\typescript\bin\tsc" -b "$root\server"
if ($LASTEXITCODE -ne 0) { throw "Server compilation failed" }

Write-Host "Compiling client..." -ForegroundColor Cyan
& node "$root\client\node_modules\typescript\bin\tsc" -b "$root\client"
if ($LASTEXITCODE -ne 0) { throw "Client compilation failed" }

# ─── 2. Prepare staging directory ────────────────────────────────────────────
Write-Host "Staging files..." -ForegroundColor Cyan
Remove-StagingDirectory $staging
$ext = "$staging\extension"
New-Item -ItemType Directory -Path $ext | Out-Null

# Fast directory copy via robocopy (exit code 1 = success with files copied)
function RCopy([string]$Src, [string]$Dst, [string[]]$Exclude = @()) {
    if (-not (Test-Path $Src)) { return }
    $args = @($Src, $Dst, "/E", "/NP", "/NFL", "/NDL", "/NJH", "/NJS")
    foreach ($x in $Exclude) { $args += "/XD"; $args += $x }
    $rc = (robocopy @args)
    if ($LASTEXITCODE -gt 1) { throw "robocopy failed ($LASTEXITCODE): $Src -> $Dst" }
}

# Root extension files — patch version in package.json before copying
foreach ($f in @("package.json","README.md","CHANGELOG.md","language-configuration.json","LICENSE","proii.png")) {
    $src = Join-Path $root $f
    if (-not (Test-Path $src)) { continue }
    if ($f -eq "package.json") {
        $pkgJson = Get-Content $src -Raw | ConvertFrom-Json
        $pkgJson.version = $Version
        $patched = $pkgJson | ConvertTo-Json -Depth 20
      [System.IO.File]::WriteAllText("$ext\package.json", $patched, $Utf8NoBom)
    } else {
        Copy-Item $src $ext
    }
}
RCopy "$root\syntaxes" "$ext\syntaxes"
if (Test-Path "$root\snippets") { RCopy "$root\snippets" "$ext\snippets" }

# Ship exactly the runtime dependency closure of each side's package.json.
#
# A hand-maintained denylist of dev packages is unsafe: it silently strips
# transitive *runtime* dependencies too. That is what broke 1.0.1 — `minimatch`
# and `semver` were listed as dev packages, but `vscode-languageclient` requires
# both at load time, so the client threw `Cannot find module 'minimatch'` during
# activation and every LSP feature (hover included) stopped working.
#
# Computing the closure from package.json instead means a new runtime dependency
# is packaged automatically and can never be dropped by accident.
function Get-RuntimeClosure {
    param([string]$Root)

    $keep  = New-Object System.Collections.Generic.HashSet[string]
    $queue = New-Object System.Collections.Generic.Queue[string]

    $pkgPath = Join-Path $Root 'package.json'
    if (-not (Test-Path $pkgPath)) { return $keep }

    $pkg = Get-Content $pkgPath -Raw | ConvertFrom-Json
    if ($pkg.PSObject.Properties.Name -contains 'dependencies') {
        foreach ($d in $pkg.dependencies.PSObject.Properties.Name) { $queue.Enqueue($d) }
    }

    while ($queue.Count -gt 0) {
        $name = $queue.Dequeue()
        if (-not $keep.Add($name)) { continue }

        $dir = Join-Path $Root "node_modules\$name"
        $pj  = Join-Path $dir 'package.json'
        if (-not (Test-Path $pj)) { continue }

        $j = Get-Content $pj -Raw | ConvertFrom-Json
        if ($j.PSObject.Properties.Name -contains 'dependencies') {
            foreach ($d in $j.dependencies.PSObject.Properties.Name) { $queue.Enqueue($d) }
        }
    }

    return $keep
}

# Every top-level node_modules entry that is not part of the runtime closure.
# Full paths are used so a nested node_modules inside a kept package is never
# matched by name.
function Get-NodeModulesExcludes {
    param([string]$Root, [System.Collections.Generic.HashSet[string]]$Keep)

    $excludes = @()
    $nm = Join-Path $Root 'node_modules'
    if (-not (Test-Path $nm)) { return $excludes }

    foreach ($d in Get-ChildItem $nm -Directory) {
        if (-not $Keep.Contains($d.Name)) { $excludes += $d.FullName }
    }
    return $excludes
}

# Generic directories inside a shipped package that are never needed at runtime.
$DevExcludes = @(".cache", "__tests__", "test", "tests", "benchmark")

# Client: compiled output + runtime deps + package.json
New-Item -ItemType Directory -Path "$ext\client" | Out-Null
Copy-Item "$root\client\package.json" "$ext\client"
RCopy "$root\client\out" "$ext\client\out"
$clientKeep = Get-RuntimeClosure "$root\client"
$clientExcludes = $DevExcludes + (Get-NodeModulesExcludes "$root\client" $clientKeep)
RCopy "$root\client\node_modules" "$ext\client\node_modules" $clientExcludes

# Server: compiled output + runtime deps + package.json
New-Item -ItemType Directory -Path "$ext\server" | Out-Null
Copy-Item "$root\server\package.json" "$ext\server"
RCopy "$root\server\out" "$ext\server\out"
$serverKeep = Get-RuntimeClosure "$root\server"
$serverExcludes = $DevExcludes + (Get-NodeModulesExcludes "$root\server" $serverKeep)
RCopy "$root\server\node_modules" "$ext\server\node_modules" $serverExcludes

# ─── 2b. Verify the staged runtime closure is complete ───────────────────────
# Guards against a packaging regression shipping a VSIX whose client or server
# throws `Cannot find module ...` on activation.
function Assert-RuntimeClosureStaged {
    param([string]$Side, [System.Collections.Generic.HashSet[string]]$Keep)

    $missing = @()
    foreach ($name in $Keep) {
        if (-not (Test-Path "$ext\$Side\node_modules\$name\package.json")) {
            $missing += $name
        }
    }
    if ($missing.Count -gt 0) {
        throw "Packaging incomplete for '$Side': missing runtime dependencies: $($missing -join ', ')"
    }
    Write-Host "  $Side runtime closure OK ($($Keep.Count) packages)" -ForegroundColor DarkGray
}

Assert-RuntimeClosureStaged "client" $clientKeep
Assert-RuntimeClosureStaged "server" $serverKeep

# ─── 3. Write [Content_Types].xml ────────────────────────────────────────────
$contentTypesXml = @'
<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension=".json"         ContentType="application/json"/>
  <Default Extension=".vsixmanifest" ContentType="text/xml"/>
  <Default Extension=".js"           ContentType="application/javascript"/>
  <Default Extension=".mjs"          ContentType="application/javascript"/>
  <Default Extension=".cjs"          ContentType="application/octet-stream"/>
  <Default Extension=".ts"           ContentType="video/mp2t"/>
  <Default Extension=".md"           ContentType="text/markdown"/>
  <Default Extension=".txt"          ContentType="text/plain"/>
  <Default Extension=".map"          ContentType="application/json"/>
  <Default Extension=".tsbuildinfo"  ContentType="application/octet-stream"/>
  <Default Extension=".png"          ContentType="image/png"/>
  <Default Extension=".svg"          ContentType="image/svg+xml"/>
  <Default Extension=".inp"          ContentType="application/octet-stream"/>
  <Default Extension=".node"         ContentType="application/octet-stream"/>
  <Default Extension=".sh"           ContentType="application/x-sh"/>
  <Default Extension=".yml"          ContentType="text/yaml"/>
  <Default Extension=".html"         ContentType="text/html"/>
  <Default Extension=".css"          ContentType="text/css"/>
</Types>
'@
# Use .NET to write UTF-8 without BOM (handles [] in filename safely)
[System.IO.File]::WriteAllText("$staging\[Content_Types].xml", $contentTypesXml, $Utf8NoBom)

# ─── 4. Write extension.vsixmanifest ─────────────────────────────────────────
$vsixManifest = @"
<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0"
    xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011"
    xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US"
              Id="proii-language-server"
              Version="$Version"
              Publisher="francois-de-klerk" />
    <DisplayName>PRO/II Language Server</DisplayName>
    <Description xml:space="preserve">Language Server Protocol (LSP) implementation for PRO/II process simulation files - hover, completion, go-to-definition, find-references, document outline</Description>
    <Tags>proii,pro/ii,chemical engineering,process simulation,lsp,language-server,__ext_inp,__ext_out,__ext_sdf,__ext_p2i</Tags>
    <Categories>Programming Languages,Linters,Formatters</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="^1.74.0" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionDependencies" Value="" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionPack" Value="" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace" />
      <Property Id="Microsoft.VisualStudio.Services.GitHubFlavoredMarkdown" Value="true" />
      <Property Id="Microsoft.VisualStudio.Services.Content.Pricing" Value="Free"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Source" Value="https://github.com/FrancoisDK/proii-language-server.git" />
      <Property Id="Microsoft.VisualStudio.Services.Links.GitHub" Value="https://github.com/FrancoisDK/proii-language-server.git" />
    </Properties>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code"/>
  </Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest"
           Path="extension/package.json"
           Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details"
           Path="extension/README.md"
           Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Icons.Default"
           Path="extension/proii.png"
           Addressable="true" />
  </Assets>
</PackageManifest>
"@
[System.IO.File]::WriteAllText("$staging\extension.vsixmanifest", $vsixManifest, $Utf8NoBom)

# ─── 5. Zip into .vsix ────────────────────────────────────────────────────────
$vsixName = "proii-language-server-$Version.vsix"
$vsixPath = Join-Path $OutDir $vsixName
if (Test-Path $vsixPath) { Remove-Item $vsixPath -Force }
$zipPath  = $vsixPath -replace '\.vsix$', '.zip'
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }

Write-Host "Packaging $vsixName ..." -ForegroundColor Cyan
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($staging, $zipPath, [System.IO.Compression.CompressionLevel]::Optimal, $false)
Move-Item $zipPath $vsixPath -Force

# Cleanup staging
Remove-StagingDirectory $staging

Write-Host ""
Write-Host "Built: $vsixPath" -ForegroundColor Green
Write-Host "Install: code --install-extension `"$vsixPath`"" -ForegroundColor DarkGray

