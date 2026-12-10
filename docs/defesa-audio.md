# Áudio da defesa

- Cada tentativa aceita uma resposta para cada uma das duas perguntas. O servidor reserva o índice antes de chamar a transcrição; envios concorrentes para o mesmo índice são recusados.
- O endpoint aceita WebM, Ogg ou MP4 de até 5 MiB e mede no servidor até 75 segundos de áudio, com 1 segundo de tolerância para arredondamento do contêiner. O corpo multipart inteiro tem teto de 5 MiB + 64 KiB, inclusive sem `Content-Length`. O ambiente de execução precisa ter `ffprobe` instalado; se faltar, a transcrição fica indisponível.
- O áudio bruto fica só na memória durante a requisição e é enviado ao provedor configurado por `OPENAI_API_KEY`. Não é guardado no MongoDB. A transcrição fica em `defenseAnswers` por sete dias, removida por índice TTL. O marcador de pergunta respondida permanece na tentativa para impedir outra gravação depois da exclusão.
- A página busca o progresso persistido ao abrir e pula perguntas já respondidas. Uma falha de rede durante o envio permite reenviar os mesmos bytes enquanto a página estiver aberta.
- Se a transcrição foi salva mas o marcador da tentativa falhou, a próxima consulta ou reenvio reconcilia o marcador sem transcrever outra vez.
- Se o processo cair depois da reserva e antes da conclusão, outra chamada pode assumir a transcrição após 120 segundos. A troca condicional garante que apenas uma chamada mantenha a posse; a antiga não consegue gravar o resultado depois disso.
- O E2E usa dados sintéticos e testa retomada, bloqueio de repetição e isolamento entre contas. A transcrição real com áudio de exemplo exige a chave do provedor; os testes opcionais que a usam ficam pulados no CI sem essa chave.

## Avaliação da defesa

- Depois das duas transcrições, a página chama `POST /tentativas/[id]/defesa/avaliacao`. Em falha, as respostas continuam salvas e a página oferece nova tentativa de avaliação.
- Se a avaliação continuar indisponível até as duas transcrições expirarem, o aluno pode pedir revisão humana. O admin recebe o pedido na fila e pode autorizar uma nova defesa; sem áudio ou texto, não há base para inventar nota. A autorização e o motivo ficam registrados. A transcrição vencida não é mostrada, mesmo que o índice TTL ainda não a tenha removido fisicamente.
- A rubrica versionada `rubrica-defesa-v1` pontua entendimento, decisões e coerência de 0 a 5 cada. O servidor valida que cada justificativa cita um trecho literal da transcrição e calcula a soma de 0 a 15.
- A avaliação persistida inclui critérios, justificativas, trechos, modelo, versão do prompt e hora. A transcrição completa expira em sete dias; os trechos de evidência da avaliação seguem a retenção da tentativa, ainda a definir pelo produto.
- Os evals usam respostas simuladas boas, fracas e genéricas. O E2E opcional `e2e/ai-live.spec.ts` cobre geração de perguntas, rubrica com citações literais e transcrição de fala sintética com o modelo real, mas fica pulado sem chave no CI. A decisão automática continua bloqueada até a frente A produzir a nota de qualidade técnica; a política de aprovação já está aprovada no código.

## Decisão da tentativa

- `POST /tentativas/[id]/decisao` monta a entrada somente com dados do servidor: nota dos três componentes, critérios críticos, eventos/índice de integridade e rubrica da defesa. `GET` consulta uma decisão já registrada.
- A saída da IA passa por esquema e travas: sinal fraco isolado não anula nem reprova quem passou; anulação exige sinal forte registrado e evidência correspondente. Hoje, dos eventos do navegador, apenas `dois_rostos` é sinal forte. Os demais riscos não são promovidos a fraude automaticamente.
- A decisão e sua fotografia da nota, sinais, índice, modelo e versão do prompt são salvos uma única vez em `decisions` para auditoria.
- A política de nota está aprovada, mas a revisão técnica da qualidade (15 pontos) ainda não tem produtor. Por isso o endpoint responde pendente e não chama a IA nem registra decisão até existir `qualityAssessment` válido. A integração futura precisa gravar esse resultado no envio.
