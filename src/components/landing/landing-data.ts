import { DEFAULT_POLICY } from '@/domain/scoring';
import { TRACKS, type TrackId } from '@/domain/tracks';
import type { IconName } from './Icons';

export type PreviewKpi = {
  label: string;
  value: string;
  delta: string;
  tone?: 'mint' | 'warn' | 'bad';
};

export type PreviewSimulation = {
  buttonLabel: string;
  resetLabel: string;
  toastText: string;
  status: string;
  done: boolean;
  heading: string;
  kpis: readonly [PreviewKpi, PreviewKpi, PreviewKpi, PreviewKpi];
  chartLabel: string;
  chartTotal: string;
  points: readonly number[];
  finding: string;
  findingTone?: 'mint' | 'bad';
};

export type PreviewReport = {
  id: string;
  step: string;
  label: string;
  title: string;
  status: string;
  done: boolean;
  live?: boolean;
  heading: string;
  kpis: readonly [PreviewKpi, PreviewKpi, PreviewKpi, PreviewKpi];
  chartLabel: string;
  chartTotal: string;
  points: readonly number[];
  finding: string;
  simulation?: PreviewSimulation;
};

export const PREVIEW_REPORTS: readonly PreviewReport[] = [
  {
    id: 'pipeline',
    step: '01',
    label: 'Variante e correção',
    title: 'Avaliação determinística · Data Engineer',
    status: 'Servidor · lote único #A9F2',
    done: false,
    heading: 'Saídas verificadas sem gabarito no cliente',
    kpis: [
      { label: 'Funcionamento', value: `${DEFAULT_POLICY.weights.functionality}/${DEFAULT_POLICY.weights.functionality}`, delta: 'Idempotência OK', tone: 'mint' },
      { label: 'Qualidade', value: `13/${DEFAULT_POLICY.weights.quality}`, delta: 'Revisão de código', tone: 'mint' },
      { label: 'Defesa IA', value: `14/${DEFAULT_POLICY.weights.defense}`, delta: 'Coerência 94%', tone: 'mint' },
      { label: 'Nota final', value: '96/100', delta: `Corte ${DEFAULT_POLICY.passScore}/100`, tone: 'mint' },
    ],
    chartLabel: 'Bateria de testes do lote · execução 1 e reexecução',
    chartTotal: '14/14 verificações',
    points: [94, 86, 80, 72, 68, 58, 52, 46, 38, 30, 24, 18, 10, 6],
    finding: 'Execução 1 e reexecução idempotente passaram sem duplicar registros na variante exclusiva do candidato.',
    simulation: {
      buttonLabel: 'Simular duplicação na reexecução',
      resetLabel: 'Restaurar saída idempotente',
      toastText: 'Critério crítico falhou: reexecução duplicou registros e bloqueou a aprovação.',
      status: 'Reprovado · critério crítico',
      done: true,
      heading: 'Falha crítica detectada na reexecução',
      kpis: [
        { label: 'Funcionamento', value: '0/50', delta: 'Duplicou registros', tone: 'bad' },
        { label: 'Qualidade', value: `13/${DEFAULT_POLICY.weights.quality}`, delta: 'Insuficiente isolado', tone: 'warn' },
        { label: 'Defesa IA', value: `14/${DEFAULT_POLICY.weights.defense}`, delta: 'Não compensa falha', tone: 'warn' },
        { label: 'Decisão', value: 'Reprovado', delta: 'Requisito crítico', tone: 'bad' },
      ],
      chartLabel: 'Bateria de testes do lote · divergência na reexecução',
      chartTotal: 'Falha em idempotência',
      points: [18, 22, 20, 26, 28, 34, 42, 54, 66, 78, 86, 94, 104, 112],
      finding: 'O critério crítico prevalece sobre a soma: reprocessar o lote gerou linhas duplicadas em clean.csv.',
      findingTone: 'bad',
    },
  },
  {
    id: 'integrity',
    step: '02',
    label: 'Antifraude ao vivo',
    title: 'Modo prova · MediaPipe + Sessão única',
    status: 'Ativo · tela cheia travada',
    done: false,
    live: true,
    heading: 'Telemetria contínua sem enviar vídeo',
    kpis: [
      { label: 'Índice', value: '100/100', delta: 'Sessão íntegra', tone: 'mint' },
      { label: 'Câmera local', value: '1 rosto', delta: 'MediaPipe WASM', tone: 'mint' },
      { label: 'Sessão', value: 'Única', delta: 'Trava no servidor', tone: 'mint' },
      { label: 'Colar', value: 'Bloqueado', delta: 'Eventos auditados', tone: 'mint' },
    ],
    chartLabel: 'Índice de integridade · batimento a cada 10 s',
    chartTotal: '0 alertas críticos',
    points: [24, 22, 20, 22, 18, 20, 16, 18, 15, 16, 14, 15, 12, 10],
    finding: 'Consentimento LGPD aceito, tela cheia ativa e nenhum evento anômalo registrado até agora.',
    simulation: {
      buttonLabel: 'Simular 2º rosto na câmera',
      resetLabel: 'Voltar para sessão limpa',
      toastText: 'Alerta dois_rostos capturado localmente e enviado ao painel admin com evidência.',
      status: 'Alerta · dois_rostos detectado',
      done: false,
      heading: 'Evento forte capturado em tempo real',
      kpis: [
        { label: 'Índice', value: '72/100', delta: '-28 pts · risco alto', tone: 'bad' },
        { label: 'Câmera local', value: '2 rostos', delta: 'Foto salva p/ admin', tone: 'bad' },
        { label: 'Evidência', value: 'Anexada', delta: 'Restrita ao admin', tone: 'warn' },
        { label: 'Contestação', value: 'Disponível', delta: 'Revisão humana', tone: 'mint' },
      ],
      chartLabel: 'Índice de integridade · queda registrada no evento',
      chartTotal: '1 alerta forte',
      points: [16, 16, 18, 18, 20, 22, 24, 58, 76, 84, 88, 92, 96, 98],
      finding: 'Evento dois_rostos registrado no servidor com timestamp e evidência visível apenas ao administrador.',
      findingTone: 'bad',
    },
  },
  {
    id: 'defense',
    step: '03',
    label: 'Defesa com IA',
    title: 'Entrevista técnica sobre a entrega',
    status: 'Rubrica · cruzando código e resposta',
    done: true,
    heading: 'Perguntas sobre o código do próprio aluno',
    kpis: [
      { label: 'Perguntas', value: '2/2', delta: 'Adaptadas ao lote', tone: 'mint' },
      { label: 'Peso defesa', value: `${DEFAULT_POLICY.weights.defense} pts`, delta: 'Mínimo 50%', tone: 'mint' },
      { label: 'Mínimo prático', value: '50%', delta: 'Sem aprovação só oral', tone: 'mint' },
      { label: 'Decisão', value: 'Justificada', delta: 'Com trechos', tone: 'mint' },
    ],
    chartLabel: 'Aderência à rubrica · entendimento, trade-offs e depuração',
    chartTotal: 'Coerência verificada',
    points: [84, 78, 72, 66, 60, 56, 48, 44, 36, 30, 26, 20, 16, 12],
    finding: 'Pergunta gerada a partir da entrega: "Por que sua deduplicação preservou o último timestamp por order_id?"',
  },
  {
    id: 'exam-app',
    step: '04',
    label: 'DataProof Exam',
    title: 'App próprio · fork Safe Exam Browser (MPL 2.0)',
    status: 'Desktop · bloqueio rígido',
    done: true,
    heading: 'Camada nativa para provas de certificação',
    kpis: [
      { label: 'Modo', value: 'Quiosque', delta: 'Sem Alt+Tab / abas', tone: 'mint' },
      { label: 'Validação', value: 'Chave SEB', delta: 'Conferida no servidor', tone: 'mint' },
      { label: 'Base legal', value: 'MPL 2.0', delta: 'Créditos ETH Zürich', tone: 'mint' },
      { label: 'Credencial', value: 'Em dev', delta: 'Open Badge 3.0*', tone: 'warn' },
    ],
    chartLabel: 'Cobertura antifraude · navegador + binário desktop',
    chartTotal: '2 camadas somadas',
    points: [74, 70, 64, 58, 52, 48, 42, 36, 30, 24, 20, 14, 10, 8],
    finding: 'Enquanto o navegador cobre treino e modo prova, o DataProof Exam trava o sistema operacional em certificações.',
  },
];

