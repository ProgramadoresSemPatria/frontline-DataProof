# Registro de uso de IA no desenvolvimento

Registre usos relevantes de IA (ex.: PR majoritariamente gerado). Política em [CONTRIBUTING.md](../CONTRIBUTING.md#uso-de-ia-no-desenvolvimento).

| Data | Ferramenta | O que fez | Como foi validado |
|---|---|---|---|
| 2026-12 | Agente de código de IA (OpenBot Code-killer) | Produziu o PR inicial: código da fundação, domínio, telas, testes, documentação, templates e CI | Testes automatizados, typecheck, lint e prints E2E; revisão humana pendente no PR |
| 2026-12 | OpenBot | Refatorou o gerador de dataset para usar campos nomeados, separou server actions por finalidade e expandiu o JSX da tela admin sem alterar regras | `npm run check` passou (20 testes), build passou e CSV/estatísticas coincidiram em 3 seeds; E2E bloqueado porque o serviço Docker não está ativo |
| 2026-12 | Agente de código de IA (Antigravity) | Migrou o fork SEB + rebranding E2 (`DataProof Exam`) para `dataproof-exam/`, atualizou textos de marca no instalador WiX (`Product.wxs`, `Shortcuts.wxs`, `Bundle.wxs`), ajustou ignores de ESLint/TypeScript e documentou status em `docs/backlog.md` | Auditoria estática dos 83 arquivos (XML/XAML/RESX/WXS válidos, paridade de chaves I18n, `AssemblyInfo.cs`, `LICENSE.txt` e cabeçalhos MPL 2.0 intactos, dimensões de PNG/ICO) e `npm run check`; build x64, testes `.NET` e prints em runtime pendentes de ambiente com Visual Studio / MSBuild 17 |
| 2026-12 | OpenBot | Aplicou A1: registrou como aprovada a política de nota 50/15/15, corte 75 e mínimo de 50% por componente; atualizou avisos e documentação | `npm run check`, build e jornadas E2E desktop/mobile; revisão do diff e evidências anexadas ao PR |
