# DataProof

Plataforma de avaliação de competências técnicas por desafios práticos. A pessoa escolhe uma trilha, resolve uma prova, envia a entrega, participa da avaliação e da defesa aplicáveis e recebe uma decisão explicada. Após aprovação, pode emitir e compartilhar uma credencial verificável.

> **Estado desta cópia:** o branch `preview/d18-d19` reúne a aplicação, as instruções e a geração do `.seb`, além das entregas D18/D19/D23. O retorno à tentativa depois do login e a validação criptográfica C7 ainda não estão implementados neste candidato. Confira o [quadro operacional](docs/tasks/BOARD.md) para separar o que está no código do que falta validar no ambiente.

## Produto

O MVP possui três trilhas no catálogo, cada uma com conteúdo versionado:

| Trilha | Competência prática |
|---|---|
| Data Engineer | Ingestão, qualidade, modelagem e pipeline reexecutável |
| Full Stack Engineer | Aplicação web, autenticação, autorização e persistência |
| AI Engineer | Respostas fundamentadas em documentos, fontes e ausência de resposta |

Uma trilha estar disponível para iniciar não significa que todas as etapas passaram por homologação real. Cobertura e validações pendentes estão no [quadro de prioridades](docs/tasks/BOARD.md).

## Jornada e avaliação

```mermaid
flowchart LR
  U[Cadastro ou login] --> T[Escolher trilha]
  T --> A[Tentativa e variante privada]
  A --> P[Resolver prova e salvar respostas]
  P --> S[Enviar entrega]
  S --> E[Avaliar e fazer defesa aplicável]
  E --> D[Decisão determinística no servidor]
  D -->|infraestrutura falhou| Q[Reprocessar sem reprovar]
  Q --> E
  D -->|contestar| H[Revisão humana]
  D -->|aprovada| C[Emitir credencial]
  H --> C
  C --> V[Verificar e compartilhar]
```

Política aprovada: funcionamento prático **50 pontos**, qualidade técnica **15**, defesa com IA **15**. O máximo é 80, normalizado para 100. Aprovação exige nota 75, mínimo de 50% em cada componente e requisitos críticos aplicáveis. Os blocos de aprendizagem não dão pontos; a entrevista de carreira é formativa e não altera a nota. O cálculo e a decisão seguem regras versionadas no servidor. A IA ajuda a avaliar rubricas e conduzir a defesa, mas não substitui a regra final.

Estados, transições, cortes e decisões estão descritos em [Produto](docs/product.md), [ADR 0002](docs/decisions/0002-politica-de-nota-configuravel.md) e [ADR 0004](docs/decisions/0004-nota-sem-testes-por-bloco.md).

## Arquitetura e limites de confiança

```mermaid
flowchart TB
  C[Pessoa candidata] --> WEB[Next.js: interface e rotas]
  WEB --> AUTH[Servidor: sessão, autorização e validação]
  AUTH --> DOM[Domínio: tentativa, nota e decisão]
  AUTH --> DB[(MongoDB)]
  DOM -->|resultado privado| AUTH
  WEB -->|sinais do navegador| AUTH
  AUTH -->|somente projeção pública| WEB
  TEST[Vitest e Playwright] -. validam .-> WEB
```

- **Next.js, React e TypeScript** compõem a aplicação. `src/app` e `src/components` cuidam das rotas e telas; `src/server` controla sessão, acesso ao banco e regras que exigem confiança; `src/domain` contém regras puras.
- **MongoDB** guarda usuários, tentativas, entregas, decisões, eventos, questões privadas e credenciais.
- Variantes, gabaritos e rubricas privadas ficam no servidor. A resposta pública é montada por projeção explícita; código enviado é dado não confiável e não é executado no servidor web.
- Execução dos exercícios que existe hoje ocorre no navegador, em workers. Um executor remoto isolado e sua fila continuam fora do escopo implementado.
- Banco privado precisa ser carregado no MongoDB de cada ambiente antes da trilha correspondente funcionar; não existe fallback público.

Veja [Arquitetura](docs/architecture.md), [execução no navegador](docs/browser-execution.md) e [integração com a defesa](docs/front-b-integration.md).

## Integridade e privacidade

A prova registra sinais como troca de aba, saída da tela cheia, sessão duplicada, tentativa de colar, câmera indisponível, rosto ausente ou múltiplo, microfone indisponível, fala contínua e segundo monitor quando disponível. Trocar de aba ou sair da tela cheia desclassifica a tentativa; recarga da mesma página pode retomar somente se ela ainda estiver aberta. Esses controles não impedem um segundo dispositivo ou captura externa.

