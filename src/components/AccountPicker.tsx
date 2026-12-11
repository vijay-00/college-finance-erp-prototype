// Choosing one of the college's or the hostel's bank accounts. Every page that works on "an account"
// (receipts, payments, statements, bank reconciliation) uses this picker and the ?account=<id> parameter.
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useStore, type State } from '../lib/store';
import { booksOf } from '../lib/selectors';
import { BLOCK_GRANT, MAIN_HOSTEL } from '../lib/seed';
import { isHostelRole, type Desk, type Fund, type Role } from '../lib/types';
import { Select } from '../ui';

/** The offices whose accounts a desk works with: the hostel desks the hostel's, the Principal both, everyone else the college's. */
export const desksOf = (role: Role | null): Desk[] => (isHostelRole(role) ? ['HOSTEL'] : role === 'PRINCIPAL' ? ['COLLEGE', 'HOSTEL'] : ['COLLEGE']);
/**
 * The offices whose books a desk reads in the general ledger, day book and trial balance.
 * The Superintendent works only with the college office, and the hostel desks only with the hostel.
 */
export const booksDesks = (role: Role | null): Desk[] => (role === 'SUPERINTENDENT' ? ['COLLEGE'] : isHostelRole(role) ? ['HOSTEL'] : ['COLLEGE', 'HOSTEL']);
/** The whole demo state, with only the books the signed-in desk reads (see booksDesks). */
export function useBooks(): State {
  const s = useStore();
  return useMemo(() => booksOf(s, booksDesks(s.role)), [s]);
}
/** The office whose accounts a desk keeps (records receipts and payments in), if any. */
export const keptDesk = (role: Role | null): Desk | null => (role === 'ACCOUNTANT' ? 'COLLEGE' : role === 'HOSTEL_ACCOUNTANT' ? 'HOSTEL' : null);
/** The account a desk lands on: the Block Grant account, or the first hostel account for the hostel desks. */
export const homeAccount = (role: Role | null): Fund => (isHostelRole(role) ? MAIN_HOSTEL : BLOCK_GRANT);

export function AccountPicker({ value, onChange, desks, className, label = 'Account', disabled }: {
  value: Fund; onChange: (id: Fund) => void; desks: Desk[]; className?: string; label?: string; disabled?: boolean;
}) {
  const accounts = useStore(s => s.accounts);
  const list = accounts.filter(a => desks.includes(a.desk));
  const groups = [...new Set(list.map(a => a.group))];
  return (
    <Select aria-label={label} className={className} value={value} disabled={disabled} onChange={e => onChange(e.target.value)}>
      {groups.map(g => (
        <optgroup key={g} label={g}>
          {list.filter(a => a.group === g).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </optgroup>
      ))}
    </Select>
  );
}

/**
 * The account a page is showing, kept in the ?account=<id> parameter so other pages can link straight to it.
 * Falls back to the desk's home account when the parameter is missing or names an account the desk does not work with.
 */
export function useAccountParam(): [Fund, (id: Fund) => void] {
  const role = useStore(s => s.role);
  const accounts = useStore(s => s.accounts);
  const [params, setParams] = useSearchParams();
  const raw = params.get('account');
  const wanted = raw === 'hostel' ? MAIN_HOSTEL : raw === 'college' ? BLOCK_GRANT : raw;
  const allowed = accounts.filter(a => desksOf(role).includes(a.desk));
  const current = allowed.find(a => a.id === wanted)?.id ?? allowed.find(a => a.id === homeAccount(role))?.id ?? allowed[0]?.id ?? BLOCK_GRANT;
  const set = (id: Fund) => {
    const next = new URLSearchParams(params);
    if (id === homeAccount(role)) next.delete('account'); else next.set('account', id);
    setParams(next, { replace: true });
  };
  return [current, set];
}
