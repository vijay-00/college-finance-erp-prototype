// The design-10 component kit. Rules: tinted or white blocks on the #F4F3F8 ground, big radii,
// NO borders and NO shadows on cards, Outfit for headings and figures, DM Sans for text.
import { Children, Fragment, isValidElement, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowUp, ArrowUpRight, Check, ChevronDown, ChevronLeft, ChevronRight, CornerUpLeft, Paperclip, Search, X } from 'lucide-react';
import { create } from 'zustand';
import type { HistoryEvent, Res } from './lib/types';
import { ROLE_LABEL } from './lib/types';
import { fmtDate } from './lib/format';
import type { Decision } from './lib/store';

export const cx = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ');

export type Tone = 'brand' | 'leaf' | 'sky' | 'amber' | 'rose' | 'ink' | 'neutral';
export const TINT: Record<Tone, string> = { brand: 'bg-brand-tint', leaf: 'bg-leaf-tint', sky: 'bg-sky-tint', amber: 'bg-amber-tint', rose: 'bg-rose-tint', ink: 'bg-ink', neutral: 'bg-white' };
export const SOLID: Record<Tone, string> = { brand: 'bg-brand', leaf: 'bg-leaf', sky: 'bg-sky', amber: 'bg-amber', rose: 'bg-rose', ink: 'bg-ink', neutral: 'bg-mute' };
export const TEXT: Record<Tone, string> = { brand: 'text-brand', leaf: 'text-leaf', sky: 'text-sky', amber: 'text-amber-deep', rose: 'text-rose-deep', ink: 'text-ink', neutral: 'text-body' };
/** Hex values for charts. */
export const HEX = { brand: '#5B4BE6', brandTint: '#E8E5FB', leaf: '#1E9E6A', leafTint: '#DDF3E8', sky: '#2F7BE8', amber: '#D98A1B', rose: '#D9506A', coral: '#FF7A59', grid: '#ECEAF5', body: '#55536B', ink: '#17162A' };

// ───────── layout blocks ─────────
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('rounded-panel bg-white p-6', className)}>{children}</div>;
}
export function SectionTitle({ title, note, children }: { title: string; note?: string; children?: ReactNode }) {
  return (
    <div className="mb-3.5 mt-7 flex items-baseline gap-3">
      <h2 className="text-[22px] font-semibold tracking-tight">{title}</h2>
      {note && <span className="text-sm text-body">{note}</span>}
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </div>
  );
}
export function CardTitle({ title, note, children }: { title: string; note?: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start gap-3">
      <div>
        <h3 className="text-[19px] font-semibold tracking-tight">{title}</h3>
        {note && <div className="mt-0.5 text-[13.5px] text-body">{note}</div>}
      </div>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </div>
  );
}

