# Instruções para agentes de IA

- Siga [CONTRIBUTING.md](CONTRIBUTING.md): branch próprio (nunca `main`), um Pxx por PR, Conventional Commits em pt-BR.
- Escreva código, docs e mensagens em pt-BR.
- `src/domain/` é puro (sem IO) e todo comportamento novo ali tem teste vitest. IO fica em `src/server/`, com validação zod.
- Nota, correção e permissões só no servidor. Respostas corretas nunca vão ao navegador.
- Antes de concluir: `npm run check` e `npm run test:e2e` (MongoDB via `npm run db:up`). Mudou tela? Anexe prints desktop e mobile.
- Nunca commite segredos, `.env*` com valores, gabaritos, dados reservados ou solução de referência.
- Não invente fatos, links (ex.: vídeos do YouTube), pessoas ou conformidade com padrões (ex.: Open Badge 3.0) não verificados.
- Declare o uso de IA no PR e registre usos relevantes em [docs/ai-usage.md](docs/ai-usage.md).
- Atualize o status em [docs/backlog.md](docs/backlog.md) quando mudar uma tarefa.
