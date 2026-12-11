# Quadro — Frente C (antifraude no navegador)

Branch: `frente-c/antifraude-navegador`. Plano: `C-antifraude-navegador.md`. Status: pendente / em andamento / feita / feita, não verificada.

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
| D18 | Emitir credencial assinada apenas após aprovação, sem duplicar | P0 | testes de emissão, chave e concorrência | em andamento (integração B validada em ambiente de teste) |
| D19 | Revogar com motivo e preservar histórico de chaves | P0 | testes de revogação e rotação | em andamento |
| D20 | Verificar publicamente assinatura e estado atual | P0 | original, adulterado, revogado e chave antiga | feita |
| D21 | Exibir certificado e QR com link público | P1 | E2E desktop/mobile e prints conferidos | feita |
| D22 | Oferecer PDF imprimível, PNG do QR e atalho LinkedIn | P1 | E2E desktop/mobile e prints conferidos | em andamento |

## Integração da prova com a entrevista

| # | Task | Prioridade | Prova exigida | Status |
|---|---|---|---|---|
| INT1 | Aplicar o visual da landing ao fluxo de entrada, trilhas, tentativa e prova | P0 | Playwright desktop e mobile com prints conferidos | feita na branch de integração |
| INT2 | Abrir a entrevista Data Engineer após o envio final e usar o contrato A10 | P0 | Playwright desktop e mobile do envio final até o chat e a decisão com áudio sintético | feita na branch de integração |
| INT3 | Validar entrevista com voz humana em microfone físico e HTTPS | P1 | Sessão assistida com provedor real e avaliação registrada | pendente |
| INT4 | Recuperar a transcrição após perder a resposta da rede e isolar a suíte com provedor real | P1 | Playwright desktop/mobile e validação da configuração de teste | feita no PR de integração |
| INT5 | Registrar aprovação, reprovação ou anulação por regra no servidor assim que prova e defesa tiverem nota (P16) | P0 | Unitários dos cortes e Playwright do fim da entrevista até o resultado, com A7 pendente e decisão idempotente | feita no PR de integração |
| INT6 | Definir a jornada quando a prova final chega sem código, justificativa ou CSV anterior (P15) | P1 | Playwright com envio só de alternativas e comportamento aprovado | pendente de decisão de produto |
| INT7 | Evitar chamadas simultâneas ao provedor para as etapas de IA da entrevista | P1 | Provedor simulado conta uma chamada por etapa, inclusive com requisições paralelas e teste de retomada | pendente |
| INT8 | Habilitar certificado assinado e verificável após aprovação da Frente B (P18) | P0 | Playwright desktop/mobile: nota aprovada emite uma vez e abre a verificação, nota reprovada não emite | feita em ambiente de teste |
| I1 | Desqualificar a tentativa ao trocar de aba durante a prova | P0 | E2E de recarga, seletor, envio e resultado; validar troca de aba em máquina real | integrada da main, validação física pendente |
| A9e | Carregar os bancos de questões privados aprovados e validar os três Paths | P0 | Versões e contagens no Mongo autorizado, com teste em HTTPS | pendente |
