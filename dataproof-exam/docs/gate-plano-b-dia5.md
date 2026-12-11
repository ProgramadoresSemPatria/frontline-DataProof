# Checkpoint Obrigatório — Gate Go / Plano B (Fim do Dia 5 — E5)

Este documento consolida a política de bloqueio de programas proibidos implementada em **E5** e registra o checkpoint obrigatório de estabilidade do fork **DataProof Exam** versus ativação do **Plano B** (Safe Exam Browser oficial + arquivo `.seb` com a mesma chave e a mesma blacklist).

---

## 1. Política de bloqueio implementada (E5)

### 1.1 Blacklist embutida (3 categorias)
Centralizada em `SafeExamBrowser.Configuration/ConfigurationData/DataProofBlacklist.cs`, aplicada por `DataValues.LoadDefaultSettings()` (com deduplicação case-insensitive e `AutoTerminate = false`) e espelhada 1:1 em `scripts/Generate-DataProofSeb.ps1` (`prohibitedProcesses` do `.seb` do Plano B):

| Categoria | Qtd. entradas | Exemplos cobertos |
|---|---:|---|
| **Acesso remoto** | 27 | `AnyDesk.exe`, `TeamViewer.exe`, `TeamViewer_Desktop.exe`, `TeamViewer_Service.exe`, `tv_w32.exe`, `tv_x64.exe`, `rustdesk.exe`, `parsecd.exe`, `parsec.exe`, `pservice.exe`, `remoting_host.exe`, `remote_assistance_host.exe`, `remoting_native_messaging_host.exe`, `quickassist.exe`, `UltraViewer.exe`, `UltraViewer_Desktop.exe`, `UltraViewer_Service.exe`, `supremo.exe`, `supremohelper.exe`, `supremoservice.exe`, `vncserver.exe`, `vncviewer.exe`, `vncserverui.exe`, `winvnc.exe`, `tvnserver.exe`, `tvnviewer.exe`, `mstsc.exe` (além da lista herdada do SEB em `DataValues.cs`) |
| **Câmeras virtuais / gravação** | 18 | `obs32.exe`, `obs64.exe`, `ManyCam.exe`, `SnapCamera.exe`, `SplitCam.exe`, `CamoStudio.exe`, `XSplit.VCam.exe`, `XSplit.Broadcaster.exe`, `NVIDIA Broadcast.exe`, `DroidCamApp.exe`, `IriunWebcam.exe`, `Streamlabs OBS.exe`, `Streamlabs Desktop.exe`, `iVCam.exe`, `EpocCamService.exe`, `Bandicam.exe`, `bdcam.exe`, `ShareX.exe` |
| **Apps de IA com sobreposição / assistentes desktop** | 28 | `Cluely.exe`, `InterviewCoder.exe`, `Interview Coder.exe`, `ChatGPT.exe`, `Claude.exe`, `Copilot.exe`, `Perplexity.exe`, `InterviewCopilot.exe`, `FinalRoundAI.exe`, `LockedInAI.exe`, `ParakeetAI.exe`, `Ultracode.exe`, `WhisprFlow.exe`, `Wispr Flow.exe`, `Cursor.exe`, `Windsurf.exe`, `Jan.exe`, `LM Studio.exe`, `ollama app.exe`, `ollama.exe`, `Poe.exe`, `Raycast.exe`, `Screenpipe.exe`, `Pieces.exe`, `PiecesOS.exe`, `DeepSeek.exe`, `Grok.exe`, `Gemini.exe` |

### 1.2 Bloqueio imediato no início da prova (`ApplicationsOperation.cs`)
- **Antes (SEB padrão):** perguntava ao usuário (`Yes/No`) se desejava encerrar automaticamente os apps da blacklist; só abortava se o usuário recusasse ou se o encerramento falhasse.
- **Agora (DataProof Exam — E5):**
  1. Ao detectar qualquer processo da blacklist em execução (`initialization.RunningApplications.Any()`), o início é **bloqueado imediatamente** sem diálogo `Yes/No`, sem auto-encerramento interativo e sem opção de bypass.
  2. Exibe alerta (`MessageBoxAction.Ok`, `MessageBoxIcon.Error`, chaves `MessageBox_ProhibitedApplicationsDetected` / `MessageBox_ProhibitedApplicationsDetectedTitle`) listando em ordem alfabética e sem duplicatas cada aplicativo proibido aberto.
  3. Retorna `OperationResult.Aborted`, permitindo que `OperationSequence` reverta a inicialização de forma limpa — o candidato apenas fecha o programa proibido e inicia a prova novamente **sem precisar reiniciar o computador**.
  4. Quando nenhum programa proibido está aberto, `Perform()` retorna `OperationResult.Success` e inicia `monitor.Start()` (em modo kiosk), mantendo o monitoramento contínuo durante toda a sessão.

---

## 2. Matriz de verificação do Gate (Fim do Dia 5)

