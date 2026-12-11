# E6 — Validação na Máquina da Demo, Vídeo de Backup e Revisão MPL 2.0 (Dias 6–7)

Este documento é o guia operacional completo e o registro oficial de aprovação da tarefa **E6** para a máquina real Windows da demonstração do **DataProof Exam**.

---

## 1. Instalação / Deploy Limpo na Máquina da Demo (`Release | x64`)

### 1.1 Obtenção do build `Release | x64`

Escolha **uma** das opções abaixo:

- **Opção A — Via GitHub Actions (recomendada se a máquina da demo não tiver Visual Studio):**
  1. Na aba **Actions** do fork público, execute o workflow **`Build DataProof Exam (Release x64)`** (`.github/workflows/build-dataproof-exam.yml`), informando `exam_url` da demo (e configurando `DATAPROOF_CONFIG_KEY` / `DATAPROOF_QUIT_PASSWORD_HASH` nos *Repository Secrets*, nunca em texto puro no código).
  2. Baixe o artefato **`DataProofExam-Release-x64.zip`** e extraia em uma pasta temporária na máquina da demo (ex.: `C:\Temp\DataProofDemoPkg`).

- **Opção B — Compilação local em máquina com Visual Studio 2022 / MSBuild 17 + NuGet:**
  ```powershell
  nuget restore SafeExamBrowser.sln

  # Compila Runtime + Client (copia Client + CefSharp automaticamente para Runtime\bin\x64\Release) + ResetUtility
  msbuild SafeExamBrowser.Runtime\SafeExamBrowser.Runtime.csproj /p:Configuration=Release /p:Platform=x64 /p:LangVersion=latest `
    /p:DataProofExamUrl="https://<dominio-da-demo>/" `
    /p:DataProofConfigKey="<CONFIGURATION_KEY_64_HEX>"

  msbuild SafeExamBrowser.Client\SafeExamBrowser.Client.csproj /p:Configuration=Release /p:Platform=x64 /p:LangVersion=latest `
    /p:DataProofExamUrl="https://<dominio-da-demo>/" `
    /p:DataProofConfigKey="<CONFIGURATION_KEY_64_HEX>"

  msbuild SafeExamBrowser.ResetUtility\SafeExamBrowser.ResetUtility.csproj /p:Configuration=Release /p:Platform=x64 /p:LangVersion=latest
  ```

### 1.2 Pré-voo + Deploy limpo + Registro de `dataproof://`

Na máquina **exata** da demo (PowerShell):

```powershell
# 1. Diagnóstico pré-voo (pré-requisitos, monitores, câmera/mic, processos proibidos)
.\scripts\Deploy-DataProofDemo.ps1 -CheckOnly

# 2. Deploy limpo para C:\DataProofExam + registro do protocolo dataproof://
.\scripts\Deploy-DataProofDemo.ps1 `
  -SourceDir ".\DataProofExam" `
  -ResetUtilitySourceDir ".\ResetUtility" `
  -TargetDir "C:\DataProofExam" `
  -UnblockFiles

# 3. Verificação ao vivo do servidor da Frente C (C7) a partir da máquina da demo
.\scripts\Deploy-DataProofDemo.ps1 `
  -CheckOnly `
  -VerifyServer `
  -ServerUrl "https://<dominio-da-demo>/tentativas/<id-demo>/desafio" `
  -ConfigKey "<CONFIGURATION_KEY_64_HEX>"
```

### 1.3 Cuidados específicos de ambiente na máquina da demo

| Risco de ambiente | Verificação obrigatória antes da apresentação | Ação corretiva |
|---|---|---|
| **Múltiplos monitores (`AllowedDisplays = 1`)** | Conferir saída da seção 2 do `Deploy-DataProofDemo.ps1` | Pressionar `Win+P` → **Somente tela do computador** (ou **Duplicar** ao espelhar no projetor/telão, mantendo 1 área lógica de exibição). |
| **Drivers de webcam / microfone** | Conferir seção 3 do script e testar em **Configurações → Privacidade → Câmera / Microfone** | Habilitar acesso para aplicativos desktop; fechar apps que prendem a webcam (Teams, Zoom, navegador). |
| **Antivírus / Windows Defender** | Abrir o app 1 vez antes da banca (dry-run completo) | Se o antivírus colocar `SafeExamBrowser.exe` ou `CefSharp.BrowserSubprocess.exe` em quarentena, adicionar `C:\DataProofExam` como exceção temporária na máquina da demo. |
| **Latência com o servidor da Frente C** | Observar tempo de resposta (ms) da seção 6 do script | Preferir cabo Ethernet ou hotspot 5G estável; ter o vídeo de backup pronto localmente. |

