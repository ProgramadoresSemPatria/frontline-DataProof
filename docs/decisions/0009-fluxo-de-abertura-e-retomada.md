# 0009 — Abrir a tentativa no navegador de prova e retomar após autenticação

Status: decisão de fluxo aprovada; implementação de retorno à tentativa ainda pendente no candidato de Preview.

## Contexto

O Safe Exam Browser precisa receber um arquivo `.seb` para abrir o site em modo de prova. Uma configuração apontada apenas para a raiz do domínio perde o contexto da tentativa: o candidato pode cair na home, ter de navegar novamente ou acabar iniciando outra sessão. Também é comum que a tentativa seja aberta sem login; nesse caso, autenticar sem preservar a rota interrompe o fluxo.

## Decisões

1. **A configuração é específica à tentativa.** O identificador entra no caminho da rota `.seb`, e o endereço inicial aponta para `/tentativas/{id}/instrucoes`. A página de instruções é o ponto estável para seguir ao desafio.
2. **Login e cadastro preservam o destino interno.** O formulário envia `returnTo`; o servidor aceita apenas caminhos internos de instruções ou desafio que tenham um identificador válido. URLs externas, caminhos com `//` e barras invertidas são recusados.
3. **Autenticação não concede acesso à tentativa.** Depois do login/cadastro, o servidor consulta novamente a tentativa e exige que ela pertença à pessoa autenticada. Criar uma conta não transfere a tentativa de outra conta.
4. **A página de instruções é retomável; a tentativa não é reiniciada.** O retorno após login mostra a mesma tentativa. Apenas uma tentativa ainda aberta permite iniciar o desafio; enviada ou desclassificada não volta ao estado aberto.
5. **DataProof Exam é o caminho recomendado e o SEB oficial é contingência.** A interface deve indicar essa diferença. Abrir um site num SEB oficial não comprova que o cliente é o binário DataProof Exam.
6. **O `User-Agent` não é atestado.** Pode ser falsificado; usar o marcador `SEB/` para adaptar a interface é apenas informativo. A validação criptográfica C7 precisa ser implementada antes de usar esse sinal como controle de autorização.
7. **A origem pública é configuração de confiança.** Rotas dinâmicas `.seb` não devem ser cacheadas. A aplicação deve preferir uma origem de ambiente fixa; cabeçalhos encaminhados só podem ser fallback validado por infraestrutura confiável.

## Fluxo esperado

```mermaid
sequenceDiagram
  actor C as Candidato
  participant I as Instruções da tentativa
  participant S as Login/cadastro
  participant A as Autorização no servidor
  participant DB as MongoDB
  C->>I: Abre /tentativas/{id}/instrucoes no SEB
  I->>A: Verifica sessão e tentativa
  A->>DB: Busca tentativa e dono
  alt sem sessão
    I-->>C: Apresenta autenticação com returnTo interno
    C->>S: Envia login ou cadastro
    S->>A: Valida returnTo e cria sessão
    A->>DB: Confere dono da tentativa novamente
    A-->>I: Redireciona às instruções da mesma tentativa
  else tentativa aberta e autorizada
    I-->>C: Exibe ação para iniciar
    C->>I: Inicia o desafio
  else enviada, encerrada ou sem autorização
    I-->>C: Não oferece início da prova
  end
```

## Limites e segurança

- O identificador da tentativa no URL é um localizador, não uma credencial.
- As verificações de dono e estado são feitas no servidor; ocultar um botão na tela não substitui autorização.
- `returnTo` usa lista permitida, para impedir redirecionamento aberto e limitar o retorno às rotas da tentativa.
- Abrir/recarregar as instruções não deve criar nem resetar tentativa. A transição de estado permanece sob as regras do domínio.
- O início de sessão no desafio mantém os controles já existentes de tentativa única e integridade; este fluxo de autenticação não deve afrouxá-los.
- O atestado criptográfico C7 continua separado desta decisão e precisa de teste próprio. O SEB oficial não deve ser descrito como atestado equivalente ao app próprio.
- A documentação por si só não confirma que a mudança está integrada no checkout, publicada ou configurada no ambiente. Atualizar esse status junto com o quadro de tarefas quando houver prova de integração.

## Critérios de aceite

- Abrir o `.seb` de uma tentativa chega às instruções dessa mesma tentativa, não à home.
- Login e cadastro retornam às instruções da mesma tentativa.
- `returnTo` externo ou malformado não redireciona para fora do site.
- Usuário diferente não acessa tentativa alheia, mesmo conhecendo o identificador.
- Tentativas enviadas/desclassificadas não mostram ação para reiniciar.
- E2E cobre desktop e mobile; capturas de tela conferem a página de instruções e o estado após autenticar.