/** Summary figure: tinted block, label, big Outfit number, small note, solid icon square. */
export function Stat({ label, value, sub, tone = 'brand', icon, solid, className, onClick }: { label: string; value: ReactNode; sub?: ReactNode; tone?: Tone; icon?: ReactNode; solid?: boolean; className?: string; onClick?: () => void }) {
  const Box = onClick ? 'button' : 'div';
  return (
    <Box {...(onClick ? { type: 'button' as const, onClick } : {})} className={cx('group/tap relative flex min-h-[132px] flex-col rounded-[26px] p-[18px] text-left', onClick && 'transition duration-150 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink active:translate-y-0', solid ? `${SOLID[tone]} text-white` : TINT[tone], className)}>
      <div className={cx('max-w-[70%] text-[13.5px] font-semibold leading-tight', solid ? 'text-white' : 'text-body')}>{label}</div>
      {icon && <div className={cx('absolute right-3.5 top-3.5 grid h-9 w-9 place-items-center rounded-xl text-white [&>svg]:h-[17px] [&>svg]:w-[17px]', solid ? 'bg-white/20' : SOLID[tone])}>{icon}</div>}
      <div className="num mt-auto whitespace-nowrap pt-3.5 font-display text-2xl font-semibold tracking-tight">{value}</div>
      {sub && <div className={cx('mt-0.5 text-xs', onClick && 'pr-7', solid ? 'text-white/90' : 'text-body')}>{sub}</div>}
      {onClick && <span aria-hidden className={cx('pointer-events-none absolute bottom-3 right-3 grid h-6 w-6 place-items-center rounded-full opacity-60 transition group-hover/tap:translate-x-px group-hover/tap:-translate-y-px group-hover/tap:opacity-100', solid ? 'bg-white/25 text-white' : 'bg-white/75 text-ink')}><ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.4} /></span>}
    </Box>
  );
}
export function Progress({ value, tone = 'brand', className }: { value: number; tone?: Tone; className?: string }) {
  return (
    <div className={cx('h-3.5 overflow-hidden rounded-full bg-[#EFEDF8]', className)}>
      <div className={cx('h-full rounded-full', SOLID[tone])} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

// ───────── buttons and pills ─────────
type Variant = 'primary' | 'ink' | 'soft' | 'ghost' | 'danger' | 'success' | 'warn';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-deep',
  ink: 'bg-ink text-white hover:bg-[#2A2942]',
  soft: 'bg-ground text-ink hover:bg-[#E9E7F2]',
  ghost: 'text-brand hover:bg-brand-tint',
  danger: 'bg-rose-tint text-rose-deep hover:bg-[#F7CFD5]',
  success: 'bg-leaf text-white hover:bg-[#188A5B]',
  warn: 'bg-amber-tint text-amber-deep hover:bg-[#F6E2B8]',
};
export function Button({ variant = 'primary', size = 'md', icon, children, className, ...rest }: { variant?: Variant; size?: 'sm' | 'md'; icon?: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...rest} className={cx('inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50 [&>svg]:h-4 [&>svg]:w-4', size === 'sm' ? 'px-3.5 py-2 text-[13px]' : 'px-5 py-3 text-sm', VARIANT[variant], className)}>
      {icon}{children}
    </button>
  );
}
export function Pill({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx('inline-block whitespace-nowrap rounded-full px-2.5 py-[3px] text-[11.5px] font-bold', tone === 'neutral' ? 'bg-ground text-body' : `${TINT[tone]} ${TEXT[tone]}`, tone === 'ink' && 'text-white')}>{children}</span>;
}
const STATUS_TONE: Record<string, Tone> = {
  Draft: 'neutral', Posted: 'leaf', Submitted: 'amber', 'Pending Verification': 'amber', 'Pending Principal Approval': 'amber',
  Verified: 'sky', Approved: 'sky', Paid: 'leaf', Returned: 'rose', Rejected: 'rose', Published: 'sky', 'Under Evaluation': 'amber',
  Awarded: 'leaf', Ordered: 'sky', Received: 'leaf', Reconciled: 'leaf', Matched: 'leaf', Unmatched: 'amber', Active: 'leaf', Inactive: 'neutral',
  'Need Verification': 'amber', 'Need Approval': 'amber', 'Ready to Tender': 'sky', 'Tender Open': 'sky',
  'Award Verification': 'amber', 'Award Approval': 'amber', 'Evaluation Returned': 'rose',
};
/** One pill per workflow status, same colours everywhere. Amber = waiting, sky = approved, green = money moved, rose = sent back. */
export function StatusPill({ status }: { status: string }) {
  return <Pill tone={STATUS_TONE[status] ?? 'neutral'}>{status}</Pill>;
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div className="inline-flex flex-wrap gap-0.5 rounded-full bg-white p-1.5">
      {tabs.map(t => (
        <button key={t.id} type="button" onClick={() => onChange(t.id)} className={cx('flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition', value === t.id ? 'bg-brand text-white' : 'text-body hover:bg-ground')}>
          {t.label}
          {t.count !== undefined && t.count > 0 && <span className={cx('rounded-full px-1.5 text-[11.5px] font-bold', value === t.id ? 'bg-white/25 text-white' : 'bg-ground text-body')}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ───────── forms ─────────
export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1.5 block text-[13px] font-semibold text-body">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-mute">{hint}</span>}
    </label>
  );
}
export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx('field', p.className)} />;
export const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={cx('field resize-none', p.className)} />;
interface SelectOption { value: string; label: ReactNode; text: string; disabled?: boolean; group?: string }
const textOf = (n: ReactNode): string =>
  n == null || typeof n === 'boolean' ? '' : typeof n === 'string' || typeof n === 'number' ? String(n)
    : Array.isArray(n) ? n.map(textOf).join('') : isValidElement(n) ? textOf((n.props as { children?: ReactNode }).children) : '';
/** Reads <option> and <optgroup> children, so pages keep writing a dropdown the familiar way. */
function readOptions(children: ReactNode, group?: string, out: SelectOption[] = []): SelectOption[] {
  Children.forEach(children, child => {
    if (!isValidElement(child)) return;
    const p = child.props as { children?: ReactNode; value?: string | number; label?: string; disabled?: boolean };
    if (child.type === Fragment) readOptions(p.children, group, out);
    else if (child.type === 'optgroup') readOptions(p.children, p.label, out);
    else if (child.type === 'option') out.push({ value: String(p.value ?? textOf(p.children)), label: p.children, text: textOf(p.children), disabled: p.disabled, group });
  });
  return out;
}
/**
 * The app's dropdown. Same shape as a native select (value, onChange with e.target.value, <option> children),
 * but the list is drawn in the app's own style: rounded, with the chosen row ticked, groups, greyed-out rows,
 * arrow keys, type-to-jump, and it opens upwards when there is no room below.
 */
export function Select({ value, onChange, children, disabled, className, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  const opts = readOptions(children);
  const selectedIndex = opts.findIndex(o => o.value === String(value ?? ''));
  const current = opts[selectedIndex] ?? opts[0];
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxH: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const show = () => {
    if (disabled || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 14, above = r.top - 14;
    const want = Math.min(328, opts.length * 44 + 14);
    const up = below < Math.min(want, 200) && above > below;
    const width = Math.min(Math.max(r.width, 220), window.innerWidth - 16);
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), width, maxH: Math.max(132, Math.min(328, up ? above : below)), ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }) });
    setActive(selectedIndex >= 0 ? selectedIndex : opts.findIndex(o => !o.disabled));
    setOpen(true);
  };
  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) => !!t && (btn.current?.contains(t as Node) || list.current?.contains(t as Node));
    const down = (e: MouseEvent) => { if (!inside(e.target)) setOpen(false); };
    const scrolled = (e: Event) => { if (!list.current?.contains(e.target as Node)) setOpen(false); };
    const resized = () => setOpen(false);
    document.addEventListener('mousedown', down);
    window.addEventListener('scroll', scrolled, true);
    window.addEventListener('resize', resized);
    return () => { document.removeEventListener('mousedown', down); window.removeEventListener('scroll', scrolled, true); window.removeEventListener('resize', resized); };
  }, [open]);
  useEffect(() => { if (open && active >= 0) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' }); }, [open, active]);

  const choose = (o?: SelectOption) => {
    if (!o || o.disabled) return;
    setOpen(false);
    btn.current?.focus();
    if (o.value !== String(value ?? '')) onChange?.({ target: { value: o.value }, currentTarget: { value: o.value } } as unknown as React.ChangeEvent<HTMLSelectElement>);
  };
  const step = (from: number, dir: 1 | -1) => { for (let i = from + dir; i >= 0 && i < opts.length; i += dir) if (!opts[i].disabled) return i; return from; };
  const onKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!open) show(); else setActive(a => step(a, e.key === 'ArrowDown' ? 1 : -1)); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (open) choose(opts[active]); else show(); }
    else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); }
    else if (e.key === 'Tab') setOpen(false);
    else if (e.key === 'Home' && open) { e.preventDefault(); setActive(step(-1, 1)); }
    else if (e.key === 'End' && open) { e.preventDefault(); setActive(step(opts.length, -1)); }
    else if (e.key.length === 1 && /\S/.test(e.key)) {
      const i = opts.findIndex((o, k) => !o.disabled && k !== active && o.text.toLowerCase().startsWith(e.key.toLowerCase()));
      if (i >= 0) { if (!open) show(); setActive(i); }
    }
  };
  return (
    <>
      <button ref={btn} type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-label={rest['aria-label']} id={rest.id} title={rest.title} disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())} onKeyDown={onKey}
        className={cx('field flex items-center gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60', open && '!bg-white ring-2 ring-brand', className)}>
        <span className={cx('min-w-0 flex-1 truncate', (!current || current.value === '') && 'text-mute')}>{current ? current.label : '\u00a0'}</span>
        <ChevronDown className={cx('h-4 w-4 flex-none text-body transition-transform', open && 'rotate-180')} />
      </button>
      {open && pos && createPortal(
        <ul ref={list} role="listbox" style={{ position: 'fixed', left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxH }}
          className="scroll-thin z-[80] overflow-y-auto rounded-2xl bg-white p-1.5 font-sans text-ink shadow-[0_18px_44px_-22px_rgba(23,22,42,.5)] ring-1 ring-line">
          {opts.length === 0 && <li className="px-3 py-2.5 text-[13.5px] text-body">Nothing to choose from yet.</li>}
          {opts.map((o, i) => {
            const selected = i === selectedIndex;
            return (
              <Fragment key={o.value + i}>
                {o.group && o.group !== opts[i - 1]?.group && <li role="presentation" className="px-3 pb-1 pt-2.5 text-[11px] font-bold uppercase tracking-[.1em] text-mute">{o.group}</li>}
                <li data-i={i} role="option" aria-selected={selected} aria-disabled={o.disabled || undefined}
                  onMouseEnter={() => { if (!o.disabled) setActive(i); }} onMouseDown={e => { e.preventDefault(); choose(o); }}
                  className={cx('flex items-center gap-2 rounded-xl px-3 py-2.5 text-[14px]', o.disabled ? 'cursor-not-allowed text-mute' : 'cursor-pointer', i === active && !o.disabled && 'bg-brand-tint', selected && 'font-semibold text-brand')}>
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {selected && <Check className="h-4 w-4 flex-none" />}
                </li>
              </Fragment>
            );
          })}
        </ul>, document.body)}
    </>
  );
}

