// "Click a tile, see a short detail": the pop-up card (the chosen option 2) and the button every dashboard tile is wrapped in.
// The card opens in the centre, the dashboard softens behind it, and the big figure sits on the tile's own colour.
import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { create } from 'zustand';
import { ArrowRight, ArrowUpRight, Check, CornerUpLeft, Info, X } from 'lucide-react';
import { useStore } from '../lib/store';
import type { Detail, DetailTone } from '../lib/details';
import { Button, Textarea, cx, report } from '../ui';

// `seq` gives every opening its own key, so a tile clicked while the last card is still fading out always opens.
const useDetail = create<{ detail: Detail | null; seq: number; show: (d: Detail) => void; close: () => void }>(set => ({
  detail: null, seq: 0, show: detail => set(s => ({ detail, seq: s.seq + 1 })), close: () => set({ detail: null }),
}));
export const showDetail = (d: Detail) => useDetail.getState().show(d);

const TOP: Record<DetailTone, string> = {
  sky: 'bg-sky-tint', leaf: 'bg-leaf-tint', amber: 'bg-amber-tint', brand: 'bg-brand-tint', rose: 'bg-rose-tint', sun: 'bg-sun', neutral: 'bg-ground',
  brandSolid: 'bg-brand text-white', leafSolid: 'bg-leaf text-white', skySolid: 'bg-sky text-white',
};
const BAR: Record<DetailTone, string> = {
  sky: 'bg-sky', leaf: 'bg-leaf', amber: 'bg-amber', brand: 'bg-brand', rose: 'bg-rose', sun: 'bg-brand', neutral: 'bg-brand', brandSolid: 'bg-brand', leafSolid: 'bg-leaf', skySolid: 'bg-sky',
};

/** Small round arrow that tells you a tile can be clicked. */
export function GoChip({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cx('pointer-events-none absolute grid h-6 w-6 place-items-center rounded-full bg-white/75 text-ink opacity-60 transition group-hover/tap:translate-x-px group-hover/tap:-translate-y-px group-hover/tap:opacity-100', className)}>
      <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.4} />
    </span>
  );
}

/** Any dashboard tile: a button that opens the pop-up card. `detail` is worked out only when the tile is clicked. */
export function Tap({ detail, chip = 'tr', className, children, label }: { detail: () => Detail; chip?: 'tr' | 'br' | 'none'; className?: string; children: ReactNode; label?: string }) {
  return (
    <button type="button" aria-label={label} onClick={() => showDetail(detail())}
      className={cx('group/tap relative text-left transition duration-150 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink active:translate-y-0', className)}>
      {children}
      {chip !== 'none' && <GoChip className={chip === 'tr' ? 'right-3 top-3' : 'bottom-3 right-3'} />}
    </button>
  );
}

