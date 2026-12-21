import { Calculator as CalcIcon, ChevronDown, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { FinancialResult, Modality, Natureza, Quantities } from '../engine/types';
import { brl, num } from '../format';
import { Card, Check, Field, inputCls, NumberInput } from './ui';

export interface FinState {
  salario: number;
  adicionais: number;
  adicionalHE: number;
  adicionalNoturno: number | null;
  divisor: number | null;
  meses: number;
  multa40: boolean;
  tema9: boolean;
  /** null = automático (ativo no regime noturno portuário). */
  heBasico: boolean | null;
}

const Q_LABELS: [keyof Quantities, string][] = [
  ['heDiurnas', 'Horas extras'],
  ['heNoturnas', 'Horas extras noturnas'],
  ['rsrTrabalhado', 'Horas em RSR ou feriado sem folga'],
  ['noturnas', 'Horas noturnas (adicional)'],
  ['intrajornada', 'Intrajornada suprimido'],
  ['interjornada', 'Interjornada suprimido'],
];
const NAT: Record<Natureza, { label: string; color: string }> = {
  salarial: { label: 'Principal', color: '#0f2744' },
  reflexo: { label: 'Reflexos', color: '#a8843f' },
  indenizatoria: { label: 'Indenizatório', color: '#7c8aa0' },
};

function Composition({ r }: { r: FinancialResult }) {
  const parts: [Natureza, number][] = [['salarial', r.totalPrincipal], ['reflexo', r.totalReflexos], ['indenizatoria', r.totalIndenizatorio]];
  const total = r.totalMensal;
  if (total <= 0) return null;
  let x = 0;
  return (
    <figure className="avoid-break mt-5">
      <figcaption className="mb-2 text-sm font-medium text-slate-700">Composição do valor mensal estimado</figcaption>
      <svg viewBox="0 0 100 6" preserveAspectRatio="none" className="h-5 w-full overflow-hidden rounded" role="img" aria-label="Composição entre principal, reflexos e indenizatório">
        {parts.map(([n, v]) => {
          const w = (v / total) * 100;
          const rect = <rect key={n} x={x} y={0} width={Math.max(0, w - (w > 0.6 ? 0.3 : 0))} height={6} fill={NAT[n].color} />;
          x += w;
          return rect;
        })}
      </svg>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {parts.map(([n, v]) => (
          <li key={n} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: NAT[n].color }} />
            <span className="text-slate-600">{NAT[n].label}</span>
            <span className="tnum font-medium text-slate-900">{brl(v)}</span>
            <span className="tnum text-xs text-slate-500">({num((v / total) * 100, 0)}%)</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

interface Props {
  fin: FinState;
  setFin: (p: Partial<FinState>) => void;
  modality: Modality;
  setModality: (m: Modality) => void;
  divisor: number;
  suggestedDivisor: number;
  nightAdditional: number;
  defaultNight: number;
  quantities: Quantities;
  manual: boolean;
  setQuantities: (q: Quantities | null) => void;
  result: FinancialResult;
  legal: boolean;
  heBasico: boolean;
  portuario: boolean;
}

export function CalculatorPanel(p: Props) {
  const { fin, setFin, result: r } = p;
  const [open, setOpen] = useState<string | null>(null);
  const months = Math.min(60, Math.max(1, Math.round(fin.meses) || 1));
  const maxHour = Math.max(...r.comparativoDivisor.map((c) => c.valorHora), 0.01);

  return (
    <div className="space-y-4">
      <Card title="Calculadora financeira estimativa" icon={<CalcIcon className="h-5 w-5 text-bronze" />}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Salário mensal bruto">
            <NumberInput value={fin.salario} onChange={(v) => setFin({ salario: v })} min={0} step={50} prefix="R$" />
          </Field>
          <Field label="Outros adicionais habituais" hint="Insalubridade, periculosidade e outros que integrem a base.">
            <NumberInput value={fin.adicionais} onChange={(v) => setFin({ adicionais: v })} min={0} step={10} prefix="R$" />
          </Field>
          <Field label="Modalidade salarial">
            <select value={p.modality} onChange={(e) => p.setModality(e.target.value as Modality)} className={inputCls}>
              <option value="mensalista">Mensalista</option>
              <option value="horista">Horista, diarista ou tarefeiro</option>
              <option value="comissionista">Comissionista</option>
              <option value="avulso">Avulso</option>
            </select>
          </Field>
          <Field label="Divisor aplicado" hint={fin.divisor === null ? `Automático pela fase e pelo regime (${p.suggestedDivisor}).` : `Editado manualmente. Sugerido: ${p.suggestedDivisor}.`}>
            <div className="flex gap-2">
              <NumberInput value={p.divisor} onChange={(v) => setFin({ divisor: v })} min={1} max={220} />
              {fin.divisor !== null && (
                <button type="button" onClick={() => setFin({ divisor: null })} className="rounded-lg border border-line px-2.5 text-slate-500 hover:bg-slate-50" title="Voltar ao divisor automático"><RotateCcw className="h-4 w-4" /></button>
              )}
            </div>
          </Field>
          <Field label="Adicional de hora extra" hint="Mínimo de 50% (CF, art. 7º, XVI). Ajuste conforme a CCT/ACT.">
            <div className="flex gap-2">
              <NumberInput value={fin.adicionalHE} onChange={(v) => setFin({ adicionalHE: v })} min={50} max={200} step={5} suffix="%" />
              {[50, 60, 75, 100].map((v) => (
                <button key={v} type="button" onClick={() => setFin({ adicionalHE: v })} className={`no-print hidden rounded-lg border px-2 text-xs sm:block ${fin.adicionalHE === v ? 'border-navy bg-navy text-white' : 'border-line text-slate-600 hover:bg-slate-50'}`}>{v}</button>
              ))}
            </div>
          </Field>
          <Field label="Adicional noturno" hint={p.portuario ? 'Regime portuário: informe o percentual previsto na norma coletiva aplicável.' : `Padrão de ${num(p.defaultNight * 100, 0)}% para o regime selecionado.`}>
            <NumberInput value={Math.round(p.nightAdditional * 100)} onChange={(v) => setFin({ adicionalNoturno: v / 100 })} min={20} max={100} step={5} suffix="%" />
          </Field>
        </div>

        <div className="mt-4 border-t border-line pt-4">
          <p className="mb-2 text-sm font-medium text-slate-700">Período de projeção</p>
          <div className="flex flex-wrap items-center gap-2">
            {[[1, '1 mês'], [12, '12 meses'], [60, '60 meses']].map(([v, label]) => (
              <button key={v} type="button" onClick={() => setFin({ meses: v as number })} className={`rounded-full border px-3 py-1.5 text-sm ${months === v ? 'border-navy bg-navy text-white' : 'border-line text-slate-600 hover:bg-slate-50'}`}>{label}</button>
            ))}
            <div className="w-32"><NumberInput value={fin.meses} onChange={(v) => setFin({ meses: Math.min(60, Math.max(1, v)) })} min={1} max={60} suffix="meses" /></div>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">O teto de 60 meses corresponde à prescrição quinquenal (CF, art. 7º, XXIX).</p>
          <div className="mt-3 grid gap-x-6 sm:grid-cols-2">
            <Check checked={fin.tema9} onChange={(v) => setFin({ tema9: v })} label="Aplicar o Tema Repetitivo 9 do TST (OJ 394 da SDI-1)" hint="O RSR majorado pelas horas extras repercute em 13º, férias e FGTS. Vale para horas extras prestadas a partir de 20/03/2023." />
            <Check checked={fin.multa40} onChange={(v) => setFin({ multa40: v })} label="Incluir multa de 40% do FGTS" hint="Simulação de dispensa sem justa causa." />
            <Check checked={p.heBasico} onChange={(v) => setFin({ heBasico: v })} label="Horas extras apenas sobre o salário básico (portuários)" hint="OJ 60, II, da SDI-1 do TST: exclui os adicionais de risco e de produtividade informados em “outros adicionais”." />
          </div>
        </div>

        <div className="mt-4 border-t border-line pt-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-slate-700">Horas por mês {p.manual ? '(edição manual)' : '(apuradas na simulação da jornada)'}</p>
            {p.manual && (
              <button type="button" onClick={() => p.setQuantities(null)} className="flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"><RotateCcw className="h-3.5 w-3.5" /> Usar a simulação</button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {Q_LABELS.map(([k, label]) => (
              <Field key={k} label={label}>
                <NumberInput value={Math.round(p.quantities[k] * 100) / 100} onChange={(v) => p.setQuantities({ ...p.quantities, [k]: Math.max(0, v) })} min={0} step={0.5} suffix="h" />
              </Field>
            ))}
          </div>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ['Estimativa mensal', brl(r.totalMensal), 'principal, reflexos e indenizatório'],
          [`Estimativa em ${months} ${months === 1 ? 'mês' : 'meses'}`, brl(r.totalPeriodo), 'projeção linear, sem juros e correção'],
          ['Valor atual da hora normal', brl(r.valorHora), `base de ${brl(fin.salario + fin.adicionais)} ÷ ${p.divisor}`],
        ].map(([label, value, sub], i) => (
          <div key={label} className={`card avoid-break rounded-xl border px-4 py-4 shadow-sm ${i === 1 ? 'border-navy bg-navy text-white' : 'border-line bg-white'}`}>
            <p className={`text-xs uppercase tracking-wide ${i === 1 ? 'text-bronze-soft' : 'text-slate-500'}`}>{label}</p>
            <p className={`tnum mt-1 font-serif text-2xl ${i === 1 ? 'text-white' : 'text-navy'}`}>{value}</p>
            <p className={`mt-0.5 text-xs ${i === 1 ? 'text-white/70' : 'text-slate-500'}`}>{sub}</p>
          </div>
        ))}
      </div>

      <Card title="Memória de cálculo">
        {r.linhas.length === 0 ? (
          <p className="text-sm text-slate-600">Nenhuma diferença apurada com os dados atuais. Ajuste a escala ou informe as horas manualmente acima.</p>
        ) : (
          <div className="-mx-4 overflow-x-auto sm:mx-0">
            <table className="w-full min-w-[30rem] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-slate-500">
                  <th className="px-4 py-2 font-medium sm:pl-0">Verba</th>
                  <th className="px-2 py-2 text-right font-medium">Horas/mês</th>
                  <th className="px-2 py-2 text-right font-medium">Mensal</th>
                  <th className="px-4 py-2 text-right font-medium sm:pr-0">Período</th>
                </tr>
              </thead>
              <tbody>
                {r.linhas.map((l) => {
                  const shown = p.legal || open === l.id;
                  return (
                    <tr key={l.id} className="avoid-break border-b border-line align-top">
                      <td className="px-4 py-2.5 sm:pl-0">
                        <button type="button" onClick={() => setOpen(open === l.id ? null : l.id)} className="flex items-start gap-1.5 text-left" title={l.formula}>
                          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-sm" style={{ background: NAT[l.natureza].color }} />
                          <span className="text-slate-900">{l.label}</span>
                          {!p.legal && <ChevronDown className={`no-print mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition ${shown ? 'rotate-180' : ''}`} />}
                        </button>
                        {shown && (
                          <p className="tnum ml-3.5 mt-1 text-xs leading-relaxed text-slate-500">
                            {l.formula}
                            <br />
                            {l.fundamento}
                          </p>
                        )}
                      </td>
                      <td className="tnum px-2 py-2.5 text-right text-slate-600">{l.horas === null ? '–' : num(l.horas)}</td>
                      <td className="tnum px-2 py-2.5 text-right text-slate-900">{brl(l.valorMensal)}</td>
                      <td className="tnum px-4 py-2.5 text-right text-slate-900 sm:pr-0">{brl(l.valorMensal * months)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="font-semibold text-navy">
                  <td className="px-4 py-2.5 sm:pl-0" colSpan={2}>Total estimado</td>
                  <td className="tnum px-2 py-2.5 text-right">{brl(r.totalMensal)}</td>
                  <td className="tnum px-4 py-2.5 text-right sm:pr-0">{brl(r.totalPeriodo)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <Composition r={r} />
        {p.modality !== 'mensalista' && (
          <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
            A memória acima segue a lógica do mensalista. Para horistas, comissionistas e avulsos, a base de cálculo e a forma de remuneração do repouso têm regras próprias, indicadas nas notas do diagnóstico, e pedem conferência individual.
          </p>
        )}
      </Card>

      <Card title="Valor da hora conforme o divisor">
        <p className="mb-3 text-sm text-slate-600">Como o salário não pode ser reduzido, a diminuição do divisor aumenta o valor de cada hora trabalhada.</p>
        <ul className="space-y-2.5">
          {r.comparativoDivisor.map((c) => (
            <li key={c.divisor} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-3 text-sm">
              <span className="text-slate-600">Divisor {c.divisor}</span>
              <span className="h-3 overflow-hidden rounded bg-slate-100">
                <span className="block h-full rounded" style={{ width: `${(c.valorHora / maxHour) * 100}%`, background: c.divisor === p.divisor ? '#a8843f' : '#0f2744' }} />
              </span>
              <span className="tnum text-right font-medium text-slate-900">
                {brl(c.valorHora)}
                {c.ganhoPct > 0 && <span className="ml-1.5 text-xs font-normal text-emerald-700">+{num(c.ganhoPct * 100, 2)}%</span>}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