Detecção de rosto roda no navegador; fotos pequenas são enviadas **quando há um alerta**, não há gravação contínua de vídeo. O monitor de integridade do microfone mede nível localmente e não grava áudio. A defesa por voz é separada: o áudio é usado para transcrição e a transcrição tem retenção de sete dias. Eventos e fotos de integridade têm expiração configurada em 90 dias. O termo de consentimento é versionado.

A política geral de privacidade e a revisão de falsos positivos devem ser concluídas antes de ampliar o uso real. Não há verificação biométrica de identidade implementada. Leia [Integridade da prova](docs/integrity.md) e [Defesa por áudio](docs/defesa-audio.md) para os detalhes e limites.

## DataProof Exam e Safe Exam Browser

O **DataProof Exam** é o cliente recomendado para a prova supervisionada. O **Safe Exam Browser oficial** é uma contingência de compatibilidade e não prova que o cliente é o binário DataProof. Neste candidato, `/dataproof.seb` abre a raiz do domínio; ainda não aponta para uma tentativa. As instruções exigem sessão, mas o cadastro e o login redirecionam para `/trilhas`, sem preservar o destino da prova. Portanto, o retorno à tentativa precisa ser corrigido antes de testar esse fluxo completo.

O `.seb` inclui políticas de quiosque, filtro de URLs, envio de chave e 73 nomes de processos Windows. Isso ainda precisa de validação na máquina compatível; a lista adicional não cobre macOS. A rota de eventos só detecta a presença do cabeçalho de chave, sem validar seu valor. Identificação por `User-Agent` também é apenas informativa. Consulte [ADR 0006](docs/decisions/0006-app-proprio-fork-seb.md), [ADR 0009](docs/decisions/0009-fluxo-de-abertura-e-retomada.md) e as tarefas P44–P48 em [Backlog](docs/backlog.md).

## Credenciais e decisões D18/D19/D23

Uma credencial é emitida apenas para a tentativa do titular, após aprovação elegível registrada no servidor. A chave privada fica em variável de ambiente, vinculada à origem HTTPS, fora do MongoDB e do navegador. A emissão é idempotente. A revogação atualiza o estado consultado pelo verificador e a lista pública assinada. O e-mail do certificado é opcional: falha de entrega não desfaz a credencial.

```mermaid
flowchart LR
  D[Decisão aprovada] --> EL{Titular e elegível?}
  K[(Chave privada no ambiente)] --> SIGN[Assinatura no servidor]
  EL -->|sim| SIGN
  SIGN --> VC[Credencial verificável]
  VC --> DB[(MongoDB)]
  VC --> SL[Lista de status assinada]
  DB --> VERIFY[Verificação pública]
  SL --> VERIFY
  VC -. opcional .-> EMAIL[E-mail Resend]
```

O padrão de credencial e assinatura não equivale a certificação independente do serviço. D18/D19 ainda requerem configuração/validação no ambiente público; D23 precisa de domínio verificado no Resend para envio real. Consulte [Credenciais](docs/credentials.md), [E-mail](docs/email.md) e [pendências](docs/tasks/PENDENCIAS-DO-PROJETO.md).

## Tecnologias e comandos

- Node.js e npm, Next.js, React, TypeScript, MongoDB.
- Vitest para testes unitários e de integração; Playwright para E2E desktop/mobile.
- `npm run dev`: aplicação local; `npm run db:up`: MongoDB local; `npm run check`: lint, typecheck e testes; `npm run test:e2e`: Playwright.

```bash
npm ci
cp .env.example .env.local
npm run db:up
npm run dev
```

Configure os valores locais em `.env.local` sem versioná-los. Variáveis, Preview/Production e pipeline estão em [Deploy na Vercel](docs/deploy-vercel.md). Os testes E2E precisam de MongoDB e da configuração descrita em `playwright.config.ts`.

## Mapa da documentação

| Tema | Documento |
|---|---|
| Escopo, jornada, nota, privacidade e limites | [Produto](docs/product.md) |
| Componentes, camadas e dados | [Arquitetura](docs/architecture.md) |
| Notas e decisões do produto | [ADRs](docs/decisions/) |
| Proteção da prova e sinais | [Integridade](docs/integrity.md) |
| Correção com IA | [Correção A7](docs/ai-grading.md) |
| Defesa por áudio e fluxo de decisão | [Defesa](docs/defesa-audio.md) |
| Credencial, assinatura, revogação | [Credenciais](docs/credentials.md) |
| E-mail de certificado | [Resend](docs/email.md) |
| Plano e tarefas de produto | [Backlog](docs/backlog.md) e [quadro operacional](docs/tasks/BOARD.md) |
| Pendências de ambiente e validação externa | [Pendências atuais](docs/tasks/PENDENCIAS-DO-PROJETO.md) |
| Contribuição e padrões do repositório | [CONTRIBUTING](CONTRIBUTING.md) |
