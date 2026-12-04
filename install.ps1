$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true   # PowerShell 7.3+: fail on non-zero exit codes

$Repo = 'LalbaAnthony/ai-skills'
$Mkt  = 'ai-skills'

$known = claude plugin marketplace list --json | Out-String | ConvertFrom-Json
if ($known.name -notcontains $Mkt) {
    claude plugin marketplace add $Repo
} else {
    claude plugin marketplace update $Mkt
}

$list = claude plugin list --json --available | Out-String | ConvertFrom-Json

$list.available |
    Where-Object { $_.marketplaceName -eq $Mkt } |
    ForEach-Object { claude plugin install $_.pluginId --scope user }