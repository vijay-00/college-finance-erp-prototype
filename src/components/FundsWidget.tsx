// "Funds this financial year": each account as one sum (opening + money in − spent = balance),
// the two together, and the same figures as bars. Shown on the Principal's and the Superintendent's dashboards.
import { useMemo } from 'react';
import { BedDouble, School } from 'lucide-react';
import { useStore } from '../lib/store';
import type { Fund, Role } from '../lib/types';
import { bothDetail, fundDetail, type Detail, type FundPart } from '../lib/details';
import { Tap } from './Detail';
import { BANK_LABEL, FUND_LABEL } from '../lib/seed';
import { fundSummary, type FundSummary } from '../lib/selectors';
import { fmtDate, fyStart, inr, inrShort } from '../lib/format';
import { HEX, SectionTitle, cx, useCountUp } from '../ui';

const FUND_STYLE: Record<Fund, { solid: string; tint: string; hex: string; icon: typeof School; inLabel: string; inShort: string }> = {
  COLLEGE: { solid: 'bg-brand', tint: 'bg-brand-tint', hex: HEX.brand, icon: School, inLabel: 'Government sanctioned', inShort: 'Govt sanctioned' },
  HOSTEL: { solid: 'bg-leaf', tint: 'bg-leaf-tint', hex: HEX.leaf, icon: BedDouble, inLabel: 'Collection', inShort: 'Collection' },
};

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

/** One account as one sum: opening + money in − spent = balance. */
function EquationRow({ f, inSub, fy, of }: { f: FundSummary; inSub: string; fy: string; of: (part: FundPart) => () => Detail }) {
  const st = FUND_STYLE[f.fund];
  const Icon = st.icon;
  const spent = Math.round(f.spentPct);
  return (
    <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-[168px_minmax(0,1fr)_18px_minmax(0,1fr)_18px_minmax(0,1fr)_18px_minmax(0,1.15fr)]">
      <Tap detail={of('account')} className={cx('col-span-2 flex flex-col rounded-[26px] p-4 text-white sm:col-span-4 xl:col-span-1 [&>span:last-child]:bg-white/25 [&>span:last-child]:text-white', st.solid)}>
        <span className="grid h-[42px] w-[42px] place-items-center rounded-[14px] bg-white/20"><Icon className="h-[18px] w-[18px]" /></span>
        <b className="mt-auto pt-4 font-display text-base font-semibold">{FUND_LABEL[f.fund]}</b>
        <small className="whitespace-nowrap text-[11.5px] opacity-90">{BANK_LABEL[f.fund]}</small>
      </Tap>
      <Figure label="Opening balance" value={f.opening} sub={`On ${fmtDate(fyStart(fy))}`} className="bg-sky-tint text-ink" detail={of('opening')} />
      <Op>+</Op>
      <Figure label={st.inLabel} value={f.moneyIn} sub={inSub} className="bg-leaf-tint text-ink" detail={of('in')} />
      <Op>−</Op>
      <Figure label="Spent" value={f.spent} sub={`${spent}% of this year's funds`} className="bg-amber-tint text-ink" detail={of('spent')} />
      <Op>=</Op>
      <Figure label="Balance" value={f.balance} sub={`${100 - spent}% still available`} className={cx(st.solid, 'text-white [&>span:last-child]:bg-white/25 [&>span:last-child]:text-white')} detail={of('balance')} />
    </div>
  );
}

/** The same four figures as bars standing on one baseline, balance called out on top. */
function BarsTile({ f, detail }: { f: FundSummary; detail: () => Detail }) {
  const st = FUND_STYLE[f.fund];
  const Icon = st.icon;
  const total = f.opening + f.moneyIn || 1;
  const h = (n: number) => Math.max(0, Math.min(100, (n / total) * 100));
  const balance = useCountUp(f.balance);
  const cols = [
    { name: 'Opening balance', label: inr(f.opening), short: inrShort(f.opening), base: 0, height: h(f.opening), color: '#fff', opacity: 1 },
    { name: st.inShort, label: `+ ${inr(f.moneyIn)}`, short: `+ ${inrShort(f.moneyIn)}`, base: h(f.opening), height: h(f.moneyIn), color: st.hex, opacity: 0.5 },
    { name: 'Spent', label: `− ${inr(f.spent)}`, short: `− ${inrShort(f.spent)}`, base: 0, height: h(f.spent), color: HEX.coral, opacity: 1 },
    { name: 'Balance', label: inr(f.balance), short: inrShort(f.balance), base: 0, height: h(f.balance), color: st.hex, opacity: 1 },
  ];
  return (
    <Tap detail={detail} chip="none" className={cx('block w-full rounded-panel px-6 py-[22px]', st.tint)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={cx('grid h-11 w-11 flex-none place-items-center rounded-[15px] text-white', st.solid)}><Icon className="h-[18px] w-[18px]" /></span>
        <div className="min-w-0"><b className="block font-display text-[19px] font-semibold tracking-tight">{FUND_LABEL[f.fund]}</b><small className="text-[12.5px] text-body">{BANK_LABEL[f.fund]}</small></div>
        <div className="ml-auto text-right"><small className="block text-[12.5px] text-body">Balance</small><b className="num block font-display text-[26px] font-semibold leading-tight tracking-tight sm:text-[30px]">{inr(balance)}</b></div>
      </div>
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

export function FundsThisYear() {
  const s = useStore();
  const role = s.role as Role;
  const of = (fund: Fund) => (part: FundPart) => () => fundDetail(s, fund, part, role);
  const college = useMemo(() => fundSummary(s, 'COLLEGE'), [s]);
  const hostel = useMemo(() => fundSummary(s, 'HOSTEL'), [s]);
  const posted = s.sanctions.filter(x => x.status === 'Posted');
  const quarters = [...new Set(posted.map(x => x.quarter))].sort();
  const sanctionSub = posted.length === 0 ? 'No sanction recorded yet' : quarters.length === 1 ? `Q${quarters[0]} received` : `Q${quarters[0]} to Q${quarters[quarters.length - 1]} received`;
  const totals: [string, number][] = [
    ['Opening', college.opening + hostel.opening], ['Money in', college.moneyIn + hostel.moneyIn],
    ['Spent', college.spent + hostel.spent], ['Balance', college.balance + hostel.balance],
  ];
  return (
    <section>
      <SectionTitle title="Funds this financial year" note="Each account reads as one sum. Click any tile for a short detail." />
      <EquationRow f={college} inSub={sanctionSub} fy={s.fy} of={of('COLLEGE')} />
      <EquationRow f={hostel} inSub="Hostel fees from students" fy={s.fy} of={of('HOSTEL')} />
      <Tap detail={() => bothDetail(s, role)} chip="none" className="mt-0.5 flex w-full flex-wrap items-center gap-x-7 gap-y-1 rounded-[26px] bg-white px-6 py-3.5 text-[13.5px] text-body">
        <b className="mr-auto font-display text-[15px] font-semibold text-ink">Both accounts together</b>
        {totals.map(([k, v]) => (
          <span key={k}>{k}<b className="num ml-1.5 font-display text-[15px] font-semibold text-ink">{inr(v)}</b></span>
        ))}
      </Tap>
      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-2">
        <BarsTile f={college} detail={of('COLLEGE')('account')} />
        <BarsTile f={hostel} detail={of('HOSTEL')('account')} />
      </div>
    </section>
  );
}