---

## 2. Procedimento Rápido para Passar pelo Aviso do Windows SmartScreen

Como o build da demo não possui certificado pago de assinatura de código (EV Code Signing — previsto em P48), o Windows Defender SmartScreen pode exibir a tela azul **"O Windows protegeu o computador"** (*Windows protected your PC*).

### Passo a passo (leva menos de 5 segundos)

1. Na janela **"O Windows protegeu o computador"** (Editor: *Desconhecido* / *Unknown publisher*), clique no link **`Mais informações`** (*More info*).
2. Clique no botão **`Executar assim mesmo`** (*Run anyway*) que aparece no canto inferior direito.
3. Após essa primeira aprovação, o Windows memoriza a permissão para aquele binário nesta máquina (recomenda-se fazer essa primeira abertura **no ensaio antes da banca**, ou usar `-UnblockFiles` no `Deploy-DataProofDemo.ps1`).

> **Nota para o pitch:** se perguntarem sobre o aviso de aplicativo não assinado, explicar objetivamente que a assinatura de código com certificado EV (Windows + notarização Apple no macOS) está mapeada na etapa de distribuição comercial (`P48`), sem impacto nos mecanismos de segurança do kiosk ou na validação criptográfica C7.

---

## 3. Roteiro Completo de Validação Ponta a Ponta (Checklist na Máquina Real)

Execute cada passo em ordem na máquina real da demo e marque o resultado na Seção 7:

### Passo 1 — Recusa no navegador comum (servidor C7)
1. Abrir **Google Chrome** ou **Microsoft Edge** comum na máquina da demo.
2. Acessar a URL direta da prova: `https://<dominio-da-demo>/tentativas/<id-demo>/desafio` (ou `http://localhost:3000/tentativas/<id-demo>/desafio`).
3. **Resultado esperado:** servidor recusa o acesso (redireciona para `/tentativas/<id-demo>/instrucoes` ou retorna **HTTP `403 Forbidden`** com instrução de abrir no DataProof Exam).

### Passo 2 — Bloqueio de programa proibido no startup (E5)
1. Abrir um programa da blacklist (ex.: **OBS Studio** `obs64.exe` ou **AnyDesk** `AnyDesk.exe`).
2. Tentar abrir o **DataProof Exam** (via atalho ou link `dataproof://prova/<id-demo>/desafio`).
3. **Resultado esperado:** o DataProof Exam **bloqueia imediatamente o início da prova**, exibindo o alerta de aplicativo proibido listando o executável aberto (`OBS` / `AnyDesk`), **sem diálogo Sim/Não** e **sem opção de ignorar**.
4. Confirmar que clicar em **OK** fecha a tentativa de inicialização de forma limpa, sem travar o Windows.

### Passo 3 — Abertura via `dataproof://` + Marca / Splash / Créditos MPL 2.0 (E2 + E3)
1. Fechar o programa proibido (OBS / AnyDesk) **sem reiniciar o computador**.
2. Clicar no link `dataproof://prova/<id-demo>/desafio` (na página de instruções ou via `Win+R` / PowerShell `Start-Process "dataproof://prova/<id-demo>/desafio"`).
3. **Resultado esperado:**
   - Tela de splash exibe a identidade visual **DataProof Exam**.
   - A prova abre diretamente em modo kiosk tela cheia, sem barra de endereço.
   - Na barra/Action Center → ícone **Sobre / About**, confirmar exibição dos créditos do **Safe Exam Browser (ETH Zürich, IT Services)** e licença **Mozilla Public License, version 2.0 (MPL 2.0)**.

### Passo 4 — Câmera, Microfone, Bloqueios de Teclado e Validação C7 (E3 + E4)
1. No check-in/tela da prova, confirmar que **câmera e microfone** ativam automaticamente (sem popup bloqueado) e que o preview de vídeo/áudio funciona normalmente.
2. Confirmar no servidor (ou pela carga completa da prova e envio de resposta) que a requisição com `X-SafeExamBrowser-ConfigKeyHash` foi **aceita (`200 OK`)**.
3. Testar atalhos bloqueados durante a sessão:
   - `Alt+F4` → bloqueado
   - `Alt+Tab` → bloqueado
   - Tecla `Windows` / `Ctrl+Esc` → bloqueado
   - `PrintScreen` → bloqueado
   - `F12` (DevTools) → bloqueado

