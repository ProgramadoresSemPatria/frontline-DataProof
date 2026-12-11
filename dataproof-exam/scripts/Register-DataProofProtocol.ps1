<#
.SYNOPSIS
    Registra ou remove o protocolo personalizado dataproof:// no Windows para desenvolvimento e demonstração sem depender de instalador MSI.

.DESCRIPTION
    Por padrão registra em HKCU:\Software\Classes\dataproof (não requer privilégios de Administrador).
    Com -AllUsers, registra em HKLM:\Software\Classes\dataproof (requer PowerShell elevado como Administrador).

.PARAMETER ExecutablePath
    Caminho completo para o executável SafeExamBrowser.exe compilado. Se omitido, o script busca automaticamente em SafeExamBrowser.Runtime\bin.

.PARAMETER AllUsers
    Registra o protocolo para todos os usuários da máquina (HKLM).

.PARAMETER Unregister
    Remove o registro do protocolo dataproof://.

.EXAMPLE
    .\scripts\Register-DataProofProtocol.ps1

.EXAMPLE
    .\scripts\Register-DataProofProtocol.ps1 -ExecutablePath "C:\DataProofExam\SafeExamBrowser.exe"

.EXAMPLE
    .\scripts\Register-DataProofProtocol.ps1 -Unregister
#>
[CmdletBinding()]
param(
    [string]$ExecutablePath,
    [switch]$AllUsers,
    [switch]$Unregister
)

$ErrorActionPreference = 'Stop'

$rootHive = if ($AllUsers) { 'HKLM:\Software\Classes' } else { 'HKCU:\Software\Classes' }
$protocolKey = Join-Path $rootHive 'dataproof'

if ($Unregister) {
    if (Test-Path $protocolKey) {
        Remove-Item -Path $protocolKey -Recurse -Force
        Write-Host "Protocolo dataproof:// removido de $protocolKey." -ForegroundColor Yellow
    } else {
        Write-Host "Protocolo dataproof:// não estava registrado em $protocolKey." -ForegroundColor Gray
    }
    exit 0
}

if ([string]::IsNullOrWhiteSpace($ExecutablePath)) {
    $repoRoot = Split-Path -Parent $PSScriptRoot
    $candidates = @(
        (Join-Path $repoRoot 'SafeExamBrowser.Runtime\bin\x64\Release\SafeExamBrowser.exe'),
        (Join-Path $repoRoot 'SafeExamBrowser.Runtime\bin\x64\Debug\SafeExamBrowser.exe'),
        (Join-Path $repoRoot 'SafeExamBrowser.Runtime\bin\x86\Release\SafeExamBrowser.exe'),
        (Join-Path $repoRoot 'SafeExamBrowser.Runtime\bin\x86\Debug\SafeExamBrowser.exe')
    )

    $ExecutablePath = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1

    if ([string]::IsNullOrWhiteSpace($ExecutablePath)) {
        throw "Executável SafeExamBrowser.exe não encontrado nas pastas de build padrão. Compile a solução primeiro ou informe -ExecutablePath."
    }
}

$resolvedExecutable = (Resolve-Path $ExecutablePath).Path
$commandValue = "`"$resolvedExecutable`" `"%1`""
$iconValue = "`"$resolvedExecutable`",0"

$defaultIconKey = Join-Path $protocolKey 'DefaultIcon'
$commandKey = Join-Path $protocolKey 'shell\open\command'

New-Item -Path $protocolKey -Force | Out-Null
Set-ItemProperty -Path $protocolKey -Name '(Default)' -Value 'URL:DataProof Exam Protocol'
Set-ItemProperty -Path $protocolKey -Name 'URL Protocol' -Value ''

New-Item -Path $defaultIconKey -Force | Out-Null
Set-ItemProperty -Path $defaultIconKey -Name '(Default)' -Value $iconValue

New-Item -Path $commandKey -Force | Out-Null
Set-ItemProperty -Path $commandKey -Name '(Default)' -Value $commandValue

Write-Host "Protocolo dataproof:// registrado com sucesso!" -ForegroundColor Green
Write-Host "  Chave:     $protocolKey"
Write-Host "  Comando:   $commandValue"
Write-Host ""
Write-Host "Teste rápido no PowerShell ou Win+R:" -ForegroundColor Cyan
Write-Host "  Start-Process 'dataproof://start'"
Write-Host "  Start-Process 'dataproof://exam?url=http%3A%2F%2Flocalhost%3A3000%2F'"
