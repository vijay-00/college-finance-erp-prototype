// What a head's money is in the books, chosen when a head is added. The golden rules decide where it is posted:
// income and expenses are the college's own; money held for others is owed back to them; an advance is owed by staff.
import type { PaymentUse, ReceiptUse } from '../lib/types';
import { cx } from '../ui';

interface UseOption<T extends string> { id: T | ''; label: string; note: string }

export const PAYMENT_USES: UseOption<PaymentUse>[] = [
  { id: '', label: 'Expense', note: 'Money the college spends.' },
  { id: 'release', label: 'Refund or pass on', note: 'Pays out money the account holds for others: a deposit refunded, or fees, insurance or loan amounts passed on.' },
  { id: 'advance', label: 'Advance to staff', note: 'Lent to a staff member and recovered later. Kept as owed to the college, not spent.' },
];
export const RECEIPT_USES: UseOption<ReceiptUse>[] = [
  { id: '', label: 'Income', note: 'Money that belongs to the college.' },
  { id: 'held', label: 'Held for others', note: 'A deposit, or an amount collected to pass on. Owed back, so it is not income.' },
  { id: 'recovery', label: 'Advance paid back', note: 'A staff member repaying an advance. It clears what they owe, so it is not income.' },
];

/** The line under the head side of the double-entry panel, by what the head's money is. */
export const paymentSideNote = (use?: PaymentUse) =>
  use === 'release' ? 'Money held for others goes back out: what the account owes goes down'
    : use === 'advance' ? 'Lent to the staff member: owed back to the college, not an expense'
      : 'Money is paid under this head';
export const receiptSideNote = (use?: ReceiptUse) =>
  use === 'held' ? 'Owed to the giver: held for others, not income'
    : use === 'recovery' ? 'Clears what the staff member owed: not income'
      : 'Money is received under this head';
/** Short tag shown next to a head that is not plain income or expense. */
export const useTag = (use?: PaymentUse | ReceiptUse) =>
  use === 'release' ? 'refund or pass on' : use === 'advance' ? 'advance' : use === 'held' ? 'held for others' : use === 'recovery' ? 'advance paid back' : '';

export function UsePicker<T extends string>({ label, options, value, onChange }: { label: string; options: UseOption<T>[]; value: T | ''; onChange: (v: T | '') => void }) {
  return (
    <fieldset className="mt-4">
      <legend className="text-[13px] font-semibold">{label}</legend>
      <div className="mt-2 grid gap-2">
        {options.map(o => (
          <label key={o.id || 'plain'} className={cx('flex cursor-pointer flex-col gap-1 rounded-2xl border px-3.5 py-3 transition', value === o.id ? 'border-brand bg-brand-tint' : 'border-line bg-white hover:bg-ground')}>
            <span className="flex items-center gap-2 text-[14px] font-semibold">
              <input type="radio" className="h-4 w-4 accent-[#5B4BE6]" checked={value === o.id} onChange={() => onChange(o.id)} />
              {o.label}
            </span>
            <span className="text-[12.5px] leading-snug text-body">{o.note}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
