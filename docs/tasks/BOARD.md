# Quadro de tasks

## Frente B — defesa e decisão

Branch: `frente-b/defesa-decisao`.

| # | Task | Prioridade | Prova exigida | Status |
|---|---|---|---|---|
| B1 | Gerar duas perguntas específicas da entrega | P0 | testes de validação e evals com trechos reais | feita |
| B2 | Gravar duas respostas com timer e envio automático | P0 | E2E com microfone falso; prints desktop e mobile | feita |
| B3 | Transcrever áudio no servidor com limites e retenção | P0 | testes de API e áudio de exemplo | feita |
| B4 | Avaliar defesa por rubrica justificada | P0 | evals boa, fraca e genérica | feita |
| B5 | Decidir com nota, sinais e evidências | P0 | evals honestos e fraude simulada | feita, não verificada (qualidade técnica A8 pendente) |
| B6 | Mostrar resultado e permitir contestação humana | P0 | E2E anulação, contestação e revisão; prints | feita |
| B7 | Validar IA real e restringir citações a trechos literais | P0 | E2E com modelo real e áudio sintético | feita |
| B8 | Atender defesa sem avaliação após expiração da transcrição | P1 | E2E com expiração e revisão humana concluída | feita |
| B9 | Não enviar áudio parcial ao sair da página | P0 | E2E de saída durante a gravação; prints desktop e mobile | feita |
| B10 | Impedir corrida entre nova entrega e início da defesa | P0 | E2E com reserva ocupada e envio bloqueado após iniciar defesa | feita |
| B11 | Atualizar o consentimento para áudio e transcrição da defesa | P0 | teste do aceite versionado; prints desktop e mobile | feita |
| B12 | Tratar transcrição sem palavras na avaliação | P0 | teste unitário e guarda antes da chamada à IA | feita |
| B13 | Validar duração da resposta no servidor | P1 | teste de API com áudio acima do prazo | feita |
| B14 | Integrar B à main e exigir envio final antes da decisão | P0 | `npm run check` + E2E da jornada integrada | em andamento (PR #16 aberta; merge e E2E da integração pendentes) |
| B15 | Revogar acesso admin quando o papel mudar | P0 | teste de ex-admin com cookie antigo | feita |
| B16 | Impedir aprovação humana de nota reprovada | P0 | testes do servidor e E2E com prints desktop/mobile | feita |
| B17 | Recuperar transcrição interrompida | P1 | testes de lease expirado e disputa simultânea | feita |
| B18 | Conduzir defesa em chat com pergunta de acompanhamento baseada na fala | P0 | unitários, E2E desktop/mobile e prints; rubrica inclui toda a conversa | feita |
| B19 | Testar gravação, transcrição e resposta com voz sintética no microfone falso | P0 | E2E com áudio falado sintético e transcrição conferida | feita (mock; provedor real separado) |
| B20 | Validar conversa inteira com microfone falso e provedor real | P0 | E2E com três áudios, transcrição real, pergunta adaptativa e rubrica real | feita (desktop e mobile, 2/2) |
| B21 | Validar voz humana no microfone e execução em HTTPS/máquina real | P1 | sessão assistida, prints e resultado da transcrição; ambiente HTTPS autorizado | pendente (precisa pessoa falando e acesso ao ambiente HTTPS) |
| B22 | Aplicar design system da landing à entrevista com IA após a prova | P0 | check 123/123; E2E voz 2/2 e estados 4/4 desktop/mobile; prints conferidos | feita (na frente B; integração à main pendente) |
| B23 | Aplicar design system da landing à página Trilhas da frente B | P0 | check 123/123; E2E desktop/mobile 2/2; prints conferidos; servidor 3001 reiniciado | feita |
| B24 | Abrir a entrevista automaticamente após o envio final da prova | P0 | E2E da jornada desktop/mobile 2/2; prints da entrevista conferidos | feita |

## Frente C — integridade

| # | Task | Prioridade | Prova exigida | Status |
|---|---|---|---|---|
| C1 | Eventos de integridade por tentativa: coleção, schema zod, `POST /tentativas/[id]/eventos` (hora e origem carimbadas no servidor) | alta | unitários + E2E do endpoint (inválido 400, alheio 404) | feita |
| C6a | Índice de integridade 0–100 (regra pura, pesos por evento) | alta | unitários | feita |
| C2 | Consentimento LGPD versionado antes de câmera/microfone | alta | E2E: sem aceite não inicia + prints | feita |
| C3 | Modo prova: tela cheia, pausa e esconde ao sair, bloqueio de colar/copiar/clique direito | alta | E2E: sair da tela cheia pausa e gera evento + prints | feita |
| C4 | Sessão única: trava no servidor + `BroadcastChannel` | alta | E2E com duas abas | feita |
| C5 | MediaPipe: `sem_rosto` / `dois_rostos`, foto só em alerta | média | E2E com câmera falsa do Chrome (sem rosto → evento) | feita |
| C6b | Painel ao vivo: candidato e admin | média | prints desktop/mobile | feita |
| C7 | Validação do SEB no servidor | — | feita na branch `frente-e/seb-original` | feita (outra branch) |
| C8 | E2E `dois_rostos` com foto real (pessoas fictícias) como câmera falsa (`.y4m` gerado no global-setup) | média | E2E `desktop-dois-rostos`: `dois_rostos` + foto, sem `sem_rosto` + print 17 | feita |
| C9 | `sem_batimento`: intervalo > 30 s entre batimentos vira evento com a duração | média | unitário da regra pura (`heartbeatGap`) | feita |
| C10 | `segundo_monitor` via `screen.isExtended` (início e evento `change`) | baixa | lint/typecheck; sem E2E (headless não tem 2º monitor) | feita, não verificada |
| C11 | Microfone: `fala_continua` (≥ 10 s acima de RMS 0,04) e `microfone_indisponivel`; só nível, nada gravado | média | unitários (`voiceStep`) + E2E existentes verdes com o bipe do áudio falso | feita |
| C12 | Retenção 90 dias: índices TTL em `integrityEvents.at` e `integrityPhotos.at` (`RETENTION_DAYS`) | média | E2E + consulta dos índices (`expireAfterSeconds: 7776000`) | feita |

## Frente D — certificado verificável

Branch: `frente-d/certificado-verificavel`.

| # | Task | Prioridade | Prova exigida | Status |
|---|---|---|---|---|
| D17 | Definir formato mínimo e limites de conformidade Open Badge 3.0 | P0 | fontes oficiais e exemplo validado externamente | feita |
| D18 | Emitir credencial assinada apenas após aprovação, sem duplicar | P0 | testes de emissão, chave e concorrência | em andamento (integração B em andamento na branch `frente-b/defesa-decisao`; emissão em HTTPS ainda pendente) |
| D19 | Revogar com motivo e preservar histórico de chaves | P0 | testes de revogação e rotação | em andamento |
| D20 | Verificar publicamente assinatura e estado atual | P0 | original, adulterado, revogado e chave antiga | feita |
| D21 | Exibir certificado e QR com link público | P1 | E2E desktop/mobile e prints conferidos | feita |
| D22 | Oferecer PDF imprimível, PNG do QR e atalho LinkedIn | P1 | E2E desktop/mobile e prints conferidos | em andamento |
