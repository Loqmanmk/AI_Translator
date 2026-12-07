<#
.SYNOPSIS
    Docker-only developer commands for Windows PowerShell (same tasks as the Makefile).

.EXAMPLE
    .\tasks.ps1 up
    .\tasks.ps1 test
    .\tasks.ps1 add-py -Pkg httpx
    .\tasks.ps1 add-js -Pkg zod -Dev
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateSet(
        'help', 'env', 'up', 'down', 'logs', 'ps', 'build',
        'test', 'test-backend', 'test-frontend',
        'lint', 'lint-backend', 'lint-frontend', 'format', 'check',
        'audit', 'audit-backend', 'audit-frontend',
        'shell-backend', 'shell-frontend', 'add-py', 'add-js',
        'up-prod', 'down-prod', 'media', 'clean'
    )]
    [string]$Task = 'help',

    # Package name for add-py / add-js.
    [string]$Pkg,

    # Add the package as a development dependency.
    [switch]$Dev
)

$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

$ProdFile = 'docker-compose.prod.yml'
$FeInstall = 'pnpm install --frozen-lockfile'

# A simple (non-advanced) function on purpose: flags such as -f, -c or -w must be
# passed through to docker untouched instead of being parsed as PowerShell parameters.
function Invoke-Compose {
    & docker compose @args
    if ($LASTEXITCODE -ne 0) {
        throw "docker compose $($args -join ' ') failed (exit code $LASTEXITCODE)."
    }
}

function Invoke-Backend {
    param([string]$Command)
    Initialize-EnvFile
    Invoke-Compose run --rm --no-deps backend sh -c $Command
}

function Invoke-Frontend {
    param([string]$Command)
    Initialize-EnvFile
    Invoke-Compose run --rm --no-deps frontend sh -c $Command
}

function Initialize-EnvFile {
    if (-not (Test-Path '.env')) {
        Copy-Item '.env.example' '.env'
        Write-Host 'Created .env from .env.example'
    }
}

function Assert-Package {
    if (-not $Pkg) { throw "Usage: .\tasks.ps1 $Task -Pkg <name> [-Dev]" }
}

function Show-Help {
    Write-Host @'
Usage: .\tasks.ps1 <task> [-Pkg <name>] [-Dev]

  env             Create .env from .env.example if it is missing
  up              Start the dev stack (hot reload) in the background
  down            Stop the dev stack
  logs            Follow logs of the dev stack
  ps              Show container status
  build           Rebuild dev images
  test            Run all tests with coverage (test-backend, test-frontend)
  lint            Lint, type-check and verify formatting (lint-backend, lint-frontend)
  format          Auto-format and auto-fix both apps
  check           Run pre-commit hooks (in a container) plus frontend checks
  audit           Scan dependencies for known vulnerabilities
  shell-backend   Open a shell in the backend container
  shell-frontend  Open a shell in the frontend container
  add-py          Add a backend dependency:  .\tasks.ps1 add-py -Pkg name [-Dev]
  add-js          Add a frontend dependency: .\tasks.ps1 add-js -Pkg name [-Dev]
  up-prod         Build and start the production stack on http://localhost:8080
  down-prod       Stop the production stack
  media           Regenerate README media (docs/media) from the production stack
  clean           Stop everything and DELETE volumes (dependencies, caches, local database)
'@
}

$BackendTest = 'uv run --frozen pytest --cov --cov-report=term-missing'
$BackendLint = 'uv run --frozen ruff check . && uv run --frozen black --check . && uv run --frozen mypy'
$BackendFormat = 'uv run --frozen ruff check --fix . && uv run --frozen black .'
$BackendAudit = 'uv export --quiet --frozen --no-emit-project --format requirements.txt -o /tmp/requirements.txt && uv run --frozen pip-audit --disable-pip --require-hashes -r /tmp/requirements.txt'
$FrontendLint = "$FeInstall && pnpm lint && pnpm typecheck && pnpm format:check"

switch ($Task) {
    'help' { Show-Help }
    'env' { Initialize-EnvFile }
    'up' {
        Initialize-EnvFile
        Invoke-Compose up --build -d
        Write-Host 'Frontend: http://localhost:5173  |  API docs: http://localhost:8000/docs'
    }
    'down' { Invoke-Compose down }
    'logs' { Invoke-Compose logs -f --tail=100 }
    'ps' { Invoke-Compose ps }
    'build' { Initialize-EnvFile; Invoke-Compose build }
    'test' {
        Invoke-Backend $BackendTest
        Invoke-Frontend "$FeInstall && pnpm test:coverage"
    }
    'test-backend' { Invoke-Backend $BackendTest }
    'test-frontend' { Invoke-Frontend "$FeInstall && pnpm test:coverage" }
    'lint' {
        Invoke-Backend $BackendLint
        Invoke-Frontend $FrontendLint
    }
    'lint-backend' { Invoke-Backend $BackendLint }
    'lint-frontend' { Invoke-Frontend $FrontendLint }
    'format' {
        Invoke-Backend $BackendFormat
        Invoke-Frontend "$FeInstall && pnpm format"
    }
    'check' {
        Initialize-EnvFile
        Invoke-Compose run --rm --no-deps -w /repo backend uv run --frozen --project backend pre-commit run --all-files
        Invoke-Frontend $FrontendLint
    }
    'audit' {
        Invoke-Backend $BackendAudit
        Invoke-Frontend "$FeInstall && pnpm audit --audit-level=high"
    }
    'audit-backend' { Invoke-Backend $BackendAudit }
    'audit-frontend' { Invoke-Frontend "$FeInstall && pnpm audit --audit-level=high" }
    'shell-backend' { Initialize-EnvFile; Invoke-Compose run --rm --no-deps backend bash }
    'shell-frontend' { Initialize-EnvFile; Invoke-Compose run --rm --no-deps frontend sh }
    'add-py' {
        Assert-Package
        $flag = if ($Dev) { '--dev ' } else { '' }
        Invoke-Backend "uv add $flag$Pkg"
    }
    'add-js' {
        Assert-Package
        $flag = if ($Dev) { '-D ' } else { '' }
        Invoke-Frontend "$FeInstall && pnpm add $flag$Pkg"
    }
    'up-prod' {
        Initialize-EnvFile
        Invoke-Compose -f $ProdFile up --build -d
        Write-Host 'App: http://localhost:8080'
    }
    'down-prod' { Invoke-Compose -f $ProdFile down }
    'media' {
        Initialize-EnvFile
        Invoke-Compose -f $ProdFile up --build -d
        Invoke-Compose -f $ProdFile --profile media run --rm --build media
    }
    'clean' {
        Invoke-Compose down --volumes --remove-orphans
        Invoke-Compose -f $ProdFile down --volumes --remove-orphans
    }
}
