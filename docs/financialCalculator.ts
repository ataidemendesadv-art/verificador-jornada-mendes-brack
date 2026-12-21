/**
 * CALCULADORA FINANCEIRA ESTIMATIVA
 * ---------------------------------------------------------------------------
 * Converte as quantidades mensais de horas apuradas pelo motor de jornada em
 * uma estimativa de verbas, com memória de cálculo linha a linha.
 *
 * Não inclui juros, correção monetária (ADC 58/STF e Lei nº 14.905/2024) nem
 * descontos de INSS e IRRF. Os valores são mensais e projetados linearmente
 * pelo número de meses escolhido, limitado a 60 (prescrição quinquenal,
 * CF, art. 7º, XXIX).
 */
import type { FinancialInput, FinancialResult, VerbaLine } from './types';

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (v: number, d = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (v: number) => `${num(v * 100, 0)}%`;

export function hourValue(base: number, divisor: number): number {
  return divisor > 0 ? base / divisor : 0;
}

export function calculateFinancials(input: FinancialInput): FinancialResult {
  const base = Math.max(0, input.salario) + Math.max(0, input.adicionaisHabituais);
  const vh = hourValue(base, input.divisor);
  // Portuários (OJ 60, II, da SDI-1 do TST): horas extras apenas sobre o salário básico,
  // excluídos os adicionais de risco e de produtividade.
  const basico = !!input.heSomenteSalarioBasico && input.adicionaisHabituais > 0;
  const vhHE = basico ? hourValue(Math.max(0, input.salario), input.divisor) : vh;
  const fHE = basico ? '; OJ 60, II, da SDI-1 do TST (base: salário básico)' : '';
  const q = input.quantities;
  const he = input.adicionalHE;
  const an = input.adicionalNoturno;
  const linhas: VerbaLine[] = [];

  const push = (l: VerbaLine) => {
    if (l.valorMensal > 0.004) linhas.push(l);
    return l.valorMensal;
  };

  // --- Principal (natureza salarial) ---
  const vHeDia = push({
    id: 'he', label: `Horas extras (${pct(he)})`, natureza: 'salarial', horas: q.heDiurnas,
    valorMensal: q.heDiurnas * vhHE * (1 + he),
    formula: `${num(q.heDiurnas)} h × ${brl(vhHE)} × ${num(1 + he)}`,
    fundamento: `CF, art. 7º, XVI; CLT, art. 59, § 1º${fHE}`,
  });
  const vHeNoite = push({
    id: 'he-noturna', label: `Horas extras noturnas (${pct(he)} sobre a hora noturna)`, natureza: 'salarial', horas: q.heNoturnas,
    valorMensal: q.heNoturnas * vhHE * (1 + an) * (1 + he),
    formula: `${num(q.heNoturnas)} h × ${brl(vhHE)} × ${num(1 + an)} × ${num(1 + he)}`,
    fundamento: `OJ 97 da SDI-1 do TST; CLT, art. 73${fHE}`,
  });
  const vNoturno = push({
    id: 'noturno', label: `Adicional noturno (${pct(an)})`, natureza: 'salarial', horas: q.noturnas,
    valorMensal: q.noturnas * vh * an,
    formula: `${num(q.noturnas)} h noturnas × ${brl(vh)} × ${num(an)}`,
    fundamento: 'CLT, art. 73 (urbano, hora de 52min30s); Lei nº 5.889/1973, art. 7º (rural); Lei nº 4.860/1965, art. 4º, e OJ 60, I, da SDI-1 do TST (porto, hora de 60 min)',
  });
  const vInter = push({
    id: 'interjornada', label: 'Intervalo interjornada suprimido', natureza: 'salarial', horas: q.interjornada,
    valorMensal: q.interjornada * vhHE * (1 + he),
    formula: `${num(q.interjornada)} h × ${brl(vhHE)} × ${num(1 + he)}`,
    fundamento: `CLT, art. 66; Súmula 110 e OJ 355 da SDI-1 do TST${fHE}`,
  });
  const vRsrDobra = push({
    id: 'rsr-dobra', label: 'Trabalho em RSR ou feriado sem folga (em dobro)', natureza: 'salarial', horas: q.rsrTrabalhado,
    valorMensal: q.rsrTrabalhado * vh * 2,
    formula: `${num(q.rsrTrabalhado)} h × ${brl(vh)} × 2`,
    fundamento: 'Lei nº 605/1949, art. 9º; Súmula 146 do TST',
  });

  // --- Indenizatório (sem reflexos) ---
  const vIntra = push({
    id: 'intrajornada', label: 'Intervalo intrajornada suprimido (indenizatório)', natureza: 'indenizatoria', horas: q.intrajornada,
    valorMensal: q.intrajornada * vh * 1.5,
    formula: `${num(q.intrajornada)} h suprimidas × ${brl(vh)} × 1,50 (sem reflexos)`,
    fundamento: 'CLT, art. 71, § 4º',
  });

  // --- Reflexos ---
  // O reflexo em RSR incide sobre as verbas habituais variáveis; a dobra do próprio
  // repouso fica fora dessa base para não remunerar o RSR sobre ele mesmo.
  const baseRsr = vHeDia + vHeNoite + vNoturno + vInter;
  const salariais = baseRsr + vRsrDobra;
  const rRsr = push({
    id: 'reflexo-rsr', label: 'Reflexo em RSR (1/6)', natureza: 'reflexo', horas: null,
    valorMensal: baseRsr / 6,
    formula: `${brl(baseRsr)} × 1/6`,
    fundamento: 'Lei nº 605/1949, art. 7º; Súmula 172 do TST; Portaria MTE nº 2.041/2026, art. 11, § 7º',
  });
  const baseAnual = salariais + (input.tema9 ? rRsr : 0);
  const r13 = push({
    id: 'reflexo-13', label: 'Reflexo em 13º salário (1/12)', natureza: 'reflexo', horas: null,
    valorMensal: baseAnual / 12,
    formula: `${brl(baseAnual)} × 1/12${input.tema9 ? ' (base com o RSR majorado, Tema 9)' : ''}`,
    fundamento: `Súmula 45 do TST${input.tema9 ? '; Tema Repetitivo 9 do TST e OJ 394 da SDI-1 (nova redação)' : ''}`,
  });
  push({
    id: 'reflexo-ferias', label: 'Reflexo em férias + 1/3', natureza: 'reflexo', horas: null,
    valorMensal: (baseAnual / 12) * (4 / 3),
    formula: `${brl(baseAnual)} × 1/12 × 4/3`,
    fundamento: `CLT, art. 142, § 5º; CF, art. 7º, XVII${input.tema9 ? '; Tema Repetitivo 9 do TST' : ''}`,
  });
  const baseFgts = salariais + rRsr + r13;
  const rFgts = push({
    id: 'fgts', label: 'FGTS (8%)', natureza: 'reflexo', horas: null,
    valorMensal: baseFgts * 0.08,
    formula: `(${brl(salariais)} + ${brl(rRsr)} + ${brl(r13)}) × 8%`,
    fundamento: 'Lei nº 8.036/1990, art. 15; Súmula 63 do TST',
  });
  if (input.incluirMulta40) {
    push({
      id: 'fgts-40', label: 'Multa de 40% do FGTS (dispensa sem justa causa)', natureza: 'reflexo', horas: null,
      valorMensal: rFgts * 0.4,
      formula: `${brl(rFgts)} × 40%`,
      fundamento: 'Lei nº 8.036/1990, art. 18, § 1º',
    });
  }

  const sum = (n: VerbaLine['natureza']) => linhas.filter((l) => l.natureza === n).reduce((s, l) => s + l.valorMensal, 0);
  const totalPrincipal = sum('salarial');
  const totalReflexos = sum('reflexo');
  const totalIndenizatorio = vIntra;
  const totalMensal = totalPrincipal + totalReflexos + totalIndenizatorio;
  const meses = Math.min(60, Math.max(1, Math.round(input.meses || 1)));

  const vh220 = hourValue(base, 220);
  const comparativoDivisor = [220, 210, 200].map((d) => {
    const v = hourValue(base, d);
    return { divisor: d, valorHora: v, ganhoPct: vh220 > 0 ? v / vh220 - 1 : 0 };
  });

  return { valorHora: vh, linhas, totalPrincipal, totalReflexos, totalIndenizatorio, totalMensal, totalPeriodo: totalMensal * meses, comparativoDivisor };
}
