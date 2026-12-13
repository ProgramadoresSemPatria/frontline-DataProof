/**
 * Catálogo das trilhas (P25). Versionado: mudar conteúdo de uma trilha publicada exige nova `version`.
 * Os blocos descrevem os assuntos de cada trilha.
 */
export const TRACK_IDS = ['data-engineer', 'full-stack', 'ai-engineer'] as const;
export type TrackId = (typeof TRACK_IDS)[number];

export type Block = {
  id: string;
  title: string;
  objective: string;
  prerequisites: string[];
};

export type Track = {
  id: TrackId;
  version: number;
  title: string;
  summary: string;
  /** Estado da trilha no produto. Só `available` permite iniciar tentativa. */
  status: 'available' | 'in-preparation';
  challenge: string;
  /** A tentativa enviada abre a entrevista com IA, que compõe a decisão. */
  defense: boolean;
  blocks: Block[];
};

export const TRACKS: readonly Track[] = [
  {
    id: 'data-engineer',
    version: 1,
    title: 'Data Engineer',
    summary: 'Ingestão, qualidade, modelagem e pipelines reexecutáveis.',
    status: 'available',
    defense: true,
    challenge: 'Pipeline de vendas com dados inválidos e duplicados, reexecutável sem duplicar registros.',
    blocks: [
      { id: 'de-ingestao', title: 'Ingestão e formatos de dados', objective: 'Ler CSV com tipos explícitos e tratar linhas malformadas sem perder rastreabilidade.', prerequisites: [] },
      { id: 'de-qualidade', title: 'Qualidade e deduplicação', objective: 'Definir regras de validade, chave natural e deduplicação determinística.', prerequisites: ['de-ingestao'] },
      { id: 'de-modelagem', title: 'Modelagem e consultas', objective: 'Modelar fatos e dimensões e escrever agregações corretas.', prerequisites: ['de-qualidade'] },
      { id: 'de-idempotencia', title: 'Reexecução e idempotência', objective: 'Reprocessar o mesmo lote sem duplicar nem perder dados.', prerequisites: ['de-modelagem'] },
    ],
  },
  {
    id: 'full-stack',
    version: 1,
    title: 'Full Stack Engineer',
    summary: 'Aplicação web com autenticação, permissões e persistência.',
    status: 'available',
    defense: true,
    challenge: 'Sistema de tarefas com autenticação e isolamento entre usuários.',
    blocks: [
      { id: 'fs-http', title: 'HTTP, APIs e validação', objective: 'Projetar rotas com validação de entrada e erros claros.', prerequisites: [] },
      { id: 'fs-auth', title: 'Autenticação e autorização', objective: 'Proteger rotas e impedir acesso entre usuários.', prerequisites: ['fs-http'] },
      { id: 'fs-dados', title: 'Persistência', objective: 'Modelar dados e garantir consistência.', prerequisites: ['fs-http'] },
      { id: 'fs-interface', title: 'Interface e testes', objective: 'Construir telas acessíveis e testá-las de ponta a ponta.', prerequisites: ['fs-auth'] },
    ],
  },
  {
    id: 'ai-engineer',
    version: 1,
    title: 'AI Engineer',
    summary: 'Perguntas sobre documentos com respostas fundamentadas.',
    status: 'available',
    defense: true,
    challenge: 'Respostas com fontes sobre documentos, reconhecendo quando não há resposta.',
    blocks: [
      { id: 'ai-llm', title: 'Modelos de linguagem na prática', objective: 'Usar LLMs com saída estruturada e limites de custo.', prerequisites: [] },
      { id: 'ai-rag', title: 'Recuperação e fundamentação', objective: 'Recuperar trechos relevantes e citar fontes.', prerequisites: ['ai-llm'] },
      { id: 'ai-avaliacao', title: 'Avaliação de qualidade', objective: 'Medir fundamentação, ausência de resposta, custo e latência.', prerequisites: ['ai-rag'] },
    ],
  },
];

export const getTrack = (id: string) => TRACKS.find(t => t.id === id) ?? null;
/** Perfis com entrevista definidos no catálogo, não por trilha no código. */
export const hasDefense = (id: string) => getTrack(id)?.defense === true;
export const getBlock = (track: Track, blockId: string) => track.blocks.find(b => b.id === blockId) ?? null;
