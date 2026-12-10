// Double entry. Every receipt and payment has two sides: the head it is received under or spent on, and the
// bank account the money moves through. The desk chooses the head and types the amount once; the other side
// (the bank account) is entered for them, and this panel shows both sides before anything is saved.
import { ArrowUp, Check, Scale } from 'lucide-react';
import { inr } from '../lib/format';
import { cx } from '../ui';

/** `unset` marks a side whose head has not been chosen yet, so `account` is only a prompt. */
export interface EntrySide { account: string; note: string; unset?: boolean }

const SideTag = ({ side }: { side: 'Dr' | 'Cr' }) => (
  <span className={cx('mt-0.5 w-9 flex-none rounded-lg py-1 text-center text-[11px] font-bold', side === 'Dr' ? 'bg-brand-tint text-brand' : 'bg-leaf-tint text-leaf')}>{side}</span>
);

function Row({ side, x, amount, source }: { side: 'Dr' | 'Cr'; x: EntrySide; amount: number; source: string }) {
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-1 rounded-2xl bg-white px-3.5 py-3">
      <SideTag side={side} />
      <div className="min-w-[150px] flex-1">
        <div className={cx('text-[14.5px] font-semibold leading-snug', x.unset ? 'text-mute' : 'text-ink')}>{x.account}</div>
        <div className="text-[12.5px] text-body">{x.note}</div>
      </div>
      <div className="text-right">
        <div className="text-[11.5px] font-bold uppercase tracking-wider text-mute">{side === 'Dr' ? 'Debit' : 'Credit'}</div>
        <div className={cx('num font-display text-[19px] font-semibold leading-tight tracking-tight', !(amount > 0) && 'text-mute')}>{inr(amount > 0 ? amount : 0)}</div>
        <div className="text-[11.5px] text-mute">{source}</div>
      </div>
    </div>
  );
}

/**
 * The two sides of one entry, inside a receipt or payment form. Nothing is typed here: the head side is the
 * head and amount of the form, and the bank side is the matching entry made for the desk.
 */
export function DoubleEntry({ what, debit, credit, amount }: { what: 'receipt' | 'payment' | 'transfer'; debit: EntrySide; credit: EntrySide; amount: number }) {
  // A receipt credits its head and debits the bank; a payment debits its head and credits the bank.
  const headSide: 'Dr' | 'Cr' = what === 'receipt' ? 'Cr' : 'Dr';
  // A transfer has no head: both sides are bank accounts, one receiving and one giving.
  const source = (side: 'Dr' | 'Cr') => (what === 'transfer' ? (side === 'Dr' ? 'Receives the money' : 'Gives the money') : side === headSide ? 'Your entry above' : 'Entered for you');
  const ready = amount > 0;
  return (
    <div className="rounded-tile bg-ground p-4 sm:col-span-2" data-double-entry={ready ? 'ok' : 'idle'}>
      <div className="mb-3 flex items-center gap-3">
        <span className="grid h-8 w-8 flex-none place-items-center rounded-xl bg-white text-brand"><Scale className="h-4 w-4" /></span>
        <div className="min-w-0">
          <div className="font-display text-[15.5px] font-semibold leading-tight">Double entry</div>
          <div className="text-[12.5px] text-body">{what === 'transfer' ? 'One entry with two sides: the account that receives is debited, the account that gives is credited.' : 'You enter the head and the amount once. The bank account side is entered for you.'}</div>
        </div>
      </div>
      <div className="grid gap-2">
        <Row side="Dr" x={debit} amount={amount} source={source('Dr')} />
        <Row side="Cr" x={credit} amount={amount} source={source('Cr')} />
      </div>
      <div role="status" className={cx('mt-3 flex items-start gap-2.5 rounded-2xl px-3.5 py-3 text-[13.5px] leading-snug', ready ? 'bg-leaf-tint text-ink' : 'bg-white text-body')}>
        {ready ? <Check className="mt-0.5 h-4 w-4 flex-none text-leaf" /> : <ArrowUp className="mt-0.5 h-4 w-4 flex-none" />}
        <span>
          {ready
            ? <><b className="font-semibold">Both sides are entered and agree.</b> Debit <span className="num font-semibold">{inr(amount)}</span> and credit <span className="num font-semibold">{inr(amount)}</span>.</>
            : <>Type the amount above. Both sides of this {what} are filled in from it.</>}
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
