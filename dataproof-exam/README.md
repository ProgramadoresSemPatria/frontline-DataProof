# DataProof Exam (Windows)

**DataProof Exam** é um aplicativo de avaliação em modo quiosque (kiosk) para Windows derivado do **Safe Exam Browser (SEB)**, mantido sob a **Mozilla Public License, version 2.0 (MPL 2.0)**.

## Licença e Créditos (MPL 2.0)

Este repositório é um fork público do projeto upstream **[Safe Exam Browser for Windows (`SafeExamBrowser/seb-win-refactoring`)](https://github.com/SafeExamBrowser/seb-win-refactoring)**.

- **Software original:** Safe Exam Browser — Copyright © ETH Zürich, IT Services.
- **Modificações DataProof Exam:** Copyright © 2026 DataProof.
- **Licença:** [Mozilla Public License, version 2.0 (MPL 2.0)](LICENSE.txt). Todas as alterações em arquivos cobertos pela MPL 2.0 permanecem publicamente disponíveis neste repositório sob os termos da mesma licença, e os créditos originais do Safe Exam Browser e da ETH Zürich são preservados no código-fonte, nos instaladores e na janela *Sobre / About* do aplicativo.

---

## Requisitos de Execução (Windows)

- **Sistema operacional:** Windows 10 (versão 1803 ou superior) ou Windows 11 — arquitetura **x64**.
- **[.NET Framework 4.8 Runtime](https://dotnet.microsoft.com/download/dotnet-framework/net48)**
- **[Visual C++ 2015–2022 Redistributable (x64)](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist)**

---

## Principais Customizações do Fork (Frente E — E2 a E6)

| Etapa | Escopo | Documentação / Scripts |
|---|---|---|
| **E2** | Identidade visual DataProof Exam (ícones, splash screen, títulos, metadados e créditos SEB + MPL 2.0 na janela *About*) | `SafeExamBrowser.UserInterface.*/Windows/AboutWindow.xaml` |
| **E3** | Configuração embutida (kiosk, `AllowedDisplays = 1`, bloqueio de atalhos, filtro estrito de origens, liberação de câmera/microfone via `PermissionHandler`) e protocolo `dataproof://` com proteção contra open-redirect | [docs/protocolo-dataproof.md](docs/protocolo-dataproof.md), [scripts/Register-DataProofProtocol.ps1](scripts/Register-DataProofProtocol.ps1) |
| **E4** | Chave determinística do exame (`X-SafeExamBrowser-ConfigKeyHash`) com injeção por variável de ambiente ou MSBuild (sem segredos no repositório) e paridade 1:1 com o Plano B (`.seb`) | [docs/contrato-chave-exame-c7.md](docs/contrato-chave-exame-c7.md), [scripts/Generate-DataProofSeb.ps1](scripts/Generate-DataProofSeb.ps1), [scripts/verify-exam-key-e2e.mjs](scripts/verify-exam-key-e2e.mjs) |
| **E5** | Blacklist ampliada em 3 categorias (acesso remoto, câmeras virtuais/gravação e assistentes/sobreposições de IA — 73 entradas complementares espelhadas no `.seb`) + bloqueio imediato no startup sem bypass | [docs/gate-plano-b-dia5.md](docs/gate-plano-b-dia5.md), [scripts/verify-prohibited-apps-e5.mjs](scripts/verify-prohibited-apps-e5.mjs) |
| **E6** | Deploy limpo `Release \| x64`, guia rápido do Windows SmartScreen, roteiro ponta a ponta na máquina da demo, roteiro do vídeo de backup, kit reserva do Plano B e auditoria final MPL 2.0 | [docs/validacao-demo-e6.md](docs/validacao-demo-e6.md), [scripts/Deploy-DataProofDemo.ps1](scripts/Deploy-DataProofDemo.ps1), [scripts/verify-e6-compliance.mjs](scripts/verify-e6-compliance.mjs) |

---

## Compilação (`Release | x64`)

### 1. Localmente (Windows com Visual Studio 2022 / MSBuild 17 + NuGet)

```powershell
nuget restore SafeExamBrowser.sln

# Build de desenvolvimento local (usa chave padrão pública de dev local)
msbuild SafeExamBrowser.Runtime\SafeExamBrowser.Runtime.csproj /p:Configuration=Release /p:Platform=x64 /p:LangVersion=latest
msbuild SafeExamBrowser.Client\SafeExamBrowser.Client.csproj /p:Configuration=Release /p:Platform=x64 /p:LangVersion=latest
msbuild SafeExamBrowser.ResetUtility\SafeExamBrowser.ResetUtility.csproj /p:Configuration=Release /p:Platform=x64 /p:LangVersion=latest

# Build para demo/produção (injeta URL e Config Key rotacionada sem alterar arquivos versionados)
msbuild SafeExamBrowser.Client\SafeExamBrowser.Client.csproj /p:Configuration=Release /p:Platform=x64 /p:LangVersion=latest `
  /p:DataProofExamUrl="https://<dominio-da-demo>/" `
  /p:DataProofConfigKey="<CONFIGURATION_KEY_64_HEX>"
```

> O `PostBuildEvent` de `SafeExamBrowser.Client` copia automaticamente o cliente e o navegador CefSharp para `SafeExamBrowser.Runtime\bin\x64\Release\`, formando o pacote portátil pronto para deploy.

### 2. Via GitHub Actions (sem Visual Studio local)

Execute o workflow manual **Build DataProof Exam (Release x64)** em `.github/workflows/build-dataproof-exam.yml` na aba **Actions** do fork para compilar em `windows-latest`, rodar a suíte de testes unitários e baixar o artefato `DataProofExam-Release-x64.zip`.

---

## Deploy Limpo e Validação na Máquina da Demo

```powershell
# Diagnóstico pré-voo da máquina (sem alterar arquivos)
.\scripts\Deploy-DataProofDemo.ps1 -CheckOnly

# Deploy limpo do build Release | x64 + registro do protocolo dataproof://
.\scripts\Deploy-DataProofDemo.ps1 -SourceDir ".\SafeExamBrowser.Runtime\bin\x64\Release" -TargetDir "C:\DataProofExam" -UnblockFiles

# Auditoria automatizada (E4 + E5 + conformidade MPL 2.0 + ausência de segredos)
node .\scripts\verify-e6-compliance.mjs
```

Consulte o guia operacional completo da demonstração (incluindo aviso do SmartScreen, gravação do vídeo de backup e Plano B com o Safe Exam Browser original) em **[docs/validacao-demo-e6.md](docs/validacao-demo-e6.md)**.
