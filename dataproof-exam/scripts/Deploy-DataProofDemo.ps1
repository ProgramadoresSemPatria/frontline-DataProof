<#
.SYNOPSIS
    Executa diagnóstico pré-voo, deploy limpo (Release | x64), registro do protocolo dataproof://,
    validação opcional do servidor C7 e preparação do Plano B na máquina da demo do DataProof Exam.

.DESCRIPTION
    Automatiza a preparação operacional da tarefa E6 na máquina Windows da demonstração:
      1. Verifica pré-requisitos (.NET Framework 4.8, VC++ 2015-2022 x64, Windows x64).
      2. Audita monitores ativos (alerta se houver > 1 monitor, pois AllowedDisplays = 1).
      3. Lista webcam e microfone reconhecidos pelo Windows.
      4. Verifica se algum processo da blacklist (E5) está aberto no momento.
      5. Copia de forma limpa o build Release | x64 (Runtime + Client + CefSharp) para -TargetDir
         e registra o protocolo dataproof:// no Registro do Windows.
      6. Opcionalmente testa recusa (403/redirect) e aceitação (200) contra o servidor C7 (-VerifyServer).
      7. Opcionalmente verifica/prepara o kit reserva do Plano B (-PreparePlanB).

.EXAMPLE
    .\scripts\Deploy-DataProofDemo.ps1 -CheckOnly

.EXAMPLE
    .\scripts\Deploy-DataProofDemo.ps1 -SourceDir ".\SafeExamBrowser.Runtime\bin\x64\Release" -TargetDir "C:\DataProofExam" -UnblockFiles

.EXAMPLE
    .\scripts\Deploy-DataProofDemo.ps1 -CheckOnly -VerifyServer -ServerUrl "http://localhost:3000/tentativas/demo-01/desafio"

.EXAMPLE
    .\scripts\Deploy-DataProofDemo.ps1 -CheckOnly -PreparePlanB -PlanBStartUrl "https://demo.dataproof.app/" -PlanBQuitPassword "senha-demo-forte"
#>
[CmdletBinding()]
param(
    [string]$SourceDir,
    [string]$TargetDir = 'C:\DataProofExam',
    [string]$ResetUtilitySourceDir,
    [switch]$AllUsers,
    [switch]$UnblockFiles,
    [switch]$CheckOnly,
    [switch]$VerifyServer,
    [string]$ServerUrl = 'http://localhost:3000/tentativas/demo-01/desafio',
    [string]$ConfigKey,
    [switch]$PreparePlanB,
    [string]$PlanBStartUrl,
    [string]$PlanBQuitPassword,
    [string]$PlanBOutFile
)

$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$Warnings = New-Object System.Collections.Generic.List[string]
$Errors = New-Object System.Collections.Generic.List[string]

function Write-Section {
    param([string]$Title)
    Write-Host ""
    Write-Host "=== $Title ===" -ForegroundColor Cyan
}

function Write-StatusOk {
    param([string]$Message)
    Write-Host "  [OK]    $Message" -ForegroundColor Green
}

function Write-StatusWarn {
    param([string]$Message)
    $Warnings.Add($Message) | Out-Null
    Write-Host "  [AVISO] $Message" -ForegroundColor Yellow
}

function Write-StatusFail {
    param([string]$Message)
    $Errors.Add($Message) | Out-Null
    Write-Host "  [FALHA] $Message" -ForegroundColor Red
}

