import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BadgeCheck, CornerUpLeft, Download, FolderTree, Hourglass, Landmark, Pencil, PieChart, PiggyBank, Plus, Send, Sparkles, TriangleAlert, X } from 'lucide-react';
import { useStore, type BudgetInput } from '../../lib/store';
import { HEAD_SUGGESTIONS, SUGGESTED_SHARE } from '../../lib/seed';
import { approvedBudgetTotal, budgetTotal, fundSummary, headName, headRows, sanctionTotal, type HeadRow } from '../../lib/selectors';
import { downloadCsv, fmtDate, inr, inrShort, quarterOf } from '../../lib/format';
import type { Budget } from '../../lib/types';
import {
  Button, Card, CardTitle, DataTable, Empty, Field, HEX, Input, KeyValue, Modal, MoneyInput, Pill, Progress, Select, Stat, StatusPill,
  Tabs, Textarea, Timeline, cx, report, toast, type Column,
} from '../../ui';
import { PageHeader } from '../../layout/PageHeader';

type TabId = 'budgets' | 'position' | 'heads';
type Quarter = 1 | 2 | 3 | 4;
interface Form { title: string; quarter: Quarter; kind: 'Original' | 'Revised'; sanctionRef: string; amounts: Record<string, number>; remarks: string }

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const editable = (b: Budget) => b.status === 'Draft' || b.status === 'Returned';
/** The Principal's latest note on a budget that came back. */
const principalNote = (b: Budget) => [...b.history].reverse().find(h => h.by === 'PRINCIPAL' && /Returned|Rejected/.test(h.action));
const toneOf = (p: number) => (p >= 90 ? 'rose' : p >= 70 ? 'amber' : 'brand') as 'rose' | 'amber' | 'brand';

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

