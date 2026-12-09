# 0006 — App próprio de prova (fork do Safe Exam Browser)

Status: aprovada pelo produto em 07/12/2026 (licença a confirmar antes do fork).

## Contexto

Só o navegador não impede outros programas, captura de tela, acesso remoto nem máquina virtual. O Safe Exam Browser (SEB) resolve isso, mas com marca de terceiro e configuração em arquivo editável.

## Decisão

Criar o **DataProof Exam**, fork do SEB com marca própria, configuração embutida e atestado do binário validado pelo servidor. A certificação só aceita provas feitas no app; o navegador comum fica para o nível de prática. Detalhes em `docs/integrity.md`.

## Consequências

- Antifraude mais forte: lista de programas proibidos controlada por nós, recusa de câmera virtual, detecção de acesso remoto e segundo monitor, telemetria contínua e impressão digital do equipamento.
- Custo: dois códigos nativos, certificados de assinatura (Windows e Apple), manutenção a cada atualização de sistema, sem suporte a Linux/Chromebook.
- MPL 2.0: arquivos do SEB modificados continuam públicos e com créditos.
