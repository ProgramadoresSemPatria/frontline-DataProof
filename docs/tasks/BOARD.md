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