/** The form a budget dialog opens with: the budget being corrected, or a blank one tied to the latest posted sanction. */
function startForm(budgetId?: string): Form {
  const st = useStore.getState();
  const b = st.budgets.find(x => x.id === budgetId);
  if (b) return { title: b.title, quarter: b.quarter, kind: b.kind, sanctionRef: b.sanctionRef, amounts: Object.fromEntries(b.lines.map(l => [l.headId, l.amount])), remarks: b.remarks };
  const last = st.sanctions.filter(x => x.status === 'Posted').sort((x, y) => x.date.localeCompare(y.date)).pop();
  return {
    title: '', quarter: last?.quarter ?? quarterOf(st.today), sanctionRef: last?.refNo ?? '', amounts: {}, remarks: '',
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
  const fundsFree = fundSummary(s, 'COLLEGE').opening + sanctionTotal(s) - approvedBudgetTotal(s);
  const total = sum(s.heads.map(h => f.amounts[h.id] ?? 0));
  const remaining = fundsFree - total;
  const note = editing ? principalNote(editing) : undefined;
  const refs = posted.some(x => x.refNo === f.sanctionRef) || !f.sanctionRef ? posted.map(x => x.refNo) : [f.sanctionRef, ...posted.map(x => x.refNo)];

  const [newHead, setNewHead] = useState('');
  const addHeadHere = () => { if (report(s.addHead(newHead), 'Financial head added. Give it an amount below.')) setNewHead(''); };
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
    <Modal open={open} onClose={onClose} wide title={editing ? `Edit ${editing.refNo}` : 'New budget'}
      note={editing ? 'Correct the allocations, then send the budget to the Principal again.' : 'Allocate the funds received to financial heads. A budget counts only after the Principal approves it.'}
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
            <Input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder={f.kind === 'Original' ? `Annual budget FY ${s.fy}` : `Q${f.quarter} revised budget`} />
          </Field>
          <Field label="Government sanction reference" hint={posted.length ? 'Posted sanctions only. Choosing one sets the quarter.' : 'No sanction is posted yet. You can prepare a draft and link the sanction later.'}>
            <Select value={f.sanctionRef} onChange={e => { const sn = posted.find(x => x.refNo === e.target.value); setF({ ...f, sanctionRef: e.target.value, quarter: sn?.quarter ?? f.quarter }); }}>
              {!posted.length && <option value="">No sanction posted yet</option>}
              {posted.length > 0 && !f.sanctionRef && <option value="">Choose a sanction</option>}
              {refs.map(r => { const sn = posted.find(x => x.refNo === r); return <option key={r} value={r}>{r}{sn ? ` · Q${sn.quarter} · ${inr(sn.amount)}` : ''}</option>; })}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Quarter">
              <Select value={f.quarter} onChange={e => setF({ ...f, quarter: Number(e.target.value) as Quarter })}>
                {[1, 2, 3, 4].map(q => <option key={q} value={q}>Q{q}</option>)}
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
            <div className="text-[13px] font-semibold text-body">Funds available to budget</div>
            <div className={cx('num mt-1.5 font-display text-[21px] font-semibold tracking-tight', fundsFree < 0 && 'text-rose-deep')}>{inr(fundsFree)}</div>
            <div className="mt-0.5 text-xs text-body">{fundsFree < 0 ? 'Approved budget is already ahead of funds received' : 'Opening and sanctioned, less approved budget'}</div>
          </div>
          <div className="rounded-tile bg-ground p-4">
            <div className="text-[13px] font-semibold text-body">This budget</div>
            <div className="num mt-1.5 font-display text-[21px] font-semibold tracking-tight">{inr(total)}</div>
            <div className="mt-0.5 text-xs text-body">{s.heads.filter(h => (f.amounts[h.id] ?? 0) > 0).length} of {s.heads.length} heads allocated</div>
          </div>
          <div className={cx('rounded-tile p-4', remaining < 0 ? 'bg-rose-tint' : 'bg-leaf-tint')}>
            <div className="text-[13px] font-semibold text-body">Remaining after this budget</div>
            <div className={cx('num mt-1.5 font-display text-[21px] font-semibold tracking-tight', remaining < 0 && 'text-rose-deep')}>{inr(remaining)}</div>
            <div className="mt-0.5 text-xs text-body">{remaining < 0 ? 'More than the funds received so far' : 'Still free to allocate'}</div>
          </div>
        </div>
        {remaining < 0 && total > 0 && (
          <div className="flex items-start gap-3 rounded-2xl bg-rose-tint px-4 py-3 text-[13.5px] text-rose-deep">
            <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />
            <span>With this budget, allocations would be {inr(-remaining)} more than the funds received so far. You can still save and submit it; the Principal will see the same gap.</span>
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
            <table className="w-full min-w-[620px] border-separate border-spacing-0 text-[14px]">
              <thead>
                <tr>
                  {['Financial head', 'Approved so far', 'This budget', 'After approval'].map((h, i) => (
                    <th key={h} className={cx('whitespace-nowrap bg-ground px-3.5 py-2.5 text-[11.5px] font-bold uppercase tracking-wider text-mute first:rounded-l-xl last:rounded-r-xl', i % 2 === 0 ? 'text-left' : 'text-right')}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(r => {
                  const amount = f.amounts[r.headId] ?? 0;
                  return (
                    <tr key={r.headId}>
                      <td className="px-3.5 py-1.5">
                        <span className="num mr-2.5 rounded-lg bg-brand-tint px-2 py-1 text-[11.5px] font-bold text-brand">{r.code}</span>
                        <span className="font-medium">{r.name}</span>
                      </td>
                      <td className="num px-3.5 py-1.5 text-right text-body">{inr(r.allocated)}</td>
                      <td className="w-48 px-3.5 py-1.5"><MoneyInput value={amount} onChange={n => setF(p => ({ ...p, amounts: { ...p.amounts, [r.headId]: n } }))} /></td>
                      <td className={cx('num px-3.5 py-1.5 text-right', amount > 0 ? 'font-semibold text-ink' : 'text-mute')}>{inr(r.allocated + amount)}</td>
                    </tr>
                  );
                })}
                <tr>
                  <td className="rounded-l-xl bg-ground px-3.5 py-3 font-semibold">Total</td>
                  <td className="num bg-ground px-3.5 py-3 text-right font-semibold">{inr(sum(rows.map(r => r.allocated)))}</td>
                  <td className="num bg-ground px-3.5 py-3 pl-8 font-display text-[16px] font-semibold">{inr(total)}</td>
                  <td className="num rounded-r-xl bg-ground px-3.5 py-3 text-right font-semibold">{inr(sum(rows.map(r => r.allocated)) + total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-ground p-2.5">
            <span className="pl-2 text-[13px] font-semibold text-body">Need another head?</span>
            <input className="field !w-72 !bg-white !py-2" placeholder="New financial head, for example Transport" value={newHead} onChange={e => setNewHead(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addHeadHere(); } }} />
            <Button size="sm" variant="soft" className="!bg-white" icon={<Plus />} onClick={addHeadHere}>Add head</Button>
            <span className="text-[12px] text-mute">It is added to the list above straight away.</span>
          </div>
        </div>

        <Field label="Remarks for the Principal">
          <Textarea value={f.remarks} onChange={e => setF({ ...f, remarks: e.target.value })} placeholder="Basis for the allocations, or what changed in this revision" />
        </Field>
      </div>
    </Modal>
  );
}

/** Add a financial head or change an existing one: its name and its subheads. Predefined names are offered but never forced. */
function HeadEditor({ open, headId, nextCode, onClose }: { open: boolean; headId?: string; nextCode: string; onClose: () => void }) {
  const s = useStore();
  const head = s.heads.find(h => h.id === headId);
  const [name, setName] = useState(head?.name ?? '');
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
    const res = head ? s.updateHead(head.id, name, list) : s.addHead(name, list);
    if (report(res, head ? 'Financial head updated' : 'Financial head added')) onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={head ? `Edit head ${head.code}` : 'Add financial head'}
      note={head ? 'The new name and subheads show at once in budgets, payments and reports.' : `It will be given code ${nextCode} and can receive an allocation in your next budget.`}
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
          <Input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="For example, Transport" />
        </Field>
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
          <div className="mt-1.5 text-xs text-mute">Payments are raised under a head and one of its subheads.</div>
        </div>
      </div>
    </Modal>
  );
}

export default function Budgets() {
  const s = useStore();
  const [tab, setTab] = useState<TabId>('budgets');
  const [editor, setEditor] = useState<{ open: boolean; id?: string; seq: number }>({ open: false, seq: 0 });
  const [detailId, setDetailId] = useState<string | null>(null);
  const [headEd, setHeadEd] = useState<{ open: boolean; id?: string; seq: number }>({ open: false, seq: 0 });
  const openHead = (id?: string) => setHeadEd(e => ({ open: true, id, seq: e.seq + 1 }));

  const m = useMemo(() => {
    const rows = headRows(s);
    const opening = fundSummary(s, 'COLLEGE').opening;
    const sanctioned = sanctionTotal(s);
    const approved = approvedBudgetTotal(s);
    const submitted = s.budgets.filter(b => b.status === 'Submitted');
    return {
      rows, opening, sanctioned, approved,
      funds: opening + sanctioned,
      notBudgeted: opening + sanctioned - approved,
      approvedCount: s.budgets.filter(b => b.status === 'Approved').length,
      awaiting: sum(submitted.map(budgetTotal)), awaitingCount: submitted.length,
      returned: s.budgets.filter(b => b.status === 'Returned'),
      drafts: s.budgets.filter(b => b.status === 'Draft').length,
      list: [...s.budgets].reverse(),
      paid: sum(rows.map(r => r.paid)), committed: sum(rows.map(r => r.committed)),
      chart: rows.filter(r => r.allocated > 0 || r.paid + r.committed > 0).map(r => ({ name: r.name, Budget: r.allocated, Paid: r.paid, Committed: r.committed })),
    };
  }, [s]);

  const detail = s.budgets.find(b => b.id === detailId);
  const detailNote = detail && detail.status !== 'Approved' ? principalNote(detail) : undefined;
  const submit = (id: string) => report(s.submitBudget(id), 'Budget sent to the Principal for approval');
  const openEditor = (id?: string) => { setDetailId(null); setEditor(e => ({ open: true, id, seq: e.seq + 1 })); };
  const nextCode = String(Math.max(0, ...s.heads.map(h => +h.code || 0)) + 1).padStart(3, '0');

  const budgetCols: Column<Budget>[] = [
    { key: 'ref', header: 'Ref no', render: b => <span className="num font-semibold">{b.refNo}</span>, sort: b => b.refNo },
    { key: 'title', header: 'Title', render: b => <span className="font-medium">{b.title}</span>, sort: b => b.title },
    { key: 'kind', header: 'Kind', render: b => <Pill tone={b.kind === 'Original' ? 'brand' : 'neutral'}>{b.kind}</Pill>, sort: b => b.kind },
    { key: 'q', header: 'Quarter', render: b => `Q${b.quarter}`, sort: b => b.quarter },
    { key: 'sanction', header: 'Sanction ref', render: b => <span className="text-body">{b.sanctionRef || '—'}</span>, sort: b => b.sanctionRef },
    { key: 'total', header: 'Total', align: 'right', render: b => <span className="font-semibold">{inr(budgetTotal(b))}</span>, sort: b => budgetTotal(b) },
    { key: 'status', header: 'Status', render: b => <StatusPill status={b.status} />, sort: b => b.status },
    { key: 'act', header: '', align: 'right', render: b => editable(b) ? (
      <span className="flex justify-end gap-1.5" onClick={e => e.stopPropagation()}>
        <Button size="sm" variant="soft" className="!px-2.5" aria-label={`Edit ${b.refNo}`} title="Edit" onClick={() => openEditor(b.id)}><Pencil /></Button>
        <Button size="sm" icon={<Send />} onClick={() => submit(b.id)}>Submit to Principal</Button>
      </span>
    ) : null },
  ];

  const utilisation = (r: HeadRow) => (
    <div className="flex items-center gap-2.5">
      <Progress value={r.usedPct} tone={toneOf(r.usedPct)} className="w-28 !h-2.5" />
      <span className="num w-10 text-right text-[13px] font-semibold">{Math.round(r.usedPct)}%</span>
    </div>
  );
  const headCols: Column<HeadRow>[] = [
    { key: 'head', header: 'Financial head', render: r => <span><span className="num mr-2.5 rounded-lg bg-brand-tint px-2 py-1 text-[11.5px] font-bold text-brand">{r.code}</span><span className="font-medium">{r.name}</span></span>, sort: r => r.code },
    { key: 'allocated', header: 'Allocated', align: 'right', render: r => inr(r.allocated), sort: r => r.allocated },
    { key: 'paid', header: 'Paid', align: 'right', render: r => inr(r.paid), sort: r => r.paid },
    { key: 'committed', header: 'Committed', align: 'right', render: r => <span className={r.committed ? 'text-amber-deep' : 'text-mute'}>{inr(r.committed)}</span>, sort: r => r.committed },
    { key: 'available', header: 'Available', align: 'right', render: r => <span className={cx('font-semibold', r.available < 0 && 'text-rose-deep')}>{inr(r.available)}</span>, sort: r => r.available },
    { key: 'used', header: 'Utilisation', render: utilisation, sort: r => r.usedPct, width: '190px' },
  ];
  const exportHeads = () => downloadCsv(`head-wise-position-${s.fy}.csv`, [
    ['Code', 'Financial head', 'Allocated', 'Paid', 'Committed', 'Available', 'Utilisation %'],
    ...m.rows.map(r => [r.code, r.name, r.allocated, r.paid, r.committed, r.available, Math.round(r.usedPct)]),
  ]);

  return (
    <div>
      <PageHeader title="Budget management" subtitle="Prepare budgets against the funds received and send them to the Principal for approval.">
        <Button icon={<Plus />} onClick={() => openEditor()}>New budget</Button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="brand" solid icon={<Landmark />} label="Funds to budget" value={inr(m.funds)} sub="Opening balance and government sanctioned" />
        <Stat tone="sky" icon={<BadgeCheck />} label="Approved budget" value={inr(m.approved)} sub={`${m.approvedCount} ${m.approvedCount === 1 ? 'budget' : 'budgets'} approved`} />
        <Stat tone="amber" icon={<Hourglass />} label="Awaiting Principal approval" value={inr(m.awaiting)} sub={m.awaitingCount ? `${m.awaitingCount} submitted` : 'Nothing with the Principal'} />
        <Stat tone={m.notBudgeted < 0 ? 'rose' : 'leaf'} icon={<PiggyBank />} label="Not yet budgeted" value={inr(m.notBudgeted)} sub={m.notBudgeted < 0 ? 'Budget is ahead of funds received' : `${m.drafts} ${m.drafts === 1 ? 'draft' : 'drafts'} in preparation`} />
      </div>

      <div className="mb-4 mt-5 flex flex-wrap items-center gap-3">
        <Tabs<TabId> value={tab} onChange={setTab} tabs={[
          { id: 'budgets', label: 'Budgets', count: m.returned.length + m.drafts },
          { id: 'position', label: 'Head-wise position' },
          { id: 'heads', label: 'Financial heads' },
        ]} />
        <div className="ml-auto">
          {tab === 'position' && <Button variant="soft" icon={<Download />} onClick={exportHeads}>Export CSV</Button>}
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
            <CardTitle title="Budgets" note="Select a row to see its allocations and history" />
            <DataTable<Budget>
              rows={m.list}
              columns={budgetCols}
              rowKey={b => b.id}
              search={b => `${b.refNo} ${b.title} ${b.kind} ${b.sanctionRef} ${b.status} Q${b.quarter}`}
              placeholder="Search title, reference or status"
              onRowClick={b => setDetailId(b.id)}
              empty={<Empty icon={<PieChart />} title="No budget prepared yet" body="Allocate the funds received to financial heads. Payments can be raised on a head only after the Principal approves its budget."><Button size="sm" icon={<Plus />} onClick={() => openEditor()}>New budget</Button></Empty>}
            />
          </Card>
        </div>
      )}

      {tab === 'position' && (
        <div className="space-y-4">
          <Card>
            <CardTitle title="Budget and expenditure" note="Approved allocation against payments paid and payments still in the pipeline">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><span className="h-2.5 w-2.5 rounded-full bg-brand" />Budget</span>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><span className="h-2.5 w-2.5 rounded-full bg-coral" />Paid</span>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><span className="h-2.5 w-2.5 rounded-full bg-amber" />Committed</span>
            </CardTitle>
            {m.chart.length === 0 ? (
              <Empty icon={<PieChart />} title="No approved budget yet" body="Head-wise figures appear once the Principal approves a budget." />
            ) : (
              <div className="h-[320px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={m.chart} margin={{ top: 8, right: 4, left: 4, bottom: 0 }} barGap={3} barCategoryGap="22%">
                    <CartesianGrid stroke={HEX.grid} vertical={false} />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} interval={0} angle={-24} textAnchor="end" height={74} tick={{ fontSize: 11.5, fill: HEX.body }} />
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
            <CardTitle title="Head-wise position" note={`Paid ${inr(m.paid)} · committed ${inr(m.committed)} · available ${inr(m.approved - m.paid - m.committed)}`} />
            <DataTable<HeadRow>
              rows={m.rows}
              columns={headCols}
              rowKey={r => r.headId}
              pageSize={12}
              search={r => `${r.code} ${r.name}`}
              placeholder="Search financial head"
            />
          </Card>
        </div>
      )}

      {tab === 'heads' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {s.heads.map(h => {
            const r = m.rows.find(x => x.headId === h.id);
            return (
              <div key={h.id} className="flex flex-col rounded-[26px] bg-white p-5">
                <div className="flex items-center gap-3">
                  <span className="num grid h-11 w-11 flex-none place-items-center rounded-2xl bg-brand-tint font-display text-[14px] font-semibold text-brand">{h.code}</span>
                  <div className="min-w-0">
                    <div className="truncate font-display text-[17px] font-semibold">{h.name}</div>
                    <div className="text-[12.5px] text-body">{h.subheads.length} {h.subheads.length === 1 ? 'subhead' : 'subheads'}</div>
                  </div>
                  <Button size="sm" variant="soft" className="ml-auto !px-2.5" aria-label={`Edit ${h.name}`} title="Edit head" onClick={() => openHead(h.id)}><Pencil /></Button>
                </div>
                <div className="mt-3.5 flex flex-wrap gap-1.5">
                  {h.subheads.map(x => <Pill key={x}>{x}</Pill>)}
                </div>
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
          <button type="button" onClick={() => openHead()} className="flex min-h-[170px] flex-col items-center justify-center gap-2 rounded-[26px] bg-brand-tint p-5 text-brand transition hover:bg-[#DDD9F9]">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-brand text-white"><Plus className="h-5 w-5" /></span>
            <span className="font-display text-[16px] font-semibold">Add financial head</span>
            <span className="text-[12.5px] text-body">Next code {nextCode}</span>
          </button>
        </div>
      )}

      <BudgetEditor key={'budget' + editor.seq} open={editor.open} budgetId={editor.id} onClose={() => setEditor(e => ({ ...e, open: false }))} />

      <Modal open={!!detail} onClose={() => setDetailId(null)} wide title={detail?.title ?? ''} note={detail ? `${detail.refNo} · FY ${detail.fy}` : undefined}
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
                    <div className="num font-display text-[26px] font-semibold leading-tight tracking-tight">{inr(budgetTotal(detail))}</div>
                  </div>
                  <div className="ml-auto"><StatusPill status={detail.status} /></div>
                </div>
                <KeyValue items={[
                  ['Kind', detail.kind],
                  ['Quarter', `Q${detail.quarter}`],
                  ['Government sanction', detail.sanctionRef || '—'],
                  ['Heads allocated', `${detail.lines.length}`],
                ]} />
                {detail.remarks && <div className="mt-4 rounded-2xl bg-ground px-4 py-3 text-[14px] text-body">{detail.remarks}</div>}
                <div className="mb-2 mt-5 font-display text-[16px] font-semibold">Allocations</div>
                <table className="w-full border-separate border-spacing-0 text-[14px]">
                  <thead>
                    <tr>
                      <th className="rounded-l-xl bg-ground px-3.5 py-2.5 text-left text-[11.5px] font-bold uppercase tracking-wider text-mute">Financial head</th>
                      <th className="bg-ground px-3.5 py-2.5 text-right text-[11.5px] font-bold uppercase tracking-wider text-mute">Amount</th>
                      <th className="rounded-r-xl bg-ground px-3.5 py-2.5 text-right text-[11.5px] font-bold uppercase tracking-wider text-mute">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.lines.map(l => (
                      <tr key={l.headId}>
                        <td className="px-3.5 py-2.5 font-medium">{headName(s, l.headId)}</td>
                        <td className="num px-3.5 py-2.5 text-right">{inr(l.amount)}</td>
                        <td className="num px-3.5 py-2.5 text-right text-body">{budgetTotal(detail) > 0 ? Math.round((l.amount / budgetTotal(detail)) * 100) : 0}%</td>
                      </tr>
                    ))}
                    <tr>
                      <td className="rounded-l-xl bg-ground px-3.5 py-3 font-semibold">Total</td>
                      <td className="num bg-ground px-3.5 py-3 text-right font-display text-[16px] font-semibold">{inr(budgetTotal(detail))}</td>
                      <td className="num rounded-r-xl bg-ground px-3.5 py-3 text-right text-body">100%</td>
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

      <HeadEditor key={'head' + headEd.seq} open={headEd.open} headId={headEd.id} nextCode={nextCode} onClose={() => setHeadEd(e => ({ ...e, open: false }))} />
    </div>
  );
}
