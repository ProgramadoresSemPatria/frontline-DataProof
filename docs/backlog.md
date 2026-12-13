# Backlog

Catálogo e dependências do planejamento inicial do MVP (P01–P48). Para o estado operacional mais recente, use primeiro [docs/tasks/BOARD.md](tasks/BOARD.md) e [docs/tasks/PENDENCIAS-DO-PROJETO.md](tasks/PENDENCIAS-DO-PROJETO.md); este backlog ainda contém status históricos que não foram sincronizados em todas as frentes.

Status: `pendente`, `em andamento`, `parcial (PR inicial)`, `concluída` (só com a prova exigida anexada no PR).

Etapas: 1 Avaliação · 2 Fundação · 3 Trabalho real · 4 Credencial · 5 Entrega · C Conteúdo/preparação profissional · I Integridade. A coluna "Depende de" segue a ordem de execução abaixo e as dependências do planejamento.

| # | Task (1 linha) | Etapa | Depende de | Status | Prova exigida |
|---|---|---|---|---|---|
| P01 | Fechar regras do MVP (pesos, mínimos, críticos, retentativas, IA, validade, revisão, dados públicos) | 1 | — | pendente | Documento aprovado e registrado |
| P02 | Especificar desafio Full Stack | 1 | P01 | pendente | Requisitos, projeto-base, solução de referência e testes |
| P03 | Especificar desafio AI Engineer | 1 | P01 | pendente | Conjunto reservado, perguntas sem resposta, critérios de qualidade/custo/latência |
| P04 | Especificar desafio Data Engineer | 1 | P01 | parcial (PR inicial) | Especificação pública, resultado esperado, teste de reexecução |
| P05 | Definir rubricas e defesa | 1 | P02–P04 | pendente | Critérios observáveis, gatilhos de revisão humana |
| P06 | Desenhar telas (todas, com erro e espera) | 2 | P01–P05 | parcial (cadastro, entrada, trilhas, tentativa, prova e entrevista atualizados) | Prints desktop e mobile de cada tela/estado |
| P07 | Aplicação e autenticação (aluno/admin) | 2 | — | parcial (PR inicial) | Testes de acesso entre usuários; setup documentado sem segredos |
| P08 | Modelar MongoDB e estados | 2 | P01 | parcial (PR inicial) | Coleções, transições e índices definidos e testados |
| P09 | Entrega reproduzível (commit fixo) | 2 | P08 | pendente | Teste: versão entregue não muda durante avaliação |
| P10 | Executor isolado | 3 | P09 | pendente | Testes de abuso/fuga; limites CPU/memória/tempo/rede |
| P11 | Fila e execuções | 3 | P10 | pendente | Estados observáveis; falha da entrega ≠ falha da plataforma |
| P12 | Testes Full Stack | 3 | P02, P10, P11 | pendente | Referência passa; falhas conhecidas reprovam nos critérios certos |
| P13 | Testes AI Engineer | 3 | P03, P10, P11 | pendente | Métricas, versão do avaliador; ambíguos vão para revisão |
| P14 | Testes Data Engineer | 3 | P04, P10, P11 | parcial (PR inicial) | Saídas, tipos, qualidade, consultas e reexecução contra dados reservados |
| P15 | Revisão e defesa com IA | 3 | P05, P11 | parcial (A7 nos três perfis; defesa Data Engineer com tratamento de material insuficiente e reserva por etapa; voz humana e HTTPS pendentes) | Saída estruturada por critério; indisponibilidade retomável |
| P16 | Resultado e revisão humana | 3 | P15, P28 | parcial (decisão determinística e revisão humana no fluxo Data Engineer) | Cálculo determinístico testado; revisão com motivo e histórico |
| P17 | Validar desenho Open Badge 3.0 | 4 | P16 | concluída | Exemplo validado por ferramenta independente |
| P18 | Emissão assinada | 4 | P17 | parcial (emissão automática e idempotente implementada; ambiente HTTPS pendente) | Emissão automática quando a decisão aprova ou a revisão humana aprova a contestação; botão manual fica como reserva; chave externa ao MongoDB; configurar e validar no ambiente público |
| P19 | Ciclo de vida (revogação, rotação) | 4 | P18 | parcial (revogação e lista portátil implementadas; validação em produção pendente) | Revogação local e chave histórica; lista de status publicada e verificada no ambiente público |
| P20 | Verificação pública | 4 | P18, P19 | concluída (ambiente de teste) | Assinatura, validade e estado atual testados; origem HTTPS real pendente |
| P21 | Compartilhamento | 4 | P20 | parcial (interface e formatos implementados; artefatos aguardam validação no endereço público definitivo) | Verificador com visual da landing em desktop, celular e PDF A4; inclui URL, QR, JSON, PNG e LinkedIn |
| P22 | Testar certificação | 4 | P18–P21 | em andamento | Jornada B até a verificação testada com dados sintéticos, incluindo certificado alterado e revogado; HTTPS real pendente |
| P23 | Testar jornadas das três trilhas | 5 | P12–P16, P22 | parcial (A9: escolha, questões e envio nos três Paths em E2E local) | Aprovação e reprovação por trilha; falha de infra; emissão duplicada |
| P24 | Demonstração e operação | 5 | P23, P36 | pendente | Roteiro, contas demo, custos, retenção, registro de uso de IA |
| P25 | Blocos das trilhas | C | P01 | parcial (blocos em código, conteúdo a revisar) | Objetivos e pré-requisitos conferidos |
| P26 | ~~Progresso dos vídeos~~ | C | — | removida (decisão do produto em 2026-12-11) | — |
| P27 | ~~Testes por bloco~~ | C | — | removida (decisão 0004) | — |
| P28 | Fórmula da nota final (50/15/15, normalizada) | C | P01 (política de nota aprovada; demais decisões de P01 seguem abertas) | concluída | Fórmula documentada com exemplos reproduzíveis; corte e mínimos aprovados |
| P29 | Entrevista simulada com recrutador por IA | C | P16 | pendente | Identificada como IA; não altera nota nem elegibilidade |
| P30 | Feedback profissional | C | P29 | pendente | Feedback com exemplos; privado; repetível |
| P31 | Testar entrevista simulada | C | P29, P30 | pendente | Três trilhas; entrevista sem pontos |
| P32 | Política de integridade por etapa | I | P01 | pendente | Regras publicadas; versão aceita registrada |
| P33 | Variantes e correção protegida | I | P09–P14 | parcial (PR inicial) | Variantes comparáveis; nenhuma nota só no cliente |
| P34 | Alterações de defesa por trilha | I | P05, P15 | pendente | Banco revisado com testes e critérios |
| P35 | Revisão de integridade e contestação | I | P16, P19 | parcial (F6: contestação e revisão humana de desclassificação por integridade implementadas) | Motivo e evidência registrados; resultado contestável com revisão humana |
| P36 | Validar controles contra fraude e falsos positivos | I | P32–P35 | pendente | Simulações registradas; legítimos não punidos |

Parciais deste PR inicial: P04 (especificação pública do desafio), P06 (telas básicas), P07, P08, P14 (avaliador de saídas, sem execução isolada), P26, P33 (variantes DE e correção no servidor). P28 foi concluída após aprovação dos pesos, corte e mínimos; P01 segue pendente nos demais itens.

## Hackathon (1 semana) — P0 da demo

Plano detalhado em `docs/hackathon.md`. Prioridade sobre as demais tarefas durante a semana.

| # | Task | Frente | Prova |
|---|---|---|---|
| H1 | Fechar P01: corte 75, mínimos 50%, liberar emissão | — | política `approved` com testes |
| H2 | Envio de código + saída nos 3 perfis; IA revisa o código (qualidade, 15) | A | E2E com envio; nota de qualidade com justificativa |
| H3 | Full Stack e AI Engineer com enunciado por variante e rubrica | A | E2E dos 3 perfis |
| H4 | Defesa em áudio: 2 perguntas sobre a entrega, timer, transcrição, rubrica | B | evals com respostas boas, fracas e coladas |
| H5 | Decisão do servidor com motivo e evidência; contestação | B | evals de falso positivo; E2E de anulação |
| H6 | Modo prova + MediaPipe + índice de integridade + painel ao vivo | C | E2E com prints; alertas aparecem ao vivo |
| H7 | Validação do SEB/fork no servidor | C/E | navegador comum recusado no modo rígido |
| H8 | Certificado Open Badge 3.0 + Ed25519 + `/verify` + QR + revogação | D | verificação válida, adulterada e revogada |
| H9 | Fork DataProof Exam (1 sistema) | E | prova abre no app com a marca; plano B SEB original |

