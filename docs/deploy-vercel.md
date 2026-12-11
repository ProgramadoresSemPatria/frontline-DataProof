# Deploy na Vercel (portável entre contas)

Este repositório foi configurado para deploy na Vercel **sem acoplamento a nenhuma conta, time ou projeto específico**:

- `vercel.json` declara apenas framework (`nextjs`) e `fluid: true` (sem `scope`, `name`, `orgId` ou `projectId`).
- `.vercel/` está no `.gitignore` — cada conta/máquina vincula seu próprio projeto localmente.
- `.vercelignore` remove `dataproof-exam/`, testes e documentação dos uploads feitos via CLI.
- `src/server/db.ts` usa `attachDatabasePool` (`@vercel/functions`) com `minPoolSize: 0` e `maxIdleTimeMS: 10_000` para liberar conexões ociosas do MongoDB corretamente no Fluid Compute.
- `GET /api/health` permite conferir imediatamente se as variáveis de ambiente e a conexão com o MongoDB Atlas estão saudáveis após o deploy.

---

## 1. Pré-requisitos

1. **Conta na Vercel** (pessoal ou de organização — pode ser trocada a qualquer momento).
2. **Banco MongoDB acessível pela internet** (ex.: MongoDB Atlas M0/M10):
   - Crie usuário de banco com permissão de leitura/escrita no banco `dataproof` (ou o nome definido em `MONGODB_DB`).
   - Em **Network Access**, libere o acesso das Vercel Functions (no MVP/hackathon, `0.0.0.0/0` ou integração/Static IPs conforme o plano).
   - Prefira criar o cluster na mesma região das Vercel Functions (ex.: `sa-east-1` ↔ `gru1` ou `us-east-1` ↔ `iad1`) e ajustar **Project Settings → Functions → Function Region** na Vercel.

---

## 2. Variáveis de ambiente

Configure em **Project Settings → Environment Variables** (ou via CLI), marcando os valores sensíveis como **Secret**:

| Variável | Obrigatória na Vercel | Tipo recomendado | Observação |
| --- | --- | --- | --- |
| `MONGODB_URI` | Sim | Secret | Connection string SRV do MongoDB Atlas |
| `MONGODB_DB` | Sim | Config | Ex.: `dataproof` |
| `SESSION_SECRET` | Sim | Secret | Mínimo 32 caracteres aleatórios |
| `VARIANT_SECRET` | Sim | Secret | Mínimo 32 caracteres aleatórios (diferente de `SESSION_SECRET`) |
| `SEED_ADMIN_EMAIL` | Não (só seed local) | — | Usado apenas ao rodar `npm run db:seed` |
| `SEED_ADMIN_PASSWORD` | Não (só seed local) | — | Usado apenas ao rodar `npm run db:seed` |

Para gerar segredos fortes localmente sem salvar em histórico:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Para validar localmente se todas as variáveis obrigatórias estão preenchidas (sem imprimir valores):

```bash
npm run env:check
```

---

## 3. Como fazer deploy

### Opção A — Vercel Dashboard + Git (recomendada)

1. Acesse a conta da Vercel desejada e clique em **Add New → Project**.
2. Importe este repositório do GitHub (mantenha **Root Directory** na raiz `.`).
3. O Vercel detecta Next.js automaticamente e executa `npm run build` (que roda `prebuild` para copiar os binários WASM do MediaPipe).
4. Cadastre `MONGODB_URI`, `MONGODB_DB`, `SESSION_SECRET` e `VARIANT_SECRET` em **Environment Variables**.
5. Clique em **Deploy**.

### Opção B — Vercel CLI (a partir da máquina local)

```bash
# 1. Autenticar na conta Vercel desejada
vercel login
vercel whoami

# 2. Vincular esta cópia local a um projeto novo ou existente (grava apenas em .vercel/, ignorado pelo git)
vercel link

# 3. Cadastrar variáveis sem expor no histórico do shell (interativo)
vercel env add MONGODB_URI production
vercel env add MONGODB_DB production --type config
vercel env add SESSION_SECRET production
vercel env add VARIANT_SECRET production

# 4. Deploy de preview (branch atual) ou produção
vercel
vercel --prod
```

### Opção C — GitHub Actions (manual, portável por Secrets)

O workflow [.github/workflows/deploy-vercel.yml](../.github/workflows/deploy-vercel.yml) roda apenas sob demanda (`workflow_dispatch`) e não interfere na integração Git da Vercel.

