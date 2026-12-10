// Budget management for the Superintendent: the Block Grant budget, prepared against the instalments received,
// and the financial heads it is allocated to. The helpers and the head-wise table at the top are also used by the
// Assistant's budget overview and the Principal's budget monitoring, so heads look the same on all three pages.
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowLeftRight, BadgeCheck, CornerUpLeft, Download, FolderTree, Hourglass, Landmark, Paperclip, Pencil, PieChart, PiggyBank, Plus, Search, Send, Sparkles, Stamp, TriangleAlert, X } from 'lucide-react';
import { useStore, type BudgetInput, type ReappropriationInput, type State } from '../../lib/store';
import { BLOCK_GRANT, HEAD_GROUPS, HEAD_SUGGESTIONS, INSTALMENT, SUGGESTED_SHARE } from '../../lib/seed';
import { accountLabel, approvedBudgetTotal, budgetTotal, fundSummary, headRow, headRows, sanctionTotal, type HeadRow } from '../../lib/selectors';
import { downloadCsv, fmtDate, inr, inrShort } from '../../lib/format';
import type { Budget, BudgetHead, HeadGroup, HistoryEvent, Reappropriation, ReappropriationStatus } from '../../lib/types';
import {
  Button, Card, CardTitle, DataTable, Empty, Field, FilePick, HEX, Input, KeyValue, Modal, MoneyInput, Pill, Progress, Select, Stat, StatusPill,
  Tabs, Textarea, Timeline, cx, report, toast, type Column, type Tone,
} from '../../ui';
import { PageHeader } from '../../layout/PageHeader';

type TabId = 'budgets' | 'position' | 'reapp' | 'heads';
const TAB_IDS: TabId[] = ['budgets', 'position', 'reapp', 'heads'];
type Instalment = 1 | 2 | 3 | 4;
interface Form { title: string; quarter: Instalment; kind: 'Original' | 'Revised'; sanctionRef: string; amounts: Record<string, number>; remarks: string }

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const editable = (b: Budget) => b.status === 'Draft' || b.status === 'Returned';
/** The Principal's latest note on a budget or a re-appropriation note that came back. */
const principalNote = (b: { history: HistoryEvent[] }) => [...b.history].reverse().find(h => h.by === 'PRINCIPAL' && /Returned|Rejected/.test(h.action));
const toneOf = (p: number) => (p >= 90 ? 'rose' : p >= 70 ? 'amber' : 'brand') as 'rose' | 'amber' | 'brand';
const TH = 'whitespace-nowrap bg-ground px-3.5 py-2.5 text-[11.5px] font-bold uppercase tracking-wider text-mute first:rounded-l-xl last:rounded-r-xl';

// ───────── shared by the three budget pages ─────────
/** A Block Grant budget head as the government prints it: code, then name. */
export const headLabel = (d: { heads: BudgetHead[] }, id: string) => { const h = d.heads.find(x => x.id === id); return h ? `${h.code} · ${h.name}` : '—'; };
/** True when a head has no subheads of its own, only the 'General' every head starts with. Nothing is shown for the subhead then. */
export const onlyGeneral = (h: BudgetHead) => h.subheads.length === 1 && h.subheads[0].trim().toLowerCase() === 'general';
/** Code, then name, with the code picked out. */
export function HeadName({ code, name }: { code: string; name: string }) {
  return <span><span className="num whitespace-nowrap font-semibold text-brand">{code}</span><span className="text-mute"> · </span><span className="font-medium">{name}</span></span>;
}
/** Splits rows that each belong to a head into the government's two groups, in their fixed order. A group with nothing in it is left out. */
export function groupHeads<T>(heads: BudgetHead[], items: T[], idOf: (x: T) => string): { group: HeadGroup; items: T[] }[] {
  const groupOf = new Map(heads.map(h => [h.id, h.group]));
  return HEAD_GROUPS.map(group => ({ group, items: items.filter(x => (groupOf.get(idOf(x)) ?? 'Non Salary II') === group) })).filter(g => g.items.length > 0);
}
/** Totals of several heads. `moved` is budget moved in less moved out by note orders; `reserved` is budget in notes still with the Principal. */
export const headTotals = (xs: HeadRow[]) => {
  const allocated = sum(xs.map(r => r.allocated)), paid = sum(xs.map(r => r.paid)), committed = sum(xs.map(r => r.committed));
  const moved = sum(xs.map(r => r.movedIn - r.movedOut)), reserved = sum(xs.map(r => r.reservedOut));
  return { allocated, paid, committed, moved, reserved, available: allocated - paid - committed - reserved, usedPct: allocated > 0 ? ((paid + committed + reserved) / allocated) * 100 : 0 };
};
/** Budget moved in (+) or out (−) of a head by the Principal's note orders. A dash when nothing moved. */
export const movedText = (n: number) => (n === 0 ? '—' : `${n > 0 ? '+ ' : '− '}${inr(Math.abs(n))}`);

// ───────── re-appropriation, shared with the Principal's approval centre ─────────
/** How a re-appropriation note's status reads to the office. */
export const NOTE_STATUS: Record<ReappropriationStatus, { label: string; tone: Tone }> = {
  Submitted: { label: 'Waiting for the Principal', tone: 'amber' },
  Approved: { label: 'Ordered', tone: 'leaf' },
  Returned: { label: 'Returned', tone: 'rose' },
  Rejected: { label: 'Rejected', tone: 'rose' },
};
/** 2026-07-09 as 09.07.2026, the way note orders are dated. */
export const dottedDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
/** The line the office writes under its budget statement for an ordered note, in its own words. Empty until ordered. */
export function orderSentence(d: { heads: BudgetHead[] }, m: Reappropriation): string {
  if (m.status !== 'Approved' || !m.noteOrderNo) return '';
  return `Based on the Principal's note order No. ${m.noteOrderNo} dated ${dottedDate(m.orderDate ?? m.date)}, the balance amount of Rs. ${Math.round(m.amount).toLocaleString('en-IN')}/- under head ${headLabel(d, m.fromHeadId)} is transferred to ${headLabel(d, m.toHeadId)}.`;
}
export interface HeadBar { headId: string; name: string; Budget: number; Paid: number; Committed: number }
/** Bars for a head-wise chart: the eight largest heads by budget, and the rest added together as "Other heads", so 27 heads stay readable. */
export function chartHeads(rows: HeadRow[], top = 8): { bars: HeadBar[]; others: number } {
  const ranked = rows.filter(r => r.allocated > 0 || r.paid + r.committed > 0).sort((a, b) => b.allocated - a.allocated || b.paid - a.paid);
  const rest = ranked.slice(top);
  const bars: HeadBar[] = ranked.slice(0, top).map(r => ({ headId: r.headId, name: `${r.code} · ${r.name}`, Budget: r.allocated, Paid: r.paid, Committed: r.committed }));
  if (rest.length) bars.push({ headId: '', name: 'Other heads', Budget: sum(rest.map(r => r.allocated)), Paid: sum(rest.map(r => r.paid)), Committed: sum(rest.map(r => r.committed)) });
  return { bars, others: rest.length };
}
/** Axis label of a head: cut short so nine slanted labels fit without running off the chart; the tooltip shows it in full. */
export const shortHead = (v: string) => (v.length > 21 ? v.slice(0, 20).trimEnd() + '…' : v);

/**
 * Head-wise position: allocated, paid, committed and available for each head, listed under Non Salary I and
 * Non Salary II with a total for each group and a grand total. The search box narrows the heads; the totals follow.
 */