## Integridade da avaliação (decisão 0005)

| # | Task | Prioridade | Prova |
|---|---|---|---|
| P37 | Consentimento LGPD + check-in (teste de câmera, selfie, documento) | alta | E2E com prints; sem consentimento não libera o desafio |
| P38 | Sessão de prova: tela cheia, uma sessão ativa, relógio no servidor; I1 desclassifica ao sair da tela cheia ou trocar de aba; só permite retomar tentativa aberta após recarga | alta | E2E: segunda aba/sessão bloqueada; saída de tela cheia e troca de aba encerram atomicamente; recarga de sessão aberta e seletor de arquivo não desclassificam |
| P39 | Registro de eventos de integridade + pontuação de risco por tentativa | alta | testes unitários da pontuação; eventos visíveis no admin |
| P40 | Fotos aleatórias da webcam + detecção de rosto no navegador | média | E2E com câmera falsa; alerta de rosto ausente/dois rostos |
| P41 | Defesa com IA ao vivo sobre o código e a variante do aluno | alta | evals com respostas certas e coladas |
| P42 | Similaridade entre envios da mesma trilha | média | concluída (sinal `envio_similar` no domínio/servidor com testes; não reprova sozinho) |
| P43 | Servidor registra o resultado com motivo e evidência; aluno pode contestar para revisão humana | alta | evals de falso positivo; E2E: anulação, aviso e contestação |

I1 (troca de aba) foi implementada e validada em máquina real pelo usuário, conforme [quadro operacional](tasks/BOARD.md). O comportamento atual encerra a tentativa em troca real de aba/saída de tela cheia; recarga e seletor de arquivos têm tratamento próprio. A cobertura restante de P38 e controles antifraude deve ser acompanhada pelas evidências no quadro operacional.

## DataProof Exam — app próprio (decisão 0006)

| # | Task | Prioridade | Prova |
|---|---|---|---|
| P44 | Confirmar licença do SEB e fazer o fork com marca DataProof (Windows e macOS) | alta | app abre a prova local com a marca; créditos MPL no repositório |
| P45 | Configuração embutida + link `dataproof://` + atestado do binário validado no servidor | alta | teste: navegador comum e binário alterado são recusados |
| P46 | Lista remota de programas proibidos, câmera virtual, segundo monitor e acesso remoto | alta | testes em máquina real: cada caso bloqueia ou gera evento |
| P47 | Telemetria/batimento e impressão digital do equipamento | média | eventos no registro da tentativa; mesma máquina em 2 contas gera alerta |
| P48 | Assinatura, instalador, atualização automática e guia do aluno | alta | instalação limpa sem aviso de app não confiável no Windows e no macOS |

