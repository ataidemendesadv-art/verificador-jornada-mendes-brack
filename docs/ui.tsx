import type { ReactNode } from 'react';

export function Card({ title, icon, children, className = '', action }: { title?: string; icon?: ReactNode; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={`card rounded-xl border border-line bg-white shadow-sm ${className}`}>
      {title && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <h2 className="flex items-center gap-2 font-serif text-lg text-navy">
            {icon}
            {title}
          </h2>
          {action}
        </header>
      )}
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-navy focus:ring-2 focus:ring-navy/15 tnum';

export function Check({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1 py-1.5 text-sm hover:bg-slate-50">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#0f2744]" />
      <span>
        <span className="text-slate-800">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

export function NumberInput({ value, onChange, min, max, step = 1, prefix, suffix }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; prefix?: string; suffix?: string }) {
  return (
    <div className="flex items-stretch overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-navy focus-within:ring-2 focus-within:ring-navy/15">
      {prefix && <span className="flex items-center bg-slate-50 px-2.5 text-sm text-slate-500">{prefix}</span>}
      <input
        type="number"
        inputMode="decimal"
        value={Number.isFinite(value) ? value : ''}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
        className="tnum w-full min-w-0 px-3 py-2 text-sm text-slate-900 outline-none"
      />
      {suffix && <span className="flex items-center bg-slate-50 px-2.5 text-sm text-slate-500">{suffix}</span>}
    </div>
  );
}
