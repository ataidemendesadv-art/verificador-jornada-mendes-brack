export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const num = (v: number, d = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const dateBr = (iso: string) => iso.split('-').reverse().join('/');
const WEEK = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
/** Rótulo de um dia do ciclo: dias da semana nos ciclos múltiplos de 7; "Dia n" nos demais. */
export function dayLabel(index: number, cycleLength: number): string {
  if (cycleLength % 7 !== 0) return `Dia ${index + 1}`;
  return cycleLength === 7 ? WEEK[index] : `S${Math.floor(index / 7) + 1} ${WEEK[index % 7]}`;
}