export const HERO_HIGHLIGHTS: readonly string[] = [
  '3 trilhas de engenharia',
  `Política ${DEFAULT_POLICY.weights.functionality}/${DEFAULT_POLICY.weights.quality}/${DEFAULT_POLICY.weights.defense} no servidor`,
  'MediaPipe + Fork DataProof Exam',
];

export const TECH_STACK: readonly { name: string; icon: IconName }[] = [
  { name: 'Next.js 16', icon: 'layers' },
  { name: 'TypeScript', icon: 'code' },
  { name: 'MongoDB', icon: 'database' },
  { name: 'MediaPipe WASM', icon: 'eye' },
  { name: 'Playwright E2E', icon: 'terminal' },
  { name: 'DataProof Exam · MPL 2.0', icon: 'shield-check' },
];

export const TRACK_ICON: Record<TrackId, IconName> = {
  'data-engineer': 'database',
  'full-stack': 'layers',
  'ai-engineer': 'cpu',
};

export const TRACK_BADGE_META: Record<
  TrackId,
  {
    short: string;
    roleA: string;
    roleB: string;
    variantCode: string;
    blocksLabel: string;
    statusLabel: string;
  }
> = {
  'data-engineer': {
    short: 'Data Engineer',
    roleA: 'Data',
    roleB: 'Engineer',
    variantCode: 'DE-V1 · DISPONÍVEL NA DEMO',
    blocksLabel: `${TRACKS[0].blocks.length} blocos`,
    statusLabel: 'Disponível',
  },
  'full-stack': {
    short: 'Full Stack',
    roleA: 'Full Stack',
    roleB: 'Engineer',
    variantCode: 'FS-V1 · DISPONÍVEL NA DEMO',
    blocksLabel: `${TRACKS[1].blocks.length} blocos`,
    statusLabel: 'Disponível',
  },
  'ai-engineer': {
    short: 'AI Engineer',
    roleA: 'AI',
    roleB: 'Engineer',
    variantCode: 'AI-V1 · DISPONÍVEL NA DEMO',
    blocksLabel: `${TRACKS[2].blocks.length} blocos`,
    statusLabel: 'Disponível',
  },
};

