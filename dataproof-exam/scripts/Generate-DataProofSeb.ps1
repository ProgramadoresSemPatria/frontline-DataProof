<#
.SYNOPSIS
    Gera um arquivo .seb de contingência (Plano B) para o SEB oficial e calcula
    a ConfigurationKey exata (SHA-256) compatível com o DataProof Exam e o servidor (C7).

.DESCRIPTION
    Constrói um XML plist .seb válido com as políticas de bloqueio do DataProof e calcula
    a ConfigurationKey usando exatamente o mesmo algoritmo do Safe Exam Browser
    (ordenação InvariantCulture das chaves, serialização JSON SEB sem espaços e SHA-256 hex minúsculo).

    A chave exibida pode ser:
    - Injetada no build do fork DataProof Exam: /p:DataProofConfigKey="<chave>"
    - Injetada em runtime no fork: $env:DATAPROOF_CONFIG_KEY = "<chave>"
    - Enviada por canal privado para o .env do servidor (Frente C / C7): SEB_CONFIG_KEYS=<chave>

.EXAMPLE
    .\scripts\Generate-DataProofSeb.ps1

.EXAMPLE
    .\scripts\Generate-DataProofSeb.ps1 `
        -StartUrl "https://demo.dataproof.app/" `
        -QuitPassword "sua-senha-forte" `
        -RotateKey `
        -OutFile "seb\dataproof-demo.seb"
#>

