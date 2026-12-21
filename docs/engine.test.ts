import { describe, expect, it } from 'vitest';
import { calculateFinancials } from './financialCalculator';
import { analyzeSchedule } from './laborRules';
import { applyPreset, defaultInput, PRESETS } from './presets';
import type { AnalysisResult, FinancialInput, ScheduleInput } from './types';

const preset = (id: string, date: string, patch: Partial<ScheduleInput> = {}): ScheduleInput => ({
  ...applyPreset(defaultInput(date), PRESETS.find((p) => p.id === id)!),
  ...patch,
});
const fin = (a: AnalysisResult, salario: number, extra: Partial<FinancialInput> = {}) =>
  calculateFinancials({
    salario, adicionaisHabituais: 0, modalidade: 'mensalista', divisor: a.suggestedDivisor, adicionalHE: 0.5,
    adicionalNoturno: 0.2, meses: 1, incluirMulta40: false, tema9: true, quantities: a.quantities, ...extra,
  });
const has = (a: AnalysisResult, id: string, sev: string) => a.findings.some((f) => f.id === id && f.severity === sev);

describe('casos de teste obrigatórios', () => {
  it('1. 5x8h24 em 18/12/2026 sem CCT: conforme e R$ 0,00 em horas extras', () => {
    const a = analyzeSchedule(preset('5x2-transicao', '2026-12-18'));
    expect(a.status).toBe('conforme');
    expect(a.metrics.avgWeeklyMin).toBe(42 * 60);
    expect(has(a, 'interjornada', 'ok')).toBe(true); // sexta 17h24 a segunda 8h = 62h36, acima das 59h
    expect(fin(a, 3000).totalMensal).toBe(0);
  });

  it('2. 5x8h24 em 20/12/2027: irregular, 2h extras por semana, divisor 200', () => {
    const a = analyzeSchedule(preset('5x2-transicao', '2027-12-20'));
    expect(a.status).toBe('irregular');
    expect(has(a, 'diario', 'violation')).toBe(true);
    expect(a.metrics.weeklyOvertimeMin).toBeCloseTo(120, 6);
    expect(a.suggestedDivisor).toBe(200);
    expect(a.quantities.heDiurnas).toBeCloseTo((2 * 30) / 7, 6);
  });

  it('2b. mesma escala com CCT restritiva na transição: 24 min diários viram hora extra', () => {
    const a = analyzeSchedule(preset('5x2-transicao', '2026-12-18', { cctRestritivaDiaria: true }));
    expect(a.status).toBe('irregular');
    expect(a.metrics.weeklyOvertimeMin).toBeCloseTo(120, 6);
  });

  it('3. 6x1 de 44h em 18/12/2026, salário de R$ 2.100: irregular, hora de R$ 10,00, com diferenças e reflexos', () => {
    const a = analyzeSchedule(preset('6x1', '2026-12-18'));
    expect(a.status).toBe('irregular');
    expect(has(a, 'semanal', 'violation')).toBe(true);
    expect(has(a, 'rsr', 'violation')).toBe(true);
    expect(a.suggestedDivisor).toBe(210);
    const f = fin(a, 2100);
    expect(f.valorHora).toBeCloseTo(10, 6);
    expect(f.totalPrincipal).toBeGreaterThan(0);
    expect(f.totalReflexos).toBeGreaterThan(0);
  });

  it('3b. a mesma 6x1 era regular até 15/12/2026', () => {
    expect(analyzeSchedule(preset('6x1', '2026-12-10')).status).toBe('conforme');
  });

  it('4. 12x36 não insalubre em 18/12/2026: conforme com ressalva', () => {
    for (const id of ['12x36-d', '12x36-n']) {
      const a = analyzeSchedule(preset(id, '2026-12-18'));
      expect(a.status).toBe('ressalva');
      expect(has(a, '12x36-ajuste', 'warning')).toBe(true);
      expect(a.metrics.avgWeeklyMin).toBeCloseTo(42 * 60, 6);
    }
    const def = analyzeSchedule(preset('12x36-d', '2027-12-20'));
    expect(def.status).toBe('irregular');
    expect(def.metrics.weeklyOvertimeMin).toBeCloseTo(120, 6);
  });

  it('5. 12x36 insalubre sem CCT/ACT nem autorização: irregular', () => {
    const a = analyzeSchedule(preset('12x36-d', '2026-12-18', { insalubre: true }));
    expect(a.status).toBe('irregular');
    expect(has(a, '12x36-insalubre', 'violation')).toBe(true);
    const ok = analyzeSchedule(preset('12x36-d', '2026-12-18', { insalubre: true, autorizacaoInsalubre: true }));
    expect(ok.status).toBe('ressalva');
  });

  it('6. intervalo de 30 min em jornada de 8h sem CCT: irregular, 30 min/dia indenizados, sem reflexos', () => {
    const input = preset('5x2-definitiva', '2026-12-18');
    input.cycle = input.cycle.map((d) => (d.work ? { ...d, breakStart: '12:00', breakEnd: '12:30', end: '16:30' } : d));
    const a = analyzeSchedule(input);
    expect(a.status).toBe('irregular');
    expect(has(a, 'intrajornada', 'violation')).toBe(true);
    expect(a.quantities.intrajornada).toBeCloseTo((2.5 * 30) / 7, 6);
    const f = fin(a, 2100);
    expect(f.totalIndenizatorio).toBeCloseTo(((2.5 * 30) / 7) * 10 * 1.5, 6);
    expect(f.totalReflexos).toBe(0);
    expect(f.totalPrincipal).toBe(0);
    expect(analyzeSchedule({ ...input, cctIntervalo30: true }).status).toBe('conforme');
  });

  it('7. dois RSR consecutivos com 50h entre jornadas: irregular, 9h de interjornada suprimida', () => {
    const input = preset('5x2-definitiva', '2026-12-18');
    // Sexta das 21h às 6h de sábado (intervalo de 1h); retorno na segunda às 8h: 50h de descanso.
    input.cycle[4] = { work: true, start: '21:00', breakStart: '01:00', breakEnd: '02:00', end: '06:00' };
    input.computeFicta = false;
    const a = analyzeSchedule(input);
    expect(a.status).toBe('irregular');
    expect(has(a, 'interjornada', 'violation')).toBe(true);
    expect(a.quantities.interjornada).toBeCloseTo((9 * 30) / 7, 6);
    const f = fin(a, 2100);
    const inter = f.linhas.find((l) => l.id === 'interjornada')!;
    expect(inter.valorMensal).toBeCloseTo(((9 * 30) / 7) * 10 * 1.5, 6);
    expect(f.totalReflexos).toBeGreaterThan(0);
  });
});

