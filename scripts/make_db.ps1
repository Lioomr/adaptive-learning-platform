param([Parameter(Mandatory=$true)][ValidatePattern('^[a-zA-Z_][a-zA-Z0-9_]*$')][string]$Name)
docker compose -p notch exec -T db sh -c 'if [ "$1" = "$POSTGRES_DB" ]; then exit 0; fi; createdb -U "$POSTGRES_USER" -O "${POSTGRES_USER}_app" "$1"' sh $Name
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
