# Registro de uso de IA no desenvolvimento

Registre usos relevantes de IA (ex.: PR majoritariamente gerado). Política em [CONTRIBUTING.md](../CONTRIBUTING.md#uso-de-ia-no-desenvolvimento).

| Data | Ferramenta | O que fez | Como foi validado |
|---|---|---|---|
| 2026-12 | Agente de código de IA (OpenBot Code-killer) | Produziu o PR inicial: código da fundação, domínio, telas, testes, documentação, templates e CI | Testes automatizados, typecheck, lint e prints E2E; revisão humana pendente no PR |
| 2026-12 | OpenBot | Refatorou o gerador de dataset para usar campos nomeados, separou server actions por finalidade e expandiu o JSX da tela admin sem alterar regras | `npm run check` passou (20 testes), build passou e CSV/estatísticas coincidiram em 3 seeds; E2E bloqueado porque o serviço Docker não está ativo |
| 2026-12 | OpenBot Code-killer | Implementou envio limitado de áudio da defesa, transcrição pelo servidor e retomada de respostas já concluídas | `npm run check` e E2E da defesa; serviço de transcrição real depende de chave configurada |
