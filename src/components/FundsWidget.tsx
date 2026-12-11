// "Funds this financial year": three blocks, each read as one sum (opening + receipts − payments = balance; money moved
// between the college's own accounts is not a receipt or a payment and is named under Balance when a block has any):
// the Block Grant account, the other college accounts together, and the hostel accounts together.
// Then all of them together, and the same figures as bars. Shown on the Principal's and the Superintendent's dashboards.
// Also here: the compact "Hostel accounts" card used on the hostel pages.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BedDouble, Layers, School } from 'lucide-react';
import { useStore } from '../lib/store';
import { ROLE_PATH, type Role } from '../lib/types';
import { SET_LABEL, accountSet, accountsDetail, accountsTotal, bothDetail, fundDetail, transferSub, type Detail, type FundPart } from '../lib/details';
import { Tap } from './Detail';
import { BLOCK_GRANT, INSTALMENT } from '../lib/seed';
import { accountLabel, accountOf, accountRows, fundSummary, fundsOf, type AccountRow, type FundSummary } from '../lib/selectors';
import { fmtDate, fyStart, inr, inrShort } from '../lib/format';
import { Card, CardTitle, HEX, SectionTitle, cx, useCountUp } from '../ui';

type BlockKind = 'grant' | 'other' | 'hostel';
const BLOCK_STYLE: Record<BlockKind, { solid: string; tint: string; hex: string; icon: typeof School }> = {
  grant: { solid: 'bg-brand', tint: 'bg-brand-tint', hex: HEX.brand, icon: School },
  other: { solid: 'bg-sky', tint: 'bg-sky-tint', hex: HEX.sky, icon: Layers },
  hostel: { solid: 'bg-leaf', tint: 'bg-leaf-tint', hex: HEX.leaf, icon: BedDouble },
};
/** One block of the widget: a single account, or several accounts added up. */
interface Block { kind: BlockKind; name: string; sub: string; inSub: string; f: FundSummary; of: (part: FundPart) => () => Detail }

const accounts = (n: number) => `${n} ${n === 1 ? 'account' : 'accounts'}`;

function Figure({ label, value, sub, className, detail }: { label: string; value: number; sub: string; className: string; detail: () => Detail }) {
  const shown = useCountUp(value);
  return (
    <Tap detail={detail} className={cx('flex min-h-[124px] flex-col rounded-tile px-4 pb-3.5 pt-4', className)}>
      <div className="pr-7 text-[13px] font-semibold leading-tight opacity-80">{label}</div>
      <div className="num mt-auto whitespace-nowrap pt-3 font-display text-[22px] font-semibold tracking-tight">{inr(shown)}</div>
      <div className="mt-0.5 text-xs opacity-80">{sub}</div>
    </Tap>
  );
}
const Op = ({ children }: { children: string }) => <div className="hidden place-self-center font-display text-2xl font-medium text-mute xl:block">{children}</div>;

/** One block as one sum: opening + receipts − payments = balance. */
function EquationRow({ b, fy }: { b: Block; fy: string }) {
  const st = BLOCK_STYLE[b.kind];
  const Icon = st.icon;
  const f = b.f;
  const spent = Math.round(f.spentPct);
  return (
    <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-[168px_minmax(0,1fr)_18px_minmax(0,1fr)_18px_minmax(0,1fr)_18px_minmax(0,1.15fr)]">
      <Tap detail={b.of('account')} className={cx('col-span-2 flex flex-col rounded-[26px] p-4 text-white sm:col-span-4 xl:col-span-1 [&>span:last-child]:bg-white/25 [&>span:last-child]:text-white', st.solid)}>
        <span className="grid h-[42px] w-[42px] place-items-center rounded-[14px] bg-white/20"><Icon className="h-[18px] w-[18px]" /></span>
        <b className="mt-auto pt-4 font-display text-base font-semibold leading-tight">{b.name}</b>
        <small className="mt-0.5 whitespace-nowrap text-[11.5px] opacity-90">{b.sub}</small>
      </Tap>
      <Figure label="Opening balance" value={f.opening} sub={`${b.kind === 'grant' ? b.name : b.sub} · on ${fmtDate(fyStart(fy))}`} className="bg-sky-tint text-ink" detail={b.of('opening')} />
      <Op>+</Op>
      <Figure label="Receipts" value={f.moneyIn} sub={b.inSub} className="bg-leaf-tint text-ink" detail={b.of('in')} />
      <Op>−</Op>
      <Figure label="Payments" value={f.spent} sub={`${spent}% of this year's funds`} className="bg-amber-tint text-ink" detail={b.of('spent')} />
      <Op>=</Op>
      <Figure label="Balance" value={f.balance} sub={transferSub(f) || `${100 - spent}% still available`} className={cx(st.solid, 'text-white [&>span:last-child]:bg-white/25 [&>span:last-child]:text-white')} detail={b.of('balance')} />
    </div>
  );
}