Para usá-lo com qualquer conta Vercel, cadastre nos **GitHub Repository Secrets**:

- `VERCEL_TOKEN` — token pessoal ou do time da conta alvo;
- `VERCEL_ORG_ID` — valor `orgId` gerado em `.vercel/project.json` após `vercel link`;
- `VERCEL_PROJECT_ID` — valor `projectId` gerado em `.vercel/project.json`.

Depois execute **Actions → Deploy Vercel (manual)** escolhendo `preview` ou `production`.

---

## 4. Como migrar para outra conta Vercel no futuro

Nenhuma alteração de código é necessária para trocar de conta:

1. **Via Dashboard:** importe o repositório na nova conta Vercel e cadastre as 4 variáveis de ambiente (reutilize o mesmo `MONGODB_URI` se quiser manter os dados, e os mesmos `SESSION_SECRET`/`VARIANT_SECRET` se quiser manter sessões e sementes das variantes existentes).
2. **Via CLI:** remova o vínculo local e vincule à nova conta:
   ```bash
   rm -rf .vercel
   vercel login
   vercel link
   vercel --prod
   ```
3. **Via GitHub Actions (se usado):** atualize `VERCEL_TOKEN`, `VERCEL_ORG_ID` e `VERCEL_PROJECT_ID` nos secrets do repositório.
4. **Domínio próprio (se houver):** transfira o domínio nas configurações da Vercel e aponte o DNS para o novo projeto.

---

## 5. Verificação pós-deploy e admin inicial

1. Verifique a saúde da aplicação e do banco:
   ```bash
   curl -i https://<sua-url-vercel>/api/health
   ```
   Resposta esperada: HTTP `200` com `{"status":"ok","db":"connected",...}`.
2. Para criar a conta administradora inicial no banco de produção a partir da sua máquina (sem salvar credenciais no repositório):
   ```bash
   MONGODB_URI="<sua-uri-atlas>" MONGODB_DB="dataproof" \
   SEED_ADMIN_EMAIL="admin@exemplo.com" SEED_ADMIN_PASSWORD="<senha-forte>" \
   npm run db:seed
   ```
3. Para inspecionar logs em caso de erro:
   ```bash
   vercel logs --deployment https://<sua-url-vercel>
   ```

## 6. Provisionar bancos privados de questões no MongoDB de produção

Os bancos de questões não são baixados automaticamente pelo app nem fazem parte do bundle da Vercel. A carga é feita uma vez diretamente na coleção `questionBanks` do Mongo definido por `MONGODB_URI` e `MONGODB_DB`; depois disso, as funções leem os documentos no Mongo. Isso evita depender da máquina de quem fez o deploy.

1. Receba as fontes aprovadas por um canal privado e coloque-as em `.private/` na cópia local do projeto. Não as commite. Os arquivos esperados são `full-stack-question-bank.json` e `ai-engineer-question-bank.json`.
2. Vincule esta cópia ao projeto correto da Vercel e obtenha as variáveis de produção para `.env.local` por meio autenticado, sem imprimir nem compartilhar os valores:
   ```bash
   vercel link
   vercel env pull .env.local --environment=production
   ```
3. Confirme que `.env.local` aponta para o Mongo de produção correto e que `MONGODB_DB` é o banco esperado. Valide as fontes privadas antes da carga:
   ```bash
   npm run validate:profile-question-banks
   ```
4. Carregue cada perfil. A primeira carga insere documentos ausentes; uma repetição idêntica é idempotente. Se já existir conteúdo diferente, o comando falha sem substituí-lo:
   ```bash
   npm run db:seed:profile-question-bank -- full-stack
   npm run db:seed:profile-question-bank -- ai-engineer
   ```
5. Leia de volta os dois documentos no mesmo Mongo e confira versões e contagens sem imprimir conteúdo reservado:
   ```bash
   npm run validate:profile-question-banks:db
   ```
6. A opção `--replace` substitui explicitamente o documento daquele perfil. Use-a somente após revisão e aprovação de uma nova versão.

As fontes privadas de produção foram aprovadas pelo responsável e ficam fora do Git. O comando não substitui um documento diferente sem `--replace`; use essa opção somente para uma nova versão revisada. A A9 libera os três perfis no fluxo comum; carregue os documentos no Mongo configurado para cada ambiente antes de iniciar tentativas nele.