function Get-BlacklistExecutables {
    $csPath = Join-Path $RepoRoot 'SafeExamBrowser.Configuration\ConfigurationData\DataProofBlacklist.cs'
    if (Test-Path $csPath) {
        $content = Get-Content -Path $csPath -Raw -Encoding UTF8
        $matches = [regex]::Matches($content, '"([^"]+\.exe)"', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
        $list = $matches | ForEach-Object { $_.Groups[1].Value } | Select-Object -Unique
        if ($list.Count -gt 0) {
            return $list
        }
    }

    # Lista mínima de fallback quando o script roda a partir do pacote portátil fora do repositório git.
    return @(
        'AnyDesk.exe', 'TeamViewer.exe', 'TeamViewer_Desktop.exe', 'rustdesk.exe',
        'parsecd.exe', 'remoting_host.exe', 'quickassist.exe', 'mstsc.exe',
        'obs32.exe', 'obs64.exe', 'ManyCam.exe', 'SnapCamera.exe', 'SplitCam.exe',
        'NVIDIA Broadcast.exe', 'ShareX.exe', 'Bandicam.exe',
        'Cluely.exe', 'InterviewCoder.exe', 'ChatGPT.exe', 'Claude.exe',
        'Copilot.exe', 'Perplexity.exe', 'Cursor.exe', 'Windsurf.exe'
    )
}

function Get-DefaultDevConfigKey {
    $csPath = Join-Path $RepoRoot 'SafeExamBrowser.Configuration.Contracts\DataProofProtocol.cs'
    if (Test-Path $csPath) {
        $content = Get-Content -Path $csPath -Raw -Encoding UTF8
        $match = [regex]::Match($content, 'DEFAULT_DEV_CONFIGURATION_KEY\s*=\s*"([0-9a-f]{64})"')
        if ($match.Success) {
            return $match.Groups[1].Value
        }
    }
    return $null
}

function Get-Sha256HexLower {
    param([string]$InputText)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($InputText)
        $hash = $sha.ComputeHash($bytes)
        return ([System.BitConverter]::ToString($hash)).Replace('-', '').ToLowerInvariant()
    } finally {
        $sha.Dispose()
    }
}

Write-Host "DataProof Exam — Deploy Limpo e Pré-Voo da Máquina da Demo (E6)" -ForegroundColor White

# 1. Sistema operacional e pré-requisitos
Write-Section "1. Sistema Operacional e Pré-Requisitos"

$os = Get-CimInstance -ClassName Win32_OperatingSystem
$is64Bit = [Environment]::Is64BitOperatingSystem
Write-StatusOk "OS: $($os.Caption) (Build $($os.BuildNumber)) | 64-bit: $is64Bit"
if (-not $is64Bit) {
    Write-StatusFail "O build Release | x64 exige Windows 64 bits."
}
if ([int]$os.BuildNumber -lt 17134) {
    Write-StatusFail "Versão do Windows abaixo do mínimo suportado (Windows 10 1803 / Build 17134)."
}

