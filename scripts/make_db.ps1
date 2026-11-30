param([Parameter(Mandatory=$true)][ValidatePattern('^[a-zA-Z_][a-zA-Z0-9_]*$')][string]$Name)
$repoRoot = Split-Path -Parent $PSScriptRoot
$exists = "SELECT 1 FROM pg_database WHERE datname = '$Name';" | docker compose --project-directory $repoRoot -p notch exec -T db sh -c 'psql -U "$POSTGRES_USER" -d postgres -At'
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($exists -contains '1') { exit 0 }
docker compose --project-directory $repoRoot -p notch exec -T db sh -c 'createdb -U "$POSTGRES_USER" -O "${POSTGRES_USER}_app" "$1"' sh $Name
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