function TileHead({ b, big }: { b: Block; big?: boolean }) {
  const st = BLOCK_STYLE[b.kind];
  const Icon = st.icon;
  const balance = useCountUp(b.f.balance);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className={cx('grid h-11 w-11 flex-none place-items-center rounded-[15px] text-white', st.solid)}><Icon className="h-[18px] w-[18px]" /></span>
      <div className="min-w-0"><b className="block font-display text-[19px] font-semibold tracking-tight">{b.name}</b><small className="text-[12.5px] text-body">{b.sub}</small></div>
      <div className="ml-auto text-right"><small className="block text-[12.5px] text-body">Balance</small><b className={cx('num block font-display font-semibold leading-tight tracking-tight', big ? 'text-[26px] sm:text-[30px]' : 'text-[22px] sm:text-[24px]')}>{inr(balance)}</b></div>
    </div>
  );
}

/** The same four figures as bars standing on one baseline, balance called out on top. */
function BarsTile({ b }: { b: Block }) {
  const st = BLOCK_STYLE[b.kind];
  const f = b.f;
  const total = fundsOf(f) || 1;
  const h = (n: number) => Math.max(0, Math.min(100, (n / total) * 100));
  const cols = [
    { name: 'Opening balance', label: inr(f.opening), short: inrShort(f.opening), base: 0, height: h(f.opening), color: '#fff', opacity: 1 },
    { name: 'Receipts', label: `+ ${inr(f.moneyIn)}`, short: `+ ${inrShort(f.moneyIn)}`, base: h(f.opening), height: h(f.moneyIn), color: st.hex, opacity: 0.5 },
    { name: 'Payments', label: `− ${inr(f.spent)}`, short: `− ${inrShort(f.spent)}`, base: 0, height: h(f.spent), color: HEX.coral, opacity: 1 },
    { name: 'Balance', label: inr(f.balance), short: inrShort(f.balance), base: 0, height: h(f.balance), color: st.hex, opacity: 1 },
  ];
  return (
    <Tap detail={b.of('account')} chip="none" className={cx('block w-full rounded-panel px-6 py-[22px]', st.tint)}>
      <TileHead b={b} big />
      <div className="mt-3.5 grid grid-cols-4 gap-1.5 sm:gap-3">
        {cols.map(c => (
          <div key={c.name}>
            <div className="relative mt-7 h-[132px] border-b-2 border-ink/15">
              {c.base > 0 && <i className="absolute inset-x-2 bottom-0 bg-white/85" style={{ height: `${c.base}%` }} />}
              <i className="absolute inset-x-2 rounded-t-xl" style={{ bottom: `${c.base}%`, height: `${c.height}%`, background: c.color, opacity: c.opacity }} />
              <b className="num absolute -inset-x-2 whitespace-nowrap pb-1.5 text-center font-display text-[13.5px] font-semibold" style={{ bottom: `${Math.min(100, c.base + c.height)}%` }}><span className="hidden sm:inline">{c.label}</span><span className="sm:hidden">{c.short}</span></b>
            </div>
            <span className="mt-2 block text-center text-[11.5px] font-semibold leading-tight sm:text-[12.5px]">{c.name}</span>
          </div>
        ))}
      </div>
    </Tap>
  );
}

/**
 * The same figures in less room, for the two blocks that share one column: the balance called out,
 * one bar showing how much of the year's funds has been paid and how much is left, and the three figures behind it.
 */
function SlimTile({ b }: { b: Block }) {
  const st = BLOCK_STYLE[b.kind];
  const f = b.f;
  const total = fundsOf(f) || 1;
  const w = (n: number) => Math.max(0, Math.min(100, (n / total) * 100));
  const figures = [
    { name: 'Opening balance', label: inr(f.opening), short: inrShort(f.opening) },
    { name: 'Receipts', label: `+ ${inr(f.moneyIn)}`, short: `+ ${inrShort(f.moneyIn)}` },
    { name: 'Payments', label: `− ${inr(f.spent)}`, short: `− ${inrShort(f.spent)}` },
  ];
  return (
    <Tap detail={b.of('account')} chip="none" className={cx('flex w-full flex-1 flex-col rounded-panel px-6 py-5', st.tint)}>
      <TileHead b={b} />
      <div className="mt-auto pt-4">
        <div className="flex h-3 overflow-hidden rounded-full bg-white/85" role="img" aria-label={`Paid ${Math.round(w(f.spent))}% of this year's funds, ${Math.round(w(f.balance))}% left`}>
          <i className="block h-full" style={{ width: `${w(f.spent)}%`, background: HEX.coral }} />
          <i className="block h-full" style={{ width: `${w(f.balance)}%`, background: st.hex }} />
        </div>
        <div className="mt-2.5 grid grid-cols-3 gap-2">
          {figures.map(c => (
            <div key={c.name}>
              <span className="block text-[11.5px] font-semibold leading-tight text-body sm:text-[12.5px]">{c.name}</span>
              <b className="num block whitespace-nowrap font-display text-[13.5px] font-semibold"><span className="hidden sm:inline">{c.label}</span><span className="sm:hidden">{c.short}</span></b>
            </div>
          ))}
        </div>
      </div>
    </Tap>
  );
}

