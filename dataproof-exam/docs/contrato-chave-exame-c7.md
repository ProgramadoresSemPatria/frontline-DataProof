# Contrato Técnico — Chave do Exame (`E4` ↔ Frente C / `C7`)

Este documento formaliza o contrato criptográfico e operacional entre o aplicativo **DataProof Exam** (Frente E — fork Windows do Safe Exam Browser) e a validação no servidor do site **`frontline-DataProof`** (Frente C — tarefa `C7`, compatível também com a implementação de contingência em `origin/frente-e/seb-original`).

---

## 1. Mecanismo escolhido e justificativa

| Header HTTP | Status no DataProof Exam | Status no SEB Oficial (Plano B) | Motivo |
|---|---|---|---|
| `X-SafeExamBrowser-ConfigKeyHash` | **Ativo** (`SendConfigurationKey = true`) | **Ativo** (`sendBrowserExamKey = true` no `.seb`) | Derivado exclusivamente de `URL` + `ConfigurationKey`. Funciona de forma **100% idêntica** no fork open-source e no SEB oficial. |
| `X-SafeExamBrowser-RequestHash` | **Desativado** (`SendBrowserExamKey = false`) | Enviado (ignorado pelo servidor) | Em builds open-source sem o módulo proprietário de integridade da ETH Zürich e sem certificado de assinatura (`CodeSignatureHash == null`), o `BrowserExamKey` entra em fallback local em `KeyGenerator.cs` e diverge do SEB oficial. |

**Decisão fechada:** o servidor valida **`X-SafeExamBrowser-ConfigKeyHash`** (leitura HTTP case-insensitive: `x-safeexambrowser-configkeyhash`).

---

## 2. Algoritmo exato de verificação no servidor (`C7`)

Em toda requisição HTTP enviada pelo DataProof Exam ao domínio da prova (main frame, `fetch`/XHR, sub-recursos do mesmo host e Server Actions `POST`), `ResourceHandler.cs` injeta o header:

```text
X-SafeExamBrowser-ConfigKeyHash: <sha256_hex_minusculo>
```

Calculado por requisição em `KeyGenerator.CalculateConfigurationKeyHash(configurationKey, request.Url)` como:

```text
hash = SHA256_HEX_LOWER( UTF8( fullRequestUrlWithoutFragment + expectedConfigurationKey ) )
```

### Regras obrigatórias de reconstrução da URL no servidor

Qualquer divergência de 1 byte na URL invalida o hash. O servidor deve observar:

1. **Fragmento (`#...`)**: remover tudo a partir de `#` (`url.split('#')[0]`). Em HTTP o navegador já não envia o fragmento na linha de requisição, mas manter o `.split('#')[0]` protege utilitários compartilhados.
2. **Protocolo (`http://` vs `https://`)**: usar o esquema real visto pelo cliente. Atrás de proxy reverso (Nginx, Cloudflare, Vercel, ALB), ler `x-forwarded-proto` e `x-forwarded-host` (como em `publicOrigin()` de `frontline-DataProof`).
3. **Host e porta**:
   - Portas padrão (`:80` para `http`, `:443` para `https`) **não** aparecem na URL.
   - Portas não padrão (ex.: `:3000`) **devem** aparecer exatamente como na requisição (`http://localhost:3000/...`).
4. **Barra final (*trailing slash*)**: preservar exatamente como recebido (`http://localhost:3000/` ≠ `http://localhost:3000` e `/desafio` ≠ `/desafio/`).
5. **Query string (`?...`)**: preservar exatamente com `?` e parâmetros na ordem recebida (`http://localhost:3000/tentativas/demo-01/desafio?etapa=2&modo=prova`).
6. **Codificação do hash e comparação segura**:
   - Normalizar o header recebido com `trim().toLowerCase()`.
   - Validar comprimento exato (64 caracteres hexadecimais) antes de comparar com `crypto.timingSafeEqual`.
   - Aceitar múltiplas chaves em `SEB_CONFIG_KEYS` (separadas por vírgula) para permitir rotação sem indisponibilidade ou convivência entre perfil Windows/macOS.
7. **Next.js App Router (`?_rsc=` e Server Actions)**:
   - O DataProof Exam envia `X-SafeExamBrowser-ConfigKeyHash` em main frame, `fetch`/XHR e `POST` (Server Actions) do mesmo host.
   - Para requisições internas de navegação RSC (`?_rsc=`), caso o middleware/proxy do Next.js não receba a query string completa, validar o header na carga de entrada da prova e emitir o passe assinado (`dp_seb`, cookie `HttpOnly`, `SameSite=Strict`, `path=/tentativas/<id>`), aceitando `header válido OU passe válido` nas sub-requisições — exatamente conforme `src/proxy.ts` e `src/domain/seb.ts` da branch `frente-e/seb-original`.
