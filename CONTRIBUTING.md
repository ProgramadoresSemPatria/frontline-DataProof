# Como contribuir

## Fluxo

1. Escolha uma tarefa em [docs/backlog.md](docs/backlog.md) ou nas issues do GitHub. Prefira itens `pendente` cujas dependências já estejam prontas. Comente na issue antes de começar para evitar trabalho duplicado.
2. Crie um branch a partir de `main`. **Nunca faça push direto em `main`.**
   - `feat/Pxx-descricao-curta`, `fix/descricao`, `docs/descricao`, `chore/descricao`
3. Um item do backlog (Pxx) por PR, sempre que possível.
4. Commits em [Conventional Commits](https://www.conventionalcommits.org/), em pt-BR: `feat(P26): permite desfazer marcação de vídeo`.
5. Abra o PR usando o template. Ele deve:
   - referenciar o Pxx e os critérios de aceite atendidos;
   - trazer evidência de testes (saída dos comandos);
   - incluir prints para qualquer mudança de interface (os de `e2e/screenshots/` servem);
   - declarar uso de IA (seção do template).
6. Merge só após revisão aprovada por outra pessoa e CI verde.

> Recomendação ao admin do repositório: ativar branch protection em `main` (PR obrigatório, 1 aprovação, CI `check` e `e2e` obrigatórios). Isso **não** foi configurado por este PR.

## Definição de pronto

- Critérios de aceite do Pxx atendidos (ou PR explica o que ficou parcial).
- `npm run check` e `npm run test:e2e` passando localmente e no CI.
- Regras novas em `src/domain/` com testes unitários.
- Prints de desktop e mobile para telas novas ou alteradas.
- Docs atualizados quando mudar comportamento, decisão ou status (`docs/backlog.md`, ADR em `docs/decisions/` se for decisão).
- Sem segredos nem dados reservados no diff.

## Regras de código

- `src/domain/` é puro (sem IO, sem Mongo, sem `fetch`) e testado com vitest.
- `src/server/` valida toda entrada com zod.
- Nunca confie no cliente para nota, correção ou permissão: tudo é calculado no servidor.
- Aluno só acessa as próprias tentativas; ações de admin checam o papel no servidor.
- Sem segredos no repositório: use `.env.local` (veja `.env.example`).
- **Repositório público:** nunca commite dados de teste reservados, gabaritos, respostas esperadas ou solução de referência que permita burlar a avaliação. `challenges/` contém só enunciados e amostras públicas.

## Uso de IA no desenvolvimento

- Permitido.
- Deve ser declarado no PR (seção "Uso de IA" do template).
- Todo código gerado precisa ser validado por humano: testes, leitura e revisão.
- Usos relevantes (ex.: PR majoritariamente gerado por IA) são registrados em [docs/ai-usage.md](docs/ai-usage.md).
