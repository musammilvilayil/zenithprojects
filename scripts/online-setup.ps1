# Prepares the online database (Supabase) and the settings for Vercel.
#
#   powershell -ExecutionPolicy Bypass -File scripts\online-setup.ps1 -Project <project id>
#
# Run it in your own terminal. It asks for the database password and the secret key without showing them.
# It creates the tables, the two partner accounts and the private file storage, then puts the Vercel settings on the clipboard.
# A copy of the settings is kept in %USERPROFILE%\.zenith-business-manager\online.env, outside this folder.
# Safe to run again: finished migrations and existing accounts are left as they are.
param(
    [Parameter(Mandatory)][ValidatePattern('^[a-z0-9]{15,30}$')][string]$Project,
    [ValidatePattern('^[a-z0-9-]+$')][string]$Region = 'ap-south-1',
    [string]$AppUrl = 'https://zenithprojects.vercel.app'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$folder = Join-Path $env:USERPROFILE '.zenith-business-manager'
$file = Join-Path $folder 'online.env'

function Read-Secret($label) {
    $secure = Read-Host $label -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer).Trim() }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}
function Read-Value($label, $pattern, $problem) {
    while ($true) {
        $value = ([string](Read-Host $label)).Trim()
        if ($value -match $pattern) { return $value }
        Write-Host "  $problem" -ForegroundColor Yellow
    }
}
function New-Secret([int]$bytes) {
    $buffer = New-Object byte[] $bytes
    $random = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $random.GetBytes($buffer) } finally { $random.Dispose() }
    [Convert]::ToBase64String($buffer)
}
function Invoke-Npm([string[]]$arguments, $problem) {
    & npm.cmd @arguments
    if ($LASTEXITCODE -ne 0) { throw $problem }
}

