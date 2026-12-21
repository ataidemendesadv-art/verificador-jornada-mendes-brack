import { AlertTriangle, CalendarDays, Copy } from 'lucide-react';
import { fmtMin } from '../engine/laborRules';
import { emptyDay } from '../engine/presets';
import type { DayEntry, ScheduleInput } from '../engine/types';
import { dayLabel } from '../format';
import { Card } from './ui';

const timeCls = 'tnum w-full min-w-0 [&::-webkit-calendar-picker-indicator]:hidden rounded-md border border-slate-300 bg-white px-1.5 py-1.5 text-sm outline-none focus:border-navy disabled:bg-slate-100 disabled:text-slate-400';

export function ScheduleEditor({ input, dailyMinutes, dayIssues, onChange }: { input: ScheduleInput; dailyMinutes: number[]; dayIssues: string[][]; onChange: (cycle: DayEntry[]) => void }) {
  const L = input.cycle.length;
  const set = (i: number, patch: Partial<DayEntry>) => onChange(input.cycle.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const resize = (n: number) => {
    const size = Math.min(31, Math.max(1, Math.round(n) || 1));
    onChange(Array.from({ length: size }, (_, i) => input.cycle[i] ?? emptyDay()));
  };
  const copyFirst = () => {
    const first = input.cycle.find((d) => d.work);
    if (first) onChange(input.cycle.map((d) => (d.work ? { ...first } : d)));
  };
  const custom = input.regime === 'personalizada';

  return (
    <Card
      title="Escala de trabalho"
      icon={<CalendarDays className="h-5 w-5 text-bronze" />}
      action={
        <button type="button" onClick={copyFirst} className="flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50">
          <Copy className="h-3.5 w-3.5" /> Repetir o 1º dia
        </button>
      }
    >
      {custom && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-600">Tamanho do ciclo:</span>
          {[7, 14, 21, 28].map((n) => (
            <button key={n} type="button" onClick={() => resize(n)} className={`rounded-full border px-3 py-1 ${L === n ? 'border-navy bg-navy text-white' : 'border-line text-slate-600 hover:bg-slate-50'}`}>
              {n} dias
            </button>
          ))}
          <input type="number" min={1} max={31} value={L} onChange={(e) => resize(Number(e.target.value))} className="tnum w-16 rounded-md border border-slate-300 px-2 py-1" aria-label="Dias do ciclo" />
        </div>
      )}
      <div className="hidden grid-cols-[4.5rem_repeat(4,minmax(0,1fr))_3rem] gap-2 px-1 pb-1 text-xs font-medium text-slate-500 sm:grid">
        <span>Dia</span><span>Entrada</span><span>Início intervalo</span><span>Fim intervalo</span><span>Saída</span><span className="text-right">Total</span>
      </div>
      <div className="divide-y divide-line">
        {input.cycle.map((d, i) => (
          <div key={i} className="grid grid-cols-2 items-center gap-2 py-2 sm:grid-cols-[4.5rem_repeat(4,minmax(0,1fr))_3rem]">
            <label className="col-span-2 flex items-center gap-2 text-sm font-medium text-slate-800 sm:col-span-1">
              <input type="checkbox" checked={d.work} onChange={(e) => set(i, { work: e.target.checked })} className="h-4 w-4 accent-[#0f2744]" />
              {dayLabel(i, L)}
              <span className="tnum ml-auto text-xs font-normal text-slate-500 sm:hidden">{d.work ? fmtMin(dailyMinutes[i] ?? 0) : 'folga'}</span>
            </label>
            {(['start', 'breakStart', 'breakEnd', 'end'] as const).map((k, idx) => (
              <label key={k} className={`min-w-0 ${d.work ? 'block' : 'hidden sm:block'}`}>
                <span className="mb-0.5 block text-[11px] text-slate-500 sm:hidden">{['Entrada', 'Início intervalo', 'Fim intervalo', 'Saída'][idx]}</span>
                <input type="time" value={d[k]} disabled={!d.work} onChange={(e) => set(i, { [k]: e.target.value })} className={timeCls} />
              </label>
            ))}
            <span className={`tnum hidden text-right text-sm sm:block ${d.work && dayIssues[i]?.length ? 'font-semibold text-red-700' : 'text-slate-600'}`}>{d.work ? fmtMin(dailyMinutes[i] ?? 0) : 'folga'}</span>
            {d.work && dayIssues[i]?.length > 0 && (
              <ul className="col-span-2 space-y-0.5 rounded-md bg-red-50 px-2.5 py-1.5 text-xs text-red-800 sm:col-span-6">
                {dayIssues[i].map((msg) => (
                  <li key={msg} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{msg}</li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Saída menor que a entrada indica jornada que atravessa a meia-noite. Para registrar jornada sem intervalo, deixe o início e o fim do intervalo iguais.
        {L % 7 !== 0 && ' Neste ciclo, o Dia 1 corresponde ao dia 1º do mês de referência.'}
      </p>
    </Card>
  );
}
