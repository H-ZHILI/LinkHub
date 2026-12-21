param(
    [string]$BaseUrl = "http://127.0.0.1:8080",
    [Parameter(Mandatory = $true)]
    [string]$Username,
    [Parameter(Mandatory = $true)]
    [string]$Password
)

$ErrorActionPreference = "Stop"

function Assert-True {
    param([bool]$Condition, [string]$Message)
    if (-not $Condition) {
        throw $Message
    }
}

$health = Invoke-RestMethod "$BaseUrl/health"
Assert-True ($health.status -eq "ok") "Backend health check failed."

$homePage = Invoke-WebRequest "$BaseUrl/" -UseBasicParsing
Assert-True ($homePage.StatusCode -eq 200) "Frontend root page failed."

$login = Invoke-RestMethod "$BaseUrl/api/auth/login" -Method Post `
    -ContentType "application/x-www-form-urlencoded" `
    -Body @{ username = $Username; password = $Password }
Assert-True (-not [string]::IsNullOrWhiteSpace($login.access_token)) "Login did not return a token."

$headers = @{ Authorization = "Bearer $($login.access_token)" }
$me = Invoke-RestMethod "$BaseUrl/api/auth/me" -Headers $headers
Assert-True ($me.username -eq $Username) "Authenticated user response is incorrect."

Write-Output "Compose integration checks passed for $Username."
