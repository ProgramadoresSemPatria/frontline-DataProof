# Produto DataProof

## Propósito e escopo

DataProof avalia competências técnicas por desafios práticos em trilhas. A pessoa escolhe uma trilha, trabalha numa tentativa, envia a entrega, participa da defesa aplicável e recebe um resultado com justificativa. Se elegível, pode emitir e compartilhar uma credencial verificável.

O produto não promete emprego, ausência total de fraude ou identificação biométrica. Controles de integridade são sinais técnicos sujeitos a limites do navegador, do dispositivo e da validação humana.

## Trilhas

O catálogo está em `src/domain/tracks.ts`; cada trilha tem versão. Mudar uma trilha publicada exige uma nova versão.

| Trilha | Desafio principal | Estado no catálogo |
|---|---|---|
| Data Engineer | Pipeline de vendas com dados inválidos e duplicados, reexecutável sem duplicar registros | disponível |
| Full Stack Engineer | Sistema de tarefas com autenticação e isolamento entre usuários | disponível |
| AI Engineer | Perguntas fundamentadas em documentos, com fontes e reconhecimento de ausência de resposta | disponível |

“Disponível” no catálogo significa que se pode iniciar o fluxo da trilha; não significa que todos os seus componentes já passaram por validação real. A cobertura e as pendências de cada perfil ficam no [quadro de tarefas](tasks/BOARD.md).

## Jornada principal

```mermaid
flowchart LR
  U[Cadastro e login] --> T[Escolher trilha]
  T --> A[Criar tentativa versionada]
  A --> P[Responder desafio e salvar rascunhos]
  P --> S[Enviar entrega]
  S --> E[Avaliação e defesa aplicáveis]
  E --> R[Decisão do servidor]
  R -->|pendência de infra| Q[Reprocessar sem reprovar]
  Q --> E
  R -->|contestação| H[Revisão humana]
  R -->|aprovação elegível| C[Emitir credencial]
  H --> C
  C --> V[Verificar e compartilhar]
```

Os estados e transições permitidos são definidos em `src/domain/attempt.ts`. A falha de infraestrutura é separada de reprovação e pode voltar à fila. Estados finais não são reabertos por recarga. Ver [arquitetura](architecture.md) e [quadro de tarefas](backlog.md).

## Nota e decisão

A política configurável vem do [ADR 0002](decisions/0002-politica-de-nota-configuravel.md). Os pesos atuais estão no [ADR 0010](decisions/0010-prova-sem-codigo.md), que substitui a nota do ADR 0004: a prova não tem parte de código.

| Componente | Peso máximo |
|---|---:|
| Funcionamento (questões de análise) | 50 |
| Defesa com IA | 15 |

O funcionamento vem das alternativas das questões de análise, normalizadas para 50. A soma máxima é 65 pontos e é normalizada para 0–100. A aprovação exige nota final mínima 75, ao menos 50% em cada componente e atendimento aos requisitos críticos aplicáveis. O cálculo é determinístico no servidor e guarda versão/estado da política usada (`2026-12-politica-sem-codigo-v2`). Os blocos da trilha são material de aprendizagem, não valem pontos; a entrevista simulada com recrutador é formativa e não entra na nota.

A IA pode avaliar rubricas específicas e conduzir a defesa; ela não substitui as regras determinísticas do servidor para a decisão final. A decisão, os motivos e a política ficam persistidos. Uma contestação segue para revisão humana, conforme o fluxo implementado e as pendências de política registradas no backlog.

## Tentativas e dados

- A variante de cada tentativa é reproduzível pelo servidor e imprevisível para a pessoa candidata.
- Questões privadas, gabaritos, rubricas e parâmetros internos não são enviados à interface.
- A prova tem só questões de análise: uma alternativa e uma justificativa curta por questão. Não há editor, execução de código nem envio de arquivos.
- As respostas são salvas na tentativa; o envio final encerra a etapa de resposta.
- Dados antigos com questões de código ou rubrica de qualidade são ignorados na leitura.
- O banco privado de questões precisa estar carregado no MongoDB do ambiente para a trilha correspondente funcionar; não há fallback para banco público.

## Integridade, consentimento e privacidade

O modo de prova registra eventos como troca de aba, saída de tela cheia, perda de foco, sessão duplicada, tentativa de colar, câmera indisponível, rosto não detectado, mais de um rosto, microfone indisponível, fala contínua e segundo monitor quando o navegador oferece o sinal. Trocar de aba ou sair da tela cheia durante a prova pode desclassificar a tentativa; recarregar cancela o falso positivo de navegação e permite continuar somente enquanto a tentativa segue aberta.

A detecção de rosto é feita no navegador. Uma foto pequena é enviada quando ocorre alerta de rosto, não há gravação contínua de vídeo. O microfone do modo de integridade mede nível de áudio localmente e gera eventos, sem guardar o áudio bruto. A defesa por voz é um fluxo separado: o áudio enviado para transcrição fica temporariamente em memória e a transcrição tem retenção configurada de sete dias.

O aceite do termo é versionado; eventos e fotos de integridade têm TTL de 90 dias no MongoDB. A política geral de privacidade, finalidade, acesso, alternativas e retenção deve ser aprovada antes de uso real ampliado. O desenho de integridade está em [docs/integrity.md](integrity.md); o fluxo da defesa está em [docs/defesa-audio.md](defesa-audio.md).

Limites: navegador comum não impede outros programas, captura externa ou segundo dispositivo. Sinais do navegador podem falhar ou gerar falso positivo; nenhum evento isolado deve ser descrito como prova automática de fraude além das regras explicitamente implementadas e revisadas.

## Cliente de prova

O **DataProof Exam** é o caminho recomendado para prova supervisionada. O SEB oficial é uma contingência de compatibilidade. O candidato atual gera um `.seb` que abre a raiz, e o login/cadastro não retorna à tentativa. A validação C7 também não está conectada ao servidor: a presença do cabeçalho é apenas registrada como origem. Um `User-Agent` identificando “SEB” é somente informativo. Veja as decisões em [ADR 0006](decisions/0006-app-proprio-fork-seb.md) e [ADR 0009](decisions/0009-fluxo-de-abertura-e-retomada.md).

## Credenciais

Após aprovação elegível, o titular pode solicitar a emissão de uma credencial Open Badges 3.0 assinada. A chave privada fica em ambiente seguro e amarrada à origem HTTPS; a emissão é idempotente por tentativa. O status de revogação é exposto por uma lista portátil assinada e pela verificação pública. O e-mail de certificado é opcional e usa Resend; falha de entrega não desfaz a credencial.

Implementação e limites em [docs/credentials.md](credentials.md), [docs/email.md](email.md) e [quadro de prioridades](tasks/BOARD.md). Validações locais não equivalem a certificação independente do serviço ou a validação em produção.

## Fora do escopo ou pendente

- Pagamentos, ranking e marketplace de cursos.
- Entrevista simulada com recrutador: produto formativo futuro, separada da defesa pontuada.
- Validação de ponta a ponta em produção depende das variáveis e integrações dos respectivos ambientes.
- Decisões ainda abertas e validações físicas/externas devem permanecer como pendências, não como funcionalidades concluídas. A lista operacional está em [docs/tasks/PENDENCIAS-DO-PROJETO.md](tasks/PENDENCIAS-DO-PROJETO.md).