describe('regime portuário (OJ 60 da SDI-1 do TST) e alertas por dia', () => {
  it('hora noturna de 60 min entre 19h e 7h, sem redução ficta', () => {
    const input = preset('5x2-definitiva', '2026-12-18', { nightRegime: 'portuario' });
    input.cycle = input.cycle.map((d) => (d.work ? { ...d, start: '19:00', breakStart: '23:00', breakEnd: '00:00', end: '04:00' } : d));
    const a = analyzeSchedule(input);
    expect(a.metrics.maxDailyMin).toBe(480); // 8h de relógio, sem hora ficta
    expect(a.quantities.noturnas).toBeCloseTo((40 * 30) / 7, 6); // todas as horas são noturnas
    expect(a.rules.find((r) => r.regra === 'Horário e hora noturna')!.fonte).toContain('OJ 60');
  });

  it('horas extras do portuário só sobre o salário básico (OJ 60, II)', () => {
    const q = { heDiurnas: 10, heNoturnas: 0, rsrTrabalhado: 0, noturnas: 0, intrajornada: 0, interjornada: 0 };
    const base = { salario: 2000, adicionaisHabituais: 800, modalidade: 'avulso' as const, divisor: 200, adicionalHE: 0.5, adicionalNoturno: 0.2, meses: 1, incluirMulta40: false, tema9: true, quantities: q };
    const he = (b: boolean) => calculateFinancials({ ...base, heSomenteSalarioBasico: b }).linhas.find((l) => l.id === 'he')!.valorMensal;
    expect(he(true)).toBeCloseTo(150, 6);
    expect(he(false)).toBeCloseTo(210, 6);
  });

  it('avisa, no próprio dia, o que está fora da regra', () => {
    const input = preset('5x2-definitiva', '2026-12-18');
    input.cycle[0] = { work: true, start: '08:00', breakStart: '12:00', breakEnd: '12:20', end: '19:00' };
    input.cycle[1] = { ...input.cycle[1], start: '03:00', end: '12:00', breakStart: '07:00', breakEnd: '08:00' };
    const a = analyzeSchedule(input);
    expect(a.dayIssues[0].some((m) => m.includes('limite diário'))).toBe(true);
    expect(a.dayIssues[0].some((m) => m.includes('faltam 40 min'))).toBe(true);
    expect(a.dayIssues[0].some((m) => m.includes('Faltam 3h de descanso'))).toBe(true);
    expect(a.dayIssues[2]).toEqual([]);
  });
});

describe('regimes complementares', () => {
  it('turno ininterrupto de 6h e tempo parcial ficam conformes nos presets', () => {
    expect(analyzeSchedule(preset('turno', '2026-12-18')).status).toBe('conforme');
    expect(analyzeSchedule(preset('turno', '2026-12-18')).suggestedDivisor).toBe(180);
    expect(analyzeSchedule(preset('parcial-26', '2026-12-18')).status).toBe('conforme');
    expect(analyzeSchedule(preset('parcial-30', '2027-12-20')).status).toBe('conforme');
  });

  it('reflexos seguem a ordem RSR, 13º, férias e FGTS, com e sem Tema 9', () => {
    const q = { heDiurnas: 10, heNoturnas: 0, rsrTrabalhado: 0, noturnas: 0, intrajornada: 0, interjornada: 0 };
    const base = { salario: 2000, adicionaisHabituais: 0, modalidade: 'mensalista' as const, divisor: 200, adicionalHE: 0.5, adicionalNoturno: 0.2, meses: 12, incluirMulta40: true, quantities: q };
    const com = calculateFinancials({ ...base, tema9: true });
    const v = (r: typeof com, id: string) => r.linhas.find((l) => l.id === id)!.valorMensal;
    expect(v(com, 'he')).toBeCloseTo(150, 6);
    expect(v(com, 'reflexo-rsr')).toBeCloseTo(25, 6);
    expect(v(com, 'reflexo-13')).toBeCloseTo(175 / 12, 6);
    expect(v(com, 'reflexo-ferias')).toBeCloseTo((175 / 12) * (4 / 3), 6);
    expect(v(com, 'fgts')).toBeCloseTo((175 + 175 / 12) * 0.08, 6);
    expect(v(com, 'fgts-40')).toBeCloseTo((175 + 175 / 12) * 0.08 * 0.4, 6);
    expect(com.totalPeriodo).toBeCloseTo(com.totalMensal * 12, 6);
    const sem = calculateFinancials({ ...base, tema9: false });
    expect(v(sem, 'reflexo-13')).toBeCloseTo(150 / 12, 6);
  });
});
