// Trial balance: every ledger account's opening, period and closing figures, and the proof that the books agree.
import { Fragment, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Check, CircleAlert, Download, Info, Layers, Scale, Wallet } from 'lucide-react';
import { useBooks } from '../../components/AccountPicker';
import { ROLE_PATH } from '../../lib/types';
import { trialBalance, type TrialRow } from '../../lib/selectors';
import { downloadCsv, fmtDate, fyStart, inr } from '../../lib/format';
import { Button, Card, CardTitle, Empty, Stat, cx } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';

const GROUPS: { prefix: string; label: string }[] = [
  { prefix: '1', label: 'Bank accounts' },
  { prefix: '3', label: 'Opening balances' },
  { prefix: '4', label: 'Income' },
  { prefix: '5', label: 'Expenses' },
];
const groupLabel = (code: string) => GROUPS.find(g => g.prefix === code[0])?.label ?? 'Other accounts';

type FigureKey = 'openingDebit' | 'openingCredit' | 'periodDebit' | 'periodCredit' | 'closingDebit' | 'closingCredit';
const FIGURES: FigureKey[] = ['openingDebit', 'openingCredit', 'periodDebit', 'periodCredit', 'closingDebit', 'closingCredit'];

const TH = 'whitespace-nowrap bg-ground px-3.5 text-[11.5px] font-bold uppercase tracking-wider text-mute';
const money = (n: number) => (n ? inr(n) : <span className="text-mute">—</span>);

export default function TrialBalance() {
  // the Superintendent's trial balance is the college office's books only
  const s = useBooks();
  const nav = useNavigate();
  const tb = useMemo(() => trialBalance(s), [s]);
  const t = tb.totals;
  const agrees = t.openingDebit === t.openingCredit && t.periodDebit === t.periodCredit && t.closingDebit === t.closingCredit;
  const difference = Math.abs(t.closingDebit - t.closingCredit) || Math.abs(t.periodDebit - t.periodCredit) || Math.abs(t.openingDebit - t.openingCredit);

  const groups = useMemo(() => {
    const labels = [...GROUPS.map(g => g.label), 'Other accounts'];
    return labels.map(label => ({ label, rows: tb.rows.filter(r => groupLabel(r.code) === label) })).filter(g => g.rows.length > 0);
  }, [tb]);

  const openLedger = (r: TrialRow) => { if (s.role) nav(`${ROLE_PATH[s.role]}/ledger?account=${r.code}`); };

  const exportCsv = () => {
    downloadCsv(`trial-balance-${s.today}.csv`, [
      ['Trial balance', `FY ${s.fy}`, `As on ${fmtDate(s.today)}`],
      [],
      ['Account code', 'Ledger account', 'Account type', 'Opening debit', 'Opening credit', 'Period debit', 'Period credit', 'Closing debit', 'Closing credit'],
      ...groups.flatMap(g => g.rows.map(r => [r.code, r.name, g.label, ...FIGURES.map(k => r[k])])),
      ['', 'Total', '', ...FIGURES.map(k => t[k])],
    ]);
  };

  return (
    <>
      <PageHeader title="Trial balance" subtitle={`All ledger accounts${s.role === 'SUPERINTENDENT' ? ' of the college office' : ''} from ${fmtDate(fyStart(s.fy))} to ${fmtDate(s.today)}.`}>
        <Button variant="soft" icon={<Download />} disabled={tb.rows.length === 0} onClick={exportCsv}>Export CSV</Button>
      </PageHeader>

      <div className={cx('flex flex-wrap items-center gap-x-8 gap-y-5 rounded-panel p-6 text-white', agrees ? 'bg-leaf' : 'bg-rose')}>
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <span className="grid h-14 w-14 flex-none place-items-center rounded-[20px] bg-white/20">{agrees ? <Check className="h-6 w-6" /> : <CircleAlert className="h-6 w-6" />}</span>
          <div className="min-w-0">
            <div className="font-display text-[24px] font-semibold leading-tight tracking-tight">{agrees ? 'Total debits equal total credits' : 'Total debits and total credits do not agree'}</div>
            <div className="mt-1 text-[14.5px] text-white/90">
              {agrees
                ? 'The books are in balance. Every posted voucher has an equal debit and credit.'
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

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="brand" label="Ledger accounts" value={tb.rows.length} sub={`${groups.length} account types`} icon={<Layers />} />
        <Stat tone="sky" label="Opening balances" value={inr(t.openingDebit)} sub={`Credit side ${inr(t.openingCredit)}`} icon={<Wallet />} />
        <Stat tone="leaf" label="Period debits" value={inr(t.periodDebit)} sub="Posted since the year opened" icon={<BookOpen />} />
        <Stat tone="amber" label="Period credits" value={inr(t.periodCredit)} sub="Posted since the year opened" icon={<Scale />} />
      </div>

      <Card className="mt-4">
        <CardTitle title="Account balances" note="Grouped by account type. Select an account to open its ledger." />
        {tb.rows.length === 0 ? (
          <Empty icon={<Scale />} title="Nothing posted yet" body="The trial balance fills in as soon as the first voucher is posted to the ledger." />
        ) : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-[14px]">
              <thead>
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
              </thead>
              <tbody>
                {groups.map(g => (
                  <Fragment key={g.label}>
                    <tr>
                      <td colSpan={8} className="px-3.5 pb-1 pt-5 text-[11px] font-bold uppercase tracking-[.1em] text-mute">{g.label}</td>
                    </tr>
                    {g.rows.map(r => (
                      <tr key={r.code} tabIndex={0} onClick={() => openLedger(r)} onKeyDown={e => { if (e.key === 'Enter') openLedger(r); }} className="group cursor-pointer">
                        <td className="num whitespace-nowrap rounded-l-xl px-3.5 py-3 text-body transition group-hover:bg-[#FAF9FD]">{r.code}</td>
                        <td className="min-w-[220px] px-3.5 py-3 font-medium transition group-hover:bg-[#FAF9FD]">{r.name}</td>
                        {FIGURES.map((k, i) => (
                          <td key={k} className={cx('num whitespace-nowrap px-3.5 py-3 text-right transition group-hover:bg-[#FAF9FD]', i >= 4 && 'font-semibold', i === 5 && 'rounded-r-xl')}>{money(r[k])}</td>
                        ))}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={8} className="h-3" />
                </tr>
                <tr>
                  <td className={cx('rounded-l-xl px-3.5 py-3.5', agrees ? 'bg-leaf-tint' : 'bg-rose-tint')} />
                  <td className={cx('px-3.5 py-3.5 font-display text-[15px] font-bold', agrees ? 'bg-leaf-tint' : 'bg-rose-tint')}>Total</td>
                  {FIGURES.map((k, i) => (
                    <td key={k} className={cx('num whitespace-nowrap px-3.5 py-3.5 text-right font-display text-[15px] font-bold', agrees ? 'bg-leaf-tint' : 'bg-rose-tint', i === 5 && 'rounded-r-xl')}>{inr(t[k])}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <div className="mt-4 flex items-start gap-3 rounded-2xl bg-sky-tint px-4 py-3 text-[13.5px] text-body">
          <Info className="mt-0.5 h-4 w-4 flex-none text-sky" />
          <span>Figures come from posted ledger entries only. A college payment counts when the Assistant pays it{s.role === 'SUPERINTENDENT' ? '' : ' and a hostel payment when the Principal approves it'}. Drafts and items waiting for approval are not included.</span>
        </div>
      </Card>
    </>
  );
}