[CmdletBinding()]
param(
    [string]$StartUrl = "http://localhost:3000/",
    [string[]]$AllowedOrigins = @(),
    [string]$QuitPassword = "",
    [string]$QuitPasswordHash = "",
    [switch]$RotateKey,
    [string]$ExamKeySaltBase64 = "",
    [string]$OutFile = "",
    [switch]$JsonOutput
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# Compila utilitário .NET fiel a SafeExamBrowser.Configuration/DataFormats/XmlParser.cs + ConfigurationData/Json.cs
if (-not ([System.Management.Automation.PSTypeName]'DataProofSebKeyCalculator').Type) {
    Add-Type -AssemblyName System.Xml.Linq
    Add-Type -ReferencedAssemblies @("System.Xml", "System.Xml.Linq") -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Xml;
using System.Xml.Linq;

public static class DataProofSebKeyCalculator
{
    public static string CalculateConfigurationKeyFromPlistXml(string plistXml)
    {
        var rawData = ParsePlistXml(plistXml);
        return CalculateConfigurationKey(rawData);
    }

    public static IDictionary<string, object> ParsePlistXml(string plistXml)
    {
        var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Ignore };
        using (var stringReader = new StringReader(plistXml))
        using (var reader = XmlReader.Create(stringReader, settings))
        {
            var doc = XDocument.Load(reader);
            var rootDict = doc.Root != null ? doc.Root.Element("dict") : null;
            if (rootDict == null)
            {
                throw new InvalidOperationException("Elemento raiz <dict> não encontrado no arquivo .seb.");
            }
            return ParseDictionary(rootDict);
        }
    }

    private static IDictionary<string, object> ParseDictionary(XElement dictElement)
    {
        var result = new Dictionary<string, object>();
        var children = dictElement.Elements().ToList();
        for (var i = 0; i < children.Count; i += 2)
        {
            var keyElement = children[i];
            if (keyElement.Name.LocalName != "key" || i + 1 >= children.Count)
            {
                throw new InvalidOperationException("Estrutura chave/valor inválida no XML plist.");
            }
            result[keyElement.Value] = ParseElement(children[i + 1]);
        }
        return result;
    }

    private static IList<object> ParseArray(XElement arrayElement)
    {
        var result = new List<object>();
        foreach (var child in arrayElement.Elements())
        {
            result.Add(ParseElement(child));
        }
        return result;
    }

    private static object ParseElement(XElement element)
    {
        switch (element.Name.LocalName)
        {
            case "dict":
                return ParseDictionary(element);
            case "array":
                return ParseArray(element);
            case "data":
                return Convert.FromBase64String(element.Value);
            case "date":
                return XmlConvert.ToDateTime(element.Value, XmlDateTimeSerializationMode.Utc);
            case "false":
                return false;
            case "true":
                return true;
            case "integer":
                return Convert.ToInt32(element.Value, CultureInfo.InvariantCulture);
            case "real":
                return Convert.ToDouble(element.Value, CultureInfo.InvariantCulture);
            case "string":
                return element.IsEmpty ? null : element.Value;
            default:
                throw new InvalidOperationException("Elemento plist não suportado: " + element.Name.LocalName);
        }
    }

    public static string CalculateConfigurationKey(IDictionary<string, object> rawData)
    {
        using (var algorithm = new SHA256Managed())
        using (var stream = new MemoryStream())
        using (var writer = new StreamWriter(stream))
        {
            SerializeDictionary(rawData, writer);
            writer.Flush();
            stream.Seek(0, SeekOrigin.Begin);

            var hash = algorithm.ComputeHash(stream);
            return BitConverter.ToString(hash).ToLowerInvariant().Replace("-", string.Empty);
        }
    }

    public static string CalculateRequestHash(string url, string configurationKey)
    {
        var urlWithoutFragment = url.Split('#')[0];
        using (var algorithm = new SHA256Managed())
        {
            var hash = algorithm.ComputeHash(Encoding.UTF8.GetBytes(urlWithoutFragment + configurationKey));
            return BitConverter.ToString(hash).ToLowerInvariant().Replace("-", string.Empty);
        }
    }

    public static string Sha256Hex(string input)
    {
        using (var algorithm = new SHA256Managed())
        {
            var hash = algorithm.ComputeHash(Encoding.UTF8.GetBytes(input));
            return BitConverter.ToString(hash).ToLowerInvariant().Replace("-", string.Empty);
        }
    }

    private static void SerializeDictionary(IDictionary<string, object> dictionary, StreamWriter stream)
    {
        var orderedByKey = dictionary.OrderBy(d => d.Key, StringComparer.InvariantCulture).ToList();

        stream.Write('{');

        foreach (var kvp in orderedByKey)
        {
            var process = true;

            process &= !kvp.Key.Equals("originatorVersion", StringComparison.OrdinalIgnoreCase);
            process &= !(kvp.Value is IDictionary<string, object>) || ((IDictionary<string, object>)kvp.Value).Any();

            if (process)
            {
                stream.Write('"');
                stream.Write(kvp.Key);
                stream.Write("\":");

                SerializeValue(kvp.Value, stream);

                if (kvp.Key != orderedByKey.Last().Key)
                {
                    stream.Write(',');
                }
            }
        }

        stream.Write('}');
    }

    private static void SerializeList(IList<object> list, StreamWriter stream)
    {
        stream.Write('[');

        for (var i = 0; i < list.Count; i++)
        {
            SerializeValue(list[i], stream);

            if (i < list.Count - 1)
            {
                stream.Write(',');
            }
        }

        stream.Write(']');
    }

    private static void SerializeValue(object value, StreamWriter stream)
    {
        if (value is IDictionary<string, object>)
        {
            SerializeDictionary((IDictionary<string, object>)value, stream);
        }
        else if (value is IList<object>)
        {
            SerializeList((IList<object>)value, stream);
        }
        else if (value is byte[])
        {
            stream.Write('"');
            stream.Write(Convert.ToBase64String((byte[])value));
            stream.Write('"');
        }
        else if (value is DateTime)
        {
            stream.Write(((DateTime)value).ToString("o"));
        }
        else if (value is bool)
        {
            stream.Write(((bool)value).ToString().ToLowerInvariant());
        }
        else if (value is int)
        {
            stream.Write(((int)value).ToString(NumberFormatInfo.InvariantInfo));
        }
        else if (value is double)
        {
            stream.Write(((double)value).ToString(NumberFormatInfo.InvariantInfo));
        }
        else if (value is string)
        {
            stream.Write('"');
            stream.Write((string)value);
            stream.Write('"');
        }
        else if (value == null)
        {
            stream.Write("\"\"");
        }
        else
        {
            throw new InvalidOperationException("Tipo não suportado na serialização JSON SEB: " + value.GetType().FullName);
        }
    }
}
"@
}