export interface ComboOption { value: string; hint?: string }
/**
 * Text field with a pick-list: type anything, or choose one of the options. The list filters as you type,
 * works with the arrow keys and Enter, and closes on Escape or a click outside.
 */
export function Combo({ value, onChange, options, placeholder, newLabel = 'Use as typed' }: { value: string; onChange: (v: string) => void; options: ComboOption[]; placeholder?: string; newLabel?: string }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const q = value.trim().toLowerCase();
  const exact = options.some(o => o.value.toLowerCase() === q);
  // Once a listed value is chosen, show the whole list again so it can be changed with one click.
  const shown = !q || exact ? options : options.filter(o => o.value.toLowerCase().includes(q));
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const pick = (v: string) => { onChange(v); setOpen(false); };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) setOpen(true); else setActive(a => Math.min(shown.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(0, a - 1)); }
    else if (e.key === 'Enter' && open && shown[active]) { e.preventDefault(); pick(shown[active].value); }
    else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); }
    else if (e.key === 'Tab') setOpen(false);
  };
  return (
    <div ref={ref} className="relative">
      <input className="field pr-11" role="combobox" aria-expanded={open} aria-autocomplete="list" autoComplete="off" value={value} placeholder={placeholder}
        onChange={e => { onChange(e.target.value); setOpen(true); setActive(0); }} onFocus={() => setOpen(true)} onKeyDown={onKey} />
      <button type="button" tabIndex={-1} aria-label={open ? 'Hide the list' : 'Show the list'} onMouseDown={e => e.preventDefault()} onClick={() => setOpen(o => !o)}
        className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-body transition hover:bg-white">
        <ChevronDown className={cx('h-4 w-4 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul role="listbox" className="scroll-thin absolute left-0 top-[calc(100%+6px)] z-30 max-h-[264px] w-[380px] min-w-full max-w-[86vw] overflow-y-auto rounded-2xl bg-white p-1.5 shadow-[0_18px_44px_-22px_rgba(23,22,42,.5)] ring-1 ring-line">
          {shown.map((o, i) => {
            const selected = o.value.toLowerCase() === q;
            return (
              <li key={o.value} role="option" aria-selected={selected} onMouseEnter={() => setActive(i)} onMouseDown={e => { e.preventDefault(); pick(o.value); }}
                className={cx('flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-[14px]', i === active ? 'bg-brand-tint' : 'bg-white', selected && 'font-semibold text-brand')}>
                <span className="min-w-0 flex-1 truncate">{o.value}</span>
                {o.hint && <span className="flex-none text-[12px] font-normal text-mute">{o.hint}</span>}
                {selected && <Check className="h-4 w-4 flex-none" />}
              </li>
            );
          })}
          {shown.length === 0 && (
            <li className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-[13.5px] text-body">
              <span className="rounded-full bg-amber-tint px-2 py-0.5 text-[11.5px] font-bold text-amber-deep">New</span>
              <span className="min-w-0 truncate">{newLabel}: <b className="font-semibold text-ink">{value.trim()}</b></span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/** Rupee amount input. Emits a number (0 when empty). */
export function MoneyInput({ value, onChange, placeholder }: { value: number; onChange: (n: number) => void; placeholder?: string }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-body">₹</span>
      <input type="number" min={0} className="field num pl-8" value={value || ''} placeholder={placeholder ?? '0'} onChange={e => onChange(Math.max(0, Number(e.target.value) || 0))} />
    </div>
  );
}
/** Simulated upload: remembers the chosen file's name only. Nothing leaves the browser. */
export function FilePick({ value, onChange, label = 'Attach supporting document' }: { value?: string; onChange: (name?: string) => void; label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-ground px-4 py-3">
      <Paperclip className="h-4 w-4 text-body" />
      <span className={cx('min-w-0 flex-1 truncate text-[14.5px]', value ? 'text-ink' : 'text-mute')}>{value ?? label}</span>
      <input ref={ref} type="file" className="hidden" onChange={e => onChange(e.target.files?.[0]?.name)} />
      {value && <button type="button" className="text-xs font-semibold text-rose-deep" onClick={() => onChange(undefined)}>Remove</button>}
      <button type="button" className="text-[13px] font-semibold text-brand" onClick={() => ref.current?.click()}>{value ? 'Replace' : 'Choose file'}</button>
    </div>
  );
}

// ───────── modal ─────────
/** `meta` is a row of facts shown under the title, such as a document number: read, not typed. */
export function Modal({ open, onClose, title, note, meta, children, footer, wide }: { open: boolean; onClose: () => void; title: string; note?: string; meta?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
          <motion.div role="dialog" aria-modal="true" aria-label={title} className={cx('flex max-h-[90vh] w-full flex-col rounded-panel bg-white', wide ? 'max-w-4xl' : 'max-w-xl')} initial={{ y: 18, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 10, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 30 }}>
            <div className="flex items-start gap-3 px-7 pb-2 pt-6">
              <div>
                <h3 className="text-[22px] font-semibold tracking-tight">{title}</h3>
                {note && <div className="mt-0.5 text-sm text-body">{note}</div>}
                {meta && <div className="mt-2.5 flex flex-wrap items-center gap-2">{meta}</div>}
              </div>
              <button type="button" aria-label="Close" onClick={onClose} className="ml-auto grid h-9 w-9 place-items-center rounded-full bg-ground text-body hover:bg-[#E9E7F2]"><X className="h-4 w-4" /></button>
            </div>
            <div className="scroll-thin flex-1 overflow-y-auto px-7 py-4">{children}</div>
            {footer && <div className="flex flex-wrap items-center justify-end gap-2 px-7 pb-6 pt-3">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Approve / return / reject with remarks. Used at every approval desk so the three choices read the same everywhere. */
export function DecisionPanel({ approveLabel = 'Approve', onDecide }: { approveLabel?: string; onDecide: (decision: Decision, remarks: string) => void }) {
  const [remarks, setRemarks] = useState('');
  return (
    <div className="rounded-tile bg-ground p-4">
      <Field label="Remarks" hint="Required when you return or reject.">
        <Textarea className="!bg-white" value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="What should the other desk know?" />
      </Field>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button variant="danger" icon={<X />} onClick={() => onDecide('reject', remarks)}>Reject</Button>
        <Button variant="warn" icon={<CornerUpLeft />} onClick={() => onDecide('return', remarks)}>Return for correction</Button>
        <Button variant="success" icon={<Check />} onClick={() => onDecide('approve', remarks)}>{approveLabel}</Button>
      </div>
    </div>
  );
}

// ───────── data display ─────────
export function KeyValue({ items, cols = 2 }: { items: [string, ReactNode][]; cols?: 2 | 3 }) {
  return (
    <dl className={cx('grid grid-cols-1 gap-x-6 gap-y-3.5', cols === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="text-xs font-semibold text-mute">{k}</dt>
          <dd className="mt-0.5 text-[14.5px] font-medium text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
/** Who did what, when — the history carried by every bill, budget, purchase, tender and expense. */
export function Timeline({ events }: { events: HistoryEvent[] }) {
  return (
    <ol className="space-y-0">
      {events.map((e, i) => (
        <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
          {i < events.length - 1 && <span className="absolute left-[9px] top-5 h-full w-0.5 bg-line" />}
          <span className={cx('relative mt-1 h-5 w-5 flex-none rounded-full', /Reject|Return/.test(e.action) ? 'bg-rose-tint' : /\bApproved\b|Paid|Payment processed|posted|Verified|awarded|received|recorded/i.test(e.action) ? 'bg-leaf-tint' : 'bg-brand-tint')}>
            <span className={cx('absolute inset-[6px] rounded-full', /Reject|Return/.test(e.action) ? 'bg-rose' : /\bApproved\b|Paid|Payment processed|posted|Verified|awarded|received|recorded/i.test(e.action) ? 'bg-leaf' : 'bg-brand')} />
          </span>
          <div>
            <div className="text-[14px] font-semibold">{e.action}</div>
            <div className="text-[12.5px] text-body">{ROLE_LABEL[e.by]} · {fmtDate(e.at)}</div>
            {e.remarks && <div className="mt-1 rounded-xl bg-ground px-3 py-2 text-[13px] text-body">{e.remarks}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}
export function Empty({ icon, title, body, children }: { icon?: ReactNode; title: string; body?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      {icon && <div className="mb-4 grid h-14 w-14 place-items-center rounded-[20px] bg-brand-tint text-brand [&>svg]:h-6 [&>svg]:w-6">{icon}</div>}
      <div className="font-display text-lg font-semibold">{title}</div>
      {body && <div className="mt-1 max-w-sm text-sm text-body">{body}</div>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

/** An on/off switch. */
export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={cx('relative h-7 w-12 flex-none rounded-full transition', on ? 'bg-brand' : 'bg-[#D5D2E3]')}>
      <span className={cx('absolute top-1 h-5 w-5 rounded-full bg-white transition-all', on ? 'left-6' : 'left-1')} />
    </button>
  );
}

export interface Column<T> { key: string; header: string; render: (row: T) => ReactNode; align?: 'left' | 'right'; sort?: (row: T) => string | number; width?: string }
/**
 * Table with search, click-to-sort headers and paging. Rows are tinted on hover; no grid lines.
 * `footer` adds a totals row under every page, one cell per column key (a column left out stays empty).
 */
export function DataTable<T>({ rows, columns, search, placeholder = 'Search', pageSize = 8, empty, onRowClick, toolbar, rowKey, footer }: {
  rows: T[]; columns: Column<T>[]; search?: (row: T) => string; placeholder?: string; pageSize?: number; empty?: ReactNode;
  onRowClick?: (row: T) => void; toolbar?: ReactNode; rowKey: (row: T) => string; footer?: Record<string, ReactNode>;
}) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const filtered = useMemo(() => {
    let out = rows;
    if (search && q.trim()) { const needle = q.trim().toLowerCase(); out = out.filter(r => search(r).toLowerCase().includes(needle)); }
    if (sort) {
      const col = columns.find(c => c.key === sort.key);
      if (col?.sort) out = [...out].sort((a, b) => { const x = col.sort!(a), y = col.sort!(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
    }
    return out;
  }, [rows, q, sort, search, columns]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const shown = filtered.slice(current * pageSize, current * pageSize + pageSize);
  return (
    <div>
      {(search || toolbar) && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {search && (
            <div className="flex w-72 items-center gap-2 rounded-full bg-ground px-4 py-2.5 text-sm">
              <Search className="h-4 w-4 text-body" />
              <input className="w-full bg-transparent outline-none placeholder:text-mute" placeholder={placeholder} value={q} onChange={e => { setQ(e.target.value); setPage(0); }} />
            </div>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2">{toolbar}</div>
        </div>
      )}
      {filtered.length === 0 ? (empty ?? <Empty title="Nothing to show" body="No records match what you are looking for." />) : (
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-[14px]">
            <thead>
              <tr>
                {columns.map(c => (
                  <th key={c.key} style={{ width: c.width }} className={cx('whitespace-nowrap bg-ground px-3.5 py-2.5 text-[11.5px] font-bold uppercase tracking-wider text-mute first:rounded-l-xl last:rounded-r-xl', c.align === 'right' ? 'text-right' : 'text-left')}>
                    {c.sort ? (
                      <button type="button" className="inline-flex items-center gap-1 uppercase tracking-wider" onClick={() => setSort(s => s?.key === c.key ? (s.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 })}>
                        {c.header}{sort?.key === c.key && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                      </button>
                    ) : c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map(r => (
                <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cx('group', onRowClick && 'cursor-pointer')}>
                  {columns.map(c => (
                    <td key={c.key} className={cx('px-3.5 py-3 align-middle transition group-hover:bg-[#FAF9FD] first:rounded-l-xl last:rounded-r-xl', c.align === 'right' && 'num text-right')}>{c.render(r)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
            {footer && (
              <tfoot>
                <tr>
                  {columns.map(c => (
                    <td key={c.key} className={cx('whitespace-nowrap bg-ground px-3.5 py-3 font-display font-semibold first:rounded-l-xl last:rounded-r-xl', c.align === 'right' && 'num text-right')}>{footer[c.key]}</td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      {filtered.length > pageSize && (
        <div className="mt-3 flex items-center gap-2 text-[13px] text-body">
          <span>{current * pageSize + 1}–{Math.min(filtered.length, (current + 1) * pageSize)} of {filtered.length}</span>
          <div className="ml-auto flex items-center gap-1">
            <button type="button" aria-label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)} className="grid h-9 w-9 place-items-center rounded-full bg-ground disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
            <span className="px-2 font-semibold text-ink">{current + 1} / {pages}</span>
            <button type="button" aria-label="Next page" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="grid h-9 w-9 place-items-center rounded-full bg-ground disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      )}
    </div>
  );
}

// ───────── toasts ─────────
interface ToastItem { id: number; text: string; tone: 'ok' | 'error' }
const useToasts = create<{ items: ToastItem[]; push: (text: string, tone: 'ok' | 'error') => void; drop: (id: number) => void }>(set => ({
  items: [],
  push: (text, tone) => { const id = Date.now() + Math.random(); set(s => ({ items: [...s.items, { id, text, tone }] })); setTimeout(() => set(s => ({ items: s.items.filter(i => i.id !== id) })), tone === 'error' ? 6000 : 3200); },
  drop: id => set(s => ({ items: s.items.filter(i => i.id !== id) })),
}));
export const toast = (text: string, tone: 'ok' | 'error' = 'ok') => useToasts.getState().push(text, tone);
/** Shows the outcome of a store action. Returns true when it succeeded, so callers can close their dialog. */
export function report(res: Res, success: string): boolean {
  if (res.ok) { toast(success); return true; }
  toast(res.error, 'error');
  return false;
}
export function Toaster() {
  const { items, drop } = useToasts();
  return (
    <div className="pointer-events-none fixed bottom-6 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2">
      <AnimatePresence>
        {items.map(t => (
          <motion.button key={t.id} type="button" onClick={() => drop(t.id)} initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 8, opacity: 0 }} className={cx('pointer-events-auto max-w-lg rounded-full px-5 py-3 text-left text-sm font-semibold text-white', t.tone === 'error' ? 'bg-rose-deep' : 'bg-ink')}>
            {t.text}
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  );
}

/** Counts up to `value` once when it first appears, then follows changes immediately. */
export function useCountUp(value: number, ms = 700) {
  const [shown, setShown] = useState(0);
  const first = useRef(true);
  useEffect(() => {
    if (!first.current) { setShown(value); return; }
    first.current = false;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => { const t = Math.min(1, (now - start) / ms); setShown(Math.round(value * (1 - Math.pow(1 - t, 3)))); if (t < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}