### Passo 5 — Saída Limpa do Modo Kiosk e Integridade do Desktop
1. Encerrar a prova de forma limpa (acessando o botão/link de saída `/sair-prova` ou ícone de encerrar na barra inferior com confirmação/senha configurada).
2. **Resultado esperado:** o desktop normal do Windows retorna intacto em poucos segundos:
   - Barra de tarefas visível e responsiva;
   - `Win`, `Alt+Tab`, `Ctrl+Shift+Esc` e gerenciador de tarefas funcionando normalmente;
   - Nenhum processo zumbi travando o sistema.
3. **Recuperação de emergência (caso ocorra queda de energia ou travamento inesperado em testes):** executar `C:\DataProofExam\ResetUtility\SafeExamBrowser.ResetUtility.exe` como Administrador para restaurar imediatamente políticas de desktop/registro do Windows.

---

## 4. Roteiro de Gravação do Vídeo de Backup (Contingência da Apresentação)

> **IMPORTANTE:** **NÃO** tente gravar a tela usando OBS, Bandicam, ShareX, Xbox Game Bar ou gravadores internos na própria máquina da demo. O modo kiosk (`CreateNewDesktop` + `AllowWindowCapture = false`) e a blacklist E5 **bloqueiam propositalmente** captura interna de tela!

### 4.1 Equipamento e enquadramento
- **Preferencial:** placa de captura HDMI ligada à saída de vídeo da máquina da demo gravando em um segundo notebook (resolução 1080p, 30 fps).
- **Alternativa rápida:** smartphone em tripé/suporte fixo na horizontal (landscape, 1080p), alinhado de frente para a tela, sem reflexo de luz direta e com foco travado para manter textos e botões legíveis.

### 4.2 Storyboard cronometrado (~90 a 120 segundos)

| Cena | Duração | O que mostrar no quadro |
|---|---:|---|
| **1. Recusa no navegador comum** | 15 s | Abrir a URL da prova no Chrome/Edge → mostrar claramente a recusa C7 (tela de instruções / `403`). |
| **2. Bloqueio de app proibido** | 20 s | Mostrar OBS ou AnyDesk aberto → tentar abrir o DataProof Exam → dar zoom/foco legível no alerta bloqueando o início com o nome do processo. |
| **3. Abertura via `dataproof://` + Marca** | 20 s | Fechar o app proibido → clicar no link `dataproof://...` → mostrar splash **DataProof Exam** e abrir rapidamente a janela **About** (créditos SEB + MPL 2.0). |
| **4. Prova ativa (C7 + Câmera/Mic + Bloqueios)** | 30 s | Mostrar a prova carregada (aceita pelo servidor C7), webcam/microfone ativos no check-in/detecção de rosto e testar `Alt+Tab` / tecla `Win` sem sair do kiosk. |
| **5. Saída limpa do kiosk** | 15 s | Encerrar a prova pelo fluxo de saída → mostrar o desktop do Windows retornando intacto com barra de tarefas funcionando. |

### 4.3 Checagem e cópias de segurança do vídeo
- Assistir o vídeo completo após gravar confirmando **nitidez dos textos**, **áudio limpo** (se narrado) e **ausência de senhas/chaves privadas visíveis na tela**.
- Salvar o arquivo como `dataproof-exam-backup-demo.mp4` em **3 locais**:
  1. Pasta local da máquina de apresentação (para reprodução offline imediata);
  2. Pendrive físico com a equipe;
  3. Drive/nuvem privada da equipe (anexar link/evidência no PR/entrega da E6 — **não commitar vídeos binários pesados no repositório git**).

---

## 5. Kit Reserva — Plano B (SEB Original + `.seb` Testado)

Caso ocorra qualquer imprevisto no dia da demo (bloqueio corporativo de antivírus no binário não assinado, falha inesperada de driver ou atualização do Windows), o **Plano B** entra em operação em menos de 2 minutos mantendo **100% de compatibilidade** com o servidor C7 e a mesma blacklist de 73 processos proibidos:

