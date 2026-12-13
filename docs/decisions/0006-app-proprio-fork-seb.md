# 0006 — App próprio de prova (fork do Safe Exam Browser)

Status: decisão de produto aprovada em 07/12/2026. A licença e o escopo do fork devem ser confirmados antes de distribuir código derivado.

## Contexto

Só o navegador não impede outros programas, captura de tela, acesso remoto nem máquina virtual. O Safe Exam Browser (SEB) resolve isso, mas com marca de terceiro e configuração em arquivo editável.

## Decisão

Manter o **DataProof Exam** como caminho recomendado para provas supervisionadas. O app próprio deve abrir a tentativa solicitada por meio do protocolo `dataproof://`, carregar a política de prova e, quando houver uma implementação validada, apresentar ao servidor o atestado previsto para o binário.

O **Safe Exam Browser oficial** é o plano de contingência, não uma prova equivalente do atestado do DataProof Exam. O site pode gerar uma configuração `.seb` vinculada a uma tentativa e apontada para as instruções dessa tentativa. Se houver login, o fluxo deve retornar às mesmas instruções sem perder o identificador nem iniciar outra tentativa. A decisão detalhada está em [ADR 0009](0009-fluxo-de-abertura-e-retomada.md).

Até a validação criptográfica do protocolo de integridade (C7), identificar o navegador pelo `User-Agent` serve apenas para orientar a interface. Esse dado pode ser falsificado e não autoriza, por si só, a emissão de certificado.

## Consequências

- O objetivo do app próprio é oferecer controles de prova e futura validação de ambiente; cada controle deve ser comprovado por sistema operacional e versão antes de ser anunciado como garantia.
- O fluxo do SEB oficial é contingência de compatibilidade. A configuração não transforma o SEB em um binário DataProof atestado.
- Custo: dois códigos nativos, certificados de assinatura (Windows e Apple), manutenção a cada atualização de sistema, sem suporte a Linux/Chromebook.
- MPL 2.0: arquivos do SEB modificados continuam públicos e com créditos.
