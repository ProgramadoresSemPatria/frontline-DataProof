# Execução de código no navegador

## Contrato do Data Engineer

- Python define `solve(dados)`, recebe cada exemplo visível como lista de dicionários e retorna uma lista de dicionários. Pyodide e pandas rodam em um Web Worker.
- SQL é executado por sql.js contra uma tabela SQLite local chamada `clean_orders`.
- Full Stack usa o compilador TypeScript local para transpilar `handle(request)` e executa os exemplos simulados em worker.
- AI Engineer usa Pyodide e `solve(pergunta, documentos, llm)`. O terceiro argumento é uma resposta fixa do exemplo visível, sem cliente externo nem rede.
- O editor usa Monaco. O código e os exemplos são executados no navegador; o servidor recebe o código como resposta para salvamento automático e envio da prova, mas não o executa. Os eventos de execução não incluem o código-fonte nem as saídas.
- Cada execução compara a resposta com os exemplos visíveis. Esse retorno é apenas informativo e não determina a nota.

## Isolamento e limites

Os workers são servidos pelo próprio aplicativo. O worker Python bloqueia as APIs de rede antes de executar o código do candidato, e a política de conteúdo impede conexões para outras origens. O processo de build valida por SHA-256 os wheels locais de pandas e dependências. SQL roda no banco SQLite em memória e não recebe APIs de rede.

O limite de execução do candidato é de 10 segundos. O botão **Parar execução** e o limite encerram o worker no navegador principal; se um worker for encerrado, o ambiente é carregado novamente na próxima execução. O carregamento inicial dos runtimes pode levar mais tempo e aparece no estado do editor.

O runtime do navegador é uma sandbox de conveniência para a prova da hackathon. Ele não substitui um executor de servidor isolado com cotas rígidas de CPU e memória, item separado do backlog (P10).

## Dependências e build

`npm run dev` e `npm run build` copiam os arquivos locais de Monaco, Pyodide e sql.js para `public/browser-runtime/`. O script baixa apenas os wheels necessários para pandas do CDN versionado do Pyodide e confere os hashes do lockfile. A pasta gerada é ignorada pelo Git e entra no artefato de deploy; o navegador do candidato solicita os runtimes ao mesmo domínio do aplicativo.

O build precisa acessar o CDN do Pyodide para preparar os wheels quando a pasta gerada ainda não existe. O deploy publicado contém esses arquivos e não depende do computador do desenvolvedor.

## Eventos de execução

Cada conclusão, erro, interrupção ou tempo limite registra um evento na tentativa com idioma, estado e contagem de testes passados/total. O código-fonte e a saída não são enviados. O evento tem peso zero e não altera o índice de integridade; é um sinal informativo enviado pelo navegador, não uma prova confiável nem parte da nota.