export type VerifyState = 'valid' | 'tampered' | 'revoked';

export const VERIFY_STATES: Record<
  VerifyState,
  {
    label: string;
    pill: string;
    tone: 'mint' | 'amber' | 'red';
    detail: string;
  }
> = {
  valid: {
    label: 'Válido',
    pill: 'PRÉVIA · VÁLIDO',
    tone: 'mint',
    detail: 'Prévia do fluxo planejado: assinatura íntegra e credencial ativa na verificação pública.',
  },
  tampered: {
    label: 'Adulterado',
    pill: 'PRÉVIA · ADULTERADO',
    tone: 'amber',
    detail: 'Qualquer alteração no payload invalida o hash na verificação pública.',
  },
  revoked: {
    label: 'Revogado',
    pill: 'PRÉVIA · REVOGADO',
    tone: 'red',
    detail: 'Revogação auditada pelo emissor aparece imediatamente ao recarregar a verificação.',
  },
};

export const INTEGRITY_LAYERS: readonly {
  id: string;
  label: string;
  icon: IconName;
  detail: string;
}[] = [
  {
    id: 'fullscreen',
    label: 'Tela cheia',
    icon: 'maximize',
    detail: 'Sair da tela cheia pausa a prova, oculta o enunciado e registra o evento no servidor.',
  },
  {
    id: 'clipboard',
    label: 'Bloqueio colar',
    icon: 'lock',
    detail: 'Copiar, colar e menu de contexto bloqueados na área do desafio.',
  },
  {
    id: 'session',
    label: 'Sessão única',
    icon: 'key',
    detail: 'Trava no servidor e entre abas: abrir segunda sessão derruba a anterior na hora.',
  },
  {
    id: 'camera',
    label: 'MediaPipe',
    icon: 'eye',
    detail: 'Detecta rosto ausente ou dois rostos localmente via WASM sem stream de vídeo.',
  },
  {
    id: 'audio',
    label: 'Microfone',
    icon: 'mic',
    detail: 'Monitora atividade vocal no navegador sem gravar áudio contínuo por padrão.',
  },
  {
    id: 'lgpd',
    label: 'Termo LGPD',
    icon: 'file-text',
    detail: 'Consentimento explícito com versão do termo obrigatório antes de liberar a prova.',
  },
  {
    id: 'seb',
    label: 'DataProof Exam',
    icon: 'monitor',
    detail: 'Fork do Safe Exam Browser (MPL 2.0) com marca DataProof e bloqueio do sistema.',
  },
  {
    id: 'review',
    label: 'Revisão humana',
    icon: 'users',
    detail: 'Toda decisão registra evidência e permite contestação humana (LGPD art. 20).',
  },
];

