/**
 * MOTOR DE CONFORMIDADE LEGAL
 * ---------------------------------------------------------------------------
 * Recebe uma escala (ciclo de dias) e devolve o diagnóstico jurídico, as
 * métricas e as quantidades de horas que alimentam a calculadora financeira.
 *
 * Marcos normativos de 2026 (EC nº 141/2026, Decreto nº 13.173/2026, Portarias
 * MTE nº 2.041/2026 e nº 2.184/2026, ADI nº 8.041/STF): parametrizados conforme
 * a especificação técnica fornecida pelo escritório. Todos os números ficam
 * concentrados em PHASES e nas constantes abaixo, para que qualquer ajuste de
 * redação oficial seja feito em um único ponto.
 *
 * Critérios de apuração adotados (documentados porque afetam o resultado):
 *  1. Horas extras: excedente diário + excedente semanal sobre o saldo, sem
 *     contagem em duplicidade da mesma hora.
 *  2. RSR: conta-se um repouso para cada bloco de 24h consecutivas contido em
 *     um intervalo entre jornadas que abranja ao menos um dia sem início de
 *     trabalho.
 *  3. Interjornada: 11h entre jornadas comuns; 35h com um RSR; 59h com dois
 *     RSR consecutivos (art. 66 CLT, Súmula 110 TST).
 *  4. RSR suprimido: presume-se trabalhado, no repouso faltante, o dia mais
 *     curto da semana (critério conservador). Essas horas são retiradas do
 *     excedente semanal para não pagar duas vezes o mesmo tempo.
 *  5. Regimes de média (12x36, turnos de revezamento e ciclos que não são
 *     múltiplos de 7 dias): o limite semanal e os RSR são aferidos pela média.
 */
import type {
  AnalysisResult,
  DayEntry,
  Finding,
  LegalPhase,
  NightRegime,
  PhaseId,
  Quantities,
  RuleRow,
  ScheduleInput,
  Severity,
  Status,
} from './types';

const DAY = 1440;
const H = 60;
const EPS = 1e-6;

/** Fator da hora noturna urbana reduzida: 60 / 52,5. */
export const FICTA_FACTOR = 60 / 52.5;
/** Semanas por mês usadas na projeção (30 / 7), coerentes com os divisores 220/210/200. */
export const DAYS_PER_MONTH = 30;

export const PHASES: Record<PhaseId, LegalPhase> = {
  anterior: {
    id: 'anterior',
    label: 'Regra anterior',
    period: 'até 15/12/2026',
    weeklyLimitMin: 44 * H,
    dailyLimitMin: 8 * H,
    dailyLimitNoCctMin: 8 * H,
    rsrPerWeek: 1,
    divisor: 220,
    avulsoRsrPct: null,
  },
  transicao: {
    id: 'transicao',
    label: 'Transição (1ª fase da EC 141/2026)',
    period: '16/12/2026 a 15/12/2027',
    weeklyLimitMin: 42 * H,
    dailyLimitMin: 8 * H,
    dailyLimitNoCctMin: 8 * H + 24,
    rsrPerWeek: 2,
    divisor: 210,
    avulsoRsrPct: 0.1905,
  },
  definitiva: {
    id: 'definitiva',
    label: 'Regra definitiva',
    period: 'a partir de 16/12/2027',
    weeklyLimitMin: 40 * H,
    dailyLimitMin: 8 * H,
    dailyLimitNoCctMin: 8 * H,
    rsrPerWeek: 2,
    divisor: 200,
    avulsoRsrPct: 0.2,
  },
};

/** Fase legal aplicável a uma data ISO (AAAA-MM-DD). */
export function phaseForDate(iso: string): LegalPhase {
  if (iso <= '2026-12-15') return PHASES.anterior;
  if (iso <= '2027-12-15') return PHASES.transicao;
  return PHASES.definitiva;
}

