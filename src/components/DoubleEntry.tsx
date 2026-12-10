// Double entry. Every receipt and payment is entered on two sides: the account the money moves through,
// and the head it is received under or spent on. The desk types the amount once in the form (the bank side)
// and once more here (the head side). The store refuses the entry unless both sides are there and equal.
import type { ReactNode } from 'react';
import { ArrowDown, Check, Scale, TriangleAlert } from 'lucide-react';
import { inr } from '../lib/format';
import { MoneyInput, cx } from '../ui';

/** `unset` marks a side whose head has not been chosen yet, so `account` is only a prompt. */
export interface EntrySide { account: string; note: string; unset?: boolean }
type Tone = 'idle' | 'ask' | 'bad' | 'ok';

const SideTag = ({ side }: { side: 'Dr' | 'Cr' }) => (
  <span className={cx('mt-0.5 w-9 flex-none rounded-lg py-1 text-center text-[11px] font-bold', side === 'Dr' ? 'bg-brand-tint text-brand' : 'bg-leaf-tint text-leaf')}>{side}</span>
);

function Row({ side, name, note, unset, children, tone }: { side: 'Dr' | 'Cr'; name: string; note: string; unset?: boolean; children: ReactNode; tone?: Tone }) {
  return (
    <div className={cx('flex flex-wrap items-start gap-x-3 gap-y-2 rounded-2xl bg-white px-3.5 py-3 transition-shadow',
      tone === 'ask' && 'ring-2 ring-amber', tone === 'bad' && 'ring-2 ring-rose')}>
      <SideTag side={side} />
      <div className="min-w-[150px] flex-1">
        <div className={cx('text-[14.5px] font-semibold leading-snug', unset ? 'text-mute' : 'text-ink')}>{name}</div>
        <div className="text-[12.5px] text-body">{note}</div>
      </div>
      <div className="w-full flex-none sm:w-[168px]">
        <div className="mb-1 text-[11.5px] font-bold uppercase tracking-wider text-mute sm:text-right">{side === 'Dr' ? 'Debit' : 'Credit'}</div>
        {children}
      </div>
    </div>
  );
}

const Fixed = ({ amount, hint }: { amount: number; hint: string }) => (
  <div className="sm:text-right">
    <div className={cx('num font-display text-[19px] font-semibold leading-tight tracking-tight', !(amount > 0) && 'text-mute')}>{amount > 0 ? inr(amount) : inr(0)}</div>
    <div className="text-[11.5px] text-mute">{hint}</div>
  </div>
);

/**
 * The two sides of one entry, inside a receipt or payment form.
 * `amount` is the bank side (typed in the form's amount field); `contra` is the head side, typed here.
 */
