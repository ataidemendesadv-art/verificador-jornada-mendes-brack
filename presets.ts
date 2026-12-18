/** Escalas prontas (presets de 1 clique) e valores iniciais do formulário. */
import { socialSecurity } from '../config/office';
import type { DayEntry, RegimeId, ScheduleInput } from './types';

const off: DayEntry = { work: false, start: '08:00', breakStart: '12:00', breakEnd: '13:00', end: '17:00' };
const day = (start: string, breakStart: string, breakEnd: string, end: string): DayEntry => ({ work: true, start, breakStart, breakEnd, end });
const rep = (d: DayEntry, n: number): DayEntry[] => Array.from({ length: n }, () => ({ ...d }));
const week = (d: DayEntry, worked: number): DayEntry[] => [...rep(d, worked), ...rep(off, 7 - worked)];

export interface Preset {
  id: string;
  label: string;
  hint: string;
  regime: RegimeId;
  cycle: DayEntry[];
  patch?: Partial<ScheduleInput>;
}

export const PRESETS: Preset[] = [
  { id: '5x2-transicao', label: '5x2 Transição', hint: '8h24/dia – 42h', regime: 'fixa', cycle: week(day('08:00', '12:00', '13:00', '17:24'), 5) },
  { id: '5x2-definitiva', label: '5x2 Definitiva', hint: '8h/dia – 40h', regime: 'fixa', cycle: week(day('08:00', '12:00', '13:00', '17:00'), 5) },
  { id: '6x1', label: '6x1 Antiga', hint: '7h20/dia – 44h', regime: '6x1', cycle: week(day('08:00', '12:00', '13:00', '16:20'), 6) },
  { id: '12x36-d', label: '12x36 Diurna', hint: '7h às 19h', regime: '12x36', cycle: [day('07:00', '12:00', '13:00', '19:00'), { ...off }] },
  { id: '12x36-n', label: '12x36 Noturna', hint: '19h às 7h', regime: '12x36', cycle: [day('19:00', '00:00', '01:00', '07:00'), { ...off }] },
  {
    id: 'turno', label: 'Turno Ininterrupto', hint: '6h, revezamento', regime: 'turno',
    cycle: [
      ...rep(day('06:00', '09:00', '09:15', '12:15'), 5), ...rep(off, 2),
      ...rep(day('14:00', '17:00', '17:15', '20:15'), 5), ...rep(off, 2),
      // Após o bloco noturno, 3 folgas: preserva as 59h (2 RSR + interjornada) antes do retorno pela manhã.
      ...rep(day('22:00', '00:00', '00:15', '03:30'), 4), ...rep(off, 3),
    ],
  },
  { id: 'parcial-26', label: 'Tempo Parcial 26h', hint: '5h12/dia', regime: 'parcial', cycle: week(day('08:00', '10:00', '10:15', '13:27'), 5), patch: { partialContractHours: 26 } },
  { id: 'parcial-30', label: 'Tempo Parcial 30h', hint: '6h/dia', regime: 'parcial', cycle: week(day('08:00', '11:00', '11:15', '14:15'), 5), patch: { partialContractHours: 30 } },
  { id: 'personalizada', label: 'Personalizada', hint: 'dia a dia', regime: 'personalizada', cycle: week(day('08:00', '12:00', '13:00', '17:00'), 5) },
];

export const emptyDay = (): DayEntry => ({ ...off });

export function defaultInput(referenceDate: string): ScheduleInput {
  return {
    referenceDate,
    regime: 'fixa',
    cycle: PRESETS[0].cycle.map((d) => ({ ...d })),
    sector: 'demais',
    female: false,
    nightRegime: 'urbano',
    modality: 'mensalista',
    cctRestritivaDiaria: false,
    acordoCompensacao: false,
    cctIntervalo30: false,
    cctCompensacaoRsr: false,
    cctTurno8h: false,
    insalubre: false,
    autorizacaoInsalubre: false,
    partialContractHours: 26,
    diplomaSuperior: false,
    controleJornada: false,
    salarioMensal: 0,
    tetoRgps: socialSecurity.tetoRgps,
    count12x36Span: true,
    computeFicta: true,
    applyTolerance: true,
  };
}

export function applyPreset(input: ScheduleInput, preset: Preset): ScheduleInput {
  return { ...input, ...preset.patch, regime: preset.regime, cycle: preset.cycle.map((d) => ({ ...d })) };
}