function ConvertTo-ExactSimplifiedFilterExpression {
    param([Parameter(Mandatory = $true)][Uri]$Origin)

    $hostName = $Origin.Host
    if ($hostName -notmatch '^[a-zA-Z0-9]+$') {
        $hostName = ".$hostName"
    }

    return "$($Origin.Scheme)://$($hostName):$($Origin.Port)"
}

function Escape-XmlText {
    param([string]$Text)

    return $Text.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;")
}

function ConvertTo-PlistElement {
    param(
        [object]$Value,
        [string]$Indent = ""
    )

    if ($Value -is [bool]) {
        if ($Value) { return "$Indent<true />" }
        return "$Indent<false />"
    }

    if ($Value -is [int]) {
        return "$Indent<integer>$Value</integer>"
    }

    if ($Value -is [double]) {
        return "$Indent<real>$($Value.ToString([System.Globalization.CultureInfo]::InvariantCulture))</real>"
    }

    if ($Value -is [string]) {
        return "$Indent<string>$(Escape-XmlText $Value)</string>"
    }

    if ($Value -is [byte[]]) {
        return "$Indent<data>$([Convert]::ToBase64String($Value))</data>"
    }

    if ($Value -is [System.Collections.Generic.IList[object]]) {
        $lines = New-Object System.Collections.Generic.List[string]
        $lines.Add("$Indent<array>")
        foreach ($item in $Value) {
            $lines.Add((ConvertTo-PlistElement -Value $item -Indent "$Indent  "))
        }
        $lines.Add("$Indent</array>")
        return ($lines -join "`n")
    }

    if ($Value -is [System.Collections.Generic.IDictionary[string, object]]) {
        $lines = New-Object System.Collections.Generic.List[string]
        $lines.Add("$Indent<dict>")
        $orderedKeys = [System.Linq.Enumerable]::OrderBy(
            [string[]]$Value.Keys,
            [Func[string, string]]{ param($k) $k },
            [StringComparer]::InvariantCulture
        )
        foreach ($k in $orderedKeys) {
            $lines.Add("$Indent  <key>$(Escape-XmlText $k)</key>")
            $lines.Add((ConvertTo-PlistElement -Value $Value[$k] -Indent "$Indent  "))
        }
        $lines.Add("$Indent</dict>")
        return ($lines -join "`n")
    }

    throw "Tipo de valor plist não suportado: $($Value.GetType().FullName)"
}

$parsedStartUri = $null
if (-not [Uri]::TryCreate($StartUrl, [UriKind]::Absolute, [ref]$parsedStartUri) -or
    ($parsedStartUri.Scheme -ne "http" -and $parsedStartUri.Scheme -ne "https") -or
    -not [string]::IsNullOrEmpty($parsedStartUri.UserInfo)) {
    throw "StartUrl inválida ou insegura: '$StartUrl'. Informe uma URL absoluta http:// ou https:// sem credenciais embutidas."
}

$normalizedStartUrl = $parsedStartUri.AbsoluteUri
$quitUrlBuilder = New-Object System.UriBuilder($parsedStartUri.Scheme, $parsedStartUri.Host, $parsedStartUri.Port, "/sair-prova")
$quitUrl = $quitUrlBuilder.Uri.AbsoluteUri

# Monta lista deduplicada de origens permitidas alinhada a DataProofProtocol.GetAllowedOrigins
$originList = New-Object System.Collections.Generic.List[Uri]
$rawOrigins = New-Object System.Collections.Generic.List[string]

$isLocalDefault = ($parsedStartUri.Host -eq "localhost" -or $parsedStartUri.Host -eq "127.0.0.1") -and $parsedStartUri.Port -eq 3000 -and $parsedStartUri.Scheme -eq "http"
if ($isLocalDefault) {
    $rawOrigins.Add("http://localhost:3000")
    $rawOrigins.Add("http://127.0.0.1:3000")
}
$rawOrigins.Add($parsedStartUri.GetLeftPart([UriPartial]::Authority))

