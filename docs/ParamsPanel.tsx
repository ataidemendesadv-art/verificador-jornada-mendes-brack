import { SlidersHorizontal } from 'lucide-react';
import { phaseForDate, PHASES } from '../engine/laborRules';
import type { RegimeId, ScheduleInput } from '../engine/types';
import { Card, Check, Field, inputCls, NumberInput } from './ui';

const REGIMES: [RegimeId, string][] = [
  ['fixa', 'Escala fixa / 5x2'],
  ['6x1', 'Escala 6x1'],
  ['12x36', 'Escala 12x36'],
  ['turno', 'Turnos ininterruptos de revezamento'],
  ['parcial', 'Tempo parcial'],
  ['alta', 'Alta remuneração (regime especial)'],
  ['personalizada', 'Personalizada'],
];
const QUICK: [string, string, string][] = [
  ['anterior', '2026-12-15', 'Até 15/12/2026'],
  ['transicao', '2026-12-18', 'Transição'],
  ['definitiva', '2027-12-20', 'Definitiva'],
];

export function ParamsPanel({ input, set }: { input: ScheduleInput; set: (p: Partial<ScheduleInput>) => void }) {
  const phase = phaseForDate(input.referenceDate);
  const nova = phase.id !== 'anterior';
  return (
    <Card title="Parâmetros da análise" icon={<SlidersHorizontal className="h-5 w-5 text-bronze" />}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Data de referência" hint={`${phase.label} (${phase.period}): ${phase.weeklyLimitMin / 60}h semanais, ${phase.rsrPerWeek} RSR, divisor ${phase.divisor}.`}>
          <input type="date" value={input.referenceDate} onChange={(e) => e.target.value && set({ referenceDate: e.target.value })} className={inputCls} />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {QUICK.map(([id, date, label]) => (
              <button key={id} type="button" onClick={() => set({ referenceDate: date })} className={`rounded-full border px-2.5 py-1 text-xs ${phase.id === id ? 'border-navy bg-navy text-white' : 'border-line text-slate-600 hover:bg-slate-50'}`}>
                {label} · {PHASES[id as keyof typeof PHASES].weeklyLimitMin / 60}h
              </button>
            ))}
          </div>
        </Field>
        <Field label="Regime de trabalho">
          <select value={input.regime} onChange={(e) => set({ regime: e.target.value as RegimeId })} className={inputCls}>
            {REGIMES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Field>
        <Field label="Setor de atividade">
          <select value={input.sector} onChange={(e) => set({ sector: e.target.value as ScheduleInput['sector'] })} className={inputCls}>
            <option value="demais">Indústria, serviços e demais setores</option>
            <option value="comercio">Comércio</option>
          </select>
        </Field>
        <Field label="Trabalho noturno" hint={input.nightRegime === 'portuario' ? 'Lei nº 4.860/1965 e OJ 60 da SDI-1 do TST. A aplicação a avulsos e a empregados de operador portuário não é pacífica.' : undefined}>
          <select value={input.nightRegime} onChange={(e) => set({ nightRegime: e.target.value as ScheduleInput['nightRegime'] })} className={inputCls}>
            <option value="urbano">Urbano (22h às 5h, hora reduzida)</option>
            <option value="rural_lavoura">Rural, lavoura (21h às 5h)</option>
            <option value="rural_pecuaria">Rural, pecuária (20h às 4h)</option>
            <option value="portuario">Portuário (19h às 7h, hora de 60 min)</option>
          </select>
        </Field>
      </div>

      <div className="mt-4 grid gap-x-6 gap-y-0.5 border-t border-line pt-3 sm:grid-cols-2">
        <Check checked={input.female} onChange={(v) => set({ female: v })} label="Empregada mulher" hint="Folga aos domingos em escala quinzenal (art. 386 da CLT)." />
        <Check checked={input.cctIntervalo30} onChange={(v) => set({ cctIntervalo30: v })} label="CCT/ACT reduz o intervalo para 30 minutos" hint="Art. 611-A, III, da CLT." />
        <Check checked={input.acordoCompensacao} onChange={(v) => set({ acordoCompensacao: v })} label="Há acordo de compensação semanal" hint="Permite até 10h diárias, respeitado o limite semanal." />
        {phase.id === 'transicao' && (
          <Check checked={input.cctRestritivaDiaria} onChange={(v) => set({ cctRestritivaDiaria: v })} label="CCT/ACT mantém o teto diário de 8h" hint="Afasta a jornada de 8h24 admitida na transição." />
        )}
        {nova && (
          <Check checked={input.cctCompensacaoRsr} onChange={(v) => set({ cctCompensacaoRsr: v })} label="Possui CCT/ACT prevendo compensação de RSR" hint="Média de folgas conferida no mês-calendário." />
        )}
        <Check checked={input.applyTolerance} onChange={(v) => set({ applyTolerance: v })} label="Aplicar tolerância de ponto" hint="Até 10 minutos diários (art. 58, § 1º, da CLT)." />
        {input.nightRegime === 'urbano' && input.regime !== '12x36' && (
          <Check checked={input.computeFicta} onChange={(v) => set({ computeFicta: v })} label="Computar a hora noturna reduzida na jornada" hint="Cada 52min30s noturnos valem 1 hora." />
        )}
        {input.regime === '12x36' && (
          <>
            <Check checked={input.count12x36Span} onChange={(v) => set({ count12x36Span: v })} label="Computar as 12h cheias do plantão" hint="Desmarque se o intervalo é usufruído e não integra a jornada." />
            <Check checked={input.insalubre} onChange={(v) => set({ insalubre: v })} label="Atividade insalubre" />
            {input.insalubre && <Check checked={input.autorizacaoInsalubre} onChange={(v) => set({ autorizacaoInsalubre: v })} label="Há autorização em CCT/ACT ou da Inspeção do Trabalho (SST)" />}
          </>
        )}
        {input.regime === 'turno' && <Check checked={input.cctTurno8h} onChange={(v) => set({ cctTurno8h: v })} label="CCT/ACT eleva o turno para até 8h" hint="Súmula 423 do TST." />}
        {input.regime === 'alta' && (
          <>
            <Check checked={input.diplomaSuperior} onChange={(v) => set({ diplomaSuperior: v })} label="Possui diploma de nível superior" />
            <Check checked={input.controleJornada} onChange={(v) => set({ controleJornada: v })} label="Há controle de jornada" hint="Por liberalidade do empregador ou por CCT/ACT." />
          </>
        )}
      </div>
      {input.regime === 'parcial' && (
        <div className="mt-3 max-w-xs">
          <Field label="Horas semanais contratadas" hint="Até 30h sem extras, ou até 26h com até 6h extras.">
            <NumberInput value={input.partialContractHours} onChange={(v) => set({ partialContractHours: v })} min={1} max={44} suffix="h" />
          </Field>
        </div>
      )}
      {input.regime === 'alta' && (
        <p className="mt-3 text-xs text-slate-500">
          O requisito de remuneração (2,5 vezes o teto do RGPS) é conferido com o salário informado na calculadora financeira.
        </p>
      )}
    </Card>
  );
}
