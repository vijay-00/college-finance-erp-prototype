// Trial balance, as on a date. The standard statement (the balance method) lists every ledger account's closing
// balance in one debit or credit column and proves the two totals agree. A switch shows the detailed view as well:
// each account's opening balance, the debits and credits posted since, and the closing balance.
import { Fragment, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, CalendarDays, Check, CircleAlert, Download, Info, Layers, Scale, Wallet } from 'lucide-react';
import { useBooks } from '../../components/AccountPicker';
import { ROLE_PATH } from '../../lib/types';
import { trialBalance, type TrialRow } from '../../lib/selectors';
import { ACC } from '../../lib/seed';
import { downloadCsv, fmtDate, fyStart, inr } from '../../lib/format';
import { Button, Card, CardTitle, Empty, Input, Stat, Switch, cx } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';

// Grouped as the golden rules read them: what the college has, what it is owed, what it holds for others, its own funds, income, expenses.
const GROUPS: { test: (code: string) => boolean; label: string }[] = [
  { test: c => c[0] === '1' && c !== ACC.ADVANCES, label: 'Bank accounts' },
  { test: c => c === ACC.ADVANCES, label: 'Advances owed by staff' },
  { test: c => c[0] === '2', label: 'Held for others' },
  { test: c => c[0] === '3', label: 'Opening balances' },
  { test: c => c[0] === '4', label: 'Income' },
  { test: c => c[0] === '5', label: 'Expenses' },
];
const groupLabel = (code: string) => GROUPS.find(g => g.test(code))?.label ?? 'Other accounts';

type FigureKey = 'openingDebit' | 'openingCredit' | 'periodDebit' | 'periodCredit' | 'closingDebit' | 'closingCredit';
const FIGURES: FigureKey[] = ['openingDebit', 'openingCredit', 'periodDebit', 'periodCredit', 'closingDebit', 'closingCredit'];
/** The standard statement: the closing balance only. */
const BALANCE: FigureKey[] = ['closingDebit', 'closingCredit'];

const TH = 'whitespace-nowrap bg-ground px-3.5 text-[11.5px] font-bold uppercase tracking-wider text-mute';
const money = (n: number) => (n ? inr(n) : <span className="text-mute">—</span>);
const CHIP = 'rounded-full px-3.5 py-2 text-[13px] font-semibold transition';