foreach ($extra in $AllowedOrigins) {
    if (-not [string]::IsNullOrWhiteSpace($extra)) {
        $rawOrigins.Add($extra.Trim())
    }
}

foreach ($rawOrigin in $rawOrigins) {
    $originUri = $null
    if ([Uri]::TryCreate($rawOrigin, [UriKind]::Absolute, [ref]$originUri) -and
        ($originUri.Scheme -eq "http" -or $originUri.Scheme -eq "https") -and
        [string]::IsNullOrEmpty($originUri.UserInfo)) {
        $normalizedOrigin = New-Object Uri($originUri.GetLeftPart([UriPartial]::Authority))
        $exists = $false
        foreach ($existing in $originList) {
            if ($existing.Scheme.Equals($normalizedOrigin.Scheme, [StringComparison]::OrdinalIgnoreCase) -and
                $existing.Host.Equals($normalizedOrigin.Host, [StringComparison]::OrdinalIgnoreCase) -and
                $existing.Port -eq $normalizedOrigin.Port) {
                $exists = $true
                break
            }
        }
        if (-not $exists) {
            $originList.Add($normalizedOrigin)
        }
    }
}

$filterRules = New-Object System.Collections.Generic.List[object]
foreach ($origin in $originList) {
    $rule = New-Object "System.Collections.Generic.Dictionary[string, object]"
    $rule["action"] = 1
    $rule["active"] = $true
    $rule["expression"] = ConvertTo-ExactSimplifiedFilterExpression -Origin $origin
    $rule["regex"] = $false
    $filterRules.Add($rule)
}

# Blacklist DataProof (E5) alinhada a SafeExamBrowser.Configuration/ConfigurationData/DataProofBlacklist.cs
# Garante cobertura das 3 categorias (acesso remoto, câmeras virtuais/gravação e apps de IA com sobreposição) também no Plano B.
$prohibitedExecutableNames = @(
    # Acesso remoto
    "AnyDesk.exe",
    "mstsc.exe",
    "parsec.exe",
    "parsecd.exe",
    "pservice.exe",
    "quickassist.exe",
    "remote_assistance_host.exe",
    "remoting_host.exe",
    "remoting_native_messaging_host.exe",
    "rustdesk.exe",
    "supremo.exe",
    "supremohelper.exe",
    "supremoservice.exe",
    "TeamViewer.exe",
    "TeamViewer_Desktop.exe",
    "TeamViewer_Service.exe",
    "tv_w32.exe",
    "tv_x64.exe",
    "tvnserver.exe",
    "tvnviewer.exe",
    "UltraViewer.exe",
    "UltraViewer_Desktop.exe",
    "UltraViewer_Service.exe",
    "vncserver.exe",
    "vncserverui.exe",
    "vncviewer.exe",
    "winvnc.exe",
    # Câmeras virtuais / gravação
    "Bandicam.exe",
    "bdcam.exe",
    "CamoStudio.exe",
    "DroidCamApp.exe",
    "EpocCamService.exe",
    "IriunWebcam.exe",
    "iVCam.exe",
    "ManyCam.exe",
    "NVIDIA Broadcast.exe",
    "obs32.exe",
    "obs64.exe",
    "ShareX.exe",
    "SnapCamera.exe",
    "SplitCam.exe",
    "Streamlabs Desktop.exe",
    "Streamlabs OBS.exe",
    "XSplit.Broadcaster.exe",
    "XSplit.VCam.exe",
    # Apps de IA com sobreposição / assistentes desktop
    "ChatGPT.exe",
    "Claude.exe",
    "Cluely.exe",
    "Copilot.exe",
    "Cursor.exe",
    "DeepSeek.exe",
    "FinalRoundAI.exe",
    "Gemini.exe",
    "Grok.exe",
    "Interview Coder.exe",
    "InterviewCoder.exe",
    "InterviewCopilot.exe",
    "Jan.exe",
    "LM Studio.exe",
    "LockedInAI.exe",
    "ollama app.exe",
    "ollama.exe",
    "ParakeetAI.exe",
    "Perplexity.exe",
    "Pieces.exe",
    "PiecesOS.exe",
    "Poe.exe",
    "Raycast.exe",
    "Screenpipe.exe",
    "Ultracode.exe",
    "WhisprFlow.exe",
    "Windsurf.exe",
    "Wispr Flow.exe"
)

