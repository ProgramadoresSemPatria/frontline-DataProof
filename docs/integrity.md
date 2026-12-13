# Integridade da avaliação

Este documento separa os controles que existem no site, as regras que afetam a decisão e as metas ainda pendentes. Os controles do navegador são sinais e barreiras limitadas; não provam identidade nem impedem todos os meios de consulta externa.

## Modelo de decisão

- A nota é calculada por regra determinística no servidor, usando política versionada, requisitos críticos e as avaliações aplicáveis.
- A decisão final também é uma regra no servidor. A detecção de mais de um rosto (`dois_rostos`) é hoje um sinal forte que anula a tentativa; troca de aba ou saída da tela cheia desclassifica a tentativa durante sua execução.
- Outros eventos afetam o índice de integridade e ficam disponíveis para contexto/revisão; isoladamente, não reprovam automaticamente.
- O candidato vê o resultado e pode contestar. A revisão humana fica registrada separadamente. A defesa com IA e suas evidências são uma parte da avaliação, não a autoridade da decisão final.

## Controles implementados no site

| Controle | Comportamento atual | Consequência |
|---|---|---|
| Consentimento | Aceite versionado (`lgpd-2026-12-v5`) antes do início | Sem aceite, o servidor não inicia a sessão de prova |
| Check-in (P37) | Selfie e foto do documento pela câmera, após o aceite (coleção `checkInPhotos`, mesma retenção TTL) | Sem as duas fotos, o servidor recusa iniciar a sessão e salvar/enviar respostas; admin vê as fotos no detalhe de integridade |
| Sessão única | Sessão no servidor, batimento a cada 10 s e limite de 30 s para considerar sessão viva; aviso entre abas | Uma nova sessão pode bloquear a anterior e gerar evento |
| Troca de aba / saída da tela cheia | Eventos enviados ao servidor enquanto a prova está ativa; troca real é distinguida de recarga e seletor de arquivos | Desclassifica e encerra a tentativa; não há retomada desse estado |
| Copiar/colar e arrastar | Bloqueio na área do desafio; tentativa de colar gera evento | Sinal no histórico; não é, sozinho, uma reprovação automática |
| Câmera e rosto | Detecção local no navegador; alerta de ausência ou múltiplos rostos; foto pequena enviada somente no alerta | Eventos e fotos são retidos com TTL configurado de 90 dias; `dois_rostos` anula pela regra atual |
| Microfone de integridade | Mede nível RMS localmente; fala acima do limiar por 10 s gera evento | O áudio desse monitor não é gravado nem enviado |
| Segundo monitor | Usa `screen.isExtended` quando o navegador oferece o recurso | Gera evento; suporte depende do navegador e da máquina |
| Integridade agregada | Índice 0–100 calculado a partir de penalidades versionadas por tipo/duração | É sinal resumido, não uma prova independente de fraude |
| Batimento | Ausência do sinal por mais de 30 s gera evento | Registra possível interrupção da sessão |

Eventos, limites e pesos estão em `src/domain/integrity.ts`; persistência, autorização, desclassificação e expiração ficam em `src/server/integrity.ts` e `src/server/db.ts`.

## Áudio da defesa é outro fluxo

O monitor de integridade do microfone mede apenas nível e não grava. A entrevista de defesa, por outro lado, solicita gravações de respostas para transcrição: o áudio bruto vive somente durante a requisição, e a transcrição é armazenada por sete dias. O desenho completo, inclusive retomada após falha, fica em [Defesa por áudio](defesa-audio.md).

## Navegador, SEB e app próprio

Um navegador comum não consegue garantir bloqueio do sistema operacional, de outros programas, captura externa ou segundo dispositivo. O DataProof Exam é o caminho pretendido para prova supervisionada; o Safe Exam Browser oficial funciona como contingência de compatibilidade. O uso do SEB não equivale a um atestado do binário DataProof.

O `User-Agent` pode mudar o conteúdo informativo da tela, mas pode ser falsificado. O código do candidato de Preview não valida o hash criptográfico C7: o endpoint de eventos só registra se o cabeçalho existe. O `.seb` configura o envio da chave e inclui a lista complementar de 73 processos Windows, mas isso não demonstra que o servidor autenticou o cliente nem que a lista funciona na máquina. Consulte [ADR 0006](decisions/0006-app-proprio-fork-seb.md), [ADR 0009](decisions/0009-fluxo-de-abertura-e-retomada.md) e P44–P48 em [backlog](backlog.md).

## Privacidade e limites

- A detecção de rosto ocorre no dispositivo; uma imagem só é enviada junto de um alerta. Não há gravação contínua de vídeo pela aplicação.
- O monitor de voz não guarda áudio. A entrevista é um tratamento distinto e precisa ser informada no consentimento da defesa.
- Eventos e fotos de integridade têm expiração automática configurada para 90 dias. A transcrição da defesa tem TTL de sete dias. Retenção efetiva depende de MongoDB e de índices TTL ativos.
- A implementação não faz comparação biométrica entre selfie e documento nem prova identidade civil.
- Revisar finalidade, aviso, retenção, acesso administrativo, alternativa para quem não pode usar câmera/microfone e falsos positivos é requisito de produto/privacidade antes de expansão do uso real.

## Ainda não é garantia implementada

Comparação de selfie e documento, fotos guiadas do ambiente, bloqueio remoto de processos, impressão digital de equipamento, detecção abrangente de acesso remoto e validação criptográfica C7 não devem ser descritas como controles já comprovados no ambiente de produção. As tarefas e evidências faltantes estão em [quadro operacional](tasks/BOARD.md) e [pendências](tasks/PENDENCIAS-DO-PROJETO.md).

## Referências

- [ADR 0005 — Integridade da avaliação](decisions/0005-integridade-da-avaliacao.md)
- [ADR 0006 — Aplicativo DataProof Exam e contingência SEB](decisions/0006-app-proprio-fork-seb.md)
- [ADR 0009 — Abertura da tentativa e retomada após autenticação](decisions/0009-fluxo-de-abertura-e-retomada.md)
- [Defesa por áudio](defesa-audio.md)
- [Produto](product.md)