export const POLICY_CHIPS: readonly { id: string; label: string; note: string }[] = [
  {
    id: 'func',
    label: `Funcionamento · ${DEFAULT_POLICY.weights.functionality}`,
    note: `Peso ${DEFAULT_POLICY.weights.functionality}/80: testes determinísticos no servidor com mínimo obrigatório de 50% e critérios críticos.`,
  },
  {
    id: 'qual',
    label: `Qualidade · ${DEFAULT_POLICY.weights.quality}`,
    note: `Peso ${DEFAULT_POLICY.weights.quality}/80: revisão técnica estrutural sobre clareza, robustez e tratamento de falhas.`,
  },
  {
    id: 'def',
    label: `Defesa IA · ${DEFAULT_POLICY.weights.defense}`,
    note: `Peso ${DEFAULT_POLICY.weights.defense}/80: perguntas sobre o código e a variante única do candidato, avaliadas por rubrica.`,
  },
  {
    id: 'cut',
    label: `Corte · ${DEFAULT_POLICY.passScore}/100`,
    note: `Nota normalizada (pontos ÷ 80 × 100). Aprovação exige ${DEFAULT_POLICY.passScore}/100, mínimo de 50% por componente e 0 falhas críticas.`,
  },
  {
    id: 'videos',
    label: 'Vídeos · 0 pts',
    note: 'Blocos de estudo com vídeos são autodeclarados e nunca somam pontos na nota final.',
  },
  {
    id: 'recruiter',
    label: 'Entrevista · Formativa',
    note: 'Entrevista simulada com recrutador por IA é opcional, privada e nunca altera elegibilidade.',
  },
];

export const DEMO_SCRIPT_STAGES: readonly { step: string; time: string; label: string }[] = [
  { step: '01', time: '15s', label: 'Escolher perfil Data Engineer entre as 3 trilhas' },
  { step: '02', time: '30s', label: 'Lote único + modo prova + alerta MediaPipe ao vivo' },
  { step: '03', time: '60s', label: 'Correção determinística + defesa técnica com IA' },
  { step: '04', time: '45s', label: 'Verificação pública de credencial e revogação*' },
  { step: '05', time: '30s', label: 'Abertura bloqueada no app DataProof Exam (fork SEB)' },
];

export type CompareCell = boolean | string;

export const COMPARE_ROWS: readonly {
  feature: string;
  traditional: CompareCell;
  browserMode: CompareCell;
  examApp: CompareCell;
}[] = [
  {
    feature: 'Variante única de dados por tentativa',
    traditional: false,
    browserMode: true,
    examApp: true,
  },
  {
    feature: 'Correção determinística no servidor (50/15/15)',
    traditional: false,
    browserMode: true,
    examApp: true,
  },
  {
    feature: 'Defesa técnica sobre o próprio código entregue',
    traditional: false,
    browserMode: true,
    examApp: true,
  },
  {
    feature: 'Tela cheia, bloqueio de colar e MediaPipe local',
    traditional: false,
    browserMode: true,
    examApp: true,
  },
  {
    feature: 'Bloqueio de Alt+Tab, VM, captura e acesso remoto',
    traditional: false,
    browserMode: 'Parcial',
    examApp: true,
  },
  {
    feature: 'Evidência auditável e revisão humana (LGPD art. 20)',
    traditional: false,
    browserMode: true,
    examApp: true,
  },
];

export type RoadmapStatus = 'done' | 'now' | 'next';

export type RoadmapPhase = {
  id: string;
  phase: string;
  window: string;
  status: RoadmapStatus;
  tags: readonly { label: string; tone: 'mint' | 'sky' | 'amber' }[];
  title: string;
  description: string;
  deliverables: readonly string[];
};

