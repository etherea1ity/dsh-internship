#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false

$project = Split-Path -Parent $PSScriptRoot
$source = Join-Path $project 'upstream/deepseek-harness'
$runtime = Join-Path $project '.local'

function Invoke-CheckedGit {
    & git @args
    if ($LASTEXITCODE -ne 0) { throw "Git failed with exit code $LASTEXITCODE." }
}

if (-not (Test-Path -LiteralPath (Join-Path $source '.git'))) {
    Invoke-CheckedGit -C $project submodule update --init -- upstream/deepseek-harness
}

$gitDir = Invoke-CheckedGit -C $source rev-parse --path-format=absolute --git-dir
$commonDir = Invoke-CheckedGit -C $source rev-parse --path-format=absolute --git-common-dir
if ($gitDir -ne $commonDir) {
    throw 'Run setup in the main DSH submodule checkout.'
}
$commonConfig = Join-Path $commonDir 'config'
$worktreeConfig = Join-Path $gitDir 'config.worktree'

$pointer = & git config --file $commonConfig --get-all core.worktree
$pointerStatus = $LASTEXITCODE
if ($pointerStatus -eq 0) {
    $sourcePath = [System.IO.Path]::GetFullPath($source)
    if (@($pointer).Count -ne 1 -or
        [System.IO.Path]::GetFullPath($pointer, $gitDir) -ne $sourcePath -or
        (Test-Path -LiteralPath $worktreeConfig)) {
        throw 'The submodule has a custom worktree configuration. Review it before installing.'
    }

    New-Item -ItemType Directory -Path $runtime -Force | Out-Null
    $backup = Join-Path $runtime ('dsh-config-' + [guid]::NewGuid().ToString('N') + '.bak')
    Copy-Item -LiteralPath $commonConfig -Destination $backup
    try {
        Invoke-CheckedGit config --file $worktreeConfig core.worktree $pointer
        Invoke-CheckedGit config --file $commonConfig core.repositoryformatversion 1
        Invoke-CheckedGit config --file $commonConfig extensions.worktreeConfig true
        Invoke-CheckedGit config --file $commonConfig --unset-all core.worktree

        $resolved = Invoke-CheckedGit -C $source rev-parse --show-toplevel
        $activePointer = Invoke-CheckedGit -C $source config --worktree --get core.worktree
        if ([System.IO.Path]::GetFullPath($resolved) -ne $sourcePath -or $activePointer -ne $pointer) {
            throw 'Git could not resolve the migrated submodule configuration.'
        }
    } catch {
        Copy-Item -LiteralPath $backup -Destination $commonConfig -Force
        if (Test-Path -LiteralPath $worktreeConfig) {
            Move-Item -LiteralPath $worktreeConfig -Destination ($backup + '.failed-worktree')
        }
        throw
    }
} elseif ($pointerStatus -ne 1) {
    throw 'Git could not read the submodule configuration.'
}

$previousWorkers = $env:PNPM_MAX_WORKERS
Push-Location -LiteralPath $source
try {
    $env:PNPM_MAX_WORKERS = '1'
    & corepack pnpm install --frozen-lockfile --prefer-offline --package-import-method=copy
    if ($LASTEXITCODE -ne 0) { throw "pnpm install failed with exit code $LASTEXITCODE." }
} finally {
    $env:PNPM_MAX_WORKERS = $previousWorkers
    Pop-Location
}
