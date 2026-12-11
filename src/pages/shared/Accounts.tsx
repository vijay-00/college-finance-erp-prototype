// Accounts: every bank account a desk works with, in one list. The opening balance, receipts, payments and
// balance of each account are read from the ledger. The desk that keeps an office's accounts (the Assistant for
// the college, the Warden for the hostel) can add an account, rename one and move money between two of them.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, BadgeIndianRupee, FileText, HandCoins, Info, Landmark, Pencil, Plus, Vault, Wallet } from 'lucide-react';
import { useStore } from '../../lib/store';
import { ROLE_LABEL, ROLE_PATH, isHostelRole, type Desk, type Fund, type Transfer } from '../../lib/types';
import { ACCOUNT_GROUPS } from '../../lib/seed';
import { accountLabel, accountRows, heldBalance, type AccountRow } from '../../lib/selectors';
import { fmtDate, fyStart, inr } from '../../lib/format';
import { PageHeader } from '../../layout/PageHeader';
import { AccountPicker, desksOf, homeAccount, keptDesk } from '../../components/AccountPicker';
import { DoubleEntry } from '../../components/DoubleEntry';
import { Button, Card, CardTitle, DataTable, Empty, Field, FilePick, Input, Modal, MoneyInput, Select, Stat, Tabs, cx, report, toast, type Column } from '../../ui';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const totalOf = (xs: AccountRow[]) => ({
  opening: sum(xs.map(x => x.opening)), moneyIn: sum(xs.map(x => x.moneyIn)), spent: sum(xs.map(x => x.spent)),
  moved: sum(xs.map(x => x.transfersIn - x.transfersOut)), movedIn: sum(xs.map(x => x.transfersIn)),
  balance: sum(xs.map(x => x.balance)), pending: sum(xs.map(x => x.pending)),
});
/** Net money moved in (+) or out (−) from the college's other accounts: shown with its sign, a dash when none. */
const Moved = ({ n }: { n: number }) => (n === 0 ? <Dash /> : <span className={n > 0 ? 'text-leaf' : 'text-amber-deep'}>{n > 0 ? '+ ' : '− '}{inr(Math.abs(n))}</span>);

type Show = 'COLLEGE' | 'HOSTEL' | 'ALL';
interface AddForm { name: string; group: string; note: string; opening: number; holds: boolean }
interface RenameForm { id: Fund; name: string; note: string }
interface TransferForm { from: Fund; to: Fund; amount: number; date: string; refNo: string; description: string; document?: string }

const TH = 'bg-ground px-3 py-2.5 align-bottom text-[11.5px] font-bold uppercase tracking-wider text-mute first:rounded-l-xl last:rounded-r-xl';
const TD = 'px-3 py-3 align-top transition group-hover:bg-[#FAF9FD] first:rounded-l-xl last:rounded-r-xl';
const FIGURE = 'num whitespace-nowrap text-right';
const Dash = () => <span className="text-mute">–</span>;

/** One figure of an account inside its pop-up. */
function Figure({ label, value, tint, strong }: { label: string; value: number; tint: string; strong?: boolean }) {
  return (
    <div className={cx('rounded-2xl px-4 py-3', tint)}>
      <div className="text-[12.5px] font-semibold text-body">{label}</div>
      <div className={cx('num mt-1 whitespace-nowrap font-display tracking-tight', strong ? 'text-[21px] font-bold' : 'text-[19px] font-semibold')}>{inr(value)}</div>
    </div>
  );
}

