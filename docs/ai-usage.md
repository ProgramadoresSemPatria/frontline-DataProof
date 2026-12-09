# Registro de uso de IA no desenvolvimento

Registre usos relevantes de IA (ex.: PR majoritariamente gerado). Política em [CONTRIBUTING.md](../CONTRIBUTING.md#uso-de-ia-no-desenvolvimento).

| Data | Ferramenta | O que fez | Como foi validado |
|---|---|---|---|
| 2026-12 | Agente de código de IA (OpenBot Code-killer) | Produziu o PR inicial: código da fundação, domínio, telas, testes, documentação, templates e CI | Testes automatizados, typecheck, lint e prints E2E; revisão humana pendente no PR |
| 2026-12 | OpenBot | Refatorou o gerador de dataset para usar campos nomeados, separou server actions por finalidade e expandiu o JSX da tela admin sem alterar regras | `npm run check` passou (20 testes), build passou e CSV/estatísticas coincidiram em 3 seeds; E2E bloqueado porque o serviço Docker não está ativo |
| 2026-12 | OpenBot | Aplicou A1: registrou como aprovada a política de nota 50/15/15, corte 75 e mínimo de 50% por componente; atualizou avisos e documentação | `npm run check`, build e jornadas E2E desktop/mobile; revisão do diff e evidências anexadas ao PR |
| 2026-12 | OpenBot | Aplicou A2: criou contratos estritos para questões de análise/prática e respostas, geração determinística por semente, embaralhamento de alternativas e projeção pública sem gabarito/rubrica/valores internos | `npm run check` (61 testes), `npm run build` e E2E desktop/mobile; revisão do diff e vídeos anexados ao PR |
| 2026-12 | OpenBot | Aplicou A3: implementou correção determinística das questões de múltipla escolha no domínio, usando gabarito privado e penalidade configurada | `npm run check` (67 testes), build isolado e E2E (9/9: desktop, mobile e dois rostos); revisão do diff e gravações de 13,40 s e 13,36 s |
