#Requires -Version 7.0
param(
    [switch]$Compression,
    [switch]$Research,
    [switch]$ReviewPlan,
    [switch]$Reflect,
    [switch]$Fixture,
    [switch]$DumpConfig,
    [string]$Task,
    [ValidateSet('deduplicate', 'truncate')]
    [string]$CompressionStrategy
)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$source = Join-Path $project 'upstream/deepseek-harness'
$profile = if ($Task) { 'headless' } else { 'web' }
$patches = @('internship')
if ($Compression -or $CompressionStrategy) { $patches += 'compression' }
if ($CompressionStrategy -eq 'truncate') { $patches += 'compression-web-truncation' }
if ($Research -or $ReviewPlan -or $Reflect) { $patches += 'research' }
if ($ReviewPlan -and $Reflect) { $patches += 'research-reviewed' }
elseif ($ReviewPlan) { $patches += 'research-plan-review' }
elseif ($Reflect) { $patches += 'research-reflection' }
if ($Fixture) { $patches += 'fixture' }

$dshArgs = @('--profile', $profile)
foreach ($patch in $patches) {
    $dshArgs += @('--patch', (Join-Path $project "config/$patch.yml"))
}
if ($DumpConfig) { $dshArgs += '--dump-config' }
elseif ($Task) { $dshArgs += @('--json', $Task) }
else { $dshArgs += @('--host', '127.0.0.1', '--port', '3080', '--no-open') }

$state = if ($Fixture) { 'fixture-web' } else { 'native' }
$previousHome = $env:DSH_HOME
$previousAgentsHome = $env:DSH_AGENTS_HOME
Push-Location -LiteralPath $source
try {
    $env:DSH_HOME = Join-Path $project ".local/dsh-home-$state"
    $env:DSH_AGENTS_HOME = Join-Path $project ".local/dsh-agents-$state"
    & corepack pnpm dsh @dshArgs
    exit $LASTEXITCODE
} finally {
    $env:DSH_HOME = $previousHome
    $env:DSH_AGENTS_HOME = $previousAgentsHome
    Pop-Location
}