export function toMin(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** 504 -> "8h24". */
export function fmtMin(min: number): string {
  const r = Math.round(min);
  const h = Math.floor(Math.abs(r) / 60);
  const m = Math.abs(r) % 60;
  return `${r < 0 ? '-' : ''}${h}h${m ? String(m).padStart(2, '0') : ''}`;
}

/** Janela noturna em minutos a partir de 0h do dia de início. */
export function nightWindow(regime: NightRegime): [number, number] {
  if (regime === 'rural_lavoura') return [21 * H, 29 * H];
  if (regime === 'rural_pecuaria') return [20 * H, 28 * H];
  // Regime portuário: 19h às 7h, com hora de 60 minutos (Lei nº 4.860/1965, art. 4º; OJ 60, I, SDI-1/TST).
  if (regime === 'portuario') return [19 * H, 31 * H];
  return [22 * H, 29 * H];
}

export function defaultNightAdditional(regime: NightRegime): number {
  // No regime portuário o percentual vem da norma coletiva; 20% é apenas o valor inicial do campo.
  return regime === 'urbano' || regime === 'portuario' ? 0.2 : 0.25;
}

interface Shift {
  day: number;
  start: number;
  end: number;
  segs: [number, number][];
  breakMin: number;
  /** Minutos de relógio efetivamente trabalhados. */
  clock: number;
  /** Minutos de relógio dentro da janela noturna. */
  nightClock: number;
  /** Minutos após o fim da janela noturna em prorrogação (Súmula 60, II, TST). */
  prorrog: number;
  /** Minutos noturnos remunerados com adicional (já com a redução ficta). */
  nightPaid: number;
  /** Duração computada para fins de limite de jornada. */
  counted: number;
}

function overlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

function nightOverlap(a0: number, a1: number, win: [number, number]): number {
  let total = 0;
  for (let d = Math.floor(a0 / DAY) - 1; d <= Math.floor(a1 / DAY); d++) {
    total += overlap(a0, a1, d * DAY + win[0], d * DAY + win[1]);
  }
  return total;
}

function buildShifts(input: ScheduleInput): Shift[] {
  const win = nightWindow(input.nightRegime);
  const factor = input.nightRegime === 'urbano' ? FICTA_FACTOR : 1;
  const shifts: Shift[] = [];
  input.cycle.forEach((d: DayEntry, i) => {
    if (!d.work || !d.start || !d.end) return;
    const start = i * DAY + toMin(d.start);
    let end = i * DAY + toMin(d.end);
    if (end <= start) end += DAY;
    let segs: [number, number][] = [[start, end]];
    let breakMin = 0;
    if (d.breakStart && d.breakEnd && d.breakStart !== d.breakEnd) {
      let bs = i * DAY + toMin(d.breakStart);
      if (bs < start) bs += DAY;
      let be = i * DAY + toMin(d.breakEnd);
      while (be <= bs) be += DAY;
      if (bs >= start && be <= end) {
        segs = [
          [start, bs],
          [be, end],
        ];
        breakMin = be - bs;
      }
    }
    const clock = segs.reduce((s, [a, b]) => s + (b - a), 0);
    const nightClock = segs.reduce((s, [a, b]) => s + nightOverlap(a, b, win), 0);

    // Prorrogação do trabalho noturno: jornada que cobre toda a janela e segue além dela.
    // Na 12x36 a remuneração mensal já abrange as prorrogações (art. 59-A, parágrafo único, CLT).
    let prorrog = 0;
    if (input.regime !== '12x36') {
      for (let dd = Math.floor(start / DAY) - 1; dd <= Math.floor(end / DAY); dd++) {
        const w0 = dd * DAY + win[0];
        const w1 = dd * DAY + win[1];
        if (start <= w0 && end > w1) {
          prorrog += segs.reduce((s, [a, b]) => s + overlap(a, b, w1, end), 0);
        }
      }
    }
    const nightPaid = nightClock * factor + prorrog;
    let counted = clock + (input.computeFicta ? nightClock * (factor - 1) : 0);
    if (input.regime === '12x36') counted = input.count12x36Span ? end - start : clock;
    shifts.push({ day: i, start, end, segs, breakMin, clock, nightClock, prorrog, nightPaid, counted });
  });
  return shifts;
}

/** Fração noturna dos últimos `minutes` de relógio de uma jornada. */
function nightShareOfTail(s: Shift, minutes: number, win: [number, number]): number {
  if (minutes <= 0) return 0;
  let remaining = minutes;
  let night = 0;
  for (let i = s.segs.length - 1; i >= 0 && remaining > 0; i--) {
    const [a, b] = s.segs[i];
    const from = Math.max(a, b - remaining);
    night += nightOverlap(from, b, win);
    if (s.prorrog > 0) night += Math.max(0, b - from - nightOverlap(from, b, win));
    remaining -= b - from;
  }
  return Math.min(1, night / minutes);
}

// ---------- Projeção em calendário (domingos, folgas no mês, dias consecutivos) ----------

function utc(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 86400000);
}

/** True quando o ciclo é alinhado aos dias da semana (índice 0 = segunda-feira). */
export function isWeekAligned(cycleLength: number): boolean {
  return cycleLength % 7 === 0;
}

function calendarProjection(input: ScheduleInput) {
  const L = input.cycle.length;
  const ref = utc(input.referenceDate);
  const first = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), 1));
  const daysInMonth = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() + 1, 0)).getUTCDate();
  const anchor = isWeekAligned(L) ? addDays(first, -((first.getUTCDay() + 6) % 7)) : first;
  const worked = (date: Date) => {
    const diff = Math.round((date.getTime() - anchor.getTime()) / 86400000);
    return input.cycle[((diff % L) + L) % L]?.work ?? false;
  };
  let folgasNoMes = 0;
  for (let i = 0; i < daysInMonth; i++) if (!worked(addDays(first, i))) folgasNoMes++;
  let maxConsecutive = 0;
  let run = 0;
  let maxSundaysWorked = 0;
  let sundayRun = 0;
  let sundaysWorked = 0;
  for (let i = 0; i < 84 + L; i++) {
    const date = addDays(anchor, i);
    const w = worked(date);
    run = w ? run + 1 : 0;
    maxConsecutive = Math.max(maxConsecutive, run);
    if (date.getUTCDay() === 0) {
      sundayRun = w ? sundayRun + 1 : 0;
      if (w) sundaysWorked++;
      maxSundaysWorked = Math.max(maxSundaysWorked, sundayRun);
    }
  }
  return { daysInMonth, folgasNoMes, maxConsecutive, maxSundaysWorked, sundaysWorked };
}

/** Folgas mínimas no mês-calendário para a compensação de RSR por CCT/ACT. */
export function minFolgasNoMes(daysInMonth: number): number {
  return Math.ceil((daysInMonth * 2) / 7);
}

// ---------- Análise principal ----------

export function suggestedDivisor(input: ScheduleInput, phase: LegalPhase): number {
  if (input.regime === 'turno' && !input.cctTurno8h) return 180;
  if (input.regime === 'parcial') return Math.round(input.partialContractHours * 5);
  if (input.regime === '12x36') return Math.min(phase.divisor, 210);
  return phase.divisor;
}