| Critério do Gate | Status atual | Evidência / Pendência |
|---|---|---|
| Código E2–E5 integrado (rebranding, `dataproof://`, chave `C7`, blacklist + bloqueio) | **Verificado em código** | Branches `E2` → `E3` → `E4` → `E5`; `node .\scripts\verify-prohibited-apps-e5.mjs` aprovado |
| Paridade da chave Fork ↔ Plano B ↔ `C7` | **Verificado (E2E local)** | `node .\scripts\verify-exam-key-e2e.mjs` aprovado (`ConfigurationKey` dev local: `27dfe4a1ae5787845878e0c53e76d46ab61dc07661c22b96cc2a2b157f7f04a3`) |
| Build limpo da solução (`SafeExamBrowser.sln` — Release/x64) | **Pendente de ambiente VS/.NET 4.8** | Máquina atual não possui Visual Studio / MSBuild 17 / NuGet instalados |
| Execução dos testes unitários (`vstest.console.exe`) | **Pendente de ambiente VS/.NET 4.8** | Testes escritos em `ApplicationsOperationTests.cs` e `DataValuesBlacklistTests.cs` |
| Estabilidade em kiosk Windows (`dataproof://` + `C7` + bloqueio real + recuperação sem reboot) | **Pendente de teste manual em máquina/VM Windows** | Executar roteiro da Seção 3 e anexar print/vídeo |

> **Regra do Gate:** se o build limpo ou o teste manual em kiosk na máquina com Visual Studio falhar até o fim do Dia 5, **congelar o fork imediatamente e acionar o Plano B** (Seção 4).

---

## 3. Roteiro de validação em máquina/VM com Visual Studio (Go do Fork)

```powershell
# 1. Restaurar pacotes e compilar (Release x64)
nuget restore SafeExamBrowser.sln
msbuild SafeExamBrowser.sln /p:Configuration=Release /p:Platform=x64

# 2. Executar testes unitários (E3, E4 e E5)
vstest.console.exe `
  SafeExamBrowser.Client.UnitTests\bin\x64\Release\SafeExamBrowser.Client.UnitTests.dll `
  SafeExamBrowser.Configuration.UnitTests\bin\x64\Release\SafeExamBrowser.Configuration.UnitTests.dll `
  SafeExamBrowser.Browser.UnitTests\bin\x64\Release\SafeExamBrowser.Browser.UnitTests.dll `
  SafeExamBrowser.Runtime.UnitTests\bin\x64\Release\SafeExamBrowser.Runtime.UnitTests.dll
```

### Prova visual obrigatória (print/vídeo)
1. Abrir um programa da blacklist (ex.: **OBS Studio** `obs64.exe`, **AnyDesk** `AnyDesk.exe` ou **ChatGPT/Claude/Cluely**).
2. Tentar iniciar o **DataProof Exam** (ou abrir link `dataproof://prova/<id>/desafio`).
3. **Capturar print/vídeo** do modal de erro **Prohibited Application Detected** exibindo o executável detectado e impedindo o início da prova.
4. Fechar o programa proibido (sem reiniciar o Windows) e iniciar o **DataProof Exam** novamente.
5. Confirmar que a prova abre normalmente no modo kiosk e que a requisição é aceita pelo servidor `C7` (`200 OK`).

---

## 4. Ativação do Plano B (Contingência imediata — SEB Oficial + `.seb`)

O arquivo `.seb` gerado por `scripts/Generate-DataProofSeb.ps1` já inclui:
- A mesma política de lockdown e filtro de URLs;
- A lista completa de **73 processos proibidos** nas 3 categorias (`prohibitedProcesses`);
- O cálculo determinístico da `ConfigurationKey` aceita por `C7` sem alterar uma linha do servidor `frontline-DataProof`.

### Passos para ativar o Plano B
```powershell
# 1. Gerar o .seb de demo/produção com chave rotacionada (fora do git)
.\scripts\Generate-DataProofSeb.ps1 `
  -StartUrl "https://<dominio-da-demo>/" `
  -QuitPassword "<senha-forte-de-saida>" `
  -RotateKey `
  -OutFile "seb\dataproof-plano-b-demo.seb"

# 2. Configurar a ConfigurationKey exibida no .env do servidor frontline-DataProof (canal privado):
#    SEB_CONFIG_KEYS=<CONFIGURATION_KEY_GERADA>
```

3. Distribuir o instalador oficial do **Safe Exam Browser (Windows)** + o arquivo `dataproof-plano-b-demo.seb`.
4. Validar com OBS/AnyDesk aberto que o SEB oficial detecta e bloqueia o processo listado antes da prova.

### Template de comunicado no Discord (caso o Plano B seja acionado no Dia 5)
> **[Frente E — Gate Dia 5] Decisão: Plano B ativado**
>
> O fork DataProof Exam foi congelado no checkpoint do Dia 5 por `[motivo objetivo: ex. falha de build / instabilidade no modo kiosk]`.
>
> **Ação imediata:** seguimos para a entrega com o **Plano B (Safe Exam Browser oficial + arquivo `.seb` DataProof)**, mantendo 100% de compatibilidade com a validação do servidor (`C7` via `X-SafeExamBrowser-ConfigKeyHash`) e a blacklist das 3 categorias (acesso remoto, câmeras virtuais e apps de IA).
> - Chave rotacionada (`SEB_CONFIG_KEYS`) enviada no canal privado para a Frente C.
> - Arquivo `.seb` de contingência gerado via `scripts/Generate-DataProofSeb.ps1`.

---

## 5. Registro da decisão final (Fim do Dia 5)

- **Data:** `____/____/2026`
- **Responsável pela validação em Windows/VS:** `__________________`
- **Decisão:** `[ ] GO (Fork DataProof Exam)` · `[ ] PLANO B (SEB oficial + .seb)`
- **Evidência anexada (print/vídeo do bloqueio):** `__________________`
- **Aviso no Discord (obrigatório se Plano B):** `[ ] N/A (GO)` · `[ ] Enviado em ____/____ às ____:____`
