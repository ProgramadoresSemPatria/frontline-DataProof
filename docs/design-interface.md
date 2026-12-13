# Sistema visual das telas internas — "Bancada de prova"

A landing (`src/components/landing/landing.css`, Mint Noir) já define a marca. As telas internas
(autenticação, trilhas, tentativa, instruções, prova, administração e verificação de credencial)
herdam a mesma marca, com um vocabulário próprio para trabalho focado: o candidato passa muito tempo
numa prova longa, e o avaliador precisa ler estado e evidência rápido.

## Tokens (em `src/app/globals.css`, `:root`)

| Token | Valor | Uso |
|---|---|---|
| `--bg` | `#07090a` | fundo da página |
| `--surface` | `#0e1213` | painéis primários |
| `--raised` | `#141b1c` | campos, linhas destacadas, hover |
| `--text` | `#edf1f0` | texto principal |
| `--muted` | `#9aa6a3` | texto secundário (contraste AA sobre `--bg` e `--surface`) |
| `--brand` | `#6ee7c8` | ação primária, verificado, foco |
| `--warn` | `#f5b867` | aviso, pendente |
| `--bad` | `#ff7a7a` | erro, reprovado, revogado |
| `--info` | `#7cc4f5` | informação neutra |
| `--line` / `--line-2` | brancos a 8% / 14% | bordas finas |

Raios por hierarquia: painel 16px (`--r-panel`), controle 10px (`--r-ctl`), etiqueta 999px.

## Tipografia

- Geist: interface e texto corrido (15px / 1,55).
- Títulos de página (`h1`): Geist 600 com tracking apertado (−0,05em), o mesmo padrão das telas que a main já
  levou para o Mint Noir (auth, trilhas, tentativa, desafio, defesa, certificado).
- Instrument Serif: só numerais de sequência real (blocos, passos) e acentos pontuais, como na landing.
- Geist Mono: apenas dados reais — código, IDs, hashes, horários e números de evento.
- Sem rótulos em caixa-alta, sem palavra destacada isolada em título, sem `→` em botões.

## Princípios

1. **Um elemento memorável:** o trilho de prova. Sequências reais (questões da prova, blocos da trilha,
   passos das instruções) ganham um numeral serifado na margem, ligado por uma linha vertical fina,
   como uma cadeia de verificação. Questão respondida acende o nó em menta (via `:has(...)`, sem JS).
2. **Hierarquia antes de cartões:** um painel primário por tela; o resto é lista, tabela ou texto
   direto sobre o fundo. Nada de grade de cartões idênticos com a mesma sombra.
3. **Estado sempre legível:** etiquetas `.tag.ok/.warn/.bad` com ponto colorido; avisos com barra
   lateral; erros dizem o que aconteceu e como resolver.
4. **Movimento com propósito** (`src/styles/movimento.css`):
   - chegada à página: um único movimento em cascata curta (título com leve desfoque → apoio → conteúdo, até ~0,8s);
   - navegação: fio menta no topo enquanto a próxima página carrega (`NavProgress`);
   - cabeçalho ganha fundo sólido e sombra ao rolar (animação ligada à rolagem, quando suportada);
   - resposta ao toque: botão afunda ao clicar, rádio "estala" ao escolher, linha da alternativa acende;
   - botão ocupado (`aria-busy`) mostra brilho percorrendo enquanto envia;
   - `<details>` abre e fecha com altura animada;
   - mensagens de status sobem; erros (`role=alert`) tremem uma vez;
   - prova em tela cheia: sem cascata, só a troca de questão desliza.
   Tudo é zerado com `prefers-reduced-motion`.
5. **Piso de qualidade:** responsivo até 360px, foco visível em menta, contraste AA, impressão da
   credencial em fundo branco.

## Regras para mudar telas

- Não altere textos, rótulos, `name`, `role`, `aria-*` nem `data-*` usados pelos testes E2E.
- Estilos de uma tela ficam em `src/styles/<tela>.css`, importados pela própria página/componente.
- Classes base (`.card`, `.btn`, `.tag`, `.notice`, `.grid`, `.row`, `.spread`, `.plain`, `.muted`,
  `.small`) continuam válidas; prefira compor com elas.

## Convivência com a main

Algumas telas da main já têm estilo próprio em Mint Noir (`trilhas.css`, `tentativa.css`, `defesa.css`,
`certificate.css` e regras `body:has(.auth-page|.challenge-page)` no `globals.css`). Elas continuam como estão
e herdam os tokens, o cabeçalho, os formulários e o movimento globais. O sistema descrito aqui cobre o resto:
administração, integridade, credenciais, instruções, 404 e encerramento da prova.
