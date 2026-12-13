# 0002 — Política de nota configurável

**Status:** aceita (política de nota aprovada pelo dono do produto em 2026-12-08)

## Contexto

A política de nota é configurável e versionada. O dono do produto aprovou os valores de pesos, corte e mínimos abaixo. P01 permanece aberto para outras decisões do MVP, como critérios críticos por trilha, retentativas, revisão e divulgação de dados.

## Decisão

- A política de nota (`src/domain/scoring.ts`) tem `version`, `status` (`proposal` | `approved`), pesos, nota de corte e mínimos por componente.
- Política padrão aprovada: `status: 'approved'`, pesos 50/15/15, nota de corte 75/100 e mínimo de 50% em cada componente.
- Todo resultado registra a versão e o status da política usada.
- Resultado calculado com uma configuração `proposal` não habilita certificado. Na política aprovada, a emissão está implementada como etapa posterior e só ocorre quando a entrega, a nota e a decisão persistida atendem aos critérios no servidor; exige também a configuração de assinatura descrita em [credentials.md](../credentials.md).
- Vídeo assistido e entrevista com recrutador nunca entram na nota.

## Consequências

- Mudar pesos é mudar configuração + nova versão, sem reescrever a lógica.
- Resultados antigos continuam rastreáveis à política da época.
- A aprovação desta política não fecha os demais itens de P01. Regras adicionais, integrações reais e validação independente continuam registradas como pendências no quadro do projeto.