$prohibitedProcesses = New-Object System.Collections.Generic.List[object]
foreach ($executable in $prohibitedExecutableNames) {
    $proc = New-Object "System.Collections.Generic.Dictionary[string, object]"
    $proc["active"] = $true
    $proc["executable"] = $executable
    $proc["originalName"] = $executable
    $proc["os"] = 1
    $proc["strongKill"] = $false
    $prohibitedProcesses.Add($proc)
}

$rawSettings = New-Object "System.Collections.Generic.Dictionary[string, object]"
$rawSettings["allowAudioCapture"] = $true
$rawSettings["allowBrowsingBackForward"] = $false
$rawSettings["allowDeveloperConsole"] = $false
$rawSettings["allowDisplayMirroring"] = $false
$rawSettings["allowDownloads"] = $true
$rawSettings["allowDownUploads"] = $true
$rawSettings["allowedDisplaysIgnoreFailure"] = $false
$rawSettings["allowedDisplaysMaxNumber"] = 1
$rawSettings["allowDictation"] = $false
$rawSettings["allowPreferencesWindow"] = $false
$rawSettings["allowPrint"] = $false
$rawSettings["allowQuit"] = $true
$rawSettings["allowScreenSharing"] = $false
$rawSettings["allowSiri"] = $false
$rawSettings["allowSpellCheck"] = $false
$rawSettings["allowUploads"] = $true
$rawSettings["allowVideoCapture"] = $true
$rawSettings["allowVirtualMachine"] = $false
$rawSettings["browserViewMode"] = 1
$rawSettings["browserWindowAllowAddressBar"] = $false
$rawSettings["browserWindowAllowReload"] = $true
$rawSettings["createNewDesktop"] = $true
$rawSettings["downloadAndOpenSebConfig"] = $false
$rawSettings["enableAltEsc"] = $false
$rawSettings["enableAltF4"] = $false
$rawSettings["enableAltTab"] = $false
$rawSettings["enableBrowserWindowToolbar"] = $false
$rawSettings["enableCtrlEsc"] = $false
$rawSettings["enableF12"] = $false
$rawSettings["enablePrintScreen"] = $false
$rawSettings["enableRightMouse"] = $false
$rawSettings["enableStartMenu"] = $false
$rawSettings["examSessionClearCookiesOnEnd"] = $true
$rawSettings["examSessionClearCookiesOnStart"] = $true
$rawSettings["examSessionReconfigureAllow"] = $false
$rawSettings["prohibitedProcesses"] = $prohibitedProcesses
$rawSettings["quitURL"] = $quitUrl
$rawSettings["quitURLConfirm"] = $true
$rawSettings["removeBrowserProfile"] = $true
$rawSettings["sebConfigPurpose"] = 0
$rawSettings["sebServiceIgnore"] = $true
$rawSettings["sendBrowserExamKey"] = $true
$rawSettings["showReloadWarning"] = $true
$rawSettings["startURL"] = $normalizedStartUrl
$rawSettings["URLFilterEnable"] = $true
$rawSettings["URLFilterEnableContentFilter"] = $false
$rawSettings["URLFilterRules"] = $filterRules

