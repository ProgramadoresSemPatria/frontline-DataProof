# Indicadores administrativos das trilhas

Ative com `ADMIN_INSIGHTS_ENABLED=1` no servidor. O link aparece somente em `/admin`; a rota `/admin/indicadores` valida a sessão administrativa no servidor. Com a flag desligada, a rota responde como inexistente.

O painel lê as 500 tentativas mais recentes dos últimos 90 dias. O total e o tamanho da amostra são exibidos para que um recorte parcial não seja interpretado como todo o histórico. Uma tentativa conta quando a trilha é iniciada; cliques no catálogo não são registrados. Candidatos únicos são contados por identificador de usuário em cada trilha.

Os resultados usam apenas correções A7 concluídas com versão do banco compatível com a prova armazenada. Acertos de alternativas são calculados no servidor a partir da prova privada e da resposta. Para critérios práticos, 80% ou mais é acerto e menos de 50% é erro. Respostas em branco ficam fora dessas duas contagens. As médias dos critérios separam versões do banco e da rubrica.

As consultas são feitas somente quando o administrador abre o painel. Não há novas chamadas à OpenAI, mudanças no envio de provas, gravação de dados adicionais do candidato ou exposição de código, justificativas e gabaritos. A lista individual mostra nome e e-mail apenas ao administrador e limita a 30 tentativas da amostra com mais erros.

Os evals da correção continuam no script `npm run eval:a7`, com casos sintéticos. Esse script usa API real e pode gerar custo; não é executado pelo painel. Testes unitários e E2E usam dados sintéticos e provedor simulado.