export function FundsThisYear() {
  const s = useStore();
  const role = s.role as Role;
  const blocks: Block[] = useMemo(() => {
    const others = accountSet(s, 'OTHER_COLLEGE'), hostel = accountSet(s, 'HOSTEL');
    // which Block Grant instalments have come in
    const got = [...new Set(s.sanctions.filter(x => x.status === 'Posted').map(x => x.quarter))].sort();
    const grantIn = got.length === 0 ? 'No instalment received yet' : got.length === 1 ? `${INSTALMENT[got[0]]} received` : `${INSTALMENT[got[0]].split(' ')[0]} to ${INSTALMENT[got[got.length - 1]]} received`;
    const into = (rows: AccountRow[]) => { const n = rows.filter(r => r.moneyIn > 0).length; return n === 0 ? 'Nothing received yet' : `Into ${n} of ${accounts(rows.length)}`; };
    return [
      { kind: 'grant', name: accountLabel(s, BLOCK_GRANT), sub: accountOf(s, BLOCK_GRANT)?.group ?? '', inSub: grantIn, f: fundSummary(s, BLOCK_GRANT), of: part => () => fundDetail(s, BLOCK_GRANT, part, role) },
      { kind: 'other', name: SET_LABEL.OTHER_COLLEGE, sub: accounts(others.length), inSub: into(others), f: accountsTotal(others), of: part => () => accountsDetail(s, 'OTHER_COLLEGE', part, role) },
      { kind: 'hostel', name: SET_LABEL.HOSTEL, sub: accounts(hostel.length), inSub: into(hostel), f: accountsTotal(hostel), of: part => () => accountsDetail(s, 'HOSTEL', part, role) },
    ];
  }, [s, role]);
  const [grant, other, hostel] = blocks;
  const all = accountsTotal(blocks.map(b => b.f));
  const totals: [string, number][] = [['Opening', all.opening], ['Receipts', all.moneyIn], ['Payments', all.spent], ['Balance', all.balance]];
  return (
    <section>
      <SectionTitle title="Funds this financial year" note="Each row reads as one sum. Click any tile for a short detail.">
        <Link to={`${ROLE_PATH[role]}/accounts`} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-brand transition hover:bg-brand-tint">All accounts<ArrowRight className="h-3.5 w-3.5" /></Link>
      </SectionTitle>
      {blocks.map(b => <EquationRow key={b.kind} b={b} fy={s.fy} />)}
      <Tap detail={() => bothDetail(s, role)} chip="none" className="mt-0.5 flex w-full flex-wrap items-center gap-x-7 gap-y-1 rounded-[26px] bg-white px-6 py-3.5 text-[13.5px] text-body">
        <b className="mr-auto font-display text-[15px] font-semibold text-ink">All accounts together</b>
        {totals.map(([k, v]) => (
          <span key={k}>{k}<b className="num ml-1.5 font-display text-[15px] font-semibold text-ink">{inr(v)}</b></span>
        ))}
      </Tap>
      {/* the Block Grant account on the left; the other college accounts and the hostel accounts share the right column */}
      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-2">
        <BarsTile b={grant} />
        <div className="flex flex-col gap-3">
          <SlimTile b={other} />
          <SlimTile b={hostel} />
        </div>
      </div>
    </section>
  );
}

/**
 * Compact list of the hostel's accounts with today's balance. Each account opens its receipts and payments statement;
 * "All accounts" opens the accounts page of the desk that is signed in.
 */
export function HostelAccountsCard({ className }: { className?: string }) {
  const s = useStore();
  const base = ROLE_PATH[s.role as Role];
  const rows = useMemo(() => accountRows(s, 'HOSTEL'), [s]);
  const total = accountsTotal(rows);
  return (
    <Card className={className}>
      <CardTitle title="Hostel accounts" note={`${accounts(rows.length)} · ${inr(total.balance)} in all · select an account for its receipts and payments`}>
        <Link to={`${base}/accounts`} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold text-brand transition hover:bg-brand-tint">All accounts<ArrowRight className="h-3.5 w-3.5" /></Link>
      </CardTitle>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {rows.map(r => (
          <Link key={r.account.id} to={`${base}/receipts-payments?account=${encodeURIComponent(r.account.id)}`}
            className="flex items-center gap-3 rounded-tile bg-leaf-tint px-4 py-3 transition duration-150 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-semibold text-ink">{r.account.name}</span>
              <span className="block truncate text-xs text-body">{r.pending > 0 ? `${inr(r.available)} free · ${inr(r.pending)} waiting` : 'Balance today'}</span>
            </span>
            <b className="num whitespace-nowrap font-display text-[16px] font-semibold text-ink">{inr(r.balance)}</b>
          </Link>
        ))}
      </div>
    </Card>
  );
}
