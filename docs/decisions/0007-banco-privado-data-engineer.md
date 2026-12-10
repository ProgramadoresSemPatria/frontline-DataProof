# 0007 — Banco privado de questões Data Engineer

**Status:** substituída pela decisão [0008](0008-banco-privado-data-engineer-mongodb.md)

## Contexto

O repositório é público e as regras do projeto proíbem versionar gabaritos, rubricas e dados reservados. A A4 precisa manter as questões e rubricas disponíveis ao servidor, sem incluí-las na prova enviada ao navegador.

## Decisão anterior

- O banco versionado de questões Data Engineer fica em `.private/data-engineer-question-bank.json`, ignorado pelo Git.
- O servidor lê o caminho padrão `.private/data-engineer-question-bank.json`; implantações podem defini-lo com `DATA_ENGINEER_QUESTION_BANK_PATH`.
- O banco é validado por contrato estrito antes de uso e tem versão própria. Ao criar uma tentativa Data Engineer, o servidor gera e persiste uma variante fixa por tentativa.
- A prova pública é construída por `toPublicExam`; gabarito, rubrica e valores internos permanecem fora da projeção.
- A tela do desafio mostra as questões e os exemplos visíveis da variante pública. A tela não recebe o documento privado da tentativa.
- As mensagens de avaliação não incluem chaves esperadas dos dados reservados; avaliações antigas também passam por projeção segura antes da exibição.
- A implantação deve fornecer o arquivo por um canal privado. Uma cópia limpa do repositório não contém esse banco e não deve inventar um fallback.

## Consequências

- O arquivo com conteúdo reservado não aparece no diff nem pode ser enviado por engano em um commit comum.
- O ambiente local e cada ambiente de deploy precisam provisionar o banco para iniciar tentativas Data Engineer.
- A pasta `.private` é excluída do rastreamento de arquivos do build; o deploy deve montar o banco fora do artefato e apontar `DATA_ENGINEER_QUESTION_BANK_PATH` para ele.
- `npm run validate:question-bank` valida o banco local e exercita geração e projeção pública sem revelar o conteúdo no log.
