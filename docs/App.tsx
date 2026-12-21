import { Calculator, ClipboardCheck, Eye, Gavel, HelpCircle, Mail, MessageCircle, Printer, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CalculatorPanel, type FinState } from './components/Calculator';
import { Diagnosis, STATUS_LABEL } from './components/Diagnosis';
import { ParamsPanel } from './components/ParamsPanel';
import { ScheduleEditor } from './components/ScheduleEditor';
import { office, socialSecurity } from './config/office';
import { calculateFinancials } from './engine/financialCalculator';
import { analyzeSchedule, defaultNightAdditional, fmtMin } from './engine/laborRules';
import { applyPreset, defaultInput, PRESETS } from './engine/presets';
import type { Quantities, ScheduleInput } from './engine/types';
import { brl, dateBr, dayLabel } from './format';

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function Brand({ light = false }: { light?: boolean }) {
  return (
    <div className="flex items-baseline gap-2 whitespace-nowrap sm:gap-3">
      <span className={`font-serif text-xl tracking-wide sm:text-2xl ${light ? 'text-white' : 'text-navy'}`}>{office.officeName}</span>
      <span className="h-5 w-px self-center bg-bronze" />
      <span className={`text-[9px] uppercase tracking-[0.14em] sm:text-xs sm:tracking-[0.2em] ${light ? 'text-bronze-soft' : 'text-bronze'}`}>{office.tagline}</span>
    </div>
  );
}

const contactLine = [office.oab, office.cityState, office.email, office.website].filter(Boolean).join(' · ');

