/**
 * Tipos do motor de conformidade de jornada e da calculadora financeira.
 * Nenhum destes módulos depende de React: são TypeScript puro e testável.
 */

export type PhaseId = 'anterior' | 'transicao' | 'definitiva';

export interface LegalPhase {
  id: PhaseId;
  label: string;
  period: string;
  /** Limite semanal ordinário, em minutos. */
  weeklyLimitMin: number;
  /** Limite diário ordinário, em minutos. */
  dailyLimitMin: number;
  /** Limite diário admitido sem CCT/ACT em contrário (na transição, 8h24). */
  dailyLimitNoCctMin: number;
  /** Repousos semanais remunerados exigidos por semana. */
  rsrPerWeek: number;
  /** Divisor padrão do salário-hora. */
  divisor: number;
  /** Acréscimo de RSR do trabalhador avulso (fração). */
  avulsoRsrPct: number | null;
}

export type RegimeId =
  | 'fixa'
  | '6x1'
  | '12x36'
  | 'turno'
  | 'parcial'
  | 'alta'
  | 'personalizada';

export type Sector = 'comercio' | 'demais';
export type NightRegime = 'urbano' | 'rural_lavoura' | 'rural_pecuaria' | 'portuario';
export type Modality = 'mensalista' | 'horista' | 'comissionista' | 'avulso';

/** Um dia do ciclo. Horários em "HH:MM"; saída menor ou igual à entrada = jornada que vira o dia. */
export interface DayEntry {
  work: boolean;
  start: string;
  breakStart: string;
  breakEnd: string;
  end: string;
}

export interface ScheduleInput {
  /** Data de referência (AAAA-MM-DD). Define a fase legal aplicável. */
  referenceDate: string;
  regime: RegimeId;
  /**
   * Ciclo da escala. Com 7, 14, 21 ou 28 dias o índice 0 é uma segunda-feira;
   * com outros tamanhos (ex.: 2 dias na 12x36) o índice 0 é o dia 1º do mês de referência.
   */
  cycle: DayEntry[];
  sector: Sector;
  /** Empregada mulher (art. 386 da CLT). */
  female: boolean;
  nightRegime: NightRegime;
  modality: Modality;

  /** CCT/ACT que mantém o teto diário de 8h na transição (afasta as 8h24). */
  cctRestritivaDiaria: boolean;
  /** Acordo de compensação semanal de jornada (art. 59, § 6º, CLT). */
  acordoCompensacao: boolean;
  /** CCT/ACT reduzindo o intervalo intrajornada para 30 min (art. 611-A, III, CLT). */
  cctIntervalo30: boolean;
  /** CCT/ACT prevendo compensação de RSR aferida no mês-calendário. */
  cctCompensacaoRsr: boolean;
  /** CCT/ACT elevando o turno ininterrupto para até 8h. */
  cctTurno8h: boolean;

  /** Atividade insalubre. */
  insalubre: boolean;
  /** Autorização em CCT/ACT ou da chefia de SST da Inspeção do Trabalho. */
  autorizacaoInsalubre: boolean;

  /** Tempo parcial: horas semanais contratadas. */
  partialContractHours: number;

  /** Alta remuneração: diploma de nível superior. */
  diplomaSuperior: boolean;
  /** Alta remuneração: há controle de jornada (liberalidade ou CCT/ACT). */
  controleJornada: boolean;
  salarioMensal: number;
  tetoRgps: number;

  /** 12x36: computar as 12h cheias do plantão (intervalo indenizado ou computado). */
  count12x36Span: boolean;
  /** Computar a hora noturna reduzida (52min30s) na duração da jornada urbana. */
  computeFicta: boolean;
  /** Desconsiderar excedentes diários de até 10 minutos (art. 58, § 1º, CLT). */
  applyTolerance: boolean;
}

export type Severity = 'ok' | 'info' | 'warning' | 'violation';
export type Status = 'conforme' | 'ressalva' | 'irregular';

/** Um achado do diagnóstico, com redação para o cliente e redação técnica. */
export interface Finding {
  id: string;
  severity: Severity;
  title: string;
  client: string;
  legal: string;
  refs: string[];
}

/** Quantidades mensais (em horas) que alimentam a calculadora financeira. */
export interface Quantities {
  heDiurnas: number;
  heNoturnas: number;
  rsrTrabalhado: number;
  /** Horas noturnas (já com a redução ficta), excluídas as que são horas extras noturnas. */
  noturnas: number;
  intrajornada: number;
  interjornada: number;
}

export interface Metrics {
  cycleDays: number;
  workDaysPerCycle: number;
  avgWeeklyMin: number;
  maxDailyMin: number;
  rsrPerWeekAvg: number;
  minRestMin: number | null;
  weeklyLimitMin: number;
  dailyLimitMin: number;
  /** Horas extras médias por semana (minutos). */
  weeklyOvertimeMin: number;
}

/** Linha da tabela de regras: cada limite com o valor aplicado e a sua fonte. */
export interface RuleRow {
  regra: string;
  valor: string;
  fonte: string;
}

export interface AnalysisResult {
  phase: LegalPhase;
  status: Status;
  /** Achados que definem o diagnóstico (ok, warning, violation). */
  findings: Finding[];
  /** Notas informativas, que não alteram o diagnóstico. */
  notes: Finding[];
  metrics: Metrics;
  quantities: Quantities;
  suggestedDivisor: number;
  /** Duração computada de cada dia do ciclo, em minutos (0 = folga). */
  dailyMinutes: number[];
  /** Alertas de cada dia do ciclo, exibidos junto ao campo preenchido. */
  dayIssues: string[][];
  /** Tabela das regras efetivamente aplicadas, com a respectiva fonte. */
  rules: RuleRow[];
}

// ---------- Calculadora financeira ----------

export interface FinancialInput {
  salario: number;
  /** Adicionais habituais que integram a base (insalubridade, periculosidade etc.). */
  adicionaisHabituais: number;
  modalidade: Modality;
  divisor: number;
  /** Fração: 0.5 = 50%. */
  adicionalHE: number;
  /** Fração: 0.2 = 20%. */
  adicionalNoturno: number;
  meses: number;
  incluirMulta40: boolean;
  /** Tema Repetitivo 9 do TST / OJ 394 da SDI-1 (nova redação). */
  tema9: boolean;
  /** Horas extras calculadas só sobre o salário básico (portuários, OJ 60, II, da SDI-1 do TST). */
  heSomenteSalarioBasico?: boolean;
  quantities: Quantities;
}

export type Natureza = 'salarial' | 'indenizatoria' | 'reflexo';

export interface VerbaLine {
  id: string;
  label: string;
  natureza: Natureza;
  horas: number | null;
  valorMensal: number;
  formula: string;
  fundamento: string;
}

export interface FinancialResult {
  valorHora: number;
  linhas: VerbaLine[];
  totalPrincipal: number;
  totalReflexos: number;
  totalIndenizatorio: number;
  totalMensal: number;
  totalPeriodo: number;
  comparativoDivisor: { divisor: number; valorHora: number; ganhoPct: number }[];
}