export default function Accounts() {
  const s = useStore();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const role = s.role;
  const base = role ? ROLE_PATH[role] : '';
  const desks = desksOf(role);
  /** The office whose accounts this desk keeps; null for a desk that only looks. */
  const kept = keptDesk(role);

  // Only the Principal works with both offices, so only the Principal gets the switch.
  const [show, setShow] = useState<Show>('ALL');
  const shownDesks: Desk[] = role === 'PRINCIPAL' && show !== 'ALL' ? [show] : desks;

  const all = useMemo(() => accountRows(s), [s]);
  const rows = all.filter(r => shownDesks.includes(r.account.desk));
  const shownIds = new Set(rows.map(r => r.account.id));
  const total = totalOf(rows);
  const hostelOnly = shownDesks.length === 1 && shownDesks[0] === 'HOSTEL';

  // Groups in the order the office lists them; a group the list does not know comes last.
  const sections = shownDesks.flatMap(desk => {
    const mine = rows.filter(r => r.account.desk === desk);
    const known = ACCOUNT_GROUPS[desk];
    const names = [...known, ...[...new Set(mine.map(r => r.account.group))].filter(g => !known.includes(g))];
    return names.map(group => ({ key: `${desk}:${group}`, group, rows: mine.filter(r => r.account.group === group) })).filter(x => x.rows.length > 0);
  });

  // Moves that touch any account shown, newest first.
  const transfers = s.transfers.filter(x => shownIds.has(x.from) || shownIds.has(x.to))
    .sort((a, b) => b.date.localeCompare(a.date) || b.transferNo.localeCompare(a.transferNo));

  // ───────── pop-ups ─────────
  const [openId, setOpenId] = useState<Fund | null>(null);
  const open = openId ? all.find(r => r.account.id === openId) ?? null : null;
  const [add, setAdd] = useState<AddForm | null>(null);
  const [rename, setRename] = useState<RenameForm | null>(null);
  const [move, setMove] = useState<TransferForm | null>(null);

  const openAdd = () => setAdd({ name: '', group: kept === 'HOSTEL' ? 'Hostel' : '', note: '', opening: 0, holds: false });
  const openMove = () => {
    const mine = all.filter(r => r.account.desk === kept);
    if (mine.length < 2) { toast('Money moves between two accounts. Add a second account first.', 'error'); return; }
    const from = mine.find(r => r.account.id === homeAccount(role))?.account.id ?? mine[0].account.id;
    const to = mine.find(r => r.account.id !== from)!.account.id;
    setMove({ from, to, amount: 0, date: s.today, refNo: '', description: '', document: undefined });
  };

  // …/accounts?new=1 opens "Add account" and …/accounts?transfer=1 opens "Move money between accounts".
  useEffect(() => {
    const wantsNew = params.get('new') === '1', wantsMove = params.get('transfer') === '1';
    if (!wantsNew && !wantsMove) return;
    if (kept) { if (wantsNew) openAdd(); else openMove(); }
    const next = new URLSearchParams(params);
    next.delete('new');
    next.delete('transfer');
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const saveAdd = () => {
    if (!add || !kept) return;
    if (!add.name.trim()) { toast('Enter a name for the account.', 'error'); return; }
    if (!add.group) { toast('Choose the group the account belongs to.', 'error'); return; }
    const res = useStore.getState().addAccount({ desk: kept, name: add.name, group: add.group, note: add.note, opening: add.opening, holds: add.holds });
    if (report(res, `${add.name.trim()} added to the accounts`)) setAdd(null);
  };
  const saveRename = () => {
    if (!rename) return;
    const res = useStore.getState().updateAccount(rename.id, rename.name, rename.note);
    if (report(res, 'Account updated')) setRename(null);
  };

  const moveFrom = move ? all.find(r => r.account.id === move.from) : undefined;
  const moveTo = move ? all.find(r => r.account.id === move.to) : undefined;
  const free = moveFrom?.available ?? 0;
  const sameAccount = !!move && move.from === move.to;
  const tooMuch = !!move && move.amount > free;
  const saveMove = () => {
    if (!move) return;
    if (sameAccount) { toast('Choose two different accounts.', 'error'); return; }
    if (!(move.amount > 0)) { toast('Enter the amount to move.', 'error'); return; }
    if (!move.date || move.date > s.today) { toast('The date cannot be after today.', 'error'); return; }
    if (!move.description.trim()) { toast('Say why the money is being moved.', 'error'); return; }
    const res = useStore.getState().recordTransfer(move);
    if (report(res, `${inr(move.amount)} moved from ${accountLabel(s, move.from)} to ${accountLabel(s, move.to)}`)) setMove(null);
  };

  const transferColumns: Column<Transfer>[] = [
    { key: 'no', header: 'Number', render: x => <span className="num whitespace-nowrap font-semibold">{x.transferNo}</span>, sort: x => x.transferNo },
    { key: 'date', header: 'Date', render: x => <span className="whitespace-nowrap">{fmtDate(x.date)}</span>, sort: x => x.date },
    { key: 'from', header: 'From', render: x => <span className="font-medium">{accountLabel(s, x.from)}</span>, sort: x => accountLabel(s, x.from) },
    { key: 'to', header: 'To', render: x => <span className="font-medium">{accountLabel(s, x.to)}</span>, sort: x => accountLabel(s, x.to) },
    { key: 'reason', header: 'Reason', render: x => (
      <div className="min-w-[200px]">
        <div className="text-body">{x.description}</div>
        {x.refNo && <div className="mt-0.5 text-xs text-mute">Reference {x.refNo}</div>}
      </div>
    ) },
    { key: 'amount', header: 'Amount', align: 'right', render: x => <span className="whitespace-nowrap font-semibold">{inr(x.amount)}</span>, sort: x => x.amount },
  ];

  const subtitle = isHostelRole(role) ? 'Every hostel account, with what came in, what went out and what is left.'
    : role === 'PRINCIPAL' ? 'Every college and hostel account, with what came in, what went out and what is left.'
      : 'Every college account, with what came in, what went out and what is left.';

  return (
    <>
      <PageHeader title="Accounts" subtitle={subtitle}>
        {kept && (
          <>
            <Button variant="soft" icon={<ArrowLeftRight />} onClick={openMove}>Move money between accounts</Button>
            <Button icon={<Plus />} onClick={openAdd}>Add account</Button>
          </>
        )}
      </PageHeader>

      {role === 'PRINCIPAL' && (
        <div className="mb-3">
          <Tabs<Show> value={show} onChange={setShow} tabs={[
            { id: 'COLLEGE', label: 'College', count: all.filter(r => r.account.desk === 'COLLEGE').length },
            { id: 'HOSTEL', label: 'Hostel', count: all.filter(r => r.account.desk === 'HOSTEL').length },
            { id: 'ALL', label: 'All', count: all.length },
          ]} />
        </div>
      )}

      {role === 'HOSTEL_ACCOUNTANT' && (
        <div className="mb-3 flex items-start gap-3 rounded-2xl bg-sky-tint px-4 py-3 text-[13.5px] leading-relaxed text-body">
          <Info className="mt-0.5 h-4 w-4 flex-none text-sky" />
          <span>The hostel's accounts are yours to set up. Select an account to rename it and to say what it is for, and use Add account when the hostel needs one more.</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="sky" label={rows.length === 1 ? 'Opening balance' : `Opening balance · all ${rows.length} accounts`} value={inr(total.opening)} sub={`Added up across ${plural(rows.length, 'account', 'accounts')} · year began ${fmtDate(fyStart(s.fy))}`} icon={<Vault />} />
        <Stat tone="leaf" label="Receipts" value={inr(total.moneyIn)} sub={total.movedIn > 0 ? `Not counting ${inr(total.movedIn)} moved between accounts` : 'Came into these accounts this year'} icon={<ArrowDownLeft />} />
        <Stat tone="amber" label="Payments" value={inr(total.spent)} sub={total.movedIn > 0 ? `Not counting ${inr(total.movedIn)} moved between accounts` : 'Went out of these accounts this year'} icon={<ArrowUpRight />} />
        <Stat solid tone={hostelOnly ? 'leaf' : 'brand'} label="Balance" value={inr(total.balance)}
          sub={total.pending > 0 ? `${inr(total.pending)} of it is waiting to be paid` : `In ${plural(rows.length, 'account', 'accounts')} today`} icon={<Wallet />} />
      </div>

      <div className="mt-4 space-y-4">
        {sections.length === 0 && (
          <Card>
            <Empty icon={<Landmark />} title="No accounts yet" body={kept ? 'Add the first account to start recording its receipts and payments.' : 'Accounts appear here as soon as they are added.'}>
              {kept && <Button icon={<Plus />} onClick={openAdd}>Add account</Button>}
            </Empty>
          </Card>
        )}
        {sections.map(sec => {
          const t = totalOf(sec.rows);
          const moves = sec.rows.some(r => r.transfersIn > 0 || r.transfersOut > 0);
          const W = moves ? 'w-[11.5%]' : 'w-[13%]';
          return (
            <Card key={sec.key}>
              <CardTitle title={sec.group} note={`${plural(sec.rows.length, 'account', 'accounts')} · select one to see more`}>
                <span className="num font-display text-[17px] font-semibold">{inr(t.balance)}</span>
              </CardTitle>
              <div className="scroll-thin overflow-x-auto">
                <table className="w-full min-w-[980px] table-fixed border-separate border-spacing-0 text-[14px]">
                  <thead>
                    <tr>
                      <th className={cx(TH, 'text-left')}>Account</th>
                      <th className={cx(TH, W, 'text-right')}>Opening balance</th>
                      <th className={cx(TH, W, 'text-right')}>Receipts</th>
                      <th className={cx(TH, W, 'text-right')}>Payments</th>
                      {moves && <th className={cx(TH, W, 'text-right')} title="Money moved in (+) or out (−) from the college's other accounts. Not a receipt or a payment.">Transfers</th>}
                      <th className={cx(TH, W, 'text-right')}>Balance</th>
                      <th className={cx(TH, W, 'text-right')}>Waiting to be paid</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sec.rows.map(r => (
                      <tr key={r.account.id} tabIndex={0} title={`Open ${r.account.name}`} onClick={() => setOpenId(r.account.id)}
                        onKeyDown={e => { if (e.key === 'Enter') setOpenId(r.account.id); }} className="group cursor-pointer">
                        <td className={TD}>
                          <div className="font-semibold">{r.account.name}</div>
                          {r.account.note && <div className="mt-0.5 text-xs text-mute">{r.account.note}</div>}
                        </td>
                        <td className={cx(TD, FIGURE)}>{inr(r.opening)}</td>
                        <td className={cx(TD, FIGURE)}>{inr(r.moneyIn)}</td>
                        <td className={cx(TD, FIGURE)}>{inr(r.spent)}</td>
                        {moves && <td className={cx(TD, FIGURE)}><Moved n={r.transfersIn - r.transfersOut} /></td>}
                        <td className={cx(TD, FIGURE, 'font-semibold')}>{inr(r.balance)}</td>
                        <td className={cx(TD, FIGURE)}>{r.pending > 0 ? <span className="font-semibold text-amber-deep">{inr(r.pending)}</span> : <Dash />}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td className="rounded-l-xl bg-ground px-3 py-3 font-display font-semibold">Total of {sec.group}</td>
                      <td className={cx(FIGURE, 'bg-ground px-3 py-3 font-display font-semibold')}>{inr(t.opening)}</td>
                      <td className={cx(FIGURE, 'bg-ground px-3 py-3 font-display font-semibold')}>{inr(t.moneyIn)}</td>
                      <td className={cx(FIGURE, 'bg-ground px-3 py-3 font-display font-semibold')}>{inr(t.spent)}</td>
                      {moves && <td className={cx(FIGURE, 'bg-ground px-3 py-3 font-display font-semibold')}><Moved n={t.moved} /></td>}
                      <td className={cx(FIGURE, 'bg-ground px-3 py-3 font-display font-semibold')}>{inr(t.balance)}</td>
                      <td className={cx(FIGURE, 'rounded-r-xl bg-ground px-3 py-3 font-display font-semibold')}>{t.pending > 0 ? inr(t.pending) : <Dash />}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Card>
          );
        })}

        <Card>
          <CardTitle title="Money moved between accounts" note="Each move takes the amount out of one account and puts it into another. Newest first.">
            {kept && transfers.length > 0 && <Button variant="soft" size="sm" icon={<ArrowLeftRight />} onClick={openMove}>Move money</Button>}
          </CardTitle>
          <DataTable
            rows={transfers}
            columns={transferColumns}
            rowKey={x => x.id}
            pageSize={8}
            search={transfers.length > 8 ? x => `${x.transferNo} ${fmtDate(x.date)} ${accountLabel(s, x.from)} ${accountLabel(s, x.to)} ${x.description} ${x.refNo} ${x.amount}` : undefined}
            placeholder="Number, account or reason"
            empty={(
              <Empty icon={<ArrowLeftRight />} title="No money has been moved yet"
                body={kept ? 'When you move money from one account to another, it is listed here.' : 'When money is moved from one account to another, it is listed here.'}>
                {kept && <Button variant="soft" icon={<ArrowLeftRight />} onClick={openMove}>Move money between accounts</Button>}
              </Empty>
            )}
          />
        </Card>
      </div>

      {/* One account */}
      <Modal open={!!open} onClose={() => setOpenId(null)} title={open?.account.name ?? 'Account'}
        note={open ? `${open.account.group} · kept by the ${ROLE_LABEL[open.account.desk === 'HOSTEL' ? 'HOSTEL_ACCOUNTANT' : 'ACCOUNTANT']}` : undefined}
        footer={open && (
          <>
            {kept === open.account.desk && <Button variant="soft" icon={<Pencil />} onClick={() => { setRename({ id: open.account.id, name: open.account.name, note: open.account.note }); setOpenId(null); }}>Rename</Button>}
            {role === 'ACCOUNTANT' && open.account.desk === 'COLLEGE' && <Button variant="soft" icon={<BadgeIndianRupee />} onClick={() => nav(`/accountant/payments?new=1&account=${encodeURIComponent(open.account.id)}`)}>New payment</Button>}
            {role === 'HOSTEL_ACCOUNTANT' && <Button variant="soft" icon={<BadgeIndianRupee />} onClick={() => nav(`/hostel-accountant/payments?new=1&account=${encodeURIComponent(open.account.id)}`)}>New payment</Button>}
            {kept === open.account.desk && <Button variant="soft" icon={<HandCoins />} onClick={() => nav(`${base}/receipts?account=${encodeURIComponent(open.account.id)}`)}>Receipts</Button>}
            <Button icon={<FileText />} onClick={() => nav(`${base}/receipts-payments?account=${encodeURIComponent(open.account.id)}`)}>Receipts and payments account</Button>
          </>
        )}>
        {open && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Figure label="Opening balance" value={open.opening} tint="bg-sky-tint" />
              <Figure label="Receipts" value={open.moneyIn} tint="bg-leaf-tint" />
              <Figure label="Payments" value={open.spent} tint="bg-amber-tint" />
              <Figure label="Balance" value={open.balance} tint="bg-brand-tint" strong />
            </div>
            {(open.account.holds || heldBalance(s, open.account.id) !== 0) && (
              <div className="rounded-2xl bg-brand-tint px-4 py-3 text-[13.5px] text-body">
                <b className="num font-semibold text-ink">{inr(heldBalance(s, open.account.id))}</b> of the balance is held for others: deposits to refund, or amounts to pass on. It is owed back, so it is not the college's own money.
              </div>
            )}
            {(open.transfersIn > 0 || open.transfersOut > 0) && (
              <div className="rounded-2xl bg-ground px-4 py-3 text-[13.5px] text-body">
                {open.transfersIn > 0 && <><b className="num font-semibold text-ink">{inr(open.transfersIn)}</b> was moved in from other accounts{open.transfersOut > 0 ? ' and ' : '. '}</>}
                {open.transfersOut > 0 && <><b className="num font-semibold text-ink">{inr(open.transfersOut)}</b> was moved out to other accounts. </>}
                Moving money between the college's own accounts is not a receipt or a payment, so it is shown apart. It is in the balance.
              </div>
            )}
            {open.pending > 0 && (
              <div className="rounded-2xl bg-ground px-4 py-3 text-[13.5px] text-body">
                <b className="num font-semibold text-ink">{inr(open.pending)}</b> is waiting to be paid from this account, so <b className="num font-semibold text-ink">{inr(open.available)}</b> is free to use.
              </div>
            )}
            <div>
              <div className="text-xs font-semibold text-mute">What it is for</div>
              <div className="mt-1 rounded-2xl bg-ground px-4 py-3 text-[14.5px] text-ink">{open.account.note || <span className="text-mute">Not written yet.</span>}</div>
            </div>
          </div>
        )}
      </Modal>

      {/* Add account */}
      <Modal open={!!add} onClose={() => setAdd(null)} title="Add account"
        note={kept === 'HOSTEL' ? 'A new hostel account, with its own receipts and payments.' : 'A new college account, with its own receipts and payments.'}
        footer={(
          <>
            <Button variant="soft" onClick={() => setAdd(null)}>Cancel</Button>
            <Button icon={<Plus />} onClick={saveAdd}>Add account</Button>
          </>
        )}>
        {add && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Name of the account" className="sm:col-span-2">
              <Input autoFocus value={add.name} placeholder={kept === 'HOSTEL' ? 'For example: Hostel mess account' : 'For example: Alumni Fund account'} onChange={e => setAdd({ ...add, name: e.target.value })} />
            </Field>
            <Field label="Group" hint={kept === 'HOSTEL' ? 'All hostel accounts are listed together.' : 'The account is listed under this group.'}>
              {kept === 'HOSTEL' ? <Input value="Hostel" disabled readOnly /> : (
                <Select aria-label="Group" value={add.group} onChange={e => setAdd({ ...add, group: e.target.value, holds: e.target.value === 'Deposits' })}>
                  <option value="">Choose a group</option>
                  {ACCOUNT_GROUPS.COLLEGE.map(g => <option key={g} value={g}>{g}</option>)}
                </Select>
              )}
            </Field>
            <Field label="Opening balance" hint="What is in the account today. Leave empty if it starts at zero.">
              <MoneyInput value={add.opening} onChange={n => setAdd({ ...add, opening: n })} />
            </Field>
            <Field label="What it is for" className="sm:col-span-2">
              <Input value={add.note} placeholder="One line that says what this account is used for" onChange={e => setAdd({ ...add, note: e.target.value })} />
            </Field>
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-ground px-4 py-3 sm:col-span-2">
              <input type="checkbox" className="mt-0.5 h-4 w-4 flex-none accent-[#5B4BE6]" checked={add.holds} onChange={e => setAdd({ ...add, holds: e.target.checked })} />
              <span>
                <span className="block text-[14px] font-semibold">Holds money that belongs to others</span>
                <span className="block text-[12.5px] text-body">Deposits to be refunded, or amounts collected to be passed on. The opening balance is then owed to them and kept as held for others, not as the college's own money.</span>
              </span>
            </label>
          </div>
        )}
      </Modal>

      {/* Rename */}
      <Modal open={!!rename} onClose={() => setRename(null)} title="Rename account" note="The new name shows everywhere this account appears. Its entries stay as they are."
        footer={(
          <>
            <Button variant="soft" onClick={() => setRename(null)}>Cancel</Button>
            <Button onClick={saveRename}>Save</Button>
          </>
        )}>
        {rename && (
          <div className="grid grid-cols-1 gap-4">
            <Field label="Name of the account">
              <Input autoFocus value={rename.name} onChange={e => setRename({ ...rename, name: e.target.value })} />
            </Field>
            <Field label="What it is for">
              <Input value={rename.note} placeholder="One line that says what this account is used for" onChange={e => setRename({ ...rename, note: e.target.value })} />
            </Field>
          </div>
        )}
      </Modal>

      {/* Move money between accounts */}
      <Modal open={!!move} onClose={() => setMove(null)} wide title="Move money between accounts"
        note={kept === 'HOSTEL' ? 'From one hostel account to another. It is entered in both accounts at once.' : 'From one college account to another. It is entered in both accounts at once.'}
        footer={(
          <>
            <Button variant="soft" onClick={() => setMove(null)}>Cancel</Button>
            <Button icon={<ArrowLeftRight />} disabled={sameAccount || tooMuch} onClick={saveMove}>Move money</Button>
          </>
        )}>
        {move && kept && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="From account">
              <AccountPicker label="From account" desks={[kept]} value={move.from} onChange={id => setMove({ ...move, from: id })} />
            </Field>
            <Field label="To account" hint={sameAccount ? 'Choose two different accounts.' : undefined}>
              <AccountPicker label="To account" desks={[kept]} value={move.to} onChange={id => setMove({ ...move, to: id })} />
            </Field>

            <div className={cx('rounded-2xl px-4 py-3 text-[13.5px] sm:col-span-2', tooMuch ? 'bg-rose-tint' : 'bg-sky-tint')}>
              <div className="flex items-baseline gap-3">
                <span className="min-w-0 flex-1 text-body">Free balance in {moveFrom?.account.name ?? 'the account'} now</span>
                <span className="num whitespace-nowrap text-[14.5px] font-semibold">{inr(free)}</span>
              </div>
              <div className="mt-1 flex items-baseline gap-3">
                <span className="min-w-0 flex-1 text-body">Free balance after this move</span>
                <span className={cx('num whitespace-nowrap text-[14.5px] font-semibold', tooMuch && 'text-rose-deep')}>{inr(free - move.amount)}</span>
              </div>
              {(moveFrom?.pending ?? 0) > 0 && <div className="mt-1 text-xs text-body">{inr(moveFrom!.pending)} is waiting to be paid from this account and is kept aside.</div>}
              {tooMuch && <div className="mt-1.5 font-semibold text-rose-deep">Only {inr(free)} is free in this account. Enter a smaller amount.</div>}
            </div>

            <Field label="Amount">
              <MoneyInput value={move.amount} onChange={n => setMove({ ...move, amount: n })} />
            </Field>
            <Field label="Date">
              <Input type="date" value={move.date} max={s.today} onChange={e => setMove({ ...move, date: e.target.value })} />
            </Field>
            <Field label="Reference number" hint="Cheque or transfer number, if there is one.">
              <Input value={move.refNo} onChange={e => setMove({ ...move, refNo: e.target.value })} />
            </Field>
            <Field label="Reason" hint="Required. Say why the money is being moved.">
              <Input value={move.description} onChange={e => setMove({ ...move, description: e.target.value })} />
            </Field>
            <div className="sm:col-span-2">
              <FilePick value={move.document} onChange={name => setMove({ ...move, document: name })} />
            </div>

            <DoubleEntry what="transfer" amount={move.amount}
              debit={{ account: moveTo?.account.name ?? 'To account', note: 'Money comes into this account' }}
              credit={{ account: moveFrom?.account.name ?? 'From account', note: 'Money goes out of this account' }} />
          </div>
        )}
      </Modal>
    </>
  );
}