export function DoubleEntry({ what, debit, credit, amount, contra, onContra }: {
  what: 'receipt' | 'payment'; debit: EntrySide; credit: EntrySide; amount: number; contra: number; onContra: (n: number) => void;
}) {
  const typed: 'Dr' | 'Cr' = what === 'receipt' ? 'Cr' : 'Dr';
  const typedSide = typed === 'Dr' ? debit : credit;
  const against = typedSide.unset ? `on the ${typed === 'Dr' ? 'debit' : 'credit'} side` : `against ${typedSide.account}`;
  const otherWord = typed === 'Dr' ? 'debit' : 'credit';
  const debitAmt = what === 'receipt' ? amount : contra;
  const creditAmt = what === 'receipt' ? contra : amount;
  const tone: Tone = !(amount > 0) && !(contra > 0) ? 'idle' : !(contra > 0) ? 'ask' : contra !== amount ? 'bad' : 'ok';
  const input = <MoneyInput value={contra} onChange={onContra} placeholder="Enter this side" />;
  const fixed = <Fixed amount={amount} hint="The amount typed above" />;

  return (
    <div className="rounded-tile bg-ground p-4 sm:col-span-2" data-double-entry={tone}>
      <div className="mb-3 flex items-center gap-3">
        <span className="grid h-8 w-8 flex-none place-items-center rounded-xl bg-white text-brand"><Scale className="h-4 w-4" /></span>
        <div className="min-w-0">
          <div className="font-display text-[15.5px] font-semibold leading-tight">Double entry</div>
          <div className="text-[12.5px] text-body">Every {what} is entered on two sides. It is saved only when both sides are equal.</div>
        </div>
      </div>
      <div className="grid gap-2">
        <Row side="Dr" name={debit.account} note={debit.note} unset={debit.unset} tone={typed === 'Dr' ? tone : undefined}>{typed === 'Dr' ? input : fixed}</Row>
        <Row side="Cr" name={credit.account} note={credit.note} unset={credit.unset} tone={typed === 'Cr' ? tone : undefined}>{typed === 'Cr' ? input : fixed}</Row>
      </div>
      <div role="status" className={cx('mt-3 flex items-start gap-2.5 rounded-2xl px-3.5 py-3 text-[13.5px] leading-snug',
        tone === 'idle' && 'bg-white text-body', tone === 'ask' && 'bg-amber-tint text-amber-deep', tone === 'bad' && 'bg-rose-tint text-rose-deep', tone === 'ok' && 'bg-leaf-tint text-ink')}>
        {tone === 'ok' ? <Check className="mt-0.5 h-4 w-4 flex-none text-leaf" /> : tone === 'idle' ? <ArrowDown className="mt-0.5 h-4 w-4 flex-none rotate-180" /> : <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />}
        <span>
          {tone === 'idle' && <>Type the amount above first. You will then enter it once more here, on the {otherWord} side.</>}
          {tone === 'ask' && (amount > 0
            ? <><b className="font-semibold">Now enter the {otherWord} side.</b> Type <span className="num font-semibold">{inr(amount)}</span> {against} to complete this {what}.</>
            : <><b className="font-semibold">Enter the {otherWord} side.</b> Every {what} needs both sides.</>)}
          {tone === 'bad' && (amount > 0
            ? <><b className="font-semibold">The two sides do not agree.</b> Debit <span className="num font-semibold">{inr(debitAmt)}</span>, credit <span className="num font-semibold">{inr(creditAmt)}</span>, difference <span className="num font-semibold">{inr(Math.abs(debitAmt - creditAmt))}</span>. Correct one of them.</>
            : <><b className="font-semibold">The {what === 'receipt' ? 'debit' : 'credit'} side is missing.</b> Type the amount above as well.</>)}
          {tone === 'ok' && <><b className="font-semibold">Both sides agree.</b> Debit <span className="num font-semibold">{inr(debitAmt)}</span> and credit <span className="num font-semibold">{inr(creditAmt)}</span>.</>}
        </span>
      </div>
    </div>
  );
}

/** The two sides of an entry that is already saved, for detail screens. */
export function EntryView({ debit, credit, amount, state }: { debit: EntrySide; credit: EntrySide; amount: number; state: string }) {
  return (
    <div className="rounded-tile bg-ground p-4">
      <div className="mb-3 flex items-center gap-2">
        <Scale className="h-4 w-4 text-brand" />
        <span className="font-display text-[15px] font-semibold">Double entry</span>
        <span className="ml-auto text-[12.5px] text-body">{state}</span>
      </div>
      <div className="grid gap-2">
        {([['Dr', debit], ['Cr', credit]] as const).map(([side, x]) => (
          <div key={side} className="flex flex-wrap items-start gap-x-3 gap-y-1 rounded-2xl bg-white px-3.5 py-2.5">
            <SideTag side={side} />
            <div className="min-w-[150px] flex-1">
              <div className="text-[14px] font-semibold leading-snug text-ink">{x.account}</div>
              <div className="text-[12.5px] text-body">{x.note}</div>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-bold uppercase tracking-wider text-mute">{side === 'Dr' ? 'Debit' : 'Credit'}</div>
              <div className="num text-[15px] font-semibold">{inr(amount)}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2.5 flex items-center gap-2 px-1 text-[13px] text-body">
        <Check className="h-4 w-4 flex-none text-leaf" />Both sides agree at <span className="num font-semibold text-ink">{inr(amount)}</span>.
      </div>
    </div>
  );
}
