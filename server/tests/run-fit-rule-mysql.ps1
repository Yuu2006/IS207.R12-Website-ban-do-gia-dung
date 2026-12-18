# Run from repo root: powershell -File server/tests/run-fit-rule-mysql.ps1
# Creates a temporary MySQL container only; never uses project Compose volumes.
# PHP_IMAGE: a PHP image with pdo_mysql (default homecare-week4-test:local, built from server/Dockerfile when
# missing, same as run-warranty-mysql-tests.mjs). Migrations are read from server/db/setup.php so this never goes stale.
# Keep this file ASCII-only: Windows PowerShell 5.1 reads BOM-less UTF-8 as ANSI.
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$name = 'is207-fit-rule-test-' + ([guid]::NewGuid().ToString('N').Substring(0, 8))
$password = 'fit_test_only'
$phpImage = if ($env:PHP_IMAGE) { $env:PHP_IMAGE } else { 'homecare-week4-test:local' }
$created = $false

# Same order as setup.php; legacy FitCheck rows are loaded right before 013 to exercise the upgrade path.
$setup = Get-Content -Raw -Encoding UTF8 (Join-Path $repo 'server/db/setup.php')
$migrations = [regex]::Matches($setup, "\['name' => '(\d{3}_[a-z0-9_]+)', 'probe'") | ForEach-Object { $_.Groups[1].Value }
if (-not ($migrations -contains '013_fit_rule_versions')) { throw 'Could not read the migration list from server/db/setup.php.' }
$files = @('database/schema_database.sql')
foreach ($migration in $migrations) {
  if ($migration -eq '013_fit_rule_versions') { $files += 'server/tests/fit-rule-existing.sql' }
  $files += "server/db/migrations/$migration.sql"
}

try {
  docker image inspect $phpImage 2>$null | Out-Null
  if ($LASTEXITCODE -ne 0) {
    Write-Host "Build $phpImage from server/Dockerfile"
    docker build -t $phpImage (Join-Path $repo 'server')
    if ($LASTEXITCODE -ne 0) { throw "Could not build $phpImage." }
  }
  docker run -d --rm --name $name -e "MYSQL_ROOT_PASSWORD=$password" -e MYSQL_DATABASE=fit_rule_isolated mysql:8.4 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not create MySQL test container.' }
  $created = $true
  $ready = $false
  for ($attempt = 0; $attempt -lt 90; $attempt++) {
    try { docker exec -e "MYSQL_PWD=$password" $name mysql -uroot fit_rule_isolated -e 'SELECT 1' 2>$null | Out-Null } catch { }
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Seconds 1
  }
  if (-not $ready) { throw 'MySQL test was not ready.' }
  foreach ($file in $files) {
    $source = Join-Path $repo $file
    Write-Host "Apply $file"
    docker cp $source "${name}:/tmp/fit-import.sql" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not copy $file" }
    docker exec -e "MYSQL_PWD=$password" $name sh -c 'mysql -uroot fit_rule_isolated < /tmp/fit-import.sql'
    if ($LASTEXITCODE -ne 0) { throw "Migration failed at $file" }
  }
  $server = Join-Path $repo 'server'
  docker run --rm --network "container:$name" --mount "type=bind,source=$server,target=/app,readonly" -e DB_HOST=127.0.0.1 -e DB_NAME=fit_rule_isolated -e DB_USER=root -e "DB_PASSWORD=$password" --entrypoint php $phpImage /app/tests/fit-rule-integration.php
  if ($LASTEXITCODE -ne 0) { throw 'FitRule integration test failed.' }
} finally {
  if ($created) { docker rm -f $name | Out-Null }
}
