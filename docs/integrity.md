# Integridade da prova e IA no DataProof

Complementa as decisões 0005 (integridade) e 0006 (app próprio). Status: proposta aprovada pelo produto em 07/12/2026; detalhes técnicos sujeitos a prova (evals e testes).

## Visão geral

A prova roda em duas camadas que se somam:

1. **DataProof Exam** — app desktop próprio (fork do Safe Exam Browser com a marca DataProof) que trava o computador.
2. **Site DataProof** — roda dentro do app (e, para provas simples, num navegador comum) e cuida de identidade, câmera, microfone, eventos, tempo, defesa e decisão.

A **IA** analisa os sinais das duas camadas, conduz a defesa em formato de entrevista e **decide** aprovar, reprovar ou anular. O aluno pode contestar; uma pessoa revisa a contestação (LGPD art. 20).

| Nível de prova | Onde roda | Uso |
|---|---|---|
| Prática | navegador comum | treino, sem certificado |
| Certificação | DataProof Exam (app) | obrigatório para emitir certificado |

## 1. DataProof Exam (fork do Safe Exam Browser)

Base: Safe Exam Browser (Windows em C#/.NET, macOS em Objective-C/Swift), licença MPL 2.0 (confirmar no repositório oficial antes do fork). Arquivos modificados do SEB continuam abertos; código novo em arquivos próprios pode ser fechado.

### O que o Safe Exam Browser já traz ao antifraude (herdado pelo fork)

| Recurso do SEB | Fraude que impede |
|---|---|
| Modo quiosque em tela cheia, sem barra de endereço, abas ou outras janelas | consultar outros sites, documentos ou anotações no computador |
| Bloqueio de troca de app: Alt+Tab, Cmd+Tab, tecla Windows, Mission Control, gestos do trackpad | alternar para ChatGPT, editor ou chat durante a prova |
| Bloqueio de atalhos do sistema (Ctrl+Alt+Del e Gerenciador de Tarefas configuráveis, Cmd+Q, Force Quit) | fechar ou contornar o app no meio da prova |
| Filtro de URLs (lista de sites permitidos) | navegar para fora da página da prova, inclusive por links |
| Lista de programas proibidos e permitidos, verificada antes e durante a prova | rodar acesso remoto, mensageiros, gravadores e apps de IA em paralelo |
| Detecção de máquina virtual (Windows) | rodar a prova numa VM enquanto o sistema real fica livre |
| Bloqueio de captura e gravação de tela | fotografar/gravar as questões e repassar a outros |
| Área de transferência isolada e limpa ao entrar/sair | colar respostas prontas ou levar conteúdo da prova |
| Bloqueio de impressão, clique direito, ferramentas de desenvolvedor e corretor/dicionário | extrair conteúdo ou obter ajuda embutida no sistema |
| Desativação de ditado, Siri/assistentes e serviços do sistema (macOS) | pedir respostas por voz ao assistente |
| Detecção de compartilhamento de tela e segundo monitor (conforme versão/sistema) | outra pessoa assistindo e ditando as respostas |
| Senha de saída e encerramento automático no fim | sair da prova sem autorização e voltar depois |
| Browser Exam Key e Config Key: hash enviado em cada acesso | abrir a prova em navegador comum ou com configuração alterada |
| Configuração assinada/criptografada (`.seb`) | editar regras para afrouxar os bloqueios |

Limites do SEB sozinho: não vê a pessoa nem o ambiente (identidade, segunda pessoa, celular fora da tela, ditado). Isso fica com o site e a IA (seções 2 e 3). Recursos variam entre Windows e macOS; confirmar cada um na versão usada no fork.

### O que o fork próprio acrescenta ao antifraude

| Ganho | Por que só o app próprio faz bem |
|---|---|
| **Atestado do app** | O servidor só aceita provas abertas por um binário DataProof assinado: a chave do exame é derivada do hash do executável + configuração. Um navegador comum ou SEB modificado não passa |
| **Configuração embutida** | O app já vem com nossas regras; não há arquivo `.seb` para editar ou trocar. Abre por link `dataproof://prova/<id>` |
| **Lista de programas atualizada por nós** | Bloqueia ferramentas de acesso remoto (AnyDesk, TeamViewer, Chrome Remote Desktop), apps de IA com sobreposição invisível na tela, Discord/WhatsApp Desktop, gravadores e câmeras virtuais (OBS Virtual Cam). Lista vem do servidor e é atualizada sem nova versão |
| **Câmera física obrigatória** | Lê o nome/fabricante do dispositivo de vídeo e recusa câmeras virtuais, que permitiriam transmitir um vídeo gravado |
| **Monitores** | Detecta segundo monitor, espelhamento e projeção; exige um único monitor |
| **Rede e acesso remoto** | Detecta sessões RDP/VNC ativas e compartilhamento de tela |
| **Telemetria contínua** | Batimento a cada poucos segundos com processos, monitores e câmera; queda de batimento vira evento |
| **Impressão digital do equipamento** | Identifica o mesmo computador usado em várias contas (alguém fazendo a prova por outros) |
| **Captura de tela do aluno** | Prints periódicos da própria tela da prova para evidência (com consentimento) |
| **Marca e confiança** | Aluno instala "DataProof Exam", não um programa de terceiro; o certificado cita que a prova foi supervisionada pelo app |

### Custos e riscos do fork

- Dois códigos nativos (Windows e macOS) e manutenção a cada atualização de sistema.
- Assinatura de código: certificado Windows (~US$ 100–400/ano) e Apple Developer (US$ 99/ano) com notarização.
- Antivírus podem sinalizar app que bloqueia o sistema; exige assinatura e relacionamento com fornecedores.
- Linux e Chromebook ficam sem app (alternativa: prova presencial ou nível prática).
- Estimativa: 6–10 semanas para a primeira versão confiável (marca, configuração embutida, atestado, lista remota, telemetria) + manutenção contínua.

## 2. Camadas no navegador (rodam no site, dentro do app ou fora dele)

| Camada | Detalhe técnico | Evento gerado |
|---|---|---|
| **Teste do sistema** | Verifica navegador/app, Fullscreen API, Keyboard Lock, câmera, microfone, conexão e relógio | bloqueia início se falhar |
| **Consentimento LGPD** | Tela de aceite com finalidade, retenção (proposta 90 dias) e alternativa sem câmera | aceite registrado com versão do termo |
| **Identidade** | Selfie + foto do documento via `getUserMedia`; IA compara rosto x documento e verifica se a selfie é ao vivo (piscar/virar o rosto) | `identidade_divergente`, `selfie_suspeita` |
| **Ambiente** | 4 fotos guiadas (mesa, laterais, atrás) | revisão pela IA |
| **Janela agendada e tempo** | Abertura e fim definidos pelo servidor; relógio do cliente ignorado | `fora_da_janela` |
| **Sessão única** | Trava no servidor por tentativa + `BroadcastChannel` entre abas; nova sessão derruba a anterior | `segunda_sessao` |
| **Tela cheia** | `requestFullscreen` no clique de início; `navigator.keyboard.lock()` no Chrome/Edge (Esc precisa ser segurado) | — |
| **Saída da prova** | `fullscreenchange`, `visibilitychange`, `blur`: a prova pausa e esconde ao sair da tela cheia; troca real de aba encerra a tentativa atomicamente no servidor. Recarga é retomada pela mesma sessão da aba; seletor de arquivos é ignorado | `saiu_tela_cheia`, `trocou_aba`, `perdeu_foco` (com duração); troca de aba transiciona `in_progress` → `disqualified` e bloqueia salvamento/envio |
| **Copiar/colar** | Bloqueio de `paste`, `copy`, `cut`, `contextmenu` e arrastar na área da prova | `tentou_colar` |
| **Digitação** | No editor de código: ritmo de digitação, rajadas de texto e blocos grandes surgindo de uma vez | `texto_em_bloco`, `ritmo_anomalo` |
| **Execução de código** | Python/pandas e SQL/SQLite rodam em worker no navegador; código e saída não são enviados ao servidor | execucao_codigo (idioma, estado e contagem de testes; peso 0) |
| **Webcam** | Fotos em horários aleatórios; detecção de rosto no navegador (modelo WASM, ex.: MediaPipe) sem enviar vídeo contínuo | `sem_rosto`, `dois_rostos`, `olhar_fora` |
| **Microfone** | Web Audio + detecção de voz no navegador; só mede, não grava por padrão | `fala_continua`, `outra_voz` |
| **Monitores** | `screen.isExtended` e Window Management API (com permissão) | `segundo_monitor` |
| **DevTools/automação** | Sinais heurísticos (`navigator.webdriver`, tamanho da janela) — fracos, só como apoio | `automacao_suspeita` |
| **Batimento** | Cliente envia sinal a cada 10 s; falta de sinal vira evento | `sem_batimento` |
| **Similaridade** | Servidor compara código e saídas entre tentativas da mesma trilha | `envio_similar` |

Todos os eventos ficam num registro único por tentativa: tipo, hora do servidor, duração, origem (app ou navegador) e evidência (foto, trecho, métrica).

**Limites do navegador sem o app:** não impede Alt+Tab, outros programas, captura de tela, máquina virtual nem acesso remoto. Por isso a certificação exige o DataProof Exam.

## 3. IA no antifraude

| Função | Entrada | Saída |
|---|---|---|
| Identidade | selfie, documento, fotos da prova | mesma pessoa durante toda a prova? |
| Visão da webcam | fotos aleatórias | ausência, segunda pessoa, celular, olhar fora |
| Áudio | métricas de voz | ditado ou outra pessoa falando |
| Cópia | código e saídas de todas as tentativas | similaridade entre alunos e com fontes públicas |
| Coerência | código entregue x respostas da defesa | a pessoa entende o que entregou? |
| Telemetria do app | processos, monitores, câmera, batimento | ferramenta proibida ou ambiente adulterado |
| **Decisão** | todos os sinais acima | **aprovar, reprovar ou anular**, com motivo, evidência, versão do modelo/prompt e confiança |

Regras da decisão:

- Anulação por sinal forte: outra pessoa na câmera, rosto diferente do documento, ferramenta de acesso remoto, câmera virtual, defesa incompatível com o código, envio igual ao de outro aluno.
- Sinais fracos isolados (uma saída curta da tela, um olhar fora) não anulam; somam risco.
- O aluno recebe o motivo e pode contestar em até X dias (definir); uma pessoa revisa e a decisão final fica registrada.
- Antes de ativar a decisão automática: evals com tentativas honestas e fraudulentas simuladas; meta de falso positivo definida pelo produto.

## 4. Defesa com IA em formato de entrevista (vale 15 pontos)

- A IA lê o código e o lote do próprio aluno e conduz uma entrevista técnica por voz ou texto, com câmera ligada.
- Perguntas adaptativas: começam pelo que o aluno fez ("por que deduplicou assim?"), aprofundam em decisões ("e se rodar duas vezes?", "e com 10 milhões de linhas?") e mudam conforme a resposta.
- Tempo curto por resposta e perguntas sobre a variante única do aluno dificultam colar de outra IA.
- Rubrica fixa: entendimento do próprio código, decisões e trade-offs, depuração e qualidade da explicação. Nota com trechos que a justificam.
- A coerência entre defesa e código alimenta o antifraude.

**Entrevista simulada com recrutador (P29)** continua separada: treino de carreira, com feedback, **sem nota**.

## 5. Tarefas

Ver `docs/backlog.md`: P37–P43 (integridade no site e decisão da IA) e P44–P48 (DataProof Exam).