# Senha de saída (nunca gravada em texto puro; apenas hash SHA-256 hex)
if (-not [string]::IsNullOrWhiteSpace($QuitPasswordHash)) {
    if ($QuitPasswordHash.Trim() -notmatch '^[0-9a-fA-F]{64}$') {
        throw "QuitPasswordHash inválido: informe um hash SHA-256 hexadecimal de 64 caracteres."
    }
    $rawSettings["hashedQuitPassword"] = $QuitPasswordHash.Trim().ToLowerInvariant()
}
elseif (-not [string]::IsNullOrWhiteSpace($QuitPassword)) {
    $rawSettings["hashedQuitPassword"] = [DataProofSebKeyCalculator]::Sha256Hex($QuitPassword)
}

# Salt opcional para rotação criptográfica da ConfigurationKey em demo/produção (256 bits de entropia)
if (-not [string]::IsNullOrWhiteSpace($ExamKeySaltBase64)) {
    $rawSettings["examKeySalt"] = [Convert]::FromBase64String($ExamKeySaltBase64.Trim())
}
elseif ($RotateKey) {
    $saltBytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($saltBytes)
    }
    finally {
        $rng.Dispose()
    }
    $rawSettings["examKeySalt"] = $saltBytes
}

$plistLines = @(
    '<?xml version="1.0" encoding="utf-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple Computer//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    (ConvertTo-PlistElement -Value $rawSettings -Indent ""),
    '</plist>'
)
$plistContent = ($plistLines -join "`n") + "`n"

# Calcula a ConfigurationKey diretamente a partir do XML plist gerado (garante paridade exata com XmlParser.cs + DataProcessor.cs).
$configurationKey = [DataProofSebKeyCalculator]::CalculateConfigurationKeyFromPlistXml($plistContent)

$repoRoot = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($OutFile)) {
    $OutFile = Join-Path $repoRoot "config\dataproof-plano-b-local.seb"
}
elseif (-not [System.IO.Path]::IsPathRooted($OutFile)) {
    $OutFile = Join-Path $repoRoot $OutFile
}

$outDir = Split-Path -Parent $OutFile
if (-not (Test-Path $outDir)) {
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($OutFile, $plistContent, $utf8NoBom)

$sampleChallengeUrl = (New-Object System.UriBuilder($parsedStartUri.Scheme, $parsedStartUri.Host, $parsedStartUri.Port, "/tentativas/demo-01/desafio")).Uri.AbsoluteUri
$sampleHash = [DataProofSebKeyCalculator]::CalculateRequestHash($sampleChallengeUrl, $configurationKey)

$result = [ordered]@{
    outFile          = $OutFile
    startUrl         = $normalizedStartUrl
    quitUrl          = $quitUrl
    configurationKey = $configurationKey
    sampleUrl        = $sampleChallengeUrl
    sampleHeaderHash = $sampleHash
    rotated          = [bool]($RotateKey -or -not [string]::IsNullOrWhiteSpace($ExamKeySaltBase64))
}

if ($JsonOutput) {
    $result | ConvertTo-Json -Depth 4
}
else {
    Write-Host "Arquivo .seb (Plano B) gerado com sucesso:" -ForegroundColor Green
    Write-Host "  Arquivo          : $($result.outFile)"
    Write-Host "  StartUrl         : $($result.startUrl)"
    Write-Host "  ConfigurationKey : $($result.configurationKey)"
    Write-Host "  Exemplo URL      : $($result.sampleUrl)"
    Write-Host "  Exemplo Header   : X-SafeExamBrowser-ConfigKeyHash: $($result.sampleHeaderHash)"
    Write-Host ""
    Write-Host "Uso no build do DataProof Exam (sem commitar segredo):" -ForegroundColor Cyan
    Write-Host "  msbuild SafeExamBrowser.sln /p:Configuration=Release /p:Platform=x64 /p:DataProofConfigKey=$($result.configurationKey)"
    Write-Host "Uso em runtime no DataProof Exam:" -ForegroundColor Cyan
    Write-Host "  `$env:DATAPROOF_CONFIG_KEY = `"$($result.configurationKey)`""
    Write-Host "Uso no .env do servidor frontline-DataProof (Frente C / C7 — enviar por canal privado):" -ForegroundColor Cyan
    Write-Host "  SEB_CONFIG_KEYS=$($result.configurationKey)"
}
