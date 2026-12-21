import { AlertTriangle, CheckCircle2, Info, Scale, XCircle } from 'lucide-react';
import { fmtMin } from '../engine/laborRules';
import type { AnalysisResult, Finding, Severity, Status } from '../engine/types';
import { Card } from './ui';

export const STATUS_LABEL: Record<Status, string> = {
  conforme: 'Conforme',
  ressalva: 'Conforme com ressalva',
  irregular: 'Irregular',
};
const STATUS_STYLE: Record<Status, string> = {
  conforme: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  ressalva: 'border-amber-200 bg-amber-50 text-amber-900',
  irregular: 'border-red-200 bg-red-50 text-red-900',
};
const STATUS_TEXT: Record<Status, string> = {
  conforme: 'Pelos dados informados, a escala atende aos limites legais aplicáveis na data de referência.',
  ressalva: 'A escala atende aos limites legais, mas há pontos de atenção que merecem acompanhamento.',
  irregular: 'Foram identificados pontos em desacordo com os limites legais aplicáveis na data de referência.',
};
const SEV_ICON: Record<Severity, React.ReactNode> = {
  ok: <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />,
  warning: <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />,
  violation: <XCircle className="h-5 w-5 shrink-0 text-red-600" />,
  info: <Info className="h-5 w-5 shrink-0 text-slate-400" />,
};

function Item({ f, legal }: { f: Finding; legal: boolean }) {
  return (
    <li className="avoid-break flex gap-3 py-3">
      {SEV_ICON[f.severity]}
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900">{f.title}</p>
        <p className="mt-0.5 text-sm leading-relaxed text-slate-600">{legal ? f.legal : f.client}</p>
        {legal && f.refs.length > 0 && (
          <p className="mt-1.5 flex flex-wrap gap-1">
            {f.refs.map((r) => (
              <span key={r} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{r}</span>
            ))}
          </p>
        )}
      </div>
    </li>
  );
}

export function Diagnosis({ result, legal }: { result: AnalysisResult; legal: boolean }) {
  const m = result.metrics;
  const stats: [string, string, string][] = [
    ['Média semanal', fmtMin(m.avgWeeklyMin), `limite ${fmtMin(m.weeklyLimitMin)}`],
    ['Maior jornada diária', fmtMin(m.maxDailyMin), `limite ${fmtMin(m.dailyLimitMin)}`],
    ['Descansos por semana', m.rsrPerWeekAvg.toLocaleString('pt-BR', { maximumFractionDigits: 1 }), `mínimo ${result.phase.rsrPerWeek}`],
    ['Menor descanso entre jornadas', m.minRestMin === null ? '–' : fmtMin(m.minRestMin), 'mínimo 11h'],
  ];
  return (
    <Card title="Diagnóstico da jornada" icon={<Scale className="h-5 w-5 text-bronze" />}>
      <div className={`rounded-lg border px-4 py-3 ${STATUS_STYLE[result.status]}`}>
        <p className="font-serif text-xl">{STATUS_LABEL[result.status]}</p>
        <p className="mt-0.5 text-sm opacity-90">{STATUS_TEXT[result.status]}</p>
        <p className="mt-1 text-xs opacity-75">Marco legal aplicado: {result.phase.label} ({result.phase.period}).</p>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([label, value, sub]) => (
          <div key={label} className="rounded-lg border border-line px-3 py-2.5">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="tnum mt-0.5 text-xl font-semibold text-navy">{value}</dd>
            <dd className="text-[11px] text-slate-500">{sub}</dd>
          </div>
        ))}
      </dl>
      <ul className="mt-2 divide-y divide-line">
        {result.findings.map((f) => <Item key={f.id} f={f} legal={legal} />)}
      </ul>
      {result.notes.length > 0 && (
        <details className="mt-2 rounded-lg border border-line bg-slate-50/60 px-3" open={legal}>
          <summary className="cursor-pointer py-2.5 text-sm font-medium text-navy">Notas e alertas informativos ({result.notes.length})</summary>
          <ul className="divide-y divide-line">
            {result.notes.map((f) => <Item key={f.id} f={f} legal={legal} />)}
          </ul>
        </details>
      )}
      <details className="mt-2 rounded-lg border border-line bg-slate-50/60 px-3" open={legal}>
        <summary className="cursor-pointer py-2.5 text-sm font-medium text-navy">Regras aplicadas nesta análise e suas fontes</summary>
        <div className="overflow-x-auto pb-3">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line text-slate-500"><th className="py-1.5 pr-3 font-medium">Regra</th><th className="py-1.5 pr-3 font-medium">Limite</th><th className="py-1.5 font-medium">Fonte</th></tr>
            </thead>
            <tbody>
              {result.rules.map((r) => (
                <tr key={r.regra} className="border-b border-line/70 align-top last:border-0">
                  <td className="py-1.5 pr-3 text-slate-800">{r.regra}</td>
                  <td className="tnum py-1.5 pr-3 font-medium text-navy">{r.valor}</td>
                  <td className="py-1.5 text-slate-600">{r.fonte}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Card>
  );
}