function Body({ d, onClose }: { d: Detail; onClose: () => void }) {
  const s = useStore();
  const nav = useNavigate();
  const [returning, setReturning] = useState(false);
  const [remarks, setRemarks] = useState('');
  const solid = d.tone === 'brandSolid' || d.tone === 'leafSolid' || d.tone === 'skySolid';
  const decide = (decision: 'approve' | 'return') => {
    if (!d.decide) return;
    const { kind, id } = d.decide;
    const run = kind === 'bills' ? s.decideBill : kind === 'budgets' ? s.decideBudget : kind === 'reapp' ? s.decideReappropriation : kind === 'purchases' ? s.decidePurchase : s.decideExpense;
    const res = run(id, decision, remarks);
    // an ordered re-appropriation note now carries its note order number
    const no = kind === 'reapp' && decision === 'approve' && res.ok ? useStore.getState().reappropriations.find(x => x.id === id)?.noteOrderNo : undefined;
    if (report(res, no ? `Ordered by note order No. ${no}` : decision === 'approve' ? 'Approved' : 'Returned for correction')) onClose();
  };
  const purchase = d.decide?.kind === 'purchases' ? s.purchases.find(x => x.id === d.decide?.id) : undefined;
  const approveLabel = d.decide?.kind === 'reapp' ? 'Order' : purchase?.status === 'Award Approval' ? 'Approve and award' : purchase ? 'Approve need' : 'Approve';
  const go = () => { if (d.action) { onClose(); nav(d.action.to); } };

  return (
    <>
      <div className={cx('relative rounded-[24px] px-6 pb-5 pt-5', TOP[d.tone])}>
        <button type="button" aria-label="Close" onClick={onClose} className={cx('absolute right-3.5 top-3.5 grid h-9 w-9 place-items-center rounded-full transition', solid ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-white/70 text-ink hover:bg-white')}><X className="h-4 w-4" /></button>
        <div className="pr-10 text-[11px] font-bold uppercase tracking-[.1em] opacity-70">{d.kicker}</div>
        <div className="mt-2 pr-6 text-[15px] font-semibold leading-snug opacity-90">{d.label}</div>
        <div className="num font-display text-[38px] font-semibold leading-[1.15] tracking-tight">{d.value}</div>
        {d.sub && <div className="mt-0.5 text-[13px] opacity-80">{d.sub}</div>}
      </div>

      <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2.5 pb-1 pt-[18px]">
        {d.rows.length > 0 ? (
          <div>
            {d.title && <div className="mb-2 text-[11px] font-bold uppercase tracking-[.1em] text-mute">{d.title}</div>}
            {d.rows.map((r, i) => (
              <div key={i} className="py-[7px]">
                <div className="flex items-baseline justify-between gap-4 text-[14px]">
                  <span className="min-w-0 text-body">
                    <span className="block truncate">{r.label}</span>
                    {r.sub && <span className="block truncate text-[12px] text-mute">{r.sub}</span>}
                  </span>
                  <b className="num whitespace-nowrap font-semibold text-ink">{r.value}</b>
                </div>
                {r.pct != null && <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ground"><div className={cx('h-full rounded-full', BAR[d.tone])} style={{ width: `${Math.max(0, Math.min(100, r.pct))}%` }} /></div>}
              </div>
            ))}
          </div>
        ) : d.empty ? (
          <div className="rounded-2xl bg-ground px-4 py-6 text-center text-[14px] text-body">{d.empty}</div>
        ) : null}
        {d.note && (
          <div className="flex gap-2.5 rounded-2xl bg-ground px-3.5 py-3 text-[13px] leading-snug text-body">
            <Info className="mt-px h-4 w-4 flex-none text-brand" /><span>{d.note}</span>
          </div>
        )}
        {returning && (
          <div>
            <div className="mb-1.5 text-[13px] font-semibold">What should be corrected?</div>
            <Textarea autoFocus value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Your remarks go back with it" />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 px-2.5 pb-2 pt-3.5">
        {d.decide && !returning && (
          <>
            <Button variant="success" icon={<Check />} onClick={() => decide('approve')}>{approveLabel}</Button>
            <Button variant="warn" icon={<CornerUpLeft />} onClick={() => setReturning(true)}>Return</Button>
          </>
        )}
        {d.decide && returning && (
          <>
            <Button variant="soft" onClick={() => setReturning(false)}>Cancel</Button>
            <Button variant="warn" icon={<CornerUpLeft />} onClick={() => decide('return')}>Send back</Button>
          </>
        )}
        {d.action && !returning && (
          d.decide
            ? <button type="button" onClick={go} className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-2.5 text-[13.5px] font-semibold text-ink hover:bg-ground">{d.action.label}<ArrowRight className="h-4 w-4" /></button>
            : <button type="button" onClick={go} className="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-[14px] font-semibold text-white transition hover:bg-brand-deep">{d.action.label}<ArrowRight className="h-4 w-4" /></button>
        )}
      </div>
    </>
  );
}

/** Mounted once in the shell. */
export function DetailPop() {
  const { detail, seq, close } = useDetail();
  const { pathname } = useLocation();
  const role = useStore(s => s.role);
  useEffect(() => { close(); }, [pathname, role, close]);
  useEffect(() => {
    if (!detail) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detail, close]);
  // Opens with a short CSS animation and closes at once: nothing can be left half-open, however fast the clicks come.
  if (!detail) return null;
  return (
    <div key={seq} className="pop-veil fixed inset-0 z-50 flex items-center justify-center bg-[rgba(244,243,248,.62)] p-4 backdrop-blur-[7px]"
      onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <div role="dialog" aria-modal="true" aria-label={`${detail.label}: short detail`}
        className="pop-card flex max-h-[calc(100vh-48px)] w-full max-w-[540px] flex-col rounded-[32px] bg-white p-3.5 shadow-[0_40px_90px_-36px_rgba(23,22,42,.55)]">
        <Body d={detail} onClose={close} />
      </div>
    </div>
  );
}