$netRelease = (Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full' -Name Release -ErrorAction SilentlyContinue).Release
if ($netRelease -and $netRelease -ge 528040) {
    Write-StatusOk ".NET Framework 4.8+ detectado (Release=$netRelease)."
} else {
    Write-StatusFail ".NET Framework 4.8 não detectado. Instale em: https://dotnet.microsoft.com/download/dotnet-framework/net48"
}

$vcInstalled = (Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64' -Name Installed -ErrorAction SilentlyContinue).Installed
$vcVersion = (Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64' -Name Version -ErrorAction SilentlyContinue).Version
if ($vcInstalled -eq 1) {
    Write-StatusOk "Visual C++ 2015-2022 Redistributable (x64) detectado ($vcVersion)."
} else {
    Write-StatusWarn "Visual C++ 2015-2022 Redistributable (x64) não confirmado no registro. Necessário para o CefSharp."
}

# 2. Monitores (AllowedDisplays = 1)
Write-Section "2. Monitores (Política AllowedDisplays = 1)"

try {
    Add-Type -AssemblyName System.Windows.Forms -ErrorAction Stop
    $screens = [System.Windows.Forms.Screen]::AllScreens
    $screenCount = $screens.Count
    foreach ($s in $screens) {
        $primaryTag = if ($s.Primary) { 'Principal' } else { 'Secundário' }
        Write-Host "  Monitor: $($s.DeviceName) — $($s.Bounds.Width)x$($s.Bounds.Height) ($primaryTag)"
    }
    if ($screenCount -eq 1) {
        Write-StatusOk "Apenas 1 monitor ativo (compatível com AllowedDisplays = 1)."
    } else {
        Write-StatusWarn "$screenCount monitores detectados! A política padrão AllowedDisplays = 1 bloqueia ou exibe aviso com múltiplos monitores. Desconecte monitores extras ou use Win+P -> 'Somente tela do computador' (ou 'Duplicar' se projetando no telão)."
    }
} catch {
    Write-StatusWarn "Não foi possível enumerar monitores via System.Windows.Forms: $($_.Exception.Message)"
}

# 3. Webcam e Microfone
Write-Section "3. Câmera e Microfone (Drivers do Windows)"

try {
    $cameras = @(Get-PnpDevice -Class Camera, Image -Status OK -ErrorAction SilentlyContinue)
    if ($cameras.Count -gt 0) {
        Write-StatusOk "$($cameras.Count) dispositivo(s) de câmera OK: $(($cameras.FriendlyName | Select-Object -Unique) -join ', ')"
    } else {
        Write-StatusWarn "Nenhuma câmera ativa detectada em Camera/Image. Verifique conexão física ou privacidade do Windows."
    }

    $audioInputs = @(Get-PnpDevice -Class AudioEndpoint -Status OK -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -match 'Mic|Microfone|Headset|Webcam|Input|Entrada' })
    if ($audioInputs.Count -gt 0) {
        Write-StatusOk "$($audioInputs.Count) entrada(s) de microfone OK: $(($audioInputs.FriendlyName | Select-Object -Unique) -join ', ')"
    } else {
        $allAudio = @(Get-PnpDevice -Class AudioEndpoint -Status OK -ErrorAction SilentlyContinue)
        if ($allAudio.Count -gt 0) {
            Write-StatusWarn "Endpoints de áudio encontrados ($($allAudio.Count)), mas nenhum nomeado como microfone. Teste o microfone antes da demo."
        } else {
            Write-StatusWarn "Nenhum dispositivo AudioEndpoint OK detectado. Verifique o microfone na máquina da demo."
        }
    }
} catch {
    Write-StatusWarn "Não foi possível consultar Get-PnpDevice: $($_.Exception.Message)"
}

# 4. Programas proibidos em execução (E5)
Write-Section "4. Verificação de Programas Proibidos em Execução (E5)"

$blacklist = Get-BlacklistExecutables
$blacklistNames = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
foreach ($exe in $blacklist) {
    $base = [System.IO.Path]::GetFileNameWithoutExtension($exe)
    [void]$blacklistNames.Add($base)
}

$runningProhibited = @(
    Get-Process -ErrorAction SilentlyContinue |
        Where-Object { $blacklistNames.Contains($_.ProcessName) } |
        Select-Object -ExpandProperty ProcessName -Unique |
        Sort-Object
)

if ($runningProhibited.Count -eq 0) {
    Write-StatusOk "Nenhum processo da blacklist ($($blacklist.Count) entradas verificadas) em execução agora."
} else {
    Write-StatusWarn "Processos proibidos atualmente em execução: $($runningProhibited -join ', '). O DataProof Exam bloqueará o início até que sejam fechados."
}

# 5. Deploy limpo do build Release | x64 + Registro dataproof://
Write-Section "5. Deploy Release | x64 e Registro do Protocolo dataproof://"

$protocolHive = if ($AllUsers) { 'HKLM:\Software\Classes\dataproof' } else { 'HKCU:\Software\Classes\dataproof' }

if ($CheckOnly) {
    if (Test-Path "$protocolHive\shell\open\command") {
        $cmd = (Get-ItemProperty -Path "$protocolHive\shell\open\command" -Name '(Default)' -ErrorAction SilentlyContinue).'(Default)'
        Write-StatusOk "Protocolo dataproof:// já registrado em ${protocolHive}: $cmd"
    } else {
        Write-StatusWarn "Protocolo dataproof:// ainda não registrado em $protocolHive. Execute sem -CheckOnly após apontar o build Release | x64."
    }

    $localRelease = Join-Path $RepoRoot 'SafeExamBrowser.Runtime\bin\x64\Release\SafeExamBrowser.exe'
    if (Test-Path $localRelease) {
        Write-StatusOk "Build local Release | x64 encontrado em: $localRelease"
    } else {
        Write-StatusWarn "Build local Release | x64 ainda não presente em $localRelease (compile via Visual Studio/MSBuild ou baixe o artefato do GitHub Actions)."
    }
} else {
    if ([string]::IsNullOrWhiteSpace($SourceDir)) {
        $candidates = @(
            (Join-Path $RepoRoot 'SafeExamBrowser.Runtime\bin\x64\Release'),
            (Join-Path $PSScriptRoot '..\DataProofExam'),
            (Join-Path $PSScriptRoot '.')
        )
        $SourceDir = $candidates | Where-Object {
            (Test-Path (Join-Path $_ 'SafeExamBrowser.exe')) -and (Test-Path (Join-Path $_ 'SafeExamBrowser.Client.exe'))
        } | Select-Object -First 1
    }

    if ([string]::IsNullOrWhiteSpace($SourceDir) -or -not (Test-Path $SourceDir)) {
        throw "Pasta do build Release | x64 não encontrada. Informe -SourceDir apontando para a pasta que contém SafeExamBrowser.exe e SafeExamBrowser.Client.exe."
    }

    $resolvedSource = (Resolve-Path $SourceDir).Path
    $runtimeExe = Join-Path $resolvedSource 'SafeExamBrowser.exe'
    $clientExe = Join-Path $resolvedSource 'SafeExamBrowser.Client.exe'

    if (-not (Test-Path $runtimeExe)) {
        throw "SafeExamBrowser.exe não encontrado em $resolvedSource."
    }
    if (-not (Test-Path $clientExe)) {
        throw "SafeExamBrowser.Client.exe não encontrado em $resolvedSource. Compile SafeExamBrowser.Client (Release | x64) para copiar o cliente e o CefSharp junto ao Runtime."
    }

    if (Test-Path $TargetDir) {
        Write-Host "  Limpando instalação anterior em $TargetDir..." -ForegroundColor Gray
        Remove-Item -Path $TargetDir -Recurse -Force
    }
    New-Item -Path $TargetDir -ItemType Directory -Force | Out-Null

    Write-Host "  Copiando build de $resolvedSource para $TargetDir..." -ForegroundColor Gray
    Copy-Item -Path (Join-Path $resolvedSource '*') -Destination $TargetDir -Recurse -Force

    # Copia LICENSE.txt para preservar conformidade MPL 2.0 no pacote instalado
    $licenseSrc = Join-Path $RepoRoot 'LICENSE.txt'
    if (Test-Path $licenseSrc) {
        Copy-Item -Path $licenseSrc -Destination (Join-Path $TargetDir 'LICENSE.txt') -Force
    }

    # Opcional: copia utilitário de reset de emergência
    if ([string]::IsNullOrWhiteSpace($ResetUtilitySourceDir)) {
        $candidateReset = Join-Path $RepoRoot 'SafeExamBrowser.ResetUtility\bin\x64\Release'
        if (Test-Path (Join-Path $candidateReset 'SafeExamBrowser.ResetUtility.exe')) {
            $ResetUtilitySourceDir = $candidateReset
        }
    }
    if (-not [string]::IsNullOrWhiteSpace($ResetUtilitySourceDir) -and (Test-Path $ResetUtilitySourceDir)) {
        $resetTarget = Join-Path $TargetDir 'ResetUtility'
        New-Item -Path $resetTarget -ItemType Directory -Force | Out-Null
        Copy-Item -Path (Join-Path $ResetUtilitySourceDir '*') -Destination $resetTarget -Recurse -Force
        Write-StatusOk "Utilitário de recuperação de emergência copiado para $resetTarget"
    }

    if ($UnblockFiles) {
        Get-ChildItem -Path $TargetDir -Recurse -File | Unblock-File -ErrorAction SilentlyContinue
        Write-StatusOk "Atributo Zone.Identifier (Mark-of-the-Web) removido dos arquivos em $TargetDir."
    }

    $deployedExe = Join-Path $TargetDir 'SafeExamBrowser.exe'
    $registerScript = Join-Path $PSScriptRoot 'Register-DataProofProtocol.ps1'
    if (-not (Test-Path $registerScript)) {
        throw "Script Register-DataProofProtocol.ps1 não encontrado em $PSScriptRoot."
    }

    $regParams = @{ ExecutablePath = $deployedExe }
    if ($AllUsers) { $regParams['AllUsers'] = $true }
    & $registerScript @regParams

    $registeredCmd = (Get-ItemProperty -Path "$protocolHive\shell\open\command" -Name '(Default)' -ErrorAction Stop).'(Default)'
    Write-StatusOk "Deploy limpo concluído em $TargetDir e protocolo validado: $registeredCmd"
}

# 6. Validação ao vivo contra o servidor C7 (opcional)
if ($VerifyServer) {
    Write-Section "6. Validação de Rede e Contrato C7 ($ServerUrl)"

    if ([string]::IsNullOrWhiteSpace($ConfigKey)) {
        $ConfigKey = $env:DATAPROOF_CONFIG_KEY
    }
    if ([string]::IsNullOrWhiteSpace($ConfigKey)) {
        $ConfigKey = Get-DefaultDevConfigKey
    }
    if ([string]::IsNullOrWhiteSpace($ConfigKey) -or ($ConfigKey -notmatch '^[0-9a-fA-F]{64}$')) {
        Write-StatusFail "Informe -ConfigKey (64 caracteres hex) ou defina DATAPROOF_CONFIG_KEY para validar o servidor C7."
    } else {
        $normalizedKey = $ConfigKey.Trim().ToLowerInvariant()
        $urlWithoutFragment = ($ServerUrl -split '#')[0]
        $expectedHash = Get-Sha256HexLower "$urlWithoutFragment$normalizedKey"

        Add-Type -AssemblyName System.Net.Http -ErrorAction Stop
        $handler = New-Object System.Net.Http.HttpClientHandler
        $handler.AllowAutoRedirect = $false
        $client = New-Object System.Net.Http.HttpClient($handler)
        $client.Timeout = [TimeSpan]::FromSeconds(15)

        try {
            # 6a. Navegador comum (sem header) -> esperado 403 ou redirect (302/307) para /instrucoes
            $sw = [System.Diagnostics.Stopwatch]::StartNew()
            $unauthResp = $client.GetAsync($ServerUrl).GetAwaiter().GetResult()
            $sw.Stop()
            $unauthCode = [int]$unauthResp.StatusCode
            $location = if ($unauthResp.Headers.Location) { $unauthResp.Headers.Location.ToString() } else { '' }
            $locSuffix = if ($location) { " -> $location" } else { '' }

            if ($unauthCode -eq 403 -or (($unauthCode -eq 302 -or $unauthCode -eq 307) -and $location -match 'instrucoes')) {
                Write-StatusOk "Navegador comum recusado pelo servidor C7 (HTTP $unauthCode$locSuffix) em $($sw.ElapsedMilliseconds) ms."
            } else {
                Write-StatusFail "Esperada recusa (403 ou redirect para /instrucoes) sem header SEB, mas recebeu HTTP $unauthCode ($location)."
            }

            # 6b. DataProof Exam / Plano B (com X-SafeExamBrowser-ConfigKeyHash) -> esperado 200 (ou 302 para login/sessão se rota exigir auth)
            $reqMsg = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::Get, $ServerUrl)
            [void]$reqMsg.Headers.TryAddWithoutValidation('X-SafeExamBrowser-ConfigKeyHash', $expectedHash)
            $sw.Restart()
            $authResp = $client.SendAsync($reqMsg).GetAwaiter().GetResult()
            $sw.Stop()
            $authCode = [int]$authResp.StatusCode
            $authLoc = if ($authResp.Headers.Location) { $authResp.Headers.Location.ToString() } else { '' }

            if ($authCode -eq 200) {
                Write-StatusOk "Requisição assinada com X-SafeExamBrowser-ConfigKeyHash aceita (HTTP 200) em $($sw.ElapsedMilliseconds) ms."
            } elseif (($authCode -eq 302 -or $authCode -eq 307) -and $authLoc -notmatch 'instrucoes') {
                Write-StatusOk "Header C7 aceito pelo proxy (redirect de autenticação/fluxo HTTP $authCode -> $authLoc) em $($sw.ElapsedMilliseconds) ms."
            } else {
                Write-StatusFail "Requisição com header C7 não foi aceita como esperado: HTTP $authCode ($authLoc). Confira SEB_CONFIG_KEYS no servidor."
            }
        } catch {
            Write-StatusFail "Erro de rede ao consultar ${ServerUrl}: $($_.Exception.Message)"
        } finally {
            $client.Dispose()
            $handler.Dispose()
        }
    }
}

# 7. Kit reserva do Plano B (SEB oficial + .seb)
if ($PreparePlanB) {
    Write-Section "7. Kit Reserva — Plano B (SEB Oficial + .seb)"

    $officialSebPaths = @(
        "${env:ProgramFiles}\SafeExamBrowser\Application\SafeExamBrowser.exe",
        "${env:ProgramFiles(x86)}\SafeExamBrowser\Application\SafeExamBrowser.exe"
    )
    $officialSeb = $officialSebPaths | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($officialSeb) {
        Write-StatusOk "Safe Exam Browser oficial instalado em: $officialSeb"
    } else {
        Write-StatusWarn "Safe Exam Browser oficial não está instalado nesta máquina. Baixe o instalador oficial em https://safeexambrowser.org/download_en.html como reserva do Plano B."
    }

    $localSeb = Join-Path $RepoRoot 'config\dataproof-plano-b-local.seb'
    if (Test-Path $localSeb) {
        Write-StatusOk "Arquivo .seb local de referência presente: $localSeb"
    } else {
        Write-StatusWarn "Arquivo $localSeb não encontrado."
    }

    if (-not [string]::IsNullOrWhiteSpace($PlanBStartUrl)) {
        $genScript = Join-Path $RepoRoot 'scripts\Generate-DataProofSeb.ps1'
        if (-not (Test-Path $genScript)) {
            Write-StatusFail "Generate-DataProofSeb.ps1 não encontrado em $genScript."
        } else {
            if ([string]::IsNullOrWhiteSpace($PlanBOutFile)) {
                $PlanBOutFile = Join-Path $RepoRoot 'seb\dataproof-plano-b-demo.seb'
            }
            $genArgs = @{
                StartUrl  = $PlanBStartUrl
                OutFile   = $PlanBOutFile
                RotateKey = $true
            }
            if (-not [string]::IsNullOrWhiteSpace($PlanBQuitPassword)) {
                $genArgs['QuitPassword'] = $PlanBQuitPassword
            }
            & $genScript @genArgs
            Write-StatusOk "Arquivo .seb rotacionado do Plano B gerado em: $PlanBOutFile (fora do git)."
        }
    }
}

# Resumo final e lembrete do SmartScreen
Write-Section "Resumo do Pré-Voo e Aviso do Windows SmartScreen"
Write-Host "  SmartScreen (build sem certificado pago):" -ForegroundColor White
Write-Host "    Ao abrir o DataProof Exam pela primeira vez, clique em:" -ForegroundColor Gray
Write-Host "    'Mais informações' -> 'Executar assim mesmo' (More info -> Run anyway)." -ForegroundColor Gray
Write-Host ""
Write-Host "  Avisos: $($Warnings.Count) | Falhas: $($Errors.Count)" -ForegroundColor $(if ($Errors.Count -gt 0) { 'Red' } elseif ($Warnings.Count -gt 0) { 'Yellow' } else { 'Green' })

if ($Errors.Count -gt 0) {
    exit 1
}
exit 0