Progresso P44 / H9 (E2 — Dia 2): `em andamento` — fork Windows importado em `dataproof-exam/` com rebranding DataProof Exam (ícones `.ico`, `SplashScreen.png`, `Logo.png`, `AssemblyInfo.cs`, janelas WPF Desktop/Mobile, 14 idiomas I18n, `SEBUIStrings*.resx`, instalador WiX e créditos MPL 2.0 / ETH Zürich preservados); pendentes build x64, testes unitários `.NET` e prints do app em execução.
Progresso P45 / H9 (E3 — Dia 3): `em andamento` — configuração embutida (kiosk `CreateNewDesktop`, tela cheia, bloqueio de atalhos/DevTools/print, câmera/mic liberados) e protocolo `dataproof://` com trava contra open-redirect aplicados em `dataproof-exam/`, além de scripts de registro no Windows e testes unitários `.NET`; pendente compilação/execução em Windows.
Progresso P45 / H7 (E4 — Dia 4): `em andamento` — chave do exame (`X-SafeExamBrowser-ConfigKeyHash`, sem `BrowserExamKey` divergente) configurada em `dataproof-exam/` com precedência `DATAPROOF_CONFIG_KEY` → MSBuild `DataProofConfigKey` → chave dev local, paridade validada com o Plano B (`config/dataproof-plano-b-local.seb`), contrato formal em `dataproof-exam/docs/contrato-chave-exame-c7.md` e verificação E2E local aprovada (`verify-exam-key-e2e.mjs`).
Progresso P46 / H9 (E5 — Dia 5): `em andamento` — blacklist de 73 processos proibidos em 3 categorias (27 acesso remoto, 18 câmeras virtuais/gravação, 28 apps de IA) em `DataProofBlacklist.cs`, bloqueio imediato sem bypass em `ApplicationsOperation.cs`, 14 idiomas i18n, paridade 1:1 com o `.seb` do Plano B (`verify-prohibited-apps-e5.mjs` aprovado) e gate documentado em `dataproof-exam/docs/gate-plano-b-dia5.md`.
Progresso H9 (E6 — Dias 6–7): `em andamento` — script de deploy limpo (`Deploy-DataProofDemo.ps1`), auditoria automatizada MPL 2.0 (`verify-e6-compliance.mjs` aprovada), workflow manual GitHub Actions `.github/workflows/build-dataproof-exam.yml` (`Release | x64`) e runbook (`dataproof-exam/docs/validacao-demo-e6.md`) integrados na `main`; pendentes execução do build na aba Actions, validação em máquina real da demo e gravação do vídeo de backup.
Progresso P45 / H9 (Integração Site ↔ DataProof Exam): `em andamento` — tela `/tentativas/[id]/instrucoes` liberada para os 3 perfis (`Data Engineer`, `Full Stack Engineer` e `AI Engineer`) com botão principal `dataproof://prova/${id}/desafio`, guia de instalação, fallback do Plano B (`/dataproof.seb` alinhado aos 73 processos proibidos da E5) e rota pública `/sair-prova` (`QuitUrl = {origem}/sair-prova`) integrados fora do escopo de C7 (`src/proxy.ts`).

## Decisões abertas (bloqueiam P01)

1. Confirmar uso permitido de IA no desafio, com declaração e defesa.
2. Confirmar defesa por texto e entrega por repositório na primeira versão.
3. Critérios críticos por trilha e regra de retentativas do desafio seguem pendentes. Pesos 50/15/15, corte 75 e mínimos de 50% por componente foram aprovados em 2026-12-08 (decisão 0004).
4. Definir quem pode revisar avaliações e quem será o emissor real do certificado.
5. Aprovar a decisão 0005 (integridade, câmera e retenção de imagens) com revisão de privacidade.
6. Definir orçamento e prazo antes de escolher serviços pagos ou estimar entrega.

## Ordem de execução

P01–P05 e P25 → P06–P09 → P26 e P28 → P10–P11 → jornada completa Data Engineer (P14–P16) → P17–P22 → Full Stack e AI Engineer (P12–P13) → P29–P31 → P23–P24.

P32 fecha com P01; P33 integra P09–P14; P34 integra P05 e P15; P35 integra P16 e P19; P36 entra nos testes finais antes de P24.