export default function TrialBalance() {
  // the Superintendent's trial balance is the college office's books only
  const s = useBooks();
  const nav = useNavigate();
  const yearStart = fyStart(s.fy);
  // Empty means "today", so the statement follows the demo clock until a date is chosen.
  const [asOnPick, setAsOnPick] = useState('');
  const asOn = asOnPick && asOnPick <= s.today ? asOnPick : s.today;
  const [detailed, setDetailed] = useState(false);

  // Quarter ends of the year that have passed: the dates a trial balance is usually asked for.
  const quarterEnds = useMemo(() => {
    const y = +s.fy.slice(0, 4);
    return [['Q1', `${y}-06-30`], ['Q2', `${y}-09-30`], ['Q3', `${y}-12-31`], ['Year end', `${y + 1}-03-31`]].filter(([, d]) => d < s.today);
  }, [s.fy, s.today]);

  // Only what was posted on or before the date counts.
  const tb = useMemo(() => trialBalance({ ...s, journals: s.journals.filter(j => j.date <= asOn) }), [s, asOn]);
  const t = tb.totals;
  const agrees = t.openingDebit === t.openingCredit && t.periodDebit === t.periodCredit && t.closingDebit === t.closingCredit;
  const difference = Math.abs(t.closingDebit - t.closingCredit) || Math.abs(t.periodDebit - t.periodCredit) || Math.abs(t.openingDebit - t.openingCredit);

  // The standard statement lists accounts that have a balance; the detailed view lists every account with an entry.
  const rows = useMemo(() => (detailed ? tb.rows : tb.rows.filter(r => r.closingDebit || r.closingCredit)), [tb, detailed]);
  const settled = tb.rows.length - tb.rows.filter(r => r.closingDebit || r.closingCredit).length;
  const groups = useMemo(() => {
    const labels = [...GROUPS.map(g => g.label), 'Other accounts'];
    return labels.map(label => ({ label, rows: rows.filter(r => groupLabel(r.code) === label) })).filter(g => g.rows.length > 0);
  }, [rows]);
  const figures = detailed ? FIGURES : BALANCE;
  const cols = 2 + figures.length;

  const openLedger = (r: TrialRow) => { if (s.role) nav(`${ROLE_PATH[s.role]}/ledger?account=${r.code}&to=${asOn}`); };

  const exportCsv = () => {
    const title = ['Trial balance', `FY ${s.fy}`, `As on ${fmtDate(asOn)}`];
    downloadCsv(`trial-balance-${asOn}${detailed ? '-detailed' : ''}.csv`, detailed
      ? [
        title,
        [],
        ['Account code', 'Ledger account', 'Account type', 'Opening debit', 'Opening credit', 'Period debit', 'Period credit', 'Closing debit', 'Closing credit'],
        ...groups.flatMap(g => g.rows.map(r => [r.code, r.name, g.label, ...FIGURES.map(k => r[k])])),
        ['', 'Total', '', ...FIGURES.map(k => t[k])],
      ]
      : [
        title,
        [],
        ['Account code', 'Ledger account', 'Account type', 'Debit', 'Credit'],
        ...groups.flatMap(g => g.rows.map(r => [r.code, r.name, g.label, r.closingDebit || '', r.closingCredit || ''])),
        ['', 'Total', '', t.closingDebit, t.closingCredit],
      ]);
  };

  return (
    <>
      <PageHeader title="Trial balance" subtitle={`Every ledger account${s.role === 'SUPERINTENDENT' ? ' of the college office' : ''} with its balance as on ${fmtDate(asOn)}.`}>
        <Button variant="soft" icon={<Download />} disabled={rows.length === 0} onClick={exportCsv}>Export CSV</Button>
      </PageHeader>

      <Card className="!p-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 flex-none place-items-center rounded-2xl bg-brand text-white"><CalendarDays className="h-[18px] w-[18px]" /></span>
            <label className="flex items-center gap-2 text-[13px] font-semibold text-body">As on
              <Input type="date" className="w-[170px] py-2.5" value={asOn} min={yearStart} max={s.today} onChange={e => setAsOnPick(e.target.value)} />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={asOn === s.today} onClick={() => setAsOnPick('')} className={cx(CHIP, asOn === s.today ? 'bg-brand text-white' : 'bg-ground hover:bg-brand-tint')}>Today</button>
            {quarterEnds.map(([label, d]) => (
              <button key={d} type="button" aria-pressed={asOn === d} title={`As on ${fmtDate(d)}`} onClick={() => setAsOnPick(d)} className={cx(CHIP, asOn === d ? 'bg-brand text-white' : 'bg-ground hover:bg-brand-tint')}>{label} · {fmtDate(d)}</button>
            ))}
          </div>
          <label className="ml-auto flex cursor-pointer items-center gap-3">
            <span className="text-right">
              <span className="block text-[14px] font-semibold">Show opening and movements</span>
              <span className="block text-[12.5px] text-body">Opening balance, debits and credits since, and closing</span>
            </span>
            <Switch on={detailed} onChange={setDetailed} label="Show opening and movements" />
          </label>
        </div>
      </Card>

      <div className={cx('mt-3 flex flex-wrap items-center gap-x-8 gap-y-5 rounded-panel p-6 text-white', agrees ? 'bg-leaf' : 'bg-rose')}>
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <span className="grid h-14 w-14 flex-none place-items-center rounded-[20px] bg-white/20">{agrees ? <Check className="h-6 w-6" /> : <CircleAlert className="h-6 w-6" />}</span>
          <div className="min-w-0">
            <div className="font-display text-[24px] font-semibold leading-tight tracking-tight">{agrees ? 'Total debits equal total credits' : 'Total debits and total credits do not agree'}</div>
            <div className="mt-1 text-[14.5px] text-white/90">
              {agrees
                ? `The books are in balance as on ${fmtDate(asOn)}. Every posted voucher has an equal debit and credit.`
                : `The books are out by ${inr(difference)}. Check the day book for a voucher whose two sides differ.`}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          <div>
            <div className="text-[12.5px] font-semibold text-white/90">Total debits</div>
            <div className="num font-display text-[24px] font-semibold tracking-tight">{inr(t.closingDebit)}</div>
          </div>
          <div>
            <div className="text-[12.5px] font-semibold text-white/90">Total credits</div>
            <div className="num font-display text-[24px] font-semibold tracking-tight">{inr(t.closingCredit)}</div>
          </div>
          <div>
            <div className="text-[12.5px] font-semibold text-white/90">Difference</div>
            <div className="num font-display text-[24px] font-semibold tracking-tight">{inr(Math.abs(t.closingDebit - t.closingCredit))}</div>
          </div>
        </div>
      </div>

      {detailed && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat tone="brand" label="Ledger accounts" value={tb.rows.length} sub={`${groups.length} account types`} icon={<Layers />} />
          <Stat tone="sky" label="Opening balances" value={inr(t.openingDebit)} sub={`Credit side ${inr(t.openingCredit)}`} icon={<Wallet />} />
          <Stat tone="leaf" label="Period debits" value={inr(t.periodDebit)} sub={`Posted from ${fmtDate(yearStart)} to ${fmtDate(asOn)}`} icon={<BookOpen />} />
          <Stat tone="amber" label="Period credits" value={inr(t.periodCredit)} sub={`Posted from ${fmtDate(yearStart)} to ${fmtDate(asOn)}`} icon={<Scale />} />
        </div>
      )}

      <Card className="mt-4">
        <CardTitle title={`Trial balance as on ${fmtDate(asOn)}`}
          note={detailed
            ? 'Every ledger account with an entry, grouped by account type: opening balance, what was posted since, and the closing balance. Select an account to open its ledger.'
            : `The balance of each ledger account, on its debit or credit side, grouped by account type.${settled > 0 ? ` ${settled === 1 ? 'One account with no balance is' : `${settled} accounts with no balance are`} left out.` : ''} Select an account to open its ledger.`} />
        {rows.length === 0 ? (
          <Empty icon={<Scale />} title="Nothing posted yet" body={`No voucher was posted on or before ${fmtDate(asOn)}. The trial balance fills in as soon as the first one is.`} />
        ) : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-[14px]">
              <thead>
                {detailed ? (
                  <>
                    <tr>
                      <th rowSpan={2} className={cx(TH, 'rounded-l-xl py-2.5 text-left align-bottom')}>Account code</th>
                      <th rowSpan={2} className={cx(TH, 'py-2.5 text-left align-bottom')}>Ledger account</th>
                      <th colSpan={2} className={cx(TH, 'pb-0.5 pt-2.5 text-center')}>Opening</th>
                      <th colSpan={2} className={cx(TH, 'pb-0.5 pt-2.5 text-center')}>Period</th>
                      <th colSpan={2} className={cx(TH, 'rounded-tr-xl pb-0.5 pt-2.5 text-center')}>Closing</th>
                    </tr>
                    <tr>
                      {['Opening debit', 'Opening credit', 'Period debit', 'Period credit', 'Closing debit', 'Closing credit'].map((h, i) => (
                        <th key={h} aria-label={h} className={cx(TH, 'pb-2.5 pt-0.5 text-right', i === 5 && 'rounded-br-xl')}>{i % 2 === 0 ? 'Debit' : 'Credit'}</th>
                      ))}
                    </tr>
                  </>
                ) : (
                  <tr>
                    <th className={cx(TH, 'rounded-l-xl py-2.5 text-left')}>Account code</th>
                    <th className={cx(TH, 'w-full py-2.5 text-left')}>Ledger account</th>
                    <th className={cx(TH, 'py-2.5 text-right')}>Debit</th>
                    <th className={cx(TH, 'rounded-r-xl py-2.5 text-right')}>Credit</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {groups.map(g => (
                  <Fragment key={g.label}>
                    <tr>
                      <td colSpan={cols} className="px-3.5 pb-1 pt-5 text-[11px] font-bold uppercase tracking-[.1em] text-mute">{g.label}</td>
                    </tr>
                    {g.rows.map(r => (
                      <tr key={r.code} tabIndex={0} onClick={() => openLedger(r)} onKeyDown={e => { if (e.key === 'Enter') openLedger(r); }} className="group cursor-pointer">
                        <td className="num whitespace-nowrap rounded-l-xl px-3.5 py-3 text-body transition group-hover:bg-[#FAF9FD]">{r.code}</td>
                        <td className="min-w-[220px] px-3.5 py-3 font-medium transition group-hover:bg-[#FAF9FD]">{r.name}</td>
                        {figures.map((k, i) => (
                          <td key={k} className={cx('num min-w-[130px] whitespace-nowrap px-3.5 py-3 text-right transition group-hover:bg-[#FAF9FD]', k.startsWith('closing') && 'font-semibold', i === figures.length - 1 && 'rounded-r-xl')}>{money(r[k])}</td>
                        ))}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={cols} className="h-3" />
                </tr>
                <tr>
                  <td className={cx('rounded-l-xl px-3.5 py-3.5', agrees ? 'bg-leaf-tint' : 'bg-rose-tint')} />
                  <td className={cx('px-3.5 py-3.5 font-display text-[15px] font-bold', agrees ? 'bg-leaf-tint' : 'bg-rose-tint')}>Total</td>
                  {figures.map((k, i) => (
                    <td key={k} className={cx('num whitespace-nowrap px-3.5 py-3.5 text-right font-display text-[15px] font-bold', agrees ? 'bg-leaf-tint' : 'bg-rose-tint', i === figures.length - 1 && 'rounded-r-xl')}>{inr(t[k])}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <div className="mt-4 flex items-start gap-3 rounded-2xl bg-sky-tint px-4 py-3 text-[13.5px] text-body">
          <Info className="mt-0.5 h-4 w-4 flex-none text-sky" />
          <span>Figures come from ledger entries posted on or before {fmtDate(asOn)}. A college payment counts when the Assistant pays it{s.role === 'SUPERINTENDENT' ? '' : ' and a hostel payment when the Principal approves it'}. Drafts and items waiting for approval are not included.</span>
        </div>
      </Card>
    </>
  );
}
