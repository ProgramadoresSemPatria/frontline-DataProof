# Áudio da defesa

- Cada tentativa aceita uma resposta para cada uma das duas perguntas. O servidor reserva o índice antes de chamar a transcrição; envios concorrentes para o mesmo índice são recusados.
- O endpoint aceita WebM, Ogg ou MP4 de até 5 MiB. O corpo multipart inteiro tem teto de 5 MiB + 64 KiB, inclusive sem `Content-Length`.
- O áudio bruto fica só na memória durante a requisição e é enviado ao provedor configurado por `OPENAI_API_KEY`. Não é guardado no MongoDB. A transcrição fica em `defenseAnswers` por sete dias, removida por índice TTL. O marcador de pergunta respondida permanece na tentativa para impedir outra gravação depois da exclusão.
- A página busca o progresso persistido ao abrir e pula perguntas já respondidas. Uma falha de rede durante o envio permite reenviar os mesmos bytes enquanto a página estiver aberta.
- Se o processo cair depois da reserva e antes da conclusão, a resposta fica bloqueada até revisão operacional; não há liberação automática que permita gravar outra resposta.
- O E2E usa dados sintéticos e testa retomada e bloqueio de repetição. Uma transcrição real com áudio de exemplo ainda exige chave do provedor e foi deixada para a validação de integração.

## Avaliação da defesa

- Depois das duas transcrições, a página chama `POST /tentativas/[id]/defesa/avaliacao`. Em falha, as respostas continuam salvas e a página oferece nova tentativa de avaliação.
- A rubrica versionada `rubrica-defesa-v1` pontua entendimento, decisões e coerência de 0 a 5 cada. O servidor valida que cada justificativa cita um trecho literal da transcrição e calcula a soma de 0 a 15.
- A avaliação persistida inclui critérios, justificativas, trechos, modelo, versão do prompt e hora. A transcrição completa expira em sete dias; os trechos de evidência da avaliação seguem a retenção da tentativa, ainda a definir pelo produto.
- Os evals usam respostas simuladas boas, fracas e genéricas. Uma validação com o modelo real é necessária antes de usar a nota para decisão automática.