export function HeadPositionTable({ rows, heads, onRowClick, toolbar, empty, placeholder = 'Search code or head' }: {
  rows: HeadRow[]; heads: BudgetHead[]; onRowClick?: (r: HeadRow) => void; toolbar?: ReactNode; empty?: ReactNode; placeholder?: string;
}) {
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const shown = needle ? rows.filter(r => `${r.code} ${r.name} ${r.code} · ${r.name}`.toLowerCase().includes(needle)) : rows;
  const groups = groupHeads(heads, shown, r => r.headId);
  const used = (pct: number) => (
    <div className="flex items-center gap-2.5">
      <Progress value={pct} tone={toneOf(pct)} className="w-28 !h-2.5" />
      <span className="num w-10 text-right text-[13px] font-semibold">{Math.round(pct)}%</span>
    </div>
  );
  const totalRow = (label: string, xs: HeadRow[], grand?: boolean) => {
    const t = headTotals(xs);
    const bg = grand ? 'bg-brand-tint' : 'bg-ground';
    const cell = cx(bg, 'num px-3.5 py-3 text-right font-semibold');
    return (
      <tr>
        <td className={cx(bg, 'rounded-l-xl px-3.5 py-3 font-semibold', grand && 'font-display text-[15.5px]')}>{label}</td>
        <td className={cx(cell, t.moved === 0 && 'text-mute')}>{movedText(t.moved)}</td>
        <td className={cell}>{inr(t.allocated)}</td>
        <td className={cell}>{inr(t.paid)}</td>
        <td className={cell}>{inr(t.committed)}</td>
        <td className={cx(cell, t.available < 0 && 'text-rose-deep', grand && 'font-display text-[15.5px]')}>{inr(t.available)}</td>
        <td className={cx(bg, 'rounded-r-xl px-3.5 py-3')}>{used(t.usedPct)}</td>
      </tr>
    );
  };
  if (rows.length === 0) return <>{empty ?? <Empty title="Nothing to show" body="No head has figures to show yet." />}</>;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex w-72 items-center gap-2 rounded-full bg-ground px-4 py-2.5 text-sm">
          <Search className="h-4 w-4 text-body" />
          <input aria-label={placeholder} className="w-full bg-transparent outline-none placeholder:text-mute" placeholder={placeholder} value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">{toolbar}</div>
      </div>
      {shown.length === 0 ? <Empty title="No head matches" body="Try the code or a word from the name of the head." /> : (
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[940px] border-separate border-spacing-0 text-[14px]">
            <thead>
              <tr>
                {['Financial head', 'Moved (+/-)', 'Allocated', 'Paid', 'Committed', 'Available'].map((h, i) => <th key={h} className={cx(TH, i === 0 ? 'text-left' : 'text-right')} title={i === 1 ? "Budget moved in or out by the Principal's note orders. Allocated already includes it." : undefined}>{h}</th>)}
                <th className={cx(TH, 'text-left')} style={{ width: 200 }}>Utilisation</th>
              </tr>
            </thead>
            <tbody>
              {groups.map(g => (
                <Fragment key={g.group}>
                  <tr>
                    <td colSpan={7} className="px-3.5 pb-1.5 pt-4">
                      <span className="font-display text-[15px] font-semibold">{g.group}</span>
                      <span className="ml-2 text-[12.5px] text-body">{g.items.length} {g.items.length === 1 ? 'head' : 'heads'}</span>
                    </td>
                  </tr>
                  {g.items.map(r => (
                    <tr key={r.headId} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cx('group', onRowClick && 'cursor-pointer')}>
                      <td className="rounded-l-xl px-3.5 py-2.5 align-middle transition group-hover:bg-[#FAF9FD]"><HeadName code={r.code} name={r.name} /></td>
                      <td className={cx('num px-3.5 py-2.5 text-right align-middle transition group-hover:bg-[#FAF9FD]', r.movedIn - r.movedOut > 0 ? 'text-leaf' : r.movedIn - r.movedOut < 0 ? 'text-amber-deep' : 'text-mute')}>{movedText(r.movedIn - r.movedOut)}</td>
                      <td className="num px-3.5 py-2.5 text-right align-middle transition group-hover:bg-[#FAF9FD]">{inr(r.allocated)}</td>
                      <td className="num px-3.5 py-2.5 text-right align-middle transition group-hover:bg-[#FAF9FD]">{inr(r.paid)}</td>
                      <td className={cx('num px-3.5 py-2.5 text-right align-middle transition group-hover:bg-[#FAF9FD]', r.committed ? 'text-amber-deep' : 'text-mute')}>{inr(r.committed)}</td>
                      <td className={cx('num px-3.5 py-2.5 text-right align-middle font-semibold transition group-hover:bg-[#FAF9FD]', r.available < 0 && 'text-rose-deep')}>
                        {inr(r.available)}
                        {r.reservedOut > 0 && <div className="text-[11.5px] font-medium text-amber-deep" title="Budget in a re-appropriation note waiting for the Principal. It cannot be spent meanwhile.">{inr(r.reservedOut)} held in a note</div>}
                      </td>
                      <td className="rounded-r-xl px-3.5 py-2.5 align-middle transition group-hover:bg-[#FAF9FD]">{used(r.usedPct)}</td>
                    </tr>
                  ))}
                  {totalRow(`${g.group} total`, g.items)}
                </Fragment>
              ))}
              <tr><td colSpan={7} className="h-3" /></tr>
              {totalRow(needle ? 'Total of the heads shown' : 'Grand total', shown, true)}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ChartTip({ active, payload, label }: { active?: boolean; payload?: { name?: string; value?: number; color?: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-2xl bg-ink px-3.5 py-2.5 text-[12.5px] text-white">
      <div className="mb-1 font-display text-[13.5px] font-semibold text-[#C9C6E0]">{label}</div>
      {payload.map(p => (
        <div key={p.name} className="flex items-center gap-2 text-white/85">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span>{p.name}</span>
          <span className="num ml-auto pl-5 font-semibold text-white">{inr(Number(p.value) || 0)}</span>
        </div>
      ))}
    </div>
  );
}

/** The form a budget dialog opens with: the budget being corrected, or a blank one tied to the latest posted instalment. */
function startForm(budgetId?: string): Form {
  const st = useStore.getState();
  const b = st.budgets.find(x => x.id === budgetId);
  if (b) return { title: b.title, quarter: b.quarter, kind: b.kind, sanctionRef: b.sanctionRef, amounts: Object.fromEntries(b.lines.map(l => [l.headId, l.amount])), remarks: b.remarks };
  const last = st.sanctions.filter(x => x.status === 'Posted').sort((x, y) => x.date.localeCompare(y.date)).pop();
  return {
    title: '', quarter: last?.quarter ?? 1, sanctionRef: last?.refNo ?? '', amounts: {}, remarks: '',
    kind: st.budgets.some(x => x.kind === 'Original' && x.status !== 'Rejected') ? 'Revised' : 'Original',
  };
}

/** Create or correct a budget. Saving keeps it a draft; nothing counts until the Principal approves. Mounted afresh (by key) each time it opens. */
function BudgetEditor({ open, budgetId, onClose }: { open: boolean; budgetId?: string; onClose: () => void }) {
  const s = useStore();
  const [f, setF] = useState<Form>(() => startForm(budgetId));

  const editing = s.budgets.find(b => b.id === budgetId);
  const posted = useMemo(() => s.sanctions.filter(x => x.status === 'Posted').sort((a, b) => a.date.localeCompare(b.date)), [s.sanctions]);
  const rows = useMemo(() => headRows(s), [s]);
  const groups = groupHeads(s.heads, rows, r => r.headId);
  const account = accountLabel(s, BLOCK_GRANT);
  const fundsFree = fundSummary(s, BLOCK_GRANT).opening + sanctionTotal(s) - approvedBudgetTotal(s);
  const amountOf = (xs: HeadRow[]) => sum(xs.map(r => f.amounts[r.headId] ?? 0));
  const total = amountOf(rows);
  const remaining = fundsFree - total;
  const note = editing ? principalNote(editing) : undefined;
  const refs = posted.some(x => x.refNo === f.sanctionRef) || !f.sanctionRef ? posted.map(x => x.refNo) : [f.sanctionRef, ...posted.map(x => x.refNo)];

  const [newHead, setNewHead] = useState('');
  const [newGroup, setNewGroup] = useState<HeadGroup>('Non Salary II');
  const addHeadHere = () => { if (report(s.addHead(newHead, undefined, newGroup), `Financial head added under ${newGroup}. Give it an amount below.`)) setNewHead(''); };
  /** Pre-fills every standard head with its predefined share of the funds still free. Every figure can then be changed. */
  const fillSuggested = () => {
    if (fundsFree <= 0) { toast('There are no free funds to split. Enter the amounts yourself.', 'error'); return; }
    const amounts: Record<string, number> = {};
    s.heads.forEach(h => { const share = SUGGESTED_SHARE[h.code]; if (share) amounts[h.id] = Math.floor((fundsFree * share) / 100 / 10000) * 10000; });
    setF(p => ({ ...p, amounts }));
    toast('Suggested amounts filled in. Change any of them before you save.');
  };

  const save = (thenSubmit: boolean) => {
    const input: BudgetInput = {
      title: f.title.trim(), quarter: f.quarter, kind: f.kind, sanctionRef: f.sanctionRef, remarks: f.remarks.trim(),
      lines: s.heads.map(h => ({ headId: h.id, amount: f.amounts[h.id] ?? 0 })).filter(l => l.amount > 0),
    };
    const saved = s.saveBudget(input, budgetId);
    if (!thenSubmit) { if (report(saved, editing ? 'Budget updated' : 'Budget saved as a draft')) onClose(); return; }
    if (!saved.ok) { report(saved, ''); return; }
    // The draft is saved at this point, so the dialog closes either way; a failed submit is shown and the draft stays in the list.
    report(s.submitBudget(saved.id ?? budgetId ?? ''), 'Budget sent to the Principal for approval');
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} wide title={editing ? `Edit ${editing.refNo}` : 'New Block Grant budget'}
      note={editing ? 'Correct the allocations, then send the budget to the Principal again.' : `This budget is for the ${account} only. Allocate the Block Grant received to its financial heads. A budget counts only after the Principal approves it.`}
      footer={<>
        <div className="mr-auto text-[13.5px] text-body">Total of this budget <span className="num ml-1 font-display text-[18px] font-semibold text-ink">{inr(total)}</span></div>
        <Button variant="soft" onClick={onClose}>Cancel</Button>
        <Button variant="soft" onClick={() => save(false)}>{editing ? 'Save changes' : 'Save draft'}</Button>
        <Button icon={<Send />} onClick={() => save(true)}>Save and submit to Principal</Button>
      </>}>
      <div className="space-y-5">
        {note && (
          <div className="rounded-tile bg-rose-tint p-4">
            <div className="flex items-center gap-2 text-[13px] font-bold text-rose-deep"><CornerUpLeft className="h-4 w-4" />Principal's remarks · {fmtDate(note.at)}</div>
            <div className="mt-1.5 text-[14.5px] font-medium text-ink">{note.remarks || 'No remarks were given.'}</div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Budget title" className="md:col-span-2">
            <Input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder={f.kind === 'Original' ? `Block Grant budget FY ${s.fy}` : `Revised budget after the ${INSTALMENT[f.quarter]}`} />
          </Field>
          <Field label="Block Grant sanction order" hint={posted.length ? 'Posted instalments only. Choosing one sets the instalment.' : 'No instalment is posted yet. You can prepare a draft and link the sanction order later.'}>
            <Select value={f.sanctionRef} onChange={e => { const sn = posted.find(x => x.refNo === e.target.value); setF({ ...f, sanctionRef: e.target.value, quarter: sn?.quarter ?? f.quarter }); }}>
              {!posted.length && <option value="">No instalment posted yet</option>}
              {posted.length > 0 && !f.sanctionRef && <option value="">Choose a sanction order</option>}
              {refs.map(r => { const sn = posted.find(x => x.refNo === r); return <option key={r} value={r}>{r}{sn ? ` · ${INSTALMENT[sn.quarter]} · ${inr(sn.amount)}` : ''}</option>; })}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Instalment">
              <Select value={f.quarter} onChange={e => setF({ ...f, quarter: Number(e.target.value) as Instalment })}>
                {([1, 2, 3, 4] as Instalment[]).map(n => <option key={n} value={n}>{INSTALMENT[n]}</option>)}
              </Select>
            </Field>
            <Field label="Kind">
              <Select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as Form['kind'] })}>
                <option value="Original">Original</option>
                <option value="Revised">Revised</option>
              </Select>
            </Field>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-tile bg-brand-tint p-4">
            <div className="text-[13px] font-semibold text-body">Block Grant available to budget</div>
            <div className={cx('num mt-1.5 font-display text-[21px] font-semibold tracking-tight', fundsFree < 0 && 'text-rose-deep')}>{inr(fundsFree)}</div>
            <div className="mt-0.5 text-xs text-body">{fundsFree < 0 ? 'Approved budget is already ahead of the Block Grant received' : 'Opening balance and Block Grant received, less approved budget'}</div>
          </div>
          <div className="rounded-tile bg-ground p-4">
            <div className="text-[13px] font-semibold text-body">This budget</div>
            <div className="num mt-1.5 font-display text-[21px] font-semibold tracking-tight">{inr(total)}</div>
            <div className="mt-0.5 text-xs text-body">{s.heads.filter(h => (f.amounts[h.id] ?? 0) > 0).length} of {s.heads.length} heads allocated</div>
          </div>
          <div className={cx('rounded-tile p-4', remaining < 0 ? 'bg-rose-tint' : 'bg-leaf-tint')}>
            <div className="text-[13px] font-semibold text-body">Remaining after this budget</div>
            <div className={cx('num mt-1.5 font-display text-[21px] font-semibold tracking-tight', remaining < 0 && 'text-rose-deep')}>{inr(remaining)}</div>
            <div className="mt-0.5 text-xs text-body">{remaining < 0 ? 'More than the Block Grant received so far' : 'Still free to allocate'}</div>
          </div>
        </div>
        {remaining < 0 && total > 0 && (
          <div className="flex items-start gap-3 rounded-2xl bg-rose-tint px-4 py-3 text-[13.5px] text-rose-deep">
            <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />
            <span>With this budget, allocations would be {inr(-remaining)} more than the Block Grant received so far. You can still save and submit it; the Principal will see the same gap.</span>
          </div>
        )}

        <div>
          <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="font-display text-[16px] font-semibold">Allocation by financial head</div>
            <span className="text-[12.5px] text-body">Leave a head empty to allocate nothing to it</span>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Button size="sm" variant="soft" icon={<Sparkles />} onClick={fillSuggested}>Fill suggested amounts</Button>
              <Button size="sm" variant="soft" onClick={() => setF(p => ({ ...p, amounts: {} }))}>Clear</Button>
            </div>
          </div>
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[660px] border-separate border-spacing-0 text-[14px]">
              <thead>
                <tr>
                  {['Financial head', 'Approved so far', 'This budget', 'After approval'].map((h, i) => (
                    <th key={h} className={cx(TH, i % 2 === 0 ? 'text-left' : 'text-right')}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map(g => {
                  const approved = sum(g.items.map(r => r.allocated)), here = amountOf(g.items);
                  return (
                    <Fragment key={g.group}>
                      <tr>
                        <td colSpan={4} className="px-3.5 pb-1.5 pt-4">
                          <span className="font-display text-[15px] font-semibold">{g.group}</span>
                          <span className="ml-2 text-[12.5px] text-body">{g.items.length} {g.items.length === 1 ? 'head' : 'heads'}</span>
                        </td>
                      </tr>
                      {g.items.map(r => {
                        const amount = f.amounts[r.headId] ?? 0;
                        return (
                          <tr key={r.headId}>
                            <td className="px-3.5 py-1.5"><HeadName code={r.code} name={r.name} /></td>
                            <td className="num px-3.5 py-1.5 text-right text-body">{inr(r.allocated)}</td>
                            <td className="w-48 px-3.5 py-1.5"><MoneyInput value={amount} onChange={n => setF(p => ({ ...p, amounts: { ...p.amounts, [r.headId]: n } }))} /></td>
                            <td className={cx('num px-3.5 py-1.5 text-right', amount > 0 ? 'font-semibold text-ink' : 'text-mute')}>{inr(r.allocated + amount)}</td>
                          </tr>
                        );
                      })}
                      <tr>
                        <td className="rounded-l-xl bg-ground px-3.5 py-3 font-semibold">{g.group} total</td>
                        <td className="num bg-ground px-3.5 py-3 text-right font-semibold">{inr(approved)}</td>
                        <td className="num bg-ground px-3.5 py-3 pl-8 font-semibold">{inr(here)}</td>
                        <td className="num rounded-r-xl bg-ground px-3.5 py-3 text-right font-semibold">{inr(approved + here)}</td>
                      </tr>
                    </Fragment>
                  );
                })}
                <tr><td colSpan={4} className="h-3" /></tr>
                <tr>
                  <td className="rounded-l-xl bg-brand-tint px-3.5 py-3 font-display text-[15.5px] font-semibold">Grand total</td>
                  <td className="num bg-brand-tint px-3.5 py-3 text-right font-semibold">{inr(sum(rows.map(r => r.allocated)))}</td>
                  <td className="num bg-brand-tint px-3.5 py-3 pl-8 font-display text-[16px] font-semibold">{inr(total)}</td>
                  <td className="num rounded-r-xl bg-brand-tint px-3.5 py-3 text-right font-semibold">{inr(sum(rows.map(r => r.allocated)) + total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-ground p-2.5">
            <span className="pl-2 text-[13px] font-semibold text-body">Need another head?</span>
            <input className="field !w-64 !bg-white !py-2" aria-label="Name of the new financial head" placeholder="New financial head, for example Training" value={newHead} onChange={e => setNewHead(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addHeadHere(); } }} />
            <Select aria-label="Group of the new head" className="!w-44 !bg-white !py-2" value={newGroup} onChange={e => setNewGroup(e.target.value as HeadGroup)}>
              {HEAD_GROUPS.map(g => <option key={g} value={g}>{g}</option>)}
            </Select>
            <Button size="sm" variant="soft" className="!bg-white" icon={<Plus />} onClick={addHeadHere}>Add head</Button>
            <span className="text-[12px] text-mute">It joins its group above straight away. Heads added by the college are numbered from 80.</span>
          </div>
        </div>

        <Field label="Remarks for the Principal">
          <Textarea value={f.remarks} onChange={e => setF({ ...f, remarks: e.target.value })} placeholder="Basis for the allocations, or what changed in this revision" />
        </Field>
      </div>
    </Modal>
  );
}

/** Add a financial head or change an existing one: its name, its group and its subheads. Predefined names are offered but never forced. */
function HeadEditor({ open, headId, nextCode, onClose }: { open: boolean; headId?: string; nextCode: string; onClose: () => void }) {
  const s = useStore();
  const head = s.heads.find(h => h.id === headId);
  const [name, setName] = useState(head?.name ?? '');
  const [group, setGroup] = useState<HeadGroup>(head?.group ?? 'Non Salary II');
  const [subs, setSubs] = useState<string[]>(head?.subheads ?? ['General']);
  const [draft, setDraft] = useState('');
  const offers = HEAD_SUGGESTIONS.filter(x => !s.heads.some(h => h.name.toLowerCase() === x.name.toLowerCase()));
  const addSub = () => {
    const v = draft.trim();
    if (!v) return;
    if (subs.some(x => x.trim().toLowerCase() === v.toLowerCase())) { toast('That subhead is already in the list.', 'error'); return; }
    setSubs([...subs, v]);
    setDraft('');
  };
  const save = () => {
    const list = draft.trim() && !subs.some(x => x.trim().toLowerCase() === draft.trim().toLowerCase()) ? [...subs, draft.trim()] : subs;
    const res = head ? s.updateHead(head.id, name, list) : s.addHead(name, list, group);
    if (report(res, head ? 'Financial head updated' : `Financial head added under ${group}`)) onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={head ? `Edit head ${head.code}` : 'Add financial head'}
      note={head ? 'The new name and subheads show at once in budgets, payments and reports.' : `Heads added by the college are numbered from 80, clear of the government codes. This one will be ${nextCode} and can receive an allocation in your next budget.`}
      footer={<><Button variant="soft" onClick={onClose}>Cancel</Button><Button icon={<FolderTree />} onClick={save}>{head ? 'Save head' : 'Add head'}</Button></>}>
      <div className="space-y-5">
        {!head && offers.length > 0 && (
          <div>
            <div className="mb-2 text-[13px] font-semibold text-body">Pick a common head, or type your own below</div>
            <div className="flex flex-wrap gap-2">
              {offers.map(o => (
                <button key={o.name} type="button" onClick={() => { setName(o.name); setSubs(o.subheads); }} className={cx('rounded-full px-3.5 py-2 text-[13px] font-semibold transition', name === o.name ? 'bg-brand text-white' : 'bg-brand-tint text-brand hover:bg-[#DDD9F9]')}>{o.name}</button>
              ))}
            </div>
          </div>
        )}
        <Field label="Name of the financial head">
          <Input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="For example, Training" />
        </Field>
        <div>
          <div className="mb-1.5 text-[13px] font-semibold text-body">Group</div>
          {head ? (
            <div className="text-[14.5px] font-medium text-ink">{head.group}</div>
          ) : (
            <div className="inline-flex gap-0.5 rounded-full bg-ground p-1" role="radiogroup" aria-label="Group">
              {HEAD_GROUPS.map(g => (
                <button key={g} type="button" role="radio" aria-checked={group === g} onClick={() => setGroup(g)}
                  className={cx('rounded-full px-4 py-2 text-[13.5px] font-semibold transition', group === g ? 'bg-brand text-white' : 'text-body hover:bg-white hover:text-ink')}>{g}</button>
              ))}
            </div>
          )}
          <div className="mt-1.5 text-xs text-mute">{head ? 'A head stays in the group it was added to.' : 'The group the head is listed and totalled under in budgets and reports.'}</div>
        </div>
        <div>
          <div className="mb-1.5 text-[13px] font-semibold text-body">Subheads</div>
          <div className="space-y-2">
            {subs.map((x, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input value={x} aria-label={`Subhead ${i + 1}`} onChange={e => setSubs(subs.map((y, j) => (j === i ? e.target.value : y)))} />
                <button type="button" aria-label={`Remove subhead ${x || i + 1}`} disabled={subs.length === 1} onClick={() => setSubs(subs.filter((_, j) => j !== i))} className="grid h-11 w-11 flex-none place-items-center rounded-full bg-ground text-body transition hover:bg-rose-tint hover:text-rose-deep disabled:opacity-40"><X className="h-4 w-4" /></button>
              </div>
            ))}
            <div className="flex items-center gap-2">
              <Input value={draft} onChange={e => setDraft(e.target.value)} placeholder="Add a subhead" onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSub(); } }} />
              <Button variant="soft" icon={<Plus />} onClick={addSub}>Add</Button>
            </div>
          </div>
          <div className="mt-1.5 text-xs text-mute">A head that keeps only General has no subheads, and none is asked for on its payments. Add subheads only if payments under this head need to be told apart.</div>
        </div>
      </div>
    </Modal>
  );
}

/** A figure in the live panel of the re-appropriation note: now, then after the order. */
function MoveFigure({ title, head, nowLabel, now, afterLabel, after, tone }: { title: string; head: string; nowLabel: string; now: number; afterLabel: string; after: number; tone: 'rose' | 'brand' | 'leaf' }) {
  return (
    <div className={cx('rounded-tile p-4', tone === 'rose' ? 'bg-rose-tint' : tone === 'leaf' ? 'bg-leaf-tint' : 'bg-brand-tint')}>
      <div className="text-[12px] font-bold uppercase tracking-wider text-mute">{title}</div>
      <div className="mt-0.5 truncate text-[13.5px] font-semibold text-ink" title={head}>{head}</div>
      <div className="mt-2.5 flex items-baseline gap-2 text-[13px] text-body"><span>{nowLabel}</span><span className="num ml-auto font-semibold text-ink">{inr(now)}</span></div>
      <div className="mt-1 flex items-baseline gap-2 text-[13px] text-body"><span>{afterLabel}</span><span className={cx('num ml-auto font-display text-[17px] font-semibold', after < 0 ? 'text-rose-deep' : 'text-ink')}>{inr(after)}</span></div>
    </div>
  );
}

/**
 * Put up a re-appropriation note to the Principal, or correct one the Principal returned. Mounted afresh (by key) each time it opens.
 * The heads are listed under their two groups with what is left in each; the panel below shows both heads before and after.
 */
function ReappEditor({ open, noteId, onClose }: { open: boolean; noteId?: string; onClose: () => void }) {
  const s = useStore();
  const editing = s.reappropriations.find(m => m.id === noteId);
  const [from, setFrom] = useState(editing?.fromHeadId ?? '');
  const [toHead, setToHead] = useState(editing?.toHeadId ?? '');
  const [amount, setAmount] = useState(editing?.amount ?? 0);
  const [reason, setReason] = useState(editing?.reason ?? '');
  const [doc, setDoc] = useState<string | undefined>(editing?.document);
  const note = editing ? principalNote(editing) : undefined;

  const rowOf = (id: string) => headRow(s, id, undefined, noteId);
  const fromHead = s.heads.find(h => h.id === from), toH = s.heads.find(h => h.id === toHead);
  const fromRow = fromHead ? rowOf(fromHead.id) : undefined, toRow = toH ? rowOf(toH.id) : undefined;
  const tooMuch = !!fromRow && amount > fromRow.available;

  const options = (forTo: boolean) => HEAD_GROUPS.map(g => (
    <optgroup key={g} label={g}>
      {s.heads.filter(h => h.group === g).map(h => {
        const r = rowOf(h.id);
        const off = forTo ? h.id === from : r.available <= 0 && h.id !== from;
        return <option key={h.id} value={h.id} disabled={off}>{h.code} · {h.name} · {forTo && h.id === from ? 'moving from this head' : r.available > 0 ? `${inrShort(r.available)} left` : 'nothing left'}</option>;
      })}
    </optgroup>
  ));

  const save = () => {
    const input: ReappropriationInput = { fromHeadId: from, toHeadId: toHead, amount, reason: reason.trim(), document: doc };
    const res = s.saveReappropriation(input, noteId);
    if (!res.ok) { report(res, ''); return; }
    // A newly attached note file is also filed with the budget documents, linked to the head the budget leaves.
    if (doc && doc !== editing?.document) {
      const up = s.uploadDocument(doc, 'Budget Documents', fromHead?.code ?? '');
      if (!up.ok) toast(up.error, 'error');
    }
    report(res, editing ? 'Note corrected and put up to the Principal again' : 'Note put up to the Principal');
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Correct the re-appropriation note' : 'Move budget between heads'}
      note={editing ? 'Correct the note, then put it up to the Principal again.' : "The budget moves only when the Principal orders it by a note order. Until then the amount is held under the head it leaves."}
      footer={<>
        <Button variant="soft" onClick={onClose}>Cancel</Button>
        <Button icon={<Send />} onClick={save}>Put up to the Principal</Button>
      </>}>
      <div className="space-y-4">
        {note && (
          <div className="rounded-tile bg-rose-tint p-4">
            <div className="flex items-center gap-2 text-[13px] font-bold text-rose-deep"><CornerUpLeft className="h-4 w-4" />Principal's remarks · {fmtDate(note.at)}</div>
            <div className="mt-1.5 text-[14.5px] font-medium text-ink">{note.remarks || 'No remarks were given.'}</div>
          </div>
        )}
        <Field label="From head" hint="The head with budget left over. What is left is shown beside each head.">
          <Select value={from} onChange={e => { setFrom(e.target.value); if (e.target.value === toHead) setToHead(''); }}>
            <option value="">Choose the head the budget leaves</option>
            {options(false)}
          </Select>
        </Field>
        <Field label="To head" hint="The head that needs more budget.">
          <Select value={toHead} onChange={e => setToHead(e.target.value)}>
            <option value="">Choose the head the budget goes to</option>
            {options(true)}
          </Select>
        </Field>
        <Field label="Amount to move">
          <MoneyInput value={amount} onChange={setAmount} />
        </Field>
        {(fromRow || toRow) && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {fromRow && fromHead
              ? <MoveFigure title="From head" head={`${fromHead.code} · ${fromHead.name}`} nowLabel="Left now" now={fromRow.available} afterLabel="Left after this note" after={fromRow.available - amount} tone={tooMuch ? 'rose' : 'brand'} />
              : <div className="grid place-content-center rounded-tile bg-ground p-4 text-center text-[13px] text-body">Choose the head the budget leaves</div>}
            {toRow && toH
              ? <MoveFigure title="To head" head={`${toH.code} · ${toH.name}`} nowLabel="Budget now" now={toRow.allocated} afterLabel="Budget after the order" after={toRow.allocated + amount} tone="leaf" />
              : <div className="grid place-content-center rounded-tile bg-ground p-4 text-center text-[13px] text-body">Choose the head the budget goes to</div>}
          </div>
        )}
        {tooMuch && fromRow && fromHead && (
          <div className="flex items-start gap-3 rounded-2xl bg-rose-tint px-4 py-3 text-[13.5px] text-rose-deep">
            <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />
            <span>Only {inr(fromRow.available)} is left under {fromHead.code} · {fromHead.name}. This note moves {inr(amount)}, which is {inr(amount - fromRow.available)} more.</span>
          </div>
        )}
        <Field label="Reason">
          <Textarea value={reason} onChange={e => setReason(e.target.value)} placeholder="Why the budget is left over under one head and needed under the other" />
        </Field>
        <FilePick value={doc} onChange={setDoc} label="Attach the note file (optional)" />
      </div>
    </Modal>
  );
}

