# Prova no Safe Exam Browser (SEB original, sem fork)

Plano de emergência da frente E: se o fork DataProof Exam não ficar pronto, a prova de certificação roda no **Safe Exam Browser oficial** e o servidor recusa qualquer acesso que não venha dele.

## Como funciona

- Em cada requisição o SEB envia o header `X-SafeExamBrowser-ConfigKeyHash` = SHA-256(URL absoluta sem `#` + Config Key), em hex.
- `src/proxy.ts` recalcula esse hash para as rotas da prova (`/tentativas/:id/desafio` e subrotas, incluindo o envio das saídas) e compara com as chaves em `SEB_CONFIG_KEYS`.
- Na entrada (carga completa da página) o hash precisa bater; aí o servidor emite o **passe SEB**: cookie `dp_seb` de 4 h, assinado com `SESSION_SECRET` e preso à tentativa (`path=/tentativas/<id>`). Depois, vale hash **ou** passe. O passe cobre a navegação interna do Next (`?_rsc=`), que chega ao servidor sem a query e não dá para conferir pelo hash.
- Sem hash nem passe: a página da prova redireciona para `/tentativas/<id>/instrucoes`; lote e envio respondem 403.
- `SEB_CONFIG_KEYS` vazio = sem exigência (desenvolvimento e nível prática no navegador comum).
- A entrada na prova é por link comum (`<a>`, carga completa), a partir da página de instruções.

## Fluxo do candidato

1. Trilha → **Abrir desafio** → página **Antes de começar a prova** (`/tentativas/<id>/instrucoes`): regras da prova e, se o SEB é exigido, os passos:
   - baixar o Safe Exam Browser;
   - **Abrir prova no Safe Exam Browser** (`sebs://<host>/dataproof.seb` abre o SEB já configurado), com o download de `/dataproof.seb` como alternativa;
   - dentro do SEB: entrar, abrir a tentativa e **Iniciar prova**.
2. Dentro do SEB (user agent com `SEB/`) a página mostra direto **Iniciar prova**. O user agent só muda o texto; quem libera o acesso é o hash.

## Montar a configuração (uma vez)

1. Instale o SEB oficial: <https://safeexambrowser.org/download_en.html> (Windows ou macOS).
2. Gere o arquivo:

   ```bash
   SEB_SITE_URL=https://<domínio> SEB_QUIT_PASSWORD=<senha de saída> npm run seb:config
   ```

   Sai `seb/dataproof.seb` (fora do git), com: abre `/entrar`, envia a chave em cada requisição, só o domínio da prova liberado, câmera, microfone, download/upload liberados, sem print de tela, clique direito, corretor, ditado, Siri, máquina virtual, espelhamento ou segundo monitor. A senha vai só como hash. Para mudar regras, edite `src/domain/seb-config.ts`.
3. Abra o arquivo no editor de configuração do SEB (Windows: *SEB Configuration Tool*; macOS: *Preferências* do SEB) e confira se as opções acima aparecem. Se faltar algo, ajuste em `src/domain/seb-config.ts` (não salve pelo editor: o site serve o arquivo gerado pelo código, e a Config Key precisa ser a desse arquivo).
4. Copie a **Config Key** mostrada no editor (aba *Exam* / *Exame*) e coloque no servidor:

   ```
   SEB_CONFIG_KEYS=<config key em hex>
   ```

   Várias configurações (ex.: uma Windows e uma macOS) vão separadas por vírgula. **Toda mudança na configuração gera outra Config Key**: atualize a variável.
5. O site já serve o arquivo em `/dataproof.seb`, gerado para o domínio da requisição (com `SEB_QUIT_PASSWORD`, se definido). Pegue a Config Key **desse** arquivo de produção: o domínio e a senha mudam a chave.

> Os nomes exatos das opções variam por versão e sistema; confira no editor da versão instalada. Se o hash não bater, confirme a Config Key e se o SEB está mandando o header (aba de rede do servidor/log do proxy).

## Atrás de proxy reverso

O hash usa a URL que o SEB vê. O proxy lê `x-forwarded-host` e `x-forwarded-proto`; o nginx/host precisa repassá-los com o domínio público e `https`.

## Testes

- Unitário: `src/domain/seb.test.ts` (hash, maiúsculas, outra chave, outra página).
- E2E: o servidor de teste sobe com uma Config Key fictícia (`e2e/seb.ts`); a jornada simula o SEB adicionando o header, e o teste "prova bloqueada fora do Safe Exam Browser" confere redirecionamento e 403.

## Limites (o fork resolveria)

- Marca de terceiro (Safe Exam Browser, não DataProof).
- Lista de programas proibidos fixa no arquivo `.seb`; mudar exige nova configuração e nova Config Key.
- Sem recusa de câmera virtual nem atestado do binário: um SEB modificado que envie o mesmo hash passaria.
