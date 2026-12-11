# Protocolo `dataproof://` e Configuração Embutida (DataProof Exam)

## 1. Configuração embutida padrão

Ao iniciar o executável `SafeExamBrowser.exe` sem arquivo `.seb` externo, o DataProof Exam carrega a configuração embutida definida em `SafeExamBrowser.Configuration/ConfigurationData/DataValues.cs` e `SafeExamBrowser.Configuration.Contracts/DataProofProtocol.cs`:

- **URL inicial padrão (`StartUrl`)**: `http://localhost:3000/`
- **Origens autorizadas padrão (allowlist)**:
  - `http://localhost:3000`
  - `http://127.0.0.1:3000`
  - A origem da `StartUrl` configurada (quando sobrescrita por ambiente/build)
- **Políticas de bloqueio ativas**:
  - Modo quiosque isolado: `KioskMode.CreateNewDesktop` + janela principal em tela cheia (`FullScreenMode = true`), sem barra de endereço nem barra de ferramentas
  - Atalhos bloqueados: `Alt+F4`, `Alt+Esc`, `Alt+Tab`, `Ctrl+Esc`, `PrintScreen`, tecla `Windows` (`LWin`/`RWin`), `F12`, teclas injetadas
  - Navegador travado: `AllowDeveloperConsole = false`, `AllowWindowCapture = false`, `AllowPrint = false`, `AllowReconfiguration = false`, `AllowConfigurationDownloads = false`, `AllowDownloads = false`, `PopupPolicy = PopupPolicy.AllowSameHostAndWindow`
  - Filtro de URL (`ProcessMainRequests = true`): libera apenas correspondência exata de esquema, host e porta das origens autorizadas
- **Chave do exame (`X-SafeExamBrowser-ConfigKeyHash`)**:
  - `SendConfigurationKey = true` e `SendBrowserExamKey = false` (compatibilidade total com o SEB oficial / Plano B).
  - `ConfigurationKey`: lida na precedência `DATAPROOF_CONFIG_KEY` (variável de ambiente) → `DataProofConfigKey` (propriedade MSBuild) → `DataProofProtocol.DEFAULT_DEV_CONFIGURATION_KEY` (chave canônica de dev local alinhada a `config/dataproof-plano-b-local.seb`).
  - Contrato formal e vetores de teste para a Frente C (`C7`): ver [docs/contrato-chave-exame-c7.md](contrato-chave-exame-c7.md).
- **Saída controlada (sem segredos no repositório)**:
  - `QuitUrl`: `{origem}/sair-prova` com confirmação (`ConfirmQuitUrl = true`)
  - `QuitPasswordHash`: lido opcionalmente de `DATAPROOF_QUIT_PASSWORD_HASH` (variável de ambiente) ou `DataProofQuitPasswordHash` (propriedade de build MSBuild), exigindo hash SHA-256 hexadecimal de 64 caracteres. Quando não informado em ambiente de desenvolvimento/demo, o app utiliza o diálogo nativo de confirmação de saída (`AllowTermination = true`).

### Overrides controlados (ambiente ou build)

| Finalidade | Variável de ambiente | Propriedade MSBuild | Exemplo |
|---|---|---|---|
| URL inicial da prova | `DATAPROOF_EXAM_URL` | `DataProofExamUrl` | `https://demo.dataproof.app/` |
| Origens extras permitidas | `DATAPROOF_ALLOWED_ORIGINS` | `DataProofAllowedOrigins` | `https://demo.dataproof.app,http://192.168.0.10:3000` |
| Hash SHA-256 da senha de saída | `DATAPROOF_QUIT_PASSWORD_HASH` | `DataProofQuitPasswordHash` | `<64 caracteres hexadecimais>` |
| Chave de configuração do exame (Config Key) | `DATAPROOF_CONFIG_KEY` | `DataProofConfigKey` | `<64 caracteres hexadecimais>` |

Exemplo de compilação com override sem alterar arquivos versionados:

```powershell
msbuild SafeExamBrowser.sln /p:Configuration=Release /p:Platform=x64 `
  /p:DataProofExamUrl="https://demo.dataproof.app/" `
  /p:DataProofQuitPasswordHash="<sha256-hex>" `
  /p:DataProofConfigKey="<config-key-64-hex>"
```

---

## 2. Formato do protocolo `dataproof://`

Links `dataproof://` **sempre carregam a configuração embutida** (não baixam arquivos `.seb` externos) e passam por validação estrita contra open-redirect em `DataProofProtocol.TryResolveTargetUrl`.

### Formatos permitidos