1. **Instalador oficial do Safe Exam Browser (Windows):** manter o instalador oficial baixado localmente em `C:\PlanoB\` (fonte oficial: `https://safeexambrowser.org/download_en.html`) e já pré-instalado/testado na máquina de reserva.
2. **Gerar o `.seb` da demo com chave rotacionada (fora do git):**
   ```powershell
   .\scripts\Deploy-DataProofDemo.ps1 `
     -CheckOnly `
     -PreparePlanB `
     -PlanBStartUrl "https://<dominio-da-demo>/" `
     -PlanBQuitPassword "<senha-forte-da-demo>" `
     -PlanBOutFile "seb\dataproof-plano-b-demo.seb"
   ```
3. **Configurar a chave no servidor da Frente C (`frontline-DataProof`)** via canal privado:
   - Se o fork e o Plano B forem conviver no mesmo ambiente, basta incluir ambas as chaves (ou usar a **mesma** chave gerada acima no build do fork) separadas por vírgula em `SEB_CONFIG_KEYS`:
     ```env
     SEB_CONFIG_KEYS=<CHAVE_FORK_OU_PLANO_B>
     ```
4. **Teste obrigatório do Plano B antes da demo:** dar duplo clique em `seb\dataproof-plano-b-demo.seb` → confirmar bloqueio com OBS aberto, abertura da prova após fechar OBS, câmera/mic OK e aceitação C7 (`200 OK`).

---

## 6. Revisão Final de Conformidade MPL 2.0 e Publicação do Fork Público

### 6.1 Auditoria automatizada (executada no repositório)

```powershell
node .\scripts\verify-e6-compliance.mjs
```

A auditoria confirma automaticamente:
- Presença e integridade de `LICENSE.txt` (MPL 2.0);
- Créditos ao **Safe Exam Browser (ETH Zürich, IT Services)** e **MPL 2.0** em `README.md`, `AboutWindow.xaml` (Desktop e Mobile) e nos 14 arquivos XML de i18n;
- Cabeçalho MPL 2.0 em todos os arquivos `.cs` modificados ou criados desde `master`;
- Ausência de `.env*`, chaves privadas, tokens, URIs com credenciais ou arquivos `.seb` de demo/produção commitados;
- Paridade criptográfica E4 (`verify-exam-key-e2e.mjs`) e paridade da blacklist E5 (`verify-prohibited-apps-e5.mjs`);
- Árvore git limpa (todas as alterações MPL 2.0 commitadas).

### 6.2 Publicação no repositório público do fork (`frente-e`)

> **Atenção:** o remote `origin` deste clone aponta para o repositório upstream (`SafeExamBrowser/seb-win-refactoring`). Publique sempre no **fork público da equipe/conta** (nunca tente dar push no upstream).

```powershell
# 1. Criar/conectar o fork público no GitHub (ajuste o owner se publicar sob organização)
gh repo fork SafeExamBrowser/seb-win-refactoring --clone=false --remote=false
git remote add fork https://github.com/<SEU_USUARIO_OU_ORG>/seb-win-refactoring.git

# 2. Conferir que a auditoria passa com árvore limpa
node .\scripts\verify-e6-compliance.mjs

# 3. Publicar as branches da Frente E (incluindo frente-e consolidada e frente-e/E6-validacao-demo)
git push -u fork frente-e/E6-validacao-demo
git push fork frente-e/E6-validacao-demo:refs/heads/frente-e
```

---

## 7. Registro de Execução na Máquina Real da Demo (Checklist de Aceitação)

Preencher após executar na máquina física da apresentação:

- **Data da validação:** `____/____/2026`
- **Responsável:** `___________________________`
- **Máquina da demo (Windows / Resolução / Monitores):** `______________________________________`
- **URL do servidor da Frente C validada:** `______________________________________`
- **Modo selecionado para apresentação:** `[ ] DataProof Exam (Fork)` · `[ ] Plano B (SEB oficial + .seb)`

| Critério de Aceitação (E6) | Status | Evidência / Observação |
|---|---|---|
| Deploy limpo `Release \| x64` + protocolo `dataproof://` registrado | `[ ] Aprovado` | |
| Procedimento SmartScreen (`Mais informações` → `Executar assim mesmo`) validado | `[ ] Aprovado` | |
| Recusa no navegador comum pelo servidor C7 (`403` / `/instrucoes`) | `[ ] Aprovado` | |
| Bloqueio imediato com programa proibido aberto (OBS / AnyDesk) | `[ ] Aprovado` | |
| Abertura via `dataproof://` após fechar app proibido + splash + About (SEB + MPL 2.0) | `[ ] Aprovado` | |
| Câmera e microfone ativos na prova + atalhos de saída bloqueados | `[ ] Aprovado` | |
| Requisição com `X-SafeExamBrowser-ConfigKeyHash` aceita pelo servidor C7 | `[ ] Aprovado` | |
| Saída limpa do modo kiosk com desktop do Windows intacto | `[ ] Aprovado` | |
| Kit reserva Plano B (SEB oficial + `.seb` rotacionado) testado e pronto | `[ ] Aprovado` | |
| Fork público atualizado com todos os arquivos modificados sob MPL 2.0 e sem segredos | `[ ] Aprovado` | URL do fork: |
| Vídeo de backup gravado externamente e verificado legível de ponta a ponta | `[ ] Aprovado` | Arquivo/link: |