8. **Resposta em caso de recusa**:
   - Requisição sem header ou com hash inválido (Chrome, Edge, Firefox, `curl`, proxy adulterado):
     - Navegação `GET` à página da prova (`/tentativas/:id/desafio`): redirecionar para `/tentativas/:id/instrucoes` ou responder **`403 Forbidden`** com tela de bloqueio instruindo abrir pelo DataProof Exam.
     - Endpoints de dados/envio (`POST`, downloads de lote, APIs da prova): responder **`403 Forbidden`**.

### Implementação de referência no servidor (Node.js / TypeScript)

```ts
import { createHash, timingSafeEqual } from 'node:crypto';

export const SEB_CONFIG_KEY_HEADER = 'x-safeexambrowser-configkeyhash';

export function sebConfigKeyHash(url: string, configKey: string): string {
  const urlWithoutFragment = url.split('#')[0];
  return createHash('sha256').update(urlWithoutFragment + configKey, 'utf8').digest('hex');
}

function sameHex(a: string, b: string): boolean {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export function isValidDataProofRequest(
  fullUrl: string,
  receivedHeader: string | null,
  expectedKeys: readonly string[],
): boolean {
  if (!receivedHeader) return false;
  const received = receivedHeader.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(received)) return false;
  return expectedKeys.some(key => sameHex(sebConfigKeyHash(fullUrl, key.trim().toLowerCase()), received));
}
```

---

## 3. Vetores de teste reais (verificados em .NET e Node.js)

Os vetores abaixo utilizam a **chave pública de desenvolvimento local** (correspondente a `config/dataproof-plano-b-local.seb`, **sem segredos** — não usar em produção/demo pública):

- `ConfigurationKey` (dev local): `27dfe4a1ae5787845878e0c53e76d46ab61dc07661c22b96cc2a2b157f7f04a3`

| Cenário | URL da requisição (`request.Url`) | `X-SafeExamBrowser-ConfigKeyHash` esperado |
|---|---|---|
| Raiz com trailing slash | `http://localhost:3000/` | `ef0fb5beeb314c73188e7a2aaf51eafe322c7aa4837df2c7cacbe0ec5b4eb2b1` |
| Rota da prova (main frame / Server Action) | `http://localhost:3000/tentativas/demo-01/desafio` | `69cc8c9354ea338b50298becf01e5429a60682d194b2cc172b6da3076df5332b` |
| Rota da prova com fragmento `#` (mesmo hash acima) | `http://localhost:3000/tentativas/demo-01/desafio#secao-2` | `69cc8c9354ea338b50298becf01e5429a60682d194b2cc172b6da3076df5332b` |
| Rota da prova com trailing slash (hash distinto) | `http://localhost:3000/tentativas/demo-01/desafio/` | `e6b9cf5964b6b4a6b39f574f0b943b23fddaff0db57da34783b98ddb026586bc` |
| Rota com query string | `http://localhost:3000/tentativas/demo-01/desafio?etapa=2&modo=prova` | `dd624f82400728e542c18a40a2faedb0348b6c21325e78afecee970db9f1e440` |
| Domínio HTTPS (sem porta `:443`) | `https://demo.dataproof.app/tentativas/demo-01/desafio` | `059f0a9eff43702618a1e1b92526b3bc8d5a74ec696635821f7fc607d4630828` |
| Sub-rota de lote em HTTPS | `https://demo.dataproof.app/tentativas/demo-01/desafio/lote` | `c928b85a2918fa4691e4417d3c96608f429d8999112260f628eba9bc6d0faecf` |

---

## 4. Injeção da chave e segurança (sem segredos no repositório público)

No DataProof Exam, `DataValues.LoadDefaultSettings()` carrega `settings.Browser.ConfigurationKey = DataProofProtocol.GetConfigurationKey()` com a seguinte precedência determinística:

1. **Runtime (ambiente)**: `DATAPROOF_CONFIG_KEY` (exige exatamente 64 caracteres hexadecimais; normalizado para minúsculo).
2. **Build-time (MSBuild)**: `/p:DataProofConfigKey="<64-hex>"` (gravado como `AssemblyMetadata("DataProof.ConfigKey", ...)` em `SafeExamBrowser.Configuration.Contracts.csproj`).
3. **Fallback de desenvolvimento local**: `DataProofProtocol.DEFAULT_DEV_CONFIGURATION_KEY` (`27dfe4a1...04a3`), idêntica à Config Key de `config/dataproof-plano-b-local.seb`.

### Política de segurança e rotação para demo/produção

- **Nenhum segredo ou chave de produção/demo é commitado** em `seb-win-refactoring` nem em `frontline-DataProof`.
- A pasta `seb/` e padrões `config/*-demo*.seb` / `config/*-prod*.seb` estão no `.gitignore`.
- Para a demo/produção, a chave de dev local **deve ser rotacionada** com entropia criptográfica (`-RotateKey`, que grava 32 bytes aleatórios em `examKeySalt` no `.seb`):

