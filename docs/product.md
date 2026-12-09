# Produto

## Escopo

DataProof certifica competência técnica em três trilhas. O aluno escolhe uma trilha por tentativa (pode iniciar outra depois). Cada trilha tem blocos por assunto com vídeos, marcação manual de assistido (estudo, sem nota), além de desafio prático, testes automáticos, revisão técnica e defesa com IA. Certificado só após aprovação.

Itens marcados **(proposta)** dependem do fechamento de P01 e não são decisão final.

## Trilhas

| Trilha | Desafio-base | Status |
|---|---|---|
| Data Engineer | Pipeline de vendas com dados inválidos e duplicados, reexecutável sem duplicar registros | `available` (primeira integração) |
| Full Stack Engineer | Sistema de tarefas com autenticação e isolamento entre usuários | `in-preparation` |
| AI Engineer | Perguntas sobre documentos com respostas fundamentadas, fontes e reconhecimento de ausência de resposta | `in-preparation` |

O MVP só é considerado concluído com as três trilhas.

## Fluxo

Cadastro → escolha da trilha → blocos com vídeos e testes → regras e desafio → entrega de versão fixa → execução dos testes → defesa com IA → resultado ou revisão → emissão → compartilhamento e verificação → entrevista simulada com recrutador (opcional).

## Estados da tentativa

`created` (criada) → `in_progress` (em andamento) → `submitted` (entregue) → `queued` (na fila) → `evaluating` (em avaliação) → `awaiting_defense` / `awaiting_review` → `approved` ou `failed`.

`infra_failure` é separado da reprovação e recuperável (volta para `queued`). Uma tentativa aprovada emite no máximo uma credencial; reprocessar não duplica emissão. Fonte: `src/domain/attempt.ts`.

## Avaliação

| Componente | Peso |
|---|---|
| Funcionamento do desafio prático | 50 |
| Qualidade técnica da entrega | 15 |
| Defesa com IA | 15 |

Pesos e política de nota aprovados pelo produto em 2026-12-08; não há testes por bloco ([decisão 0004](decisions/0004-nota-sem-testes-por-bloco.md)). Nota final = pontos obtidos ÷ 80 × 100.

- Aprovação a partir de 75/100, mínimo de 50% em cada componente e nenhum requisito crítico reprovado. Pesos, corte e mínimos aprovados pelo dono do produto em 2026-12-08.
- Marcar vídeo assistido e a entrevista com recrutador **não somam pontos**.
- Não há aprovação só com explicação: o funcionamento tem mínimo próprio de 50%.
- Nota calculada no servidor, de forma determinística; o resultado registra versão e status da política ([ADR 0002](decisions/0002-politica-de-nota-configuravel.md)).

## Integridade

- Regras publicadas antes do início; versão aceita pelo aluno registrada (P32).
- IA permitida no projeto, com declaração e defesa da entrega **(proposta)**.
- Variantes de questões e dados por tentativa; respostas e casos reservados só no servidor.
- Entrega fixada em commit; histórico de tentativas, versões dos testes e evidências.
- Semelhança entre entregas é só sinal para revisão. Sinal automático não reprova nem revoga sozinho; detector de texto de IA não é prova.
- Revisão humana com evidências e direito de contestação antes de decisão por fraude.
- Sem câmera, biometria ou gravação de tela no MVP. Não prometemos ausência de fraude nem identidade verificada.

## Certificado

- Open Badge 3.0 com assinatura digital, identificador único, aluno, conquista, emissor e data. **A conformidade será validada contra a especificação oficial vigente e ferramenta independente (P17) antes de ser anunciada.**
- MongoDB guarda credencial, hash, status e datas; chave privada fora do banco.
- Verificação pública por URL e QR code, no próprio DataProof (não no LinkedIn).
- Compartilhamento por link, imagem, PDF e dados para o LinkedIn, sem publicação automática.
- Sem expiração no MVP **(proposta)**; revogação disponível com motivo e auditoria.
- Um resultado calculado com uma política em `proposal` não habilita certificado; a emissão ainda não está implementada nesta versão.

## Entrevista com recrutador por IA

Formativa, ao final: perguntas adaptadas à trilha e à entrega, feedback profissional privado. Identificada como IA, sem nota, sem promessa de emprego, não bloqueia o certificado.

## Fora do escopo do MVP

Pagamentos, ranking, marketplace de cursos, monitoramento invasivo, defesa por vídeo, verificação de identidade.