# Supabase puts a project behind one of several shared addresses. Returns the one that knows this project.
function Find-DbHost($user, $secret) {
    $script = @'
const { Client } = require('pg');
const { ZBM_HOST: host, ZBM_USER: user, ZBM_SECRET: password } = process.env;
const client = new Client({ host, port: 5432, user, password, database: 'postgres', ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 20000 });
client.connect().then(() => client.query('select 1')).then(() => { console.log('OK'); process.exit(0); }, (error) => { console.log(error.code === '28P01' ? 'PASSWORD' : 'OTHER ' + error.message); process.exit(0); });
'@
    $problems = @()
    try {
        $env:ZBM_USER = $user; $env:ZBM_SECRET = $secret
        foreach ($index in 0, 1, 2) {
            $env:ZBM_HOST = "aws-$index-$Region.pooler.supabase.com"
            $answer = [string](& node.exe -e $script)
            if ($answer -eq 'OK') { return $env:ZBM_HOST }
            if ($answer -eq 'PASSWORD') { throw 'Supabase did not accept the database password. Run this again. You can set a new one in Supabase under Database > Settings.' }
            $problems += "  $($env:ZBM_HOST): $answer"
        }
    }
    finally { foreach ($name in 'ZBM_HOST', 'ZBM_USER', 'ZBM_SECRET') { [Environment]::SetEnvironmentVariable($name, $null) } }
    throw "The database could not be reached.`n$($problems -join "`n")"
}
function Initialize-Bucket($url, $key, $bucket) {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    $headers = @{ apikey = $key; Authorization = "Bearer $key" }
    $buckets = Invoke-RestMethod -Uri "$url/storage/v1/bucket" -Headers $headers -TimeoutSec 60
    $found = $buckets | Where-Object { $_.id -eq $bucket }
    if ($found -and $found.public) { throw "The storage bucket $bucket is public. Make it private in Supabase, then run this again." }
    if (-not $found) {
        $body = @{ id = $bucket; name = $bucket; public = $false } | ConvertTo-Json
        Invoke-RestMethod -Method Post -Uri "$url/storage/v1/bucket" -Headers $headers -ContentType 'application/json' -Body $body -TimeoutSec 60 | Out-Null
    }
}

# Settings from an earlier run. The encryption key must stay the same.
$saved = @{}
if (Test-Path -LiteralPath $file) {
    foreach ($line in [IO.File]::ReadAllLines($file)) { if ($line -match '^([A-Z0-9_]+)=(.*)$') { $saved[$Matches[1]] = $Matches[2] } }
}

$names = 'DATABASE_URL', 'DIRECT_DATABASE_URL', 'PARTNER1_NAME', 'PARTNER1_EMAIL', 'PARTNER1_PASSWORD', 'PARTNER1_ROLE', 'PARTNER1_KEEP_PASSWORD',
    'PARTNER2_NAME', 'PARTNER2_EMAIL', 'PARTNER2_PASSWORD', 'PARTNER2_ROLE', 'PARTNER2_KEEP_PASSWORD'
$before = @{}
foreach ($name in $names) { $before[$name] = [Environment]::GetEnvironmentVariable($name) }

Push-Location $root
try {
    Write-Host "`nOnline database: $Project" -ForegroundColor Cyan
    $password = Read-Secret 'Supabase database password (hidden)'
    if (-not $password) { throw 'No password was entered.' }
    $dbHost = Find-DbHost "postgres.$Project" $password
    Write-Host "  Connected to $dbHost"
    $login = "postgres.${Project}:$([Uri]::EscapeDataString($password))@$dbHost"
    # The connection is encrypted. The first setting makes "require" mean the same here as in PostgreSQL's own tools.
    $options = 'uselibpqcompat=true&sslmode=require'

    $env:DATABASE_URL = "postgresql://${login}:5432/postgres?$options"
    $env:DIRECT_DATABASE_URL = "postgresql://${login}:5432/postgres?sslmode=require"

    Write-Host "`nCreating the tables" -ForegroundColor Cyan
    Invoke-Npm @('run', '--silent', 'db:migrate') 'The tables were not created. Check the password and run this again.'

    Write-Host "`nPartner accounts" -ForegroundColor Cyan
    $accounts = foreach ($number in 1, 2) {
        [pscustomobject]@{
            Number   = $number
            Name     = Read-Value "Partner $number name" '\S' 'Enter a name.'
            Email    = Read-Value "Partner $number email" '^[^@\s]+@[^@\s]+\.[^@\s]+$' 'Enter a full email address.'
            Password = (New-Secret 12) -replace '[+/=]', 'x'
        }
    }
    foreach ($account in $accounts) {
        $prefix = "PARTNER$($account.Number)"
        Set-Item "env:${prefix}_NAME" $account.Name
        Set-Item "env:${prefix}_EMAIL" $account.Email
        Set-Item "env:${prefix}_PASSWORD" $account.Password
        Set-Item "env:${prefix}_ROLE" $(if ($account.Number -eq 1) { 'OWNER' } else { 'PARTNER' })
        Set-Item "env:${prefix}_KEEP_PASSWORD" 'false'
    }
    Invoke-Npm @('run', '--silent', 'db:seed') 'The accounts were not created.'

    Write-Host "`nFile storage" -ForegroundColor Cyan
    $key = Read-Secret 'Supabase secret key, from Project Settings > API Keys (hidden)'
    if ($key -notmatch '^(sb_secret_|eyJ)') { throw 'That is not a secret key. It starts with sb_secret_ (or eyJ for the older service_role key). Run this again.' }

    Initialize-Bucket "https://$Project.supabase.co" $key 'zenith-private'
    Write-Host '  The private storage zenith-private is ready.'

    $settings = [ordered]@{
        DATABASE_URL              = "postgresql://${login}:6543/postgres?$options"
        APP_URL                   = $AppUrl.TrimEnd('/')
        APP_ENCRYPTION_KEY        = $(if ($saved.APP_ENCRYPTION_KEY) { $saved.APP_ENCRYPTION_KEY } else { New-Secret 32 })
        CRON_SECRET               = $(if ($saved.CRON_SECRET) { $saved.CRON_SECRET } else { (New-Secret 32) -replace '[+/=]', 'x' })
        STORAGE_DRIVER            = 'supabase'
        SUPABASE_URL              = "https://$Project.supabase.co"
        SUPABASE_SERVICE_ROLE_KEY = $key
        SUPABASE_BUCKET           = 'zenith-private'
    }
    $text = ($settings.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join "`r`n"
    New-Item -ItemType Directory -Force -Path $folder | Out-Null
    [IO.File]::WriteAllText($file, $text)
    Set-Clipboard -Value $text

    Write-Host "`nReady." -ForegroundColor Green
    Write-Host 'First sign-in, for accounts that were created now. Write these down; they are not saved. Each partner must choose a new password.'
    foreach ($account in $accounts) { Write-Host "  $($account.Email)   $($account.Password)" }
    Write-Host "`nThe Vercel settings are on the clipboard. In Vercel, open Environment Variables, click the first Key box and press Ctrl+V."
    Write-Host "A copy is in $file. Keep it private."
}
finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $before[$name]) }
    $password = $null; $key = $null
    Pop-Location
}