export default function App() {
  const [input, setInput] = useState<ScheduleInput>(() => defaultInput(todayIso()));
  const [presetId, setPresetId] = useState<string | null>(PRESETS[0].id);
  const [legal, setLegal] = useState(false);
  const [tab, setTab] = useState<'jornada' | 'calculadora'>('jornada');
  const [fin, setFinState] = useState<FinState>({ salario: 2100, adicionais: 0, adicionalHE: 50, adicionalNoturno: null, divisor: null, meses: 12, multa40: false, tema9: true, heBasico: null });
  const [manualQ, setManualQ] = useState<Quantities | null>(null);

  const set = (p: Partial<ScheduleInput>) => {
    setInput((s) => ({ ...s, ...p }));
    if (p.cycle || p.regime) setPresetId(null);
  };
  const setFin = (p: Partial<FinState>) => setFinState((s) => ({ ...s, ...p }));

  const analysis = useMemo(
    () => analyzeSchedule({ ...input, salarioMensal: fin.salario + fin.adicionais, tetoRgps: socialSecurity.tetoRgps }),
    [input, fin.salario, fin.adicionais],
  );
  const divisor = fin.divisor ?? analysis.suggestedDivisor;
  const defaultNight = defaultNightAdditional(input.nightRegime);
  const nightAdditional = fin.adicionalNoturno ?? defaultNight;
  const quantities = manualQ ?? analysis.quantities;
  const portuario = input.nightRegime === 'portuario';
  const heBasico = fin.heBasico ?? portuario;
  const financial = useMemo(
    () =>
      calculateFinancials({
        salario: fin.salario, adicionaisHabituais: fin.adicionais, modalidade: input.modality, divisor,
        adicionalHE: fin.adicionalHE / 100, adicionalNoturno: nightAdditional, meses: fin.meses,
        incluirMulta40: fin.multa40, tema9: fin.tema9, quantities, heSomenteSalarioBasico: heBasico,
      }),
    [fin, input.modality, divisor, nightAdditional, quantities, heBasico],
  );

  const issues = analysis.findings.filter((f) => f.severity !== 'ok');
  const regimeLabel = PRESETS.find((p) => p.id === presetId)?.label ?? PRESETS.find((p) => p.regime === input.regime)?.label ?? 'Personalizada';

  const summaryLines = () => [
      `Simulação de jornada (${office.officeName})`,
      `Data de referência: ${dateBr(input.referenceDate)} (${analysis.phase.label})`,
      `Regime: ${regimeLabel}`,
      `Média semanal: ${fmtMin(analysis.metrics.avgWeeklyMin)} | Maior jornada: ${fmtMin(analysis.metrics.maxDailyMin)} | Descansos por semana: ${analysis.metrics.rsrPerWeekAvg.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}`,
      `Diagnóstico preliminar: ${STATUS_LABEL[analysis.status]}`,
      ...(issues.length ? ['Pontos identificados:', ...issues.map((f) => `- ${f.title}`)] : []),
      `Estimativa informativa: ${brl(financial.totalMensal)} por mês.`,
      'Gostaria de uma análise individual da minha situação.',
  ];
  const sendWhatsApp = () => {
    window.open(`https://wa.me/${office.whatsappNumber}?text=${encodeURIComponent(summaryLines().join('\n'))}`, '_blank', 'noopener');
  };
  const sendEmail = () => {
    const body = [...summaryLines(), '', '(Se possível, anexe a este e-mail o PDF gerado pelo botão "Exportar / Imprimir Relatório".)'].join('\n');
    window.location.href = `mailto:${office.reportEmails.join(',')}?subject=${encodeURIComponent(`Relatório de jornada (${dateBr(input.referenceDate)}) – ${regimeLabel}`)}&body=${encodeURIComponent(body)}`;
  };

  return (
    <div className="min-h-screen">
      {/* Cabeçalho de tela */}
      <header className="no-print bg-navy">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <Brand light />
          <div className="flex rounded-lg bg-white/10 p-0.5 text-sm">
            {[[false, 'Visão do Cliente', Eye], [true, 'Visão Jurídica', Gavel]].map(([v, label, Icon]) => {
              const I = Icon as typeof Eye;
              return (
                <button key={String(v)} type="button" onClick={() => setLegal(v as boolean)} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${legal === v ? 'bg-white text-navy' : 'text-white/80 hover:text-white'}`}>
                  <I className="h-4 w-4" /> {label as string}
                </button>
              );
            })}
          </div>
        </div>
        <div className="h-0.5 bg-bronze" />
      </header>

      {/* Papel timbrado do relatório impresso */}
      <div className="print-only mb-5 border-b-2 border-bronze pb-3">
        <Brand />
        <p className="mt-2 font-serif text-lg text-navy">Relatório de verificação de jornada e estimativa trabalhista</p>
        <p className="text-xs text-slate-600">
          Emitido em {dateBr(todayIso())} · Data de referência {dateBr(input.referenceDate)} · {analysis.phase.label} ({analysis.phase.period}) · Regime: {regimeLabel}
        </p>
      </div>

      <main className="mx-auto max-w-6xl space-y-4 px-4 py-5">
        <div className="no-print">
          <h1 className="font-serif text-2xl text-navy sm:text-3xl">Verificador de Jornada e Calculadora Trabalhista</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            Teste a sua escala de trabalho, confira se ela respeita os limites legais vigentes na data escolhida e obtenha uma estimativa informativa de eventuais diferenças.
          </p>
          <p className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Privacidade (LGPD):</strong> todos os cálculos são feitos no seu próprio navegador. Nenhum dado digitado é enviado ou armazenado em servidores. O envio por e-mail ou WhatsApp só acontece se você clicar no botão e confirmar a mensagem no seu próprio aplicativo.
            </span>
          </p>
        </div>

        <details className="no-print rounded-xl border border-line bg-white px-4 shadow-sm">
          <summary className="flex cursor-pointer items-center gap-2 py-3 font-serif text-lg text-navy"><HelpCircle className="h-5 w-5 text-bronze" /> Como preencher</summary>
          <ol className="list-decimal space-y-2 pb-4 pl-5 text-sm leading-relaxed text-slate-700">
            <li><strong>Escolha um modelo de escala.</strong> Toque no botão que mais se parece com a sua jornada (5x2, 6x1, 12x36, turnos, tempo parcial). Se nenhum servir, use “Personalizada”.</li>
            <li><strong>Informe a data de referência.</strong> A lei muda em 16/12/2026 e de novo em 16/12/2027, e a ferramenta aplica a regra que vale na data escolhida. Para saber como ficará a escala no futuro, basta trocar a data.</li>
            <li><strong>Ajuste os horários de cada dia.</strong> Marque os dias trabalhados e preencha entrada, início e fim do intervalo e saída. Se a jornada termina depois da meia-noite, digite normalmente a hora de saída (por exemplo, entrada 22:00 e saída 06:00). Dia sem intervalo: repita o mesmo horário no início e no fim do intervalo.</li>
            <li><strong>Marque apenas o que se aplica.</strong> As opções sobre convenção ou acordo coletivo (CCT/ACT), atividade insalubre e trabalho noturno mudam o resultado. Na dúvida, deixe desmarcado e informe isso ao escritório.</li>
            <li><strong>Leia o diagnóstico.</strong> Verde indica que o ponto está conforme, amarelo pede atenção e vermelho aponta irregularidade. Quando um dia está fora da regra, o aviso aparece logo abaixo dele, dizendo o que excedeu e qual seria o limite.</li>
            <li><strong>Confira a estimativa financeira.</strong> Na aba “Calculadora financeira”, informe o salário bruto. As horas vêm preenchidas pela simulação e podem ser corrigidas à mão.</li>
            <li><strong>Envie ao escritório.</strong> Use “Exportar / Imprimir Relatório” para salvar em PDF e, depois, “Enviar relatório por e-mail”, anexando o PDF à mensagem que será aberta.</li>
          </ol>
        </details>

        {/* Presets */}
        <div className="no-print -mx-4 overflow-x-auto px-4">
          <div className="flex gap-2 pb-1">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => { setInput((s) => applyPreset(s, p)); setPresetId(p.id); }}
                className={`shrink-0 rounded-lg border px-3 py-2 text-left transition ${presetId === p.id ? 'border-navy bg-navy text-white' : 'border-line bg-white text-slate-700 hover:border-bronze'}`}
              >
                <span className="block text-sm font-medium">{p.label}</span>
                <span className={`block text-[11px] ${presetId === p.id ? 'text-bronze-soft' : 'text-slate-500'}`}>{p.hint}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Abas */}
        <div className="no-print flex border-b border-line">
          {([['jornada', 'Jornada e conformidade', ClipboardCheck], ['calculadora', 'Calculadora financeira', Calculator]] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" onClick={() => setTab(id)} className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium sm:px-4 ${tab === id ? 'border-bronze text-navy' : 'border-transparent text-slate-500 hover:text-navy'}`}>
              <Icon className="h-4 w-4" /> {label}
              {id === 'calculadora' && financial.totalMensal > 0 && <span className="tnum rounded-full bg-navy px-2 py-0.5 text-[11px] text-white">{brl(financial.totalMensal)}</span>}
            </button>
          ))}
        </div>

        {/* Escala resumida, apenas no relatório impresso */}
        <div className="print-only avoid-break rounded-xl border border-line p-4">
          <p className="mb-2 font-serif text-base text-navy">Escala analisada (ciclo de {input.cycle.length} dia{input.cycle.length > 1 ? 's' : ''})</p>
          <div className="grid grid-cols-3 gap-x-4 gap-y-0.5 text-xs">
            {input.cycle.map((d, i) => (
              <span key={i} className="tnum">
                <strong>{dayLabel(i, input.cycle.length)}:</strong>{' '}
                {d.work ? `${d.start} às ${d.end}${d.breakStart !== d.breakEnd ? `, intervalo ${d.breakStart} às ${d.breakEnd}` : ', sem intervalo'}` : 'folga'}
              </span>
            ))}
          </div>
        </div>

        <div className={`print-show ${tab === 'jornada' ? '' : 'hidden'}`}>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="no-print space-y-4">
              <ParamsPanel input={input} set={set} />
              <ScheduleEditor input={input} dailyMinutes={analysis.dailyMinutes} dayIssues={analysis.dayIssues} onChange={(cycle) => set({ cycle })} />
            </div>
            <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
              <Diagnosis result={analysis} legal={legal} />
            </div>
          </div>
        </div>

        <div className={`print-show ${tab === 'calculadora' ? '' : 'hidden'}`}>
          <CalculatorPanel
            fin={fin} setFin={setFin} modality={input.modality} setModality={(m) => set({ modality: m })}
            divisor={divisor} suggestedDivisor={analysis.suggestedDivisor}
            nightAdditional={nightAdditional} defaultNight={defaultNight}
            quantities={quantities} manual={manualQ !== null} setQuantities={setManualQ}
            result={financial} legal={legal} heBasico={heBasico} portuario={portuario}
          />
        </div>

        {/* Ações */}
        <p className="no-print text-sm text-slate-600">Enviar simulação para análise da equipe {office.officeName}:</p>
        <div className="no-print flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={() => window.print()} className="flex items-center justify-center gap-2 rounded-lg bg-navy px-4 py-2.5 text-sm font-medium text-white hover:bg-navy-soft">
            <Printer className="h-4 w-4" /> Exportar / Imprimir Relatório
          </button>
          <button type="button" onClick={sendEmail} className="flex items-center justify-center gap-2 rounded-lg border border-navy px-4 py-2.5 text-sm font-medium text-navy hover:bg-navy/5">
            <Mail className="h-4 w-4" /> Enviar relatório por e-mail
          </button>
          <button type="button" onClick={sendWhatsApp} className="flex items-center justify-center gap-2 rounded-lg border border-navy px-4 py-2.5 text-sm font-medium text-navy hover:bg-navy/5">
            <MessageCircle className="h-4 w-4" /> Enviar pelo WhatsApp
          </button>
        </div>

        {/* Disclaimer obrigatório (tela e impressão) */}
        <aside className="avoid-break rounded-xl border border-line bg-white px-4 py-3 text-xs leading-relaxed text-slate-600">
          <p className="mb-1 font-semibold text-navy">Aviso importante</p>
          <p>
            Esta ferramenta e a calculadora do escritório {office.officeName} têm caráter exclusivamente informativo e estimativo. Os valores não incluem juros nem correção monetária (ADC 58/STF e Lei nº 14.905/2024), tampouco descontos fiscais e previdenciários (INSS e IRRF). O resultado não constitui parecer jurídico nem garantia de êxito e deve ser validado individualmente, com base nos controles de ponto reais e na Convenção ou no Acordo Coletivo da categoria.
          </p>
          {legal && (
            <p className="mt-2">
              Nota técnica: os parâmetros da EC nº 141/2026, do Decreto nº 13.173/2026, das Portarias MTE nº 2.041/2026 e nº 2.184/2026 e da ADI nº 8.041/STF estão centralizados em <code>src/engine/laborRules.ts</code> e devem ser conferidos com a redação oficial vigente a cada atualização normativa. Critérios de apuração: horas extras pelo excedente diário somado ao excedente semanal do saldo; projeção mensal de 30/7 semanas; RSR suprimido estimado pelo dia mais curto da semana, com dedução dessas horas do excedente semanal.
            </p>
          )}
        </aside>
      </main>

      <footer className="no-print mt-6 border-t border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <Brand />
          <span>{contactLine || 'Ferramenta informativa. Processamento integral no navegador.'}</span>
        </div>
      </footer>
      <div className="print-only print-footer border-t border-bronze pt-1 text-center text-[8pt] text-slate-500">
        {office.officeName} · {office.tagline}{contactLine ? ` · ${contactLine}` : ''} · Documento informativo, sem valor de parecer jurídico.
      </div>
    </div>
  );
}