export function analyzeSchedule(input: ScheduleInput): AnalysisResult {
  const phase = phaseForDate(input.referenceDate);
  const L = Math.max(1, input.cycle.length);
  const win = nightWindow(input.nightRegime);
  const shifts = buildShifts(input);
  const findings: Finding[] = [];
  const notes: Finding[] = [];
  const add = (severity: Severity, id: string, title: string, client: string, legal: string, refs: string[]) => {
    (severity === 'info' ? notes : findings).push({ id, severity, title, client, legal, refs });
  };

  const novaRegra = phase.id !== 'anterior';
  const altaSemControle =
    input.regime === 'alta' &&
    input.diplomaSuperior &&
    input.salarioMensal >= 2.5 * input.tetoRgps &&
    !input.controleJornada;

  // ----- Limites aplicáveis -----
  let dailyLimit = phase.dailyLimitMin;
  if (phase.id === 'transicao' && !input.cctRestritivaDiaria) dailyLimit = phase.dailyLimitNoCctMin;
  if (input.acordoCompensacao) dailyLimit = 10 * H;
  if (input.regime === 'turno') dailyLimit = input.cctTurno8h ? 8 * H : 6 * H;
  if (input.regime === '12x36') dailyLimit = 12 * H;
  let weeklyLimit = phase.weeklyLimitMin;
  if (input.regime === 'parcial') weeklyLimit = Math.min(input.partialContractHours, 30) * H;

  const dailyMinutes = input.cycle.map(() => 0);
  shifts.forEach((s) => (dailyMinutes[s.day] = s.counted));
  const totalCounted = shifts.reduce((s, x) => s + x.counted, 0);
  const avgWeeklyMin = Math.round(((totalCounted * 7) / L) * 1000) / 1000;
  const maxDailyMin = shifts.reduce((m, x) => Math.max(m, x.counted), 0);

  // ----- Intervalos entre jornadas (interjornada e RSR) -----
  const gaps = shifts.map((s, j) => {
    const next = shifts[(j + 1) % shifts.length];
    const wrap = j === shifts.length - 1;
    const nextStart = next.start + (wrap ? L * DAY : 0);
    const nextDay = next.day + (wrap ? L : 0);
    const gap = nextStart - s.end;
    const daysOff = nextDay - s.day - 1;
    const rsr = Math.max(0, Math.min(daysOff, Math.floor(gap / DAY)));
    const required = 11 * H + DAY * Math.min(rsr, 2);
    return { day: s.day, gap, rsr, required, deficit: Math.max(0, required - gap) };
  });
  const totalRsr = gaps.reduce((s, g) => s + g.rsr, 0);
  const rsrPerWeekAvg = shifts.length ? (totalRsr / L) * 7 : 7;
  const minRestMin = gaps.length ? Math.min(...gaps.map((g) => g.gap)) : null;

  const q = { heDia: 0, heNoite: 0, rsr: 0, intra: 0, inter: 0, night: 0 };
  const dayIssues: string[][] = input.cycle.map(() => []);
  for (const g of gaps) {
    if (g.gap >= 0 && g.deficit > 0) dayIssues[g.day].push(`Faltam ${fmtMin(g.deficit)} de descanso até a próxima jornada: há ${fmtMin(g.gap)} e o mínimo é ${fmtMin(g.required)}.`);
  }
  const cal = calendarProjection(input);

  if (!shifts.length) {
    add('warning', 'vazio', 'Nenhuma jornada lançada', 'Informe ao menos um dia de trabalho para que a escala seja analisada.', 'Ciclo sem jornadas lançadas.', []);
  }
  if (gaps.some((g) => g.gap < 0)) {
    add('violation', 'sobreposicao', 'Jornadas sobrepostas', 'Há dias em que uma jornada começa antes de a anterior terminar. Revise os horários lançados.', 'Sobreposição de jornadas no ciclo informado; os demais resultados ficam prejudicados até a correção.', []);
  }

  // ----- Compensação de RSR por CCT/ACT (aferição no mês-calendário) -----
  const minFolgas = minFolgasNoMes(cal.daysInMonth);
  const compensacaoValida =
    novaRegra && input.cctCompensacaoRsr && cal.folgasNoMes >= minFolgas && cal.maxConsecutive <= 6;

  // ----- Blocos de aferição (semana a semana ou média) -----
  const average = input.regime === '12x36' || input.regime === 'turno' || !isWeekAligned(L);
  const blocks = average
    ? [{ from: 0, to: L, weeks: L / 7 }]
    : Array.from({ length: L / 7 }, (_, b) => ({ from: b * 7, to: b * 7 + 7, weeks: 1 }));

  let dailyExcessTotal = 0;
  let weeklyExcessTotal = 0;
  let missingRsrTotal = 0;
  let toleranceApplied = false;
  let over2h = false;

  for (const b of blocks) {
    const inBlock = shifts.filter((s) => s.day >= b.from && s.day < b.to);
    const blockTotal = inBlock.reduce((s, x) => s + x.counted, 0);
    const blockClock = inBlock.reduce((s, x) => s + x.clock, 0);
    const blockNight = inBlock.reduce((s, x) => s + x.nightClock + x.prorrog, 0);

    // RSR faltante no bloco
    const rsrCount = gaps.filter((g) => g.day >= b.from && g.day < b.to).reduce((s, g) => s + g.rsr, 0);
    const requiredRsr = phase.rsrPerWeek * b.weeks;
    let missing = Math.max(0, Math.ceil(requiredRsr - rsrCount - EPS));
    if (compensacaoValida) missing = 0;
    missing = Math.min(missing, inBlock.length);
    missingRsrTotal += missing;
    const shortest = [...inBlock].sort((x, y) => x.counted - y.counted).slice(0, missing);
    const rsrMin = shortest.reduce((s, x) => s + x.counted, 0);
    q.rsr += rsrMin;

    if (altaSemControle) continue;

    // Excedente diário
    let dailyExcess = 0;
    for (const s of inBlock) {
      let ex = Math.max(0, s.counted - dailyLimit);
      if (ex > 0 && ex <= 10 && input.applyTolerance) {
        ex = 0;
        toleranceApplied = true;
      }
      if (input.regime !== '12x36' && (ex > 2 * H || s.counted > 10 * H + (input.applyTolerance ? 10 : 0))) over2h = true;
      if (ex > 0) {
        dayIssues[s.day].push(`Jornada de ${fmtMin(s.counted)}: passa ${fmtMin(ex)} do limite diário de ${fmtMin(dailyLimit)}${input.regime !== '12x36' && ex > 2 * H ? ' e supera o máximo de 2 horas extras por dia' : ''}.`);
        const share = nightShareOfTail(s, Math.min(ex, s.clock), win);
        q.heNoite += ex * share;
        q.heDia += ex * (1 - share);
      }
      dailyExcess += ex;
    }
    // Excedente semanal sobre o saldo, descontadas as horas já tratadas como RSR trabalhado
    let weeklyExcess = Math.max(0, blockTotal - dailyExcess - weeklyLimit * b.weeks);
    if (weeklyExcess <= 10 * b.weeks && input.applyTolerance && weeklyExcess > 0) {
      weeklyExcess = 0;
      toleranceApplied = true;
    }
    const weeklyPayable = Math.max(0, weeklyExcess - rsrMin);
    const share = blockClock > 0 ? Math.min(1, blockNight / blockClock) : 0;
    q.heNoite += weeklyPayable * share;
    q.heDia += weeklyPayable * (1 - share);
    dailyExcessTotal += dailyExcess;
    weeklyExcessTotal += weeklyExcess;
  }

  // ----- Achados: duração diária e semanal -----
  const refsJornada = ['CF, art. 7º, XIII', 'EC nº 141/2026', 'Decreto nº 13.173/2026', 'CLT, arts. 58 e 59'];
  if (altaSemControle) {
    add('ok', 'alta', 'Regime de alta remuneração sem controle de duração',
      'Pelo perfil informado (diploma superior e remuneração elevada), a duração da jornada não é controlada. Os dois dias de descanso semanal continuam obrigatórios.',
      `Requisitos cumulativos atendidos (diploma de nível superior e remuneração igual ou superior a 2,5 vezes o teto do RGPS, hoje R$ ${(2.5 * input.tetoRgps).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}). Dispensa de controle de duração, mantidos os 2 RSR. Havendo controle por liberalidade ou CCT/ACT, incidem as regras ordinárias de jornada.`,
      ['EC nº 141/2026, art. 8º', 'Portaria MTE nº 2.041/2026']);
  } else if (shifts.length) {
    if (input.regime === 'alta') {
      add('info', 'alta-nao', 'Regime de alta remuneração não aplicado',
        'Os requisitos do regime especial não foram atendidos ou há controle de jornada, de modo que valem as regras comuns.',
        'Ausente um dos requisitos cumulativos (diploma superior e remuneração igual ou superior a 2,5 vezes o teto do RGPS) ou existente controle de jornada por liberalidade ou norma coletiva: aplicam-se integralmente os limites ordinários.',
        ['EC nº 141/2026, art. 8º', 'Portaria MTE nº 2.041/2026']);
    }
    if (dailyExcessTotal > 0) {
      add('violation', 'diario', `Jornada diária acima do limite de ${fmtMin(dailyLimit)}`,
        `Há dias com trabalho além de ${fmtMin(dailyLimit)}. O tempo excedente soma ${fmtMin(dailyExcessTotal)} por ciclo e deve ser pago como hora extra.`,
        `Excedente diário de ${fmtMin(dailyExcessTotal)} no ciclo de ${L} dia(s), apurado sobre o teto de ${fmtMin(dailyLimit)}${phase.id === 'transicao' && !input.cctRestritivaDiaria && input.regime !== 'turno' && input.regime !== '12x36' && !input.acordoCompensacao ? ' (8h24 admitidas na transição, à falta de CCT/ACT em contrário, conforme ADI nº 8.041/STF)' : ''}.`,
        input.regime === 'turno' ? ['CF, art. 7º, XIV', 'Decreto nº 13.173/2026, art. 2º'] : refsJornada);
    } else {
      const adi = phase.id === 'transicao' && maxDailyMin > 8 * H && dailyLimit === phase.dailyLimitNoCctMin;
      add('ok', 'diario', 'Jornada diária dentro do limite',
        adi
          ? `A jornada diária de até ${fmtMin(maxDailyMin)} é admitida nesta fase, porque não há norma coletiva em sentido contrário. Os minutos além da 8ª hora não geram hora extra.`
          : `A maior jornada diária (${fmtMin(maxDailyMin)}) respeita o limite de ${fmtMin(dailyLimit)}.`,
        adi
          ? `Jornada de ${fmtMin(maxDailyMin)} em regime de 5 dias, totalizando até 42h: admitida na transição sem adicional sobre os 24 minutos excedentes à 8ª hora, na ausência de CCT/ACT em contrário (ADI nº 8.041/STF).`
          : `Maior jornada computada: ${fmtMin(maxDailyMin)}; teto aplicável: ${fmtMin(dailyLimit)}.`,
        adi ? ['ADI nº 8.041/STF', 'EC nº 141/2026'] : refsJornada);
    }

    if (input.regime === 'parcial') {
      const contract = input.partialContractHours;
      const extraWeek = Math.max(0, avgWeeklyMin - contract * H - EPS) < 0.01 ? 0 : avgWeeklyMin - contract * H;
      if (contract > 30) {
        add('violation', 'parcial', 'Contrato acima do teto do tempo parcial', 'O regime de tempo parcial admite no máximo 30 horas semanais.', `Carga contratada de ${contract}h semanais supera o teto do art. 58-A da CLT, descaracterizando o regime.`, ['CLT, art. 58-A']);
      } else if (extraWeek <= 0) {
        add('ok', 'parcial', 'Tempo parcial dentro do contratado', `A média de ${fmtMin(avgWeeklyMin)} por semana respeita as ${contract}h contratadas.`, `Média semanal de ${fmtMin(avgWeeklyMin)} para contrato de ${contract}h, com os 2 RSR e a irredutibilidade salarial assegurados.`, ['CLT, art. 58-A', 'Portaria MTE nº 2.041/2026, art. 6º']);
      } else if (contract > 26) {
        add('violation', 'parcial', 'Horas extras vedadas neste contrato de tempo parcial', `Em contratos de mais de 26h semanais não se admitem horas extras. A escala supera o contratado em ${fmtMin(extraWeek)} por semana.`, `Contrato de ${contract}h (faixa de 26h a 30h): vedada a prestação de horas suplementares. Excedente médio de ${fmtMin(extraWeek)} por semana.`, ['CLT, art. 58-A, caput']);
      } else if (extraWeek <= 6 * H) {
        add('warning', 'parcial', 'Horas suplementares no tempo parcial', `A escala supera o contratado em ${fmtMin(extraWeek)} por semana. É permitido até 6h extras semanais, desde que pagas com adicional.`, `Contrato de até 26h: admitidas até 6h suplementares semanais, remuneradas com o adicional de 50% ou compensadas até a semana seguinte. Excedente médio de ${fmtMin(extraWeek)}.`, ['CLT, art. 58-A, §§ 3º a 5º']);
      } else {
        add('violation', 'parcial', 'Excesso de horas extras no tempo parcial', `A escala supera o contratado em ${fmtMin(extraWeek)} por semana, acima das 6h extras permitidas.`, `Excedente médio de ${fmtMin(extraWeek)} por semana, superior ao limite de 6h suplementares do contrato de até 26h.`, ['CLT, art. 58-A']);
      }
    } else if (weeklyExcessTotal > 0) {
      add('violation', 'semanal', `Carga semanal acima de ${fmtMin(weeklyLimit)}`,
        `A escala soma em média ${fmtMin(avgWeeklyMin)} por semana, acima do limite de ${fmtMin(weeklyLimit)} que vale nesta data.`,
        `Média semanal de ${fmtMin(avgWeeklyMin)} frente ao teto de ${fmtMin(weeklyLimit)} da fase "${phase.label}" (${phase.period}). Excedente semanal, já deduzido o excedente diário, de ${fmtMin(weeklyExcessTotal)} no ciclo${average ? ', aferido pela média' : ''}.`,
        refsJornada);
    } else {
      add('ok', 'semanal', 'Carga semanal dentro do limite',
        `A escala soma em média ${fmtMin(avgWeeklyMin)} por semana, dentro do limite de ${fmtMin(weeklyLimit)}.`,
        `Média semanal de ${fmtMin(avgWeeklyMin)}; teto de ${fmtMin(weeklyLimit)} na fase "${phase.label}"${average ? ', aferido pela média do ciclo' : ''}.`,
        refsJornada);
    }

    if (over2h) {
      add('violation', 'limite-he', 'Mais de 2 horas extras em um mesmo dia', 'Há dia em que a prorrogação ultrapassa 2 horas, o máximo que a lei admite.', 'Prorrogação superior a 2 horas diárias (ou jornada total acima de 10h), em desacordo com o art. 59, caput, da CLT.', ['CLT, art. 59']);
    }
    if (toleranceApplied) {
      add('info', 'tolerancia', 'Tolerância de ponto aplicada', 'Pequenas variações de até 10 minutos por dia não foram contadas como hora extra.', 'Variações não excedentes de 5 minutos por marcação, observado o máximo de 10 minutos diários, foram desconsideradas.', ['CLT, art. 58, § 1º']);
    }
  }

  // ----- Achados: RSR -----
  if (shifts.length) {
    if (missingRsrTotal > 0) {
      const seisPorUm = novaRegra && phase.rsrPerWeek === 2 && rsrPerWeekAvg >= 1 - EPS;
      add('violation', 'rsr',
        seisPorUm ? 'Apenas um dia de descanso por semana (escala 6x1)' : 'Descanso semanal insuficiente',
        seisPorUm
          ? 'Desde 16/12/2026 a regra geral são dois dias de descanso remunerado por semana. A escala com um único dia de folga é, em princípio, irregular.'
          : `A escala não garante ${phase.rsrPerWeek === 2 ? 'os dois descansos semanais de 24 horas' : 'o descanso semanal de 24 horas'}.`,
        `Média de ${rsrPerWeekAvg.toFixed(2).replace('.', ',')} RSR por semana para a exigência de ${phase.rsrPerWeek}. ${seisPorUm ? 'A escala 6x1 é irregular como regra geral a partir de 16/12/2026, ressalvada a análise de regime diferenciado ou de compensação expressa em CCT/ACT que preserve integralmente os 2 RSR na média. ' : ''}O trabalho em dia de repouso sem folga compensatória na mesma semana é remunerado em dobro (Súmula 146 do TST).${input.cctCompensacaoRsr && novaRegra ? ` A compensação por norma coletiva foi marcada, mas não se sustenta: ${cal.folgasNoMes} folga(s) no mês para o mínimo de ${minFolgas}, com até ${cal.maxConsecutive} dia(s) consecutivos de trabalho.` : ''}`,
        ['CF, art. 7º, XV', 'EC nº 141/2026', 'Portaria MTE nº 2.041/2026', 'CLT, art. 67', 'Súmula 146 do TST']);
    } else if (compensacaoValida && rsrPerWeekAvg < phase.rsrPerWeek - EPS) {
      add('ok', 'rsr', 'Descansos compensados por norma coletiva',
        `Com a compensação prevista em norma coletiva, o mês tem ${cal.folgasNoMes} folgas (mínimo de ${minFolgas}) e ninguém trabalha mais de 6 dias seguidos.`,
        `Compensação de RSR por CCT/ACT validada no mês-calendário: ${cal.folgasNoMes} folgas para o mínimo de ${minFolgas} (teto de 2/7 dos ${cal.daysInMonth} dias) e sequência máxima de ${cal.maxConsecutive} dia(s) trabalhados.`,
        ['Portaria MTE nº 2.041/2026, art. 4º, §§ 3º e 4º', 'Portaria MTE nº 2.184/2026', 'ADI nº 8.041/STF']);
    } else {
      add('ok', 'rsr', phase.rsrPerWeek === 2 ? 'Dois descansos semanais garantidos' : 'Descanso semanal garantido',
        `A escala assegura ${phase.rsrPerWeek === 2 ? 'os dois descansos' : 'o descanso'} de 24 horas por semana.`,
        `Média de ${rsrPerWeekAvg.toFixed(2).replace('.', ',')} RSR por semana para a exigência de ${phase.rsrPerWeek}${input.regime === '12x36' ? ' (na 12x36 a remuneração mensal abrange o RSR e os feriados, art. 59-A, parágrafo único, da CLT)' : ''}.`,
        ['CF, art. 7º, XV', 'CLT, art. 67', ...(novaRegra ? ['EC nº 141/2026', 'Portaria MTE nº 2.041/2026'] : [])]);
    }
    if (cal.maxConsecutive > 6 && !missingRsrTotal) {
      add('violation', 'consecutivos', 'Mais de 6 dias seguidos de trabalho', `A escala chega a ${cal.maxConsecutive} dias consecutivos de trabalho sem folga.`, `Sequência de ${cal.maxConsecutive} dias trabalhados. A concessão do repouso após o sétimo dia consecutivo de trabalho importa pagamento em dobro (OJ 410 da SDI-1 do TST).`, ['CF, art. 7º, XV', 'OJ 410 da SDI-1 do TST']);
    }
    if (input.cctCompensacaoRsr && novaRegra) {
      add('info', 'portaria-2184', 'Compensação de repousos por norma coletiva', 'A norma coletiva pode reorganizar o momento das folgas, mas não pode eliminar os dois descansos semanais.', 'A Portaria MTE nº 2.184/2026 ampliou as hipóteses de compensação (trabalhadores em alojamento fora da base ou do domicílio e janela transitória de 180 dias mediante CCT/ACT). Na ADI nº 8.041 o STF admitiu a modulação do momento de fruição, sem supressão dos 2 repousos.', ['Portaria MTE nº 2.041/2026, art. 4º', 'Portaria MTE nº 2.184/2026', 'ADI nº 8.041/STF']);
    }
  }

  // ----- Achados: interjornada -----
  const interDeficit = gaps.reduce((s, g) => s + g.deficit, 0);
  q.inter = interDeficit;
  if (shifts.length && !gaps.some((g) => g.gap < 0)) {
    if (interDeficit > 0) {
      const worst = gaps.filter((g) => g.deficit > 0).sort((a, b) => b.deficit - a.deficit)[0];
      add('violation', 'interjornada', 'Descanso entre jornadas insuficiente',
        `Entre uma jornada e outra o descanso chega a apenas ${fmtMin(worst.gap)}, quando o mínimo seria ${fmtMin(worst.required)}. Faltam ${fmtMin(interDeficit)} por ciclo.`,
        `Intervalo de ${fmtMin(worst.gap)} frente ao mínimo de ${fmtMin(worst.required)} (${worst.rsr >= 2 ? '48h de dois RSR consecutivos + 11h' : worst.rsr === 1 ? '24h de RSR + 11h' : '11h'}). Total suprimido no ciclo: ${fmtMin(interDeficit)}, devido como hora extra com adicional e reflexos.`,
        ['CLT, art. 66', 'Súmula 110 do TST', 'OJ 355 da SDI-1 do TST']);
    } else {
      add('ok', 'interjornada', 'Descanso entre jornadas respeitado',
        `O menor descanso entre jornadas é de ${fmtMin(minRestMin ?? 0)}, dentro do mínimo legal.`,
        'Observados os mínimos de 11h entre jornadas comuns, 35h com um RSR e 59h com dois RSR consecutivos.',
        ['CLT, art. 66', 'Súmula 110 do TST']);
    }
  }

  // ----- Achados: intrajornada -----
  if (shifts.length && !altaSemControle) {
    let intra = 0;
    let worstReq = 0;
    for (const s of shifts) {
      const req = s.clock > 6 * H ? (input.cctIntervalo30 ? 30 : 60) : s.clock > 4 * H ? 15 : 0;
      if (s.breakMin < req) {
        dayIssues[s.day].push(`Intervalo de ${s.breakMin} min: o mínimo para esta jornada é de ${req} min (faltam ${req - s.breakMin} min).`);
        intra += req - s.breakMin;
        worstReq = Math.max(worstReq, req);
      }
    }
    q.intra = intra;
    if (intra > 0) {
      add('violation', 'intrajornada', 'Intervalo para descanso e refeição insuficiente',
        `O intervalo concedido é menor que o mínimo de ${worstReq} minutos. O tempo que faltou (${fmtMin(intra)} por ciclo) deve ser indenizado com acréscimo de 50%.`,
        `Supressão parcial de ${fmtMin(intra)} no ciclo. É devido apenas o período suprimido, com acréscimo de 50% sobre a hora normal e natureza indenizatória, sem reflexos.${input.regime === '12x36' ? ' Na 12x36 os intervalos podem ser observados ou indenizados (art. 59-A da CLT).' : ''}`,
        ['CLT, art. 71, caput e § 4º', ...(input.cctIntervalo30 ? ['CLT, art. 611-A, III'] : [])]);
    } else {
      add('ok', 'intrajornada', 'Intervalo para descanso e refeição adequado', 'Os intervalos lançados atendem ao mínimo legal.', 'Intervalos compatíveis com o art. 71 da CLT (1h acima de 6h de trabalho, ou 30 min com CCT/ACT; 15 min entre 4h e 6h).', ['CLT, art. 71']);
    }
  }

  // ----- Achados: domingos -----
  if (shifts.length && cal.sundaysWorked > 0) {
    const refsDom = ['Portaria MTE nº 2.041/2026, art. 5º', 'CLT, art. 386', 'Lei nº 10.101/2000, art. 6º'];
    if (input.female && cal.maxSundaysWorked > 1) {
      add('violation', 'domingo', 'Folga aos domingos: escala quinzenal não observada', 'Para empregadas mulheres, a folga deve coincidir com o domingo a cada duas semanas.', `Sequência de ${cal.maxSundaysWorked} domingos trabalhados. O art. 386 da CLT exige escala de revezamento quinzenal que favoreça o repouso dominical.`, refsDom);
    } else if (input.sector === 'comercio' && cal.maxSundaysWorked > 2) {
      add('violation', 'domingo', 'Folga aos domingos: menos de 1 a cada 3 semanas', 'No comércio, a folga deve coincidir com o domingo ao menos uma vez a cada três semanas.', `Sequência de ${cal.maxSundaysWorked} domingos trabalhados, superior ao máximo de 2 admitido no comércio.`, refsDom);
    } else if (input.sector === 'demais' && cal.maxSundaysWorked > 3) {
      add('warning', 'domingo', 'Folga aos domingos pouco frequente', 'O descanso deve coincidir preferencialmente com o domingo ao menos uma vez a cada quatro semanas.', `Sequência de ${cal.maxSundaysWorked} domingos trabalhados. Fora do comércio a coincidência é preferencial (1 a cada 4 semanas), o que recomenda ajustar a escala de revezamento.`, ['Portaria MTE nº 2.041/2026, art. 5º', 'CF, art. 7º, XV', 'CLT, art. 67, parágrafo único']);
    } else {
      add('ok', 'domingo', 'Frequência de folgas aos domingos adequada', 'A escala prevê folgas aos domingos com a frequência exigida.', `No máximo ${cal.maxSundaysWorked} domingo(s) trabalhado(s) em sequência.`, refsDom);
    }
  }

  // ----- Achados específicos de regime -----
  if (input.regime === '12x36' && shifts.length) {
    if (input.insalubre && !input.autorizacaoInsalubre) {
      add('violation', '12x36-insalubre', '12x36 em atividade insalubre sem autorização', 'Em ambiente insalubre, a escala 12x36 depende de autorização em norma coletiva ou da Inspeção do Trabalho, que não foi informada.', 'Atividade insalubre sem autorização expressa em CCT/ACT nem da chefia de SST da Inspeção do Trabalho.', ['CLT, art. 60', 'CLT, art. 59-A', 'Portaria MTE nº 2.041/2026']);
    }
    if (phase.id === 'transicao' && avgWeeklyMin > PHASES.definitiva.weeklyLimitMin + EPS) {
      add('warning', '12x36-ajuste', 'Ajuste obrigatório a partir de 16/12/2027', `Hoje a média de ${fmtMin(avgWeeklyMin)} por semana é compatível com o limite de 42h. A partir de 16/12/2027 o limite cai para 40h e a escala precisará de compensação ou pagamento de horas extras.`, `A 12x36 pura resulta em média de 42h semanais: compatível com a transição, mas excedente em 2h semanais ao teto de 40h da regra definitiva, o que exigirá compensação ou pagamento de horas extras conforme CCT/ACT.`, ['CLT, art. 59-A', 'Decreto nº 13.173/2026, art. 3º', 'Portaria MTE nº 2.041/2026']);
    }
  } else if (phase.id === 'transicao' && shifts.length && !altaSemControle && input.regime !== 'parcial' && (avgWeeklyMin > 40 * H + EPS || maxDailyMin > 8 * H + 10)) {
    add('info', 'futuro', 'Atenção à regra definitiva', 'A partir de 16/12/2027 os limites passam a 8h por dia e 40h por semana. Esta escala precisará ser revista até lá.', 'A escala é aferida pela fase de transição. Na regra definitiva (40h semanais e 8h diárias, divisor 200) haverá excedente a compensar ou remunerar.', ['EC nº 141/2026']);
  } else if (phase.id === 'anterior' && shifts.length) {
    add('info', 'futuro', 'Mudanças a partir de 16/12/2026', 'A partir de 16/12/2026 o limite semanal cai para 42h, com dois dias de descanso; em 16/12/2027, para 40h.', 'Data de referência anterior à vigência da 1ª fase da EC nº 141/2026. Recomenda-se simular a mesma escala nas fases seguintes.', ['EC nº 141/2026']);
  }
  if (input.regime === 'turno' && shifts.length) {
    add('info', 'turno', 'Turnos ininterruptos de revezamento', 'Neste regime a jornada é de 6 horas, salvo negociação coletiva, e os limites semanais são conferidos pela média do mês.', `Jornada de 6h (até 8h mediante CCT/ACT), com limite semanal e 2 RSR aferidos pela média do mês-calendário. A hora noturna reduzida é compatível com o regime (OJ 395 da SDI-1 do TST). Divisor de referência: ${input.cctTurno8h ? phase.divisor : 180}.`, ['CF, art. 7º, XIV', 'Decreto nº 13.173/2026, art. 2º', 'Súmula 423 do TST', 'OJ 395 da SDI-1 do TST']);
  }

  // ----- Trabalho noturno -----
  const nightPaidTotal = shifts.reduce((s, x) => s + x.nightPaid, 0);
  q.night = Math.max(0, nightPaidTotal - q.heNoite);
  if (nightPaidTotal > 0) {
    const urb = input.nightRegime === 'urbano';
    if (input.nightRegime === 'portuario') {
      add('info', 'noturno', 'Trabalho noturno portuário identificado',
        'No regime portuário considera-se noturno o trabalho entre 19h e 7h, com hora de 60 minutos. O percentual do adicional deve ser o da norma coletiva aplicável.',
        'Hora noturna portuária de 60 minutos, entre 19h e 7h do dia seguinte, sem a redução do art. 73, § 1º, da CLT (OJ 60, I, da SDI-1 do TST). As horas extras são calculadas apenas sobre o salário básico, excluídos os adicionais de risco e de produtividade (OJ 60, II). A extensão do regime da Lei nº 4.860/1965 ao trabalhador avulso e ao empregado de operador portuário não é pacífica, e a SDI-1 do TST já admitiu a flexibilização do horário noturno por norma coletiva: confira o enquadramento antes de adotar este regime. O percentual do adicional noturno é informado pelo usuário, conforme a norma coletiva.',
        ['Lei nº 4.860/1965, arts. 4º e 7º, § 5º', 'OJ 60 da SDI-1 do TST']);
    } else
    add('info', 'noturno', 'Trabalho noturno identificado',
      `A escala inclui trabalho em horário noturno, que deve ser pago com adicional de pelo menos ${urb ? '20%' : '25%'}.`,
      urb
        ? 'Trabalho urbano entre 22h e 5h: hora reduzida de 52min30s, adicional mínimo de 20% e incidência do adicional sobre a prorrogação após as 5h quando cumprida integralmente a jornada noturna (Súmula 60, II, do TST), ressalvada a 12x36 (art. 59-A, parágrafo único, da CLT).'
        : `Trabalho rural noturno (${input.nightRegime === 'rural_lavoura' ? '21h às 5h, lavoura' : '20h às 4h, pecuária'}): adicional mínimo de 25%, sem hora reduzida.`,
      urb ? ['CLT, art. 73', 'Súmula 60 do TST'] : ['Lei nº 5.889/1973, art. 7º']);
  }

  // ----- Notas informativas gerais -----
  if (novaRegra) {
    add('info', 'ferias', 'Início das férias', 'As férias não podem começar nos dois dias que antecedem feriado ou qualquer um dos dois descansos semanais.', 'A vedação do art. 134, § 3º, da CLT passa a alcançar os 2 dias que antecedem feriado ou qualquer dos 2 repousos semanais.', ['CLT, art. 134, § 3º', 'Portaria MTE nº 2.041/2026, art. 4º, § 5º']);
    add('info', 'rsr-trabalho', 'Trabalho em dia de descanso', 'O trabalho em dia de descanso só se justifica por exigência técnica e, sem folga compensatória na mesma semana, é pago em dobro.', 'Trabalho em RSR apenas por exigência técnica da atividade; ausente folga compensatória na mesma semana, pagamento em dobro, sem prejuízo da remuneração do repouso.', ['Lei nº 605/1949, art. 9º', 'Súmula 146 do TST', 'Portaria MTE nº 2.041/2026']);
  }
  add('info', 'nr', 'Saúde e segurança', 'Mudanças de escala, prorrogações e compensações pedem reavaliação dos riscos ocupacionais e respeito às pausas previstas nas normas de segurança.', 'Recomenda-se reavaliar os riscos e atualizar o PGR (NR-01) sempre que houver alteração de escala, prorrogação ou compensação, observadas as pausas da NR-17 e de normas setoriais.', ['NR-01 (PGR)', 'NR-17']);
  if (input.modality === 'comissionista') {
    add('info', 'comissionista', 'Nota técnica: comissionistas', 'Para quem recebe por comissão, a adaptação à nova jornada exige conferir se a remuneração foi preservada e o que diz a norma coletiva.', 'A Portaria MTE nº 2.184/2026 suprimiu a palavra "comissão" do ajuste unitário automático do art. 10, § 4º, da Portaria nº 2.041/2026. É necessário verificar a irredutibilidade salarial caso a caso e a negociação coletiva. Para o comissionista puro, as horas extras são remuneradas apenas com o adicional (Súmula 340 do TST), critério não aplicado automaticamente nesta estimativa.', ['Portaria MTE nº 2.041/2026, art. 10, § 4º', 'Portaria MTE nº 2.184/2026', 'Súmula 340 do TST']);
  }
  if (input.modality === 'avulso' && phase.avulsoRsrPct) {
    add('info', 'avulso', 'Nota técnica: trabalhadores avulsos', 'Para o trabalhador avulso, o acréscimo referente ao descanso semanal foi reajustado.', `Acréscimo de RSR do avulso: ${(phase.avulsoRsrPct * 100).toFixed(2).replace('.', ',')}% nesta fase (19,05% na transição e 20% a partir de 16/12/2027).`, ['Portaria MTE nº 2.184/2026']);
  }

  // ----- Consolidação -----
  const status: Status = findings.some((f) => f.severity === 'violation')
    ? 'irregular'
    : findings.some((f) => f.severity === 'warning')
      ? 'ressalva'
      : 'conforme';
  const order: Record<Severity, number> = { violation: 0, warning: 1, ok: 2, info: 3 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);

  const perMonth = (min: number) => (min / L) * DAYS_PER_MONTH / 60;
  const quantities: Quantities = {
    heDiurnas: perMonth(q.heDia),
    heNoturnas: perMonth(q.heNoite),
    rsrTrabalhado: perMonth(q.rsr),
    noturnas: perMonth(q.night),
    intrajornada: perMonth(q.intra),
    interjornada: perMonth(q.inter),
  };

  const intraMin = input.cctIntervalo30 ? 30 : 60;
  const fonteFase = novaRegra ? 'CF, art. 7º, XIII; EC nº 141/2026; Decreto nº 13.173/2026' : 'CF, art. 7º, XIII; CLT, art. 58';
  const rules: RuleRow[] = [
    { regra: 'Limite semanal de trabalho', valor: fmtMin(weeklyLimit), fonte: input.regime === 'parcial' ? 'CLT, art. 58-A; Portaria MTE nº 2.041/2026, art. 6º' : fonteFase },
    {
      regra: 'Limite diário de trabalho', valor: fmtMin(dailyLimit),
      fonte: input.regime === '12x36' ? 'CLT, art. 59-A' : input.regime === 'turno' ? `CF, art. 7º, XIV${input.cctTurno8h ? '; Súmula 423 do TST' : ''}` : input.acordoCompensacao ? 'CLT, art. 59, §§ 2º e 6º' : dailyLimit === PHASES.transicao.dailyLimitNoCctMin ? 'ADI nº 8.041/STF (sem CCT/ACT em contrário)' : fonteFase,
    },
    { regra: 'Descansos semanais remunerados', valor: `${phase.rsrPerWeek} por semana (24h cada)`, fonte: novaRegra ? 'CF, art. 7º, XV; EC nº 141/2026; Portaria MTE nº 2.041/2026' : 'CF, art. 7º, XV; CLT, art. 67' },
    { regra: 'Descanso entre duas jornadas', valor: '11h', fonte: 'CLT, art. 66' },
    { regra: 'Descanso com 1 RSR / com 2 RSR seguidos', valor: '35h / 59h', fonte: 'CLT, arts. 66 e 67; Súmula 110 do TST' },
    { regra: 'Intervalo em jornada acima de 6h', valor: `${intraMin} min`, fonte: input.cctIntervalo30 ? 'CLT, art. 71 e art. 611-A, III' : 'CLT, art. 71, caput' },
    { regra: 'Intervalo em jornada de 4h a 6h', valor: '15 min', fonte: 'CLT, art. 71, § 1º' },
    { regra: 'Máximo de horas extras por dia', valor: input.regime === '12x36' ? 'não se aplica' : '2h', fonte: 'CLT, art. 59, caput' },
    { regra: 'Tolerância de ponto', valor: input.applyTolerance ? '10 min por dia' : 'não aplicada', fonte: 'CLT, art. 58, § 1º' },
    {
      regra: 'Horário e hora noturna',
      valor: input.nightRegime === 'urbano' ? '22h às 5h, hora de 52min30s' : input.nightRegime === 'portuario' ? '19h às 7h, hora de 60 min' : input.nightRegime === 'rural_lavoura' ? '21h às 5h, hora de 60 min' : '20h às 4h, hora de 60 min',
      fonte: input.nightRegime === 'urbano' ? 'CLT, art. 73' : input.nightRegime === 'portuario' ? 'Lei nº 4.860/1965, art. 4º; OJ 60, I, da SDI-1 do TST' : 'Lei nº 5.889/1973, art. 7º',
    },
    {
      regra: 'Folga coincidente com o domingo',
      valor: input.female ? '1 a cada 2 semanas' : input.sector === 'comercio' ? '1 a cada 3 semanas' : '1 a cada 4 semanas (preferencial)',
      fonte: input.female ? 'CLT, art. 386' : input.sector === 'comercio' ? 'Lei nº 10.101/2000, art. 6º; Portaria MTE nº 2.041/2026, art. 5º' : 'Portaria MTE nº 2.041/2026, art. 5º',
    },
    { regra: 'Divisor do salário-hora', valor: String(suggestedDivisor(input, phase)), fonte: novaRegra ? 'EC nº 141/2026 (sem redução salarial)' : 'CLT, art. 64' },
  ];

  return {
    phase,
    status,
    findings,
    notes,
    metrics: {
      cycleDays: L,
      workDaysPerCycle: shifts.length,
      avgWeeklyMin,
      maxDailyMin,
      rsrPerWeekAvg,
      minRestMin,
      weeklyLimitMin: weeklyLimit,
      dailyLimitMin: dailyLimit,
      weeklyOvertimeMin: ((q.heDia + q.heNoite) / L) * 7,
    },
    quantities,
    suggestedDivisor: suggestedDivisor(input, phase),
    dailyMinutes,
    dayIssues,
    rules,
  };
}