| Link | Destino resolvido |
|---|---|
| `dataproof://start` | URL inicial embutida (`http://localhost:3000/`) |
| `dataproof://open` | URL inicial embutida (`http://localhost:3000/`) |
| `dataproof://prova/<id>` | `{origem}/tentativas/<id>` (`<id>` restrito a `[a-zA-Z0-9_-]{1,128}`) |
| `dataproof://prova/<id>/desafio` | `{origem}/tentativas/<id>/desafio` |
| `dataproof://tentativas/<id>` | `{origem}/tentativas/<id>` |
| `dataproof://exam?url=<url_codificada>` | `<url>` decodificada **somente** se esquema (`http`/`https`), host e porta estiverem na allowlist |

### Exemplos rejeitados automaticamente

- Domínio externo: `dataproof://exam?url=https%3A%2F%2Fevil.com`
- Porta não autorizada: `dataproof://exam?url=http%3A%2F%2Flocalhost%3A8080`
- Credenciais embutidas (`UserInfo`): `dataproof://exam?url=http%3A%2F%2Flocalhost%3A3000%40evil.com`
- Subdomínio forjado: `dataproof://exam?url=http%3A%2F%2Flocalhost.evil.com%3A3000`
- Esquemas perigosos: `dataproof://exam?url=javascript%3Aalert(1)`, `dataproof://exam?url=file%3A%2F%2F%2FC%3A%2FWindows%2Fwin.ini`
- Path traversal: `dataproof://prova/..%2Fadmin`

---

## 3. Registro do protocolo no Windows

- **Via instalador MSI (WiX)**: já configurado em `Setup/Components/Application.xslt` (`HKCR\dataproof`).
- **Registro rápido em dev/demo (sem MSI e sem precisar de Administrador)**:

```powershell
.\scripts\Register-DataProofProtocol.ps1
```

Ou apontando explicitamente para o executável:

```powershell
.\scripts\Register-DataProofProtocol.ps1 -ExecutablePath "C:\caminho\para\SafeExamBrowser.exe"
```

Para remover o registro:

```powershell
.\scripts\Register-DataProofProtocol.ps1 -Unregister
```

Alternativamente, ajuste o caminho em `scripts/dataproof-protocol.reg` e importe no Editor do Registro.

---

## 4. Roteiro de validação (build, testes, protocolo e câmera/microfone)

No ambiente com Visual Studio / MSBuild (.NET Framework 4.8):

1. **Restaurar pacotes e compilar a solução**:
   ```powershell
   nuget restore SafeExamBrowser.sln
   msbuild SafeExamBrowser.sln /p:Configuration=Debug /p:Platform=x64
   ```
2. **Executar os testes unitários**:
   ```powershell
   vstest.console.exe `
     SafeExamBrowser.Configuration.UnitTests\bin\x64\Debug\SafeExamBrowser.Configuration.UnitTests.dll `
     SafeExamBrowser.Runtime.UnitTests\bin\x64\Debug\SafeExamBrowser.Runtime.UnitTests.dll `
     SafeExamBrowser.Browser.UnitTests\bin\x64\Debug\SafeExamBrowser.Browser.UnitTests.dll
   ```
3. **Subir o site local do DataProof**:
   ```powershell
   cd ..\frontline-DataProof
   npm run db:up
   npm run dev
   ```
4. **Registrar o protocolo e testar abertura direta**:
   ```powershell
   .\scripts\Register-DataProofProtocol.ps1
   Start-Process "dataproof://start"
   ```
   Ou via `Win+R`:
   - `dataproof://start` → abre `http://localhost:3000/` no DataProof Exam com bloqueios ativos.
   - `dataproof://exam?url=http%3A%2F%2Flocalhost%3A3000%2Ftrilhas` → abre `/trilhas` diretamente.
   - `dataproof://exam?url=https%3A%2F%2Fgoogle.com` → bloqueado com diálogo de recurso não suportado.
5. **Validar câmera e microfone (`getUserMedia`)**:
   - Na página da prova aberta em `http://localhost:3000`, iniciar o check-in/teste de câmera e microfone (que chama `navigator.mediaDevices.getUserMedia({ video: true, audio: true })`).
   - Confirmar que a câmera e o microfone ativam sem popup bloqueante (garantido pelo `PermissionHandler` + flags `enable-media-stream`, `use-fake-ui-for-media-stream` e `unsafely-treat-insecure-origin-as-secure`).
6. **Validar bloqueios da sessão**:
   - Testar `Alt+F4`, `Win`, `Ctrl+Esc`, `PrintScreen`, `F12` e clique direito — todos devem permanecer bloqueados durante a sessão.