export const ROADMAP_PHASES: readonly RoadmapPhase[] = [
  {
    id: 'fase-1',
    phase: 'Fase 01',
    window: 'Já roda hoje',
    status: 'done',
    tags: [
      { label: 'Concluído', tone: 'mint' },
      { label: 'Base do MVP', tone: 'sky' },
    ],
    title: 'Fundação, Data Engineer e modo prova no navegador',
    description:
      'Núcleo funcional rodando de ponta a ponta com isolamento de usuários, política de nota aprovada no servidor e telemetria antifraude local.',
    deliverables: [
      'Política 50/15/15 aprovada (corte 75/100, mínimo de 50% por componente e 0 testes por bloco)',
      'Trilha Data Engineer com lote exclusivo por tentativa e validação de idempotência na reexecução',
      'Consentimento LGPD, tela cheia obrigatória, bloqueio de colar, sessão única e alertas MediaPipe',
      'Painel administrativo de integridade com índice de risco e evidências restritas ao admin',
    ],
  },
  {
    id: 'fase-2',
    phase: 'Fase 02',
    window: 'Sprint Hackathon',
    status: 'now',
    tags: [
      { label: 'Em andamento', tone: 'sky' },
      { label: '5 frentes', tone: 'mint' },
    ],
    title: 'Defesa técnica com IA, 3 perfis e DataProof Exam',
    description:
      'Integração das cinco frentes paralelas para a demonstração completa: avaliação de código + saída, defesa autoral e bloqueio nativo no desktop.',
    deliverables: [
      'Envio de código + saída com revisão técnica por IA nas trilhas Data, Full Stack e AI Engineer',
      'Defesa em áudio sobre a entrega do candidato, rubrica justificada e fluxo de contestação humana',
      'Fork DataProof Exam para Windows (base Safe Exam Browser, MPL 2.0) com validação no servidor',
      'Protótipo de verificação pública /verify com QR Code, assinatura Ed25519 e revogação ao vivo',
    ],
  },
  {
    id: 'fase-3',
    phase: 'Fase 03',
    window: 'Validação MVP',
    status: 'next',
    tags: [
      { label: 'Próxima fase', tone: 'amber' },
      { label: 'Credencial', tone: 'sky' },
    ],
    title: 'Open Badge 3.0 validado e execução isolada em fila',
    description:
      'Fechamento dos requisitos de produção antes de liberar a emissão oficial de certificados verificáveis.',
    deliverables: [
      'Validação independente da especificação Open Badge 3.0 e emissão idempotente com chave fora do banco',
      'Entrega por commit fixo, executor isolado (limites de CPU, memória e rede) e fila recuperável',
      'Ciclo de vida completo da credencial: rotação de chaves, revogação auditada e compartilhamento',
    ],
  },
  {
    id: 'fase-4',
    phase: 'Fase 04',
    window: 'Escala',
    status: 'next',
    tags: [
      { label: 'Pós-MVP', tone: 'amber' },
      { label: 'Carreira', tone: 'mint' },
    ],
    title: 'App assinado (Windows/macOS) e entrevista formativa',
    description:
      'Distribuição sem avisos de sistema operacional, lista remota de processos proibidos e preparação profissional opcional.',
    deliverables: [
      'Assinatura de código Windows e notarização macOS do DataProof Exam com atualização automática',
      'Lista remota de programas proibidos, bloqueio de câmera virtual, segundo monitor e acesso remoto',
      'Entrevista simulada com recrutador por IA (privada, formativa, sem nota e sem bloquear certificado)',
    ],
  },
];

export const PROOF_STATS: readonly { value: number; prefix?: string; suffix?: string; label: string }[] = [
  { value: DEFAULT_POLICY.passScore, suffix: '/100', label: 'nota de corte aprovada' },
  { value: DEFAULT_POLICY.weights.functionality, suffix: ' pts', label: 'peso do funcionamento prático' },
  { value: 50, suffix: '%', label: 'mínimo por componente' },
  { value: 2, suffix: ' camadas', label: 'navegador + DataProof Exam' },
];

export const FAQ_ITEMS: readonly { q: string; a: string }[] = [
  {
    q: 'Por que o DataProof não usa provas de múltipla escolha?',
    a: 'Questões teóricas e estáticas são facilmente respondidas por IA genérica. No DataProof, cada tentativa recebe uma variante própria, exige entrega prática validada de forma determinística no servidor e combina funcionamento (50 pts), qualidade técnica (15 pts) e defesa sobre o código entregue (15 pts).',
  },
  {
    q: 'Qual a diferença entre rodar no navegador e no DataProof Exam?',
    a: 'No navegador comum, o candidato já conta com consentimento LGPD, tela cheia obrigatória, sessão única, bloqueio de colar e alertas locais via MediaPipe — ideal para prática e demonstração sem instalação. Para certificação rígida, o DataProof Exam (fork do Safe Exam Browser sob licença MPL 2.0) acrescenta modo quiosque, bloqueio de troca de janela e validação de chave do exame no servidor.',
  },
  {
    q: 'Os certificados Open Badge 3.0 já estão sendo emitidos nesta versão?',
    a: 'Não. Esta é uma versão em desenvolvimento: a emissão de certificados permanece desabilitada até a validação independente do modelo Open Badge 3.0 e da assinatura criptográfica prevista no backlog. As telas de verificação exibidas na landing page são prévias interativas do fluxo.',
  },
  {
    q: 'Um alerta automático de câmera ou IA reprova o candidato sozinho?',
    a: 'Não sem transparência e contestação. Sinais fracos isolados apenas somam risco; toda decisão registra política, motivo e evidência, e o candidato tem direito garantido a contestação com revisão humana (art. 20 da LGPD).',
  },
];