/** One re-appropriation note: its figures, reason, note file, the order in the college's own words, and its history. */
function ReappDetail({ s, m }: { s: State; m: Reappropriation }) {
  const st = NOTE_STATUS[m.status];
  const note = m.status === 'Returned' || m.status === 'Rejected' ? principalNote(m) : undefined;
  const sentence = orderSentence(s, m);
  return (
    <div className="space-y-5">
      {note && (
        <div className="rounded-tile bg-rose-tint p-4">
          <div className="flex items-center gap-2 text-[13px] font-bold text-rose-deep"><CornerUpLeft className="h-4 w-4" />Principal's remarks · {note.action} · {fmtDate(note.at)}</div>
          <div className="mt-1.5 text-[15px] font-medium text-ink">{note.remarks || 'No remarks were given.'}</div>
        </div>
      )}
      {sentence && (
        <div className="rounded-tile bg-leaf-tint p-4">
          <div className="flex items-center gap-2 text-[13px] font-bold text-leaf"><Stamp className="h-4 w-4" />As written under the budget statement</div>
          <div className="mt-1.5 text-[14.5px] font-medium leading-relaxed text-ink">{sentence}</div>
        </div>
      )}
      <div className="grid grid-cols-12 gap-5">
        <div className="col-span-12 space-y-4 md:col-span-7">
          <div className="flex items-center gap-4 rounded-tile bg-brand-tint p-4">
            <div>
              <div className="text-[13px] font-semibold text-body">Amount moved</div>
              <div className="num font-display text-[26px] font-semibold leading-tight tracking-tight">{inr(m.amount)}</div>
            </div>
            <div className="ml-auto"><Pill tone={st.tone}>{st.label}</Pill></div>
          </div>
          <KeyValue items={[
            ['From head', headLabel(s, m.fromHeadId)],
            ['To head', headLabel(s, m.toHeadId)],
            ['Note put up on', fmtDate(m.date)],
            ['Note order', m.noteOrderNo ? <span className="num">No. {m.noteOrderNo} · {dottedDate(m.orderDate ?? m.date)}</span> : 'Not ordered yet'],
          ]} />
          <div>
            <div className="text-xs font-semibold text-mute">Reason</div>
            <div className="mt-1 rounded-2xl bg-ground px-4 py-3 text-[14.5px] text-ink">{m.reason}</div>
          </div>
          <div>
            <div className="text-xs font-semibold text-mute">Note file</div>
            <div className="mt-1 flex items-center gap-3 rounded-2xl bg-ground px-4 py-3 text-[14px]">
              <Paperclip className="h-4 w-4 flex-none" />
              <span className={cx('truncate font-medium', !m.document && 'text-mute')}>{m.document ?? 'No file attached'}</span>
            </div>
          </div>
        </div>
        <div className="col-span-12 md:col-span-5">
          <div className="rounded-tile bg-ground p-4">
            <div className="mb-3 font-display text-[16px] font-semibold">History</div>
            <Timeline events={m.history} />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Budgets() {
  const s = useStore();
  const [params, setParams] = useSearchParams();
  const rawTab = params.get('tab');
  const tab: TabId = TAB_IDS.includes(rawTab as TabId) ? (rawTab as TabId) : 'budgets';
  const setTab = (t: TabId) => setParams({ tab: t }, { replace: true });
  const [noteEd, setNoteEd] = useState<{ open: boolean; id?: string; seq: number }>({ open: false, seq: 0 });
  const [noteId, setNoteId] = useState<string | null>(null);
  const openNote = (id?: string) => { setNoteId(null); setNoteEd(e => ({ open: true, id, seq: e.seq + 1 })); };
  const [editor, setEditor] = useState<{ open: boolean; id?: string; seq: number }>({ open: false, seq: 0 });
  const [detailId, setDetailId] = useState<string | null>(null);
  const [headEd, setHeadEd] = useState<{ open: boolean; id?: string; seq: number }>({ open: false, seq: 0 });
  const openHead = (id?: string) => setHeadEd(e => ({ open: true, id, seq: e.seq + 1 }));

  const m = useMemo(() => {
    const rows = headRows(s);
    const opening = fundSummary(s, BLOCK_GRANT).opening;
    const received = sanctionTotal(s);
    const approved = approvedBudgetTotal(s);
    const submitted = s.budgets.filter(b => b.status === 'Submitted');
    const notes = s.reappropriations ?? [];
    const ordered = notes.filter(n => n.status === 'Approved'), waitingNotes = notes.filter(n => n.status === 'Submitted');
    return {
      rows, opening, received, approved, totals: headTotals(rows),
      // newest first; notes of the same day stay newest first because the list is reversed before the stable sort
      notes: [...notes].reverse().sort((a, b) => b.date.localeCompare(a.date)),
      orderedCount: ordered.length, orderedAmount: sum(ordered.map(n => n.amount)),
      waitingNotes: waitingNotes.length, waitingNoteAmount: sum(waitingNotes.map(n => n.amount)),
      returnedNotes: notes.filter(n => n.status === 'Returned'),
      funds: opening + received,
      notBudgeted: opening + received - approved,
      approvedCount: s.budgets.filter(b => b.status === 'Approved').length,
      awaiting: sum(submitted.map(budgetTotal)), awaitingCount: submitted.length,
      returned: s.budgets.filter(b => b.status === 'Returned'),
      drafts: s.budgets.filter(b => b.status === 'Draft').length,
      list: [...s.budgets].reverse(),
      paid: sum(rows.map(r => r.paid)), committed: sum(rows.map(r => r.committed)),
      chart: chartHeads(rows),
    };
  }, [s]);

  const detail = s.budgets.find(b => b.id === detailId);
  const detailNote = detail && detail.status !== 'Approved' ? principalNote(detail) : undefined;
  const detailTotal = detail ? budgetTotal(detail) : 0;
  const share = (n: number) => (detailTotal > 0 ? Math.round((n / detailTotal) * 100) : 0);
  const submit = (id: string) => report(s.submitBudget(id), 'Budget sent to the Principal for approval');
  const openEditor = (id?: string) => { setDetailId(null); setEditor(e => ({ open: true, id, seq: e.seq + 1 })); };
  // the same rule the books use: heads added by the college are numbered from 80, clear of the government codes
  const nextCode = String(Math.max(79, ...s.heads.map(h => (/^\d+$/.test(h.code) ? +h.code : 0))) + 1);

  const budgetCols: Column<Budget>[] = [
    { key: 'ref', header: 'Ref no', render: b => <span className="num font-semibold">{b.refNo}</span>, sort: b => b.refNo },
    { key: 'title', header: 'Title', render: b => <span className="font-medium">{b.title}</span>, sort: b => b.title },
    { key: 'kind', header: 'Kind', render: b => <Pill tone={b.kind === 'Original' ? 'brand' : 'neutral'}>{b.kind}</Pill>, sort: b => b.kind },
    { key: 'q', header: 'Instalment', render: b => <span className="whitespace-nowrap">{INSTALMENT[b.quarter]}</span>, sort: b => b.quarter },
    { key: 'sanction', header: 'Sanction order', render: b => <span className="text-body">{b.sanctionRef || '—'}</span>, sort: b => b.sanctionRef },
    { key: 'total', header: 'Total', align: 'right', render: b => <span className="font-semibold">{inr(budgetTotal(b))}</span>, sort: b => budgetTotal(b) },
    { key: 'status', header: 'Status', render: b => <StatusPill status={b.status} />, sort: b => b.status },
    { key: 'act', header: '', align: 'right', render: b => editable(b) ? (
      <span className="flex justify-end gap-1.5" onClick={e => e.stopPropagation()}>
        <Button size="sm" variant="soft" className="!px-2.5" aria-label={`Edit ${b.refNo}`} title="Edit" onClick={() => openEditor(b.id)}><Pencil /></Button>
        <Button size="sm" icon={<Send />} onClick={() => submit(b.id)}>Submit to Principal</Button>
      </span>
    ) : null },
  ];

  const noteCols: Column<Reappropriation>[] = [
    { key: 'date', header: 'Date', render: n => <span className="whitespace-nowrap">{fmtDate(n.date)}</span>, sort: n => n.date },
    { key: 'from', header: 'From head', render: n => <span className="font-medium">{headLabel(s, n.fromHeadId)}</span>, sort: n => headLabel(s, n.fromHeadId) },
    { key: 'to', header: 'To head', render: n => <span className="font-medium">{headLabel(s, n.toHeadId)}</span>, sort: n => headLabel(s, n.toHeadId) },
    { key: 'amount', header: 'Amount', align: 'right', render: n => <span className="font-semibold">{inr(n.amount)}</span>, sort: n => n.amount },
    { key: 'status', header: 'Status', render: n => <Pill tone={NOTE_STATUS[n.status].tone}>{NOTE_STATUS[n.status].label}</Pill>, sort: n => NOTE_STATUS[n.status].label },
    { key: 'order', header: 'Note order', render: n => n.noteOrderNo ? <span className="whitespace-nowrap"><span className="num font-semibold">No. {n.noteOrderNo}</span><span className="block text-[12.5px] text-body">dated {dottedDate(n.orderDate ?? n.date)}</span></span> : <span className="text-mute">—</span>, sort: n => n.noteOrderNo ?? '' },
  ];
  const noteOpen = (s.reappropriations ?? []).find(n => n.id === noteId);

  const exportHeads = () => {
    const line = (label: string, xs: HeadRow[]) => { const t = headTotals(xs); return ['', '', label, t.moved, t.allocated, t.paid, t.committed, t.available, Math.round(t.usedPct)]; };
    downloadCsv(`block-grant-head-wise-position-${s.fy}.csv`, [
      ['Group', 'Code', 'Financial head', 'Moved (+/-)', 'Allocated', 'Paid', 'Committed', 'Available', 'Utilisation %'],
      ...groupHeads(s.heads, m.rows, r => r.headId).flatMap(g => [
        ...g.items.map(r => [g.group, r.code, r.name, r.movedIn - r.movedOut, r.allocated, r.paid, r.committed, r.available, Math.round(r.usedPct)]),
        line(`${g.group} total`, g.items),
      ]),
      line('Grand total', m.rows),
    ]);
  };

  return (
    <div>
      <PageHeader title="Budget management" subtitle="Prepare the Block Grant budget against the instalments received and send it to the Principal for approval.">
        <Button icon={<Plus />} onClick={() => openEditor()}>New budget</Button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="brand" solid icon={<Landmark />} label="Block Grant to budget" value={inr(m.funds)} sub="Opening balance and Block Grant received" />
        <Stat tone="sky" icon={<BadgeCheck />} label="Approved budget" value={inr(m.approved)} sub={`${m.approvedCount} ${m.approvedCount === 1 ? 'budget' : 'budgets'} approved`} />
        <Stat tone="amber" icon={<Hourglass />} label="Awaiting Principal approval" value={inr(m.awaiting)} sub={m.awaitingCount ? `${m.awaitingCount} submitted` : 'Nothing with the Principal'} />
        <Stat tone={m.notBudgeted < 0 ? 'rose' : 'leaf'} icon={<PiggyBank />} label="Not yet budgeted" value={inr(m.notBudgeted)} sub={m.notBudgeted < 0 ? 'Budget is ahead of the Block Grant received' : `${m.drafts} ${m.drafts === 1 ? 'draft' : 'drafts'} in preparation`} />
      </div>

      <div className="mb-4 mt-5 flex flex-wrap items-center gap-3">
        <Tabs<TabId> value={tab} onChange={setTab} tabs={[
          { id: 'budgets', label: 'Budgets', count: m.returned.length + m.drafts },
          { id: 'position', label: 'Head-wise position' },
          { id: 'reapp', label: 'Re-appropriation', count: m.returnedNotes.length },
          { id: 'heads', label: 'Financial heads' },
        ]} />
        <div className="ml-auto">
          {tab === 'position' && <Button variant="soft" icon={<Download />} onClick={exportHeads}>Export CSV</Button>}
          {tab === 'reapp' && <Button icon={<ArrowLeftRight />} onClick={() => openNote()}>Move budget between heads</Button>}
          {tab === 'heads' && <Button variant="soft" icon={<Plus />} onClick={() => openHead()}>Add financial head</Button>}
        </div>
      </div>

      {tab === 'budgets' && (
        <div className="space-y-4">
          {m.returned.map(b => {
            const note = principalNote(b);
            return (
              <div key={b.id} className="flex flex-wrap items-center gap-4 rounded-panel bg-rose-tint p-5">
                <span className="grid h-11 w-11 flex-none place-items-center rounded-2xl bg-rose text-white"><CornerUpLeft className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1 basis-72">
                  <div className="text-[13px] font-bold text-rose-deep">Returned by the Principal{note ? ` · ${fmtDate(note.at)}` : ''}</div>
                  <div className="mt-0.5 font-display text-[17px] font-semibold">{b.title} · {inr(budgetTotal(b))}</div>
                  <div className="mt-1 text-[14.5px] text-ink">{note?.remarks || 'No remarks were given.'}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="soft" className="!bg-white" icon={<Pencil />} onClick={() => openEditor(b.id)}>Edit and correct</Button>
                  <Button icon={<Send />} onClick={() => submit(b.id)}>Submit to Principal</Button>
                </div>
              </div>
            );
          })}
          <Card>
            <CardTitle title="Block Grant budgets" note="Select a row to see its allocations and history" />
            <DataTable<Budget>
              rows={m.list}
              columns={budgetCols}
              rowKey={b => b.id}
              search={b => `${b.refNo} ${b.title} ${b.kind} ${b.sanctionRef} ${b.status} ${INSTALMENT[b.quarter]}`}
              placeholder="Search title, reference or status"
              onRowClick={b => setDetailId(b.id)}
              empty={<Empty icon={<PieChart />} title="No budget prepared yet" body="Allocate the Block Grant received to its financial heads. Payments can be raised on a head only after the Principal approves its budget."><Button size="sm" icon={<Plus />} onClick={() => openEditor()}>New budget</Button></Empty>}
            />
          </Card>
        </div>
      )}

      {tab === 'position' && (
        <div className="space-y-4">
          <Card>
            <CardTitle title="Budget and expenditure" note={m.chart.others > 0 ? `The eight largest heads by budget. The other ${m.chart.others} are added together as Other heads.` : 'Approved allocation against payments paid and payments still in the pipeline'}>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><span className="h-2.5 w-2.5 rounded-full bg-brand" />Budget</span>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><span className="h-2.5 w-2.5 rounded-full bg-coral" />Paid</span>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><span className="h-2.5 w-2.5 rounded-full bg-amber" />Committed</span>
            </CardTitle>
            {m.chart.bars.length === 0 ? (
              <Empty icon={<PieChart />} title="No approved budget yet" body="Head-wise figures appear once the Principal approves a budget." />
            ) : (
              <div className="h-[340px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={m.chart.bars} margin={{ top: 8, right: 4, left: 20, bottom: 0 }} barGap={3} barCategoryGap="22%">
                    <CartesianGrid stroke={HEX.grid} vertical={false} />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} interval={0} angle={-24} textAnchor="end" height={96} tick={{ fontSize: 11.5, fill: HEX.body }} tickFormatter={(v: string) => shortHead(v)} />
                    <YAxis axisLine={false} tickLine={false} width={74} tick={{ fontSize: 12, fill: HEX.body }} tickFormatter={(v: number) => inrShort(v)} />
                    <Tooltip content={<ChartTip />} cursor={{ fill: '#F4F3F8' }} />
                    <Bar dataKey="Budget" fill={HEX.brand} radius={[8, 8, 0, 0]} maxBarSize={24} />
                    <Bar dataKey="Paid" fill={HEX.coral} radius={[8, 8, 0, 0]} maxBarSize={24} />
                    <Bar dataKey="Committed" fill={HEX.amber} radius={[8, 8, 0, 0]} maxBarSize={24} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
          <Card>
            <CardTitle title="Head-wise position" note={`Paid ${inr(m.paid)} · committed ${inr(m.committed)} · available ${inr(m.totals.available)}. Allocated includes budget moved by the Principal's note orders.`} />
            <HeadPositionTable rows={m.rows} heads={s.heads} />
          </Card>
        </div>
      )}

      {tab === 'reapp' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start gap-4 rounded-panel bg-white p-5">
            <span className="grid h-11 w-11 flex-none place-items-center rounded-2xl bg-brand-tint text-brand"><ArrowLeftRight className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1 basis-80">
              <div className="font-display text-[17px] font-semibold">Moving budget from one head to another</div>
              <p className="mt-1 text-[14px] leading-relaxed text-body">
                When budget is left over under one head and another head needs more, you put up a note to the Principal. The budget moves only when the Principal orders it by a note order, with a number and a date. The total Block Grant budget does not change: one head goes down by the amount and the other goes up by the same amount.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <div className="rounded-tile bg-leaf-tint px-4 py-3">
                <div className="text-xs font-semibold text-body">Ordered this year</div>
                <div className="num font-display text-[18px] font-semibold">{inr(m.orderedAmount)}</div>
                <div className="text-xs text-body">{m.orderedCount} {m.orderedCount === 1 ? 'note order' : 'note orders'}</div>
              </div>
              <div className="rounded-tile bg-amber-tint px-4 py-3">
                <div className="text-xs font-semibold text-body">Waiting for the Principal</div>
                <div className="num font-display text-[18px] font-semibold">{inr(m.waitingNoteAmount)}</div>
                <div className="text-xs text-body">{m.waitingNotes} {m.waitingNotes === 1 ? 'note' : 'notes'}</div>
              </div>
            </div>
          </div>
          {m.returnedNotes.map(n => {
            const note = principalNote(n);
            return (
              <div key={n.id} className="flex flex-wrap items-center gap-4 rounded-panel bg-rose-tint p-5">
                <span className="grid h-11 w-11 flex-none place-items-center rounded-2xl bg-rose text-white"><CornerUpLeft className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1 basis-72">
                  <div className="text-[13px] font-bold text-rose-deep">Note returned by the Principal{note ? ` · ${fmtDate(note.at)}` : ''}</div>
                  <div className="mt-0.5 font-display text-[17px] font-semibold">{headLabel(s, n.fromHeadId)} to {headLabel(s, n.toHeadId)} · {inr(n.amount)}</div>
                  <div className="mt-1 text-[14.5px] text-ink">{note?.remarks || 'No remarks were given.'}</div>
                </div>
                <Button icon={<Pencil />} onClick={() => openNote(n.id)}>Correct and put up again</Button>
              </div>
            );
          })}
          <Card>
            <CardTitle title="Re-appropriation notes" note="Newest first. Select a row to see the reason, the note file and the history." />
            <DataTable<Reappropriation>
              rows={m.notes}
              columns={noteCols}
              rowKey={n => n.id}
              search={n => `${headLabel(s, n.fromHeadId)} ${headLabel(s, n.toHeadId)} ${NOTE_STATUS[n.status].label} ${n.noteOrderNo ?? ''} ${n.reason}`}
              placeholder="Search head, status or note order"
              onRowClick={n => setNoteId(n.id)}
              empty={<Empty icon={<ArrowLeftRight />} title="No re-appropriation yet" body="When a head has budget left that another head needs, put up a note to the Principal."><Button size="sm" icon={<ArrowLeftRight />} onClick={() => openNote()}>Move budget between heads</Button></Empty>}
            />
          </Card>
        </div>
      )}

      {tab === 'heads' && (
        <div className="space-y-5">
          {HEAD_GROUPS.map((g, gi) => {
            const list = s.heads.filter(h => h.group === g);
            const t = headTotals(m.rows.filter(r => list.some(h => h.id === r.headId)));
            return (
              <section key={g}>
                <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h2 className="text-[20px] font-semibold tracking-tight">{g}</h2>
                  <span className="text-[13.5px] text-body">{list.length} {list.length === 1 ? 'head' : 'heads'}</span>
                  <span className="ml-auto text-[13.5px] text-body">Allocated <b className="num font-display text-[15px] font-semibold text-ink">{inr(t.allocated)}</b> · available <b className={cx('num font-display text-[15px] font-semibold', t.available < 0 ? 'text-rose-deep' : 'text-ink')}>{inr(t.available)}</b></span>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {list.map(h => {
                    const r = m.rows.find(x => x.headId === h.id);
                    return (
                      <div key={h.id} className="flex flex-col rounded-[26px] bg-white p-5">
                        <div className="flex items-start gap-3">
                          <div className="min-w-0">
                            <div className="num text-[12.5px] font-bold text-brand">{h.code}</div>
                            <div className="font-display text-[17px] font-semibold leading-snug" title={`${h.code} · ${h.name}`}>{h.name}</div>
                          </div>
                          <Button size="sm" variant="soft" className="ml-auto flex-none !px-2.5" aria-label={`Edit ${h.code} · ${h.name}`} title="Edit head" onClick={() => openHead(h.id)}><Pencil /></Button>
                        </div>
                        {!onlyGeneral(h) && (
                          <div className="mt-3 flex flex-wrap items-center gap-1.5">
                            <span className="text-[12.5px] text-body">{h.subheads.length} {h.subheads.length === 1 ? 'subhead' : 'subheads'}</span>
                            {h.subheads.map(x => <Pill key={x}>{x}</Pill>)}
                          </div>
                        )}
                        <div className="mt-auto flex items-end gap-3 pt-4">
                          <div>
                            <div className="text-xs font-semibold text-mute">Allocated</div>
                            <div className="num text-[14.5px] font-semibold">{r && r.allocated > 0 ? inr(r.allocated) : 'No budget yet'}</div>
                          </div>
                          {r && r.allocated > 0 && (
                            <div className="ml-auto text-right">
                              <div className="text-xs font-semibold text-mute">Available</div>
                              <div className={cx('num text-[14.5px] font-semibold', r.available < 0 ? 'text-rose-deep' : 'text-leaf')}>{inr(r.available)}</div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {gi === HEAD_GROUPS.length - 1 && (
                    <button type="button" onClick={() => openHead()} className="flex min-h-[150px] flex-col items-center justify-center gap-2 rounded-[26px] bg-brand-tint p-5 text-brand transition hover:bg-[#DDD9F9]">
                      <span className="grid h-11 w-11 place-items-center rounded-2xl bg-brand text-white"><Plus className="h-5 w-5" /></span>
                      <span className="font-display text-[16px] font-semibold">Add financial head</span>
                      <span className="text-center text-[12.5px] text-body">Heads added by the college are numbered from 80. The next is {nextCode}.</span>
                    </button>
                  )}
                </div>
              </section>
            );
          })}
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-2xl bg-white px-5 py-4">
            <span className="font-display text-[16px] font-semibold">Grand total</span>
            <span className="text-[13.5px] text-body">{s.heads.length} heads in {HEAD_GROUPS.length} groups</span>
            <span className="ml-auto flex items-baseline gap-2"><span className="text-xs font-semibold text-mute">Allocated</span><span className="num font-display text-[17px] font-semibold">{inr(m.approved)}</span></span>
            <span className="flex items-baseline gap-2"><span className="text-xs font-semibold text-mute">Available</span><span className={cx('num font-display text-[17px] font-semibold', m.totals.available < 0 && 'text-rose-deep')}>{inr(m.totals.available)}</span></span>
          </div>
        </div>
      )}

      <BudgetEditor key={'budget' + editor.seq} open={editor.open} budgetId={editor.id} onClose={() => setEditor(e => ({ ...e, open: false }))} />

      <Modal open={!!detail} onClose={() => setDetailId(null)} wide title={detail?.title ?? ''} note={detail ? `${detail.refNo} · FY ${detail.fy} · ${accountLabel(s, BLOCK_GRANT)}` : undefined}
        footer={detail && editable(detail) ? <>
          <Button variant="soft" icon={<Pencil />} onClick={() => openEditor(detail.id)}>Edit</Button>
          <Button icon={<Send />} onClick={() => { if (submit(detail.id)) setDetailId(null); }}>Submit to Principal</Button>
        </> : <Button variant="soft" onClick={() => setDetailId(null)}>Close</Button>}>
        {detail && (
          <div className="space-y-5">
            {detailNote && (
              <div className="rounded-tile bg-rose-tint p-4">
                <div className="flex items-center gap-2 text-[13px] font-bold text-rose-deep"><CornerUpLeft className="h-4 w-4" />Principal's remarks · {detailNote.action} · {fmtDate(detailNote.at)}</div>
                <div className="mt-1.5 text-[15px] font-medium text-ink">{detailNote.remarks || 'No remarks were given.'}</div>
              </div>
            )}
            <div className="grid grid-cols-12 gap-5">
              <div className="col-span-12 md:col-span-7">
                <div className="mb-4 flex items-center gap-4 rounded-tile bg-brand-tint p-4">
                  <div>
                    <div className="text-[13px] font-semibold text-body">Budget total</div>
                    <div className="num font-display text-[26px] font-semibold leading-tight tracking-tight">{inr(detailTotal)}</div>
                  </div>
                  <div className="ml-auto"><StatusPill status={detail.status} /></div>
                </div>
                <KeyValue items={[
                  ['Kind', detail.kind],
                  ['Instalment', INSTALMENT[detail.quarter]],
                  ['Block Grant sanction order', detail.sanctionRef || '—'],
                  ['Heads allocated', `${detail.lines.length}`],
                ]} />
                {detail.remarks && <div className="mt-4 rounded-2xl bg-ground px-4 py-3 text-[14px] text-body">{detail.remarks}</div>}
                <div className="mb-2 mt-5 font-display text-[16px] font-semibold">Allocations</div>
                <table className="w-full border-separate border-spacing-0 text-[14px]">
                  <thead>
                    <tr>
                      <th className={cx(TH, 'text-left')}>Financial head</th>
                      <th className={cx(TH, 'text-right')}>Amount</th>
                      <th className={cx(TH, 'text-right')}>Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupHeads(s.heads, detail.lines, l => l.headId).map(g => {
                      const groupTotal = sum(g.items.map(l => l.amount));
                      return (
                        <Fragment key={g.group}>
                          <tr><td colSpan={3} className="px-3.5 pb-1 pt-4 font-display text-[15px] font-semibold">{g.group}</td></tr>
                          {g.items.map(l => (
                            <tr key={l.headId}>
                              <td className="px-3.5 py-2.5 font-medium">{headLabel(s, l.headId)}</td>
                              <td className="num px-3.5 py-2.5 text-right">{inr(l.amount)}</td>
                              <td className="num px-3.5 py-2.5 text-right text-body">{share(l.amount)}%</td>
                            </tr>
                          ))}
                          <tr>
                            <td className="rounded-l-xl bg-ground px-3.5 py-2.5 font-semibold">{g.group} total</td>
                            <td className="num bg-ground px-3.5 py-2.5 text-right font-semibold">{inr(groupTotal)}</td>
                            <td className="num rounded-r-xl bg-ground px-3.5 py-2.5 text-right text-body">{share(groupTotal)}%</td>
                          </tr>
                        </Fragment>
                      );
                    })}
                    <tr><td colSpan={3} className="h-3" /></tr>
                    <tr>
                      <td className="rounded-l-xl bg-brand-tint px-3.5 py-3 font-display text-[15.5px] font-semibold">Grand total</td>
                      <td className="num bg-brand-tint px-3.5 py-3 text-right font-display text-[16px] font-semibold">{inr(detailTotal)}</td>
                      <td className="num rounded-r-xl bg-brand-tint px-3.5 py-3 text-right text-body">100%</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="col-span-12 md:col-span-5">
                <div className="rounded-tile bg-ground p-4">
                  <div className="mb-3 font-display text-[16px] font-semibold">History</div>
                  <Timeline events={detail.history} />
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ReappEditor key={'note' + noteEd.seq} open={noteEd.open} noteId={noteEd.id} onClose={() => setNoteEd(e => ({ ...e, open: false }))} />

      <Modal open={!!noteOpen} onClose={() => setNoteId(null)} wide title="Re-appropriation note"
        note={noteOpen ? `${headLabel(s, noteOpen.fromHeadId)} to ${headLabel(s, noteOpen.toHeadId)} · put up on ${fmtDate(noteOpen.date)}` : undefined}
        footer={noteOpen?.status === 'Returned' ? <>
          <Button variant="soft" onClick={() => setNoteId(null)}>Close</Button>
          <Button icon={<Pencil />} onClick={() => openNote(noteOpen.id)}>Correct and put up again</Button>
        </> : <Button variant="soft" onClick={() => setNoteId(null)}>Close</Button>}>
        {noteOpen && <ReappDetail s={s} m={noteOpen} />}
      </Modal>

      <HeadEditor key={'head' + headEd.seq}open={headEd.open} headId={headEd.id} nextCode={nextCode} onClose={() => setHeadEd(e => ({ ...e, open: false }))} />
    </div>
  );
}