```powershell
# 1. Gera o .seb do Plano B fora do git e imprime a ConfigurationKey rotacionada (256 bits de entropia)
.\scripts\Generate-DataProofSeb.ps1 `
  -StartUrl "https://demo.dataproof.app/" `
  -QuitPassword "<senha-forte-de-saida>" `
  -RotateKey `
  -OutFile "seb\dataproof-demo.seb"

# 2. Compila o DataProof Exam injetando a MESMA ConfigurationKey sem alterar arquivos versionados
msbuild SafeExamBrowser.sln /p:Configuration=Release /p:Platform=x64 `
  /p:DataProofExamUrl="https://demo.dataproof.app/" `
  /p:DataProofConfigKey="<CONFIGURATION_KEY_GERADA>"
```

- **Entrega à Frente C (canal privado):** enviar `<CONFIGURATION_KEY_GERADA>` por canal privado/cofre de segredos da equipe para ser configurada apenas no `.env` do servidor `frontline-DataProof`:

```env
SEB_CONFIG_KEYS=<CONFIGURATION_KEY_GERADA>
```

---

## 5. Compatibilidade total com o Plano B (SEB oficial + `.seb`)

O arquivo `.seb` gerado por `scripts/Generate-DataProofSeb.ps1` usa exatamente o formato XML plist e o algoritmo oficial de `ConfigurationKey` do SEB (`SafeExamBrowser.Configuration/ConfigurationData/DataProcessor.cs` + `Json.cs`: chaves ordenadas por `StringComparer.InvariantCulture`, JSON compacto sem `originatorVersion` nem dicionários vazios, SHA-256 em hex minúsculo).

| Cliente | Origem da `ConfigurationKey` | Header enviado | Validado pelo mesmo código `C7`? |
|---|---|---|---|
| **DataProof Exam (Fork)** — sessão embutida / `dataproof://` | `DataProofProtocol.GetConfigurationKey()` (env / MSBuild / dev padrão) | `X-SafeExamBrowser-ConfigKeyHash` | **Sim** (mesma chave e mesmo hash) |
| **SEB Oficial (Plano B)** — abrindo `dataproof-plano-b-local.seb` ou `seb/dataproof-demo.seb` | `SHA256(SEB-JSON(plist))` calculado automaticamente pelo SEB | `X-SafeExamBrowser-ConfigKeyHash` | **Sim** (mesma chave e mesmo hash) |
| **Chrome / Edge / Firefox / `curl`** | Nenhuma | Ausente ou inválido | **Recusado (`403` / tela de bloqueio)** |

Em desenvolvimento local, a paridade entre o fork e o Plano B é garantida automaticamente:
- `DataProofProtocol.DEFAULT_DEV_CONFIGURATION_KEY` == `ConfigurationKey(config/dataproof-plano-b-local.seb)` == `27dfe4a1ae5787845878e0c53e76d46ab61dc07661c22b96cc2a2b157f7f04a3`.

---

## 6. Validação ponta a ponta (E2E)

### 6.1 Verificação automatizada local (sem precisar compilar o binário Windows)

Execute o roteiro E2E que:
1. Confere a paridade do algoritmo de Config Key contra os 3 fixtures oficiais do SEB (`TestDictionary1..3.bin`).
2. Lê `config/dataproof-plano-b-local.seb` e confirma que sua Config Key é idêntica a `DataProofProtocol.DEFAULT_DEV_CONFIGURATION_KEY`.
3. Sobe um servidor HTTP local com o algoritmo exato de `C7` e testa `GET` (main frame), `GET` com query string, `GET` com fragmento e `POST` (fetch/XHR/Server Action):
   - Requisições sem header (Chrome/Edge/`curl`) e com header adulterado → **`403 Forbidden` (tela de bloqueio)**.
   - Requisições com header do DataProof Exam e com header derivado do `.seb` do Plano B → **`200 OK`**.

```powershell
node .\scripts\verify-exam-key-e2e.mjs
```

### 6.2 Validação completa no ambiente com Visual Studio / MSBuild (.NET Framework 4.8)

1. Compilar e rodar os testes unitários:
   ```powershell
   nuget restore SafeExamBrowser.sln
   msbuild SafeExamBrowser.sln /p:Configuration=Debug /p:Platform=x64
   vstest.console.exe `
     SafeExamBrowser.Configuration.UnitTests\bin\x64\Debug\SafeExamBrowser.Configuration.UnitTests.dll `
     SafeExamBrowser.Runtime.UnitTests\bin\x64\Debug\SafeExamBrowser.Runtime.UnitTests.dll `
     SafeExamBrowser.Browser.UnitTests\bin\x64\Debug\SafeExamBrowser.Browser.UnitTests.dll
   ```
2. Subir o `frontline-DataProof` com `SEB_CONFIG_KEYS=27dfe4a1ae5787845878e0c53e76d46ab61dc07661c22b96cc2a2b157f7f04a3` no `.env.local` (ou chave rotacionada gerada por `Generate-DataProofSeb.ps1`).
3. Acessar `http://localhost:3000/tentativas/<id>/desafio` no Chrome/Edge comum → confirmar redirecionamento/bloqueio `403` e capturar print.
4. Abrir `dataproof://prova/<id>/desafio` no DataProof Exam (ou abrir `config/dataproof-plano-b-local.seb` no SEB oficial) → confirmar acesso liberado (`200 OK`) e capturar print.
