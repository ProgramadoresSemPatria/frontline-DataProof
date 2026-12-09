# 0008 — Banco privado Data Engineer no MongoDB

**Status:** aceita; substitui a decisão [0007](0007-banco-privado-data-engineer.md)

## Contexto

A decisão 0007 mantinha o banco reservado em um arquivo que cada ambiente precisava provisionar. A aplicação já usa MongoDB e precisa carregar o mesmo banco privado de questões sem depender de um arquivo local durante a execução.

## Decisão

- A fonte em `.private/data-engineer-question-bank.json` continua fora do Git e serve apenas para importar ou atualizar os dados privados.
- O banco em execução fica na coleção privada `questionBanks` do MongoDB configurado por `MONGODB_URI` e `MONGODB_DB`, no documento `_id: "data-engineer"`.
- `npm run db:seed:question-bank` valida a fonte antes de gravá-la. A carga é idempotente; conteúdo diferente existente não é substituído sem a opção explícita `--replace`.
- O servidor lê e valida o documento MongoDB ao iniciar uma tentativa Data Engineer. Se a coleção não estiver preparada, a operação falha com instrução de carga, sem fallback público.
- A variante privada continua persistida em `attempts`; a tela recebe somente `toPublicExam`.
- O ambiente de deploy precisa receber o banco uma vez por carga privada e usar o mesmo MongoDB na aplicação. O arquivo-fonte não precisa fazer parte do artefato nem existir na máquina que só executa o app.
- A suíte E2E carrega a fonte privada na base fixa e isolada `dataproof_e2e`; nunca usa `MONGODB_DB` para apagar um banco de desenvolvimento ou produção.
- Quando o arquivo privado não existe no CI, a suíte E2E usa uma fixture sintética de teste; esse conteúdo não é usado pelo runtime da aplicação.

## Consequências

- O runtime deixa de depender da presença de `.private` na máquina ou no contêiner.
- Uma equipe que aponta para o mesmo MongoDB usa o mesmo banco de questões; ambientes locais isolados precisam importar uma cópia privada ou apontar para uma instância compartilhada autorizada.
- A proteção dos dados no MongoDB depende das credenciais, permissões e controles de acesso do ambiente. O app mantém gabaritos e rubricas no servidor e não os inclui na resposta pública.
- Atualizar o banco requer uma carga explícita, versionada e revisada; não há substituição silenciosa.
