// Approval history: everything the Superintendent's desk has done, read from the audit trail.
// The audit entity of a college payment is the string 'Payment'.
import { useMemo, useState, type ReactNode } from 'react';
import { BadgeCheck, CornerUpLeft, Download, History, ListChecks, Send } from 'lucide-react';
import { useStore, type State } from '../../lib/store';
import { accountLabel, budgetTotal, headRow, isBudgeted, purchaseQuote, vendorName } from '../../lib/selectors';
import { INSTALMENT } from '../../lib/seed';
import { downloadCsv, fmtDate, inr } from '../../lib/format';
import type { AuditEvent, Bill, HistoryEvent } from '../../lib/types';
import { Button, Card, CardTitle, DataTable, Empty, KeyValue, Modal, Pill, Stat, StatusPill, Timeline, cx, type Column, type Tone } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';

const ENTITIES = ['Payment', 'Budget', 'Re-appropriation', 'Purchase', 'Tender', 'Budget head'] as const;
type Filter = 'All' | (typeof ENTITIES)[number];
const ENTITY_TONE: Record<string, Tone> = { Payment: 'brand', Budget: 'sky', 'Re-appropriation': 'sky', Purchase: 'amber', Tender: 'leaf', 'Budget head': 'neutral' };
const NOTE_STATUS_LABEL: Record<string, string> = { Submitted: 'Waiting for the Principal', Approved: 'Ordered', Returned: 'Returned', Rejected: 'Rejected' };
const isVerified = (a: string) => /verified/i.test(a);
const isSentBack = (a: string) => /^(Returned|Rejected)/.test(a);
/** An audit remark as words: a bare amount (as the demo records a note put up) is shown in rupees. */
const remarkOf = (a: AuditEvent) => (/^\d+$/.test(a.detail) ? inr(+a.detail) : a.detail);
const actionDot =(a: string) => (isSentBack(a) ? 'bg-rose' : isVerified(a) ? 'bg-leaf' : /submitted/i.test(a) ? 'bg-sky' : 'bg-brand');

interface Row { audit: AuditEvent; order: number; ref: string; title: string }
interface Detail { title: string; note?: string; status?: string; facts: [string, ReactNode][]; history: HistoryEvent[]; whole: boolean }

/** A budget head as the government prints it: code, then name. */
function budgetHead(s: State, headId: string): string {
  const h = s.heads.find(x => x.id === headId);
  return h ? `${h.code} · ${h.name}` : 'Not set';
}
/**
 * The head a payment sits on: its budget head (Block Grant account) or its payment head (any other account).
 * A subhead is added only when the budget head has more than the one 'General' subhead.
 */
function paymentHead(s: State, b: Bill): string {
  const h = s.heads.find(x => x.id === b.headId);
  if (!h) return b.category || 'Not chosen';
  const sub = b.subhead && !(h.subheads.length === 1 && h.subheads[0] === 'General') ? ` · ${b.subhead}` : '';
  return `${h.code} · ${h.name}${sub}`;
}

/** What an audit entry points at, in words the office uses: its number and its title. */
function describe(s: State, a: AuditEvent): { ref: string; title: string } {
  if (a.entity === 'Payment') { const b = s.bills.find(x => x.id === a.entityId); return b ? { ref: b.billNo, title: `${b.vendor} · ${b.description}` } : { ref: a.entityId, title: '' }; }
  if (a.entity === 'Budget') { const b = s.budgets.find(x => x.id === a.entityId); return b ? { ref: b.refNo, title: b.title } : { ref: a.entityId, title: '' }; }
  if (a.entity === 'Re-appropriation') {
    const m = (s.reappropriations ?? []).find(x => x.id === a.entityId);
    return m ? { ref: m.noteOrderNo ? `No. ${m.noteOrderNo}` : `Note of ${fmtDate(m.date)}`, title: `${budgetHead(s, m.fromHeadId)} to ${budgetHead(s, m.toHeadId)}` } : { ref: a.entityId, title: '' };
  }
  if (a.entity === 'Purchase') { const p = s.purchases.find(x => x.id === a.entityId); return p ? { ref: p.reqNo, title: p.title } : { ref: a.entityId, title: '' }; }
  if (a.entity === 'Tender') { const t = s.tenders.find(x => x.id === a.entityId); return t ? { ref: t.refNo, title: t.title } : { ref: a.entityId, title: '' }; }
  if (a.entity === 'Budget head') { const h = s.heads.find(x => x.id === a.entityId); return { ref: h ? `Head ${h.code}` : a.entityId, title: h?.name ?? a.detail }; }
  return { ref: a.entity, title: a.detail };
}

function detailOf(s: State, a: AuditEvent): Detail {
  const own: HistoryEvent[] = [{ at: a.at, by: a.by, action: a.action, remarks: a.detail || undefined }];
  if (a.entity === 'Payment') {
    const b = s.bills.find(x => x.id === a.entityId);
    if (b) return { title: `Payment ${b.billNo}`, note: b.description, status: b.status, history: b.history, whole: true, facts: [
      [isBudgeted(b.fund) ? 'Vendor' : 'Paid to', b.vendor], ['Paid from', accountLabel(s, b.fund)],
      [isBudgeted(b.fund) ? 'Budget head' : 'Payment head', paymentHead(s, b)], ['Payment date', fmtDate(b.date)],
      ['Invoice number', b.invoiceNo || '—'], ['Amount', <span className="num">{inr(b.amount)}</span>], ['Supporting document', b.document ?? 'Not attached'],
    ] };
  }
  if (a.entity === 'Budget') {
    const b = s.budgets.find(x => x.id === a.entityId);
    if (b) return { title: b.title, note: `${b.refNo} · FY ${b.fy}`, status: b.status, history: b.history, whole: true, facts: [
      ['Kind', b.kind], ['Instalment', INSTALMENT[b.quarter]], ['Sanction order number', b.sanctionRef || '—'],
      ['Heads allocated', `${b.lines.length}`], ['Total', <span className="num">{inr(budgetTotal(b))}</span>],
    ] };
  }
  if (a.entity === 'Re-appropriation') {
    const m = (s.reappropriations ?? []).find(x => x.id === a.entityId);
    // the full history carries the Principal's decision: ordered with its note order number, returned or rejected
    if (m) return { title: 'Re-appropriation note', note: `${budgetHead(s, m.fromHeadId)} to ${budgetHead(s, m.toHeadId)}`, status: NOTE_STATUS_LABEL[m.status], history: m.history, whole: true, facts: [
      ['From head', budgetHead(s, m.fromHeadId)], ['To head', budgetHead(s, m.toHeadId)], ['Amount', <span className="num">{inr(m.amount)}</span>],
      ['Note put up on', fmtDate(m.date)], ['Note order', m.noteOrderNo ? `No. ${m.noteOrderNo} · ${fmtDate(m.orderDate ?? m.date)}` : 'Not ordered'],
      ['Note file', m.document ?? 'Not attached'], ['Reason', m.reason],
    ] };
  }
  if (a.entity === 'Purchase') {
    const p = s.purchases.find(x => x.id === a.entityId);
    if (p) return { title: `Purchase ${p.reqNo}`, note: p.title, status: p.status, history: p.history, whole: true, facts: [
      ['Budget head', budgetHead(s, p.headId)], ['Requisition date', fmtDate(p.date)], ['Recommended vendor', vendorName(s, p.selectedVendorId)],
      ['Quotations', `${p.quotations.length}`], ['Value', <span className="num">{inr(purchaseQuote(p))}</span>], ['Purchase order', p.poNo ?? 'Not issued'],
    ] };
  }
  if (a.entity === 'Tender') {
    const t = s.tenders.find(x => x.id === a.entityId);
    if (t) return { title: `Tender ${t.refNo}`, note: t.title, status: t.status, history: t.history, whole: true, facts: [
      ['Budget head', budgetHead(s, t.headId)], ['Bid deadline', fmtDate(t.deadline)], ['Bids received', `${t.bids.length}`],
      ['Recommended bidder', vendorName(s, t.recommendedVendorId)], ['Estimate', <span className="num">{inr(t.estimate)}</span>], ['Work order', t.poNo ?? 'Not issued'],
    ] };
  }
  if (a.entity === 'Budget head') {
    const h = s.heads.find(x => x.id === a.entityId);
    if (h) {
      const r = headRow(s, h.id);
      const subs: [string, ReactNode][] = h.subheads.length === 1 && h.subheads[0] === 'General' ? [] : [['Subheads', h.subheads.join(', ')]];
      return { title: `${h.code} · ${h.name}`, note: `Budget head · ${h.group}`, history: own, whole: false, facts: [
        ['Code', h.code], ['Group', h.group], ...subs, ['Allocated', <span className="num">{r.allocated > 0 ? inr(r.allocated) : 'No budget yet'}</span>],
        ['Available', <span className="num">{inr(r.available)}</span>],
      ] };
    }
  }
  return { title: a.action, note: a.entity, history: own, whole: false, facts: [['Recorded on', fmtDate(a.at)], ['Detail', a.detail || '—']] };
}

export default function ApprovalHistory() {
  const s = useStore();
  const [filter, setFilter] = useState<Filter>('All');
  const [open, setOpen] = useState<AuditEvent | null>(null);

  const all = useMemo<Row[]>(() => s.audit
    .map((audit, order) => ({ audit, order }))
    .filter(x => x.audit.by === 'SUPERINTENDENT')
    .map(x => ({ ...x, ...describe(s, x.audit) }))
    .sort((a, b) => b.audit.at.localeCompare(a.audit.at) || b.order - a.order), [s]);

  const rows = useMemo(() => (filter === 'All' ? all : all.filter(r => r.audit.entity === filter)), [all, filter]);
  const count = (f: Filter) => (f === 'All' ? all.length : all.filter(r => r.audit.entity === f).length);
  const verified = all.filter(r => isVerified(r.audit.action)).length;
  const sentBack = all.filter(r => isSentBack(r.audit.action)).length;
  const submitted = all.filter(r => r.audit.entity === 'Budget' && /submitted/i.test(r.audit.action)).length;
  const detail = useMemo(() => (open ? detailOf(s, open) : null), [s, open]);

  const columns: Column<Row>[] = [
    { key: 'at', header: 'Date', render: r => <span className="whitespace-nowrap">{fmtDate(r.audit.at)}</span>, sort: r => r.audit.at },
    { key: 'action', header: 'Action', render: r => <span className="flex items-center gap-2.5"><span className={cx('h-2 w-2 flex-none rounded-full', actionDot(r.audit.action))} /><span className="font-medium">{r.audit.action}</span></span>, sort: r => r.audit.action },
    { key: 'entity', header: 'Entity', render: r => <Pill tone={ENTITY_TONE[r.audit.entity] ?? 'neutral'}>{r.audit.entity}</Pill>, sort: r => r.audit.entity },
    { key: 'ref', header: 'Reference', render: r => <div className="max-w-[300px]"><div className="num truncate font-semibold">{r.ref}</div>{r.title && <div className="truncate text-[12.5px] text-body">{r.title}</div>}</div>, sort: r => r.ref },
    { key: 'detail', header: 'Remarks', render: r => <div className="max-w-[280px] truncate text-body">{r.audit.entity === 'Budget head' ? '—' : remarkOf(r.audit) || '—'}</div> },
  ];

  const exportCsv = () => downloadCsv(`superintendent-approval-history-${s.fy}.csv`, [
    ['Date', 'Action', 'Entity', 'Reference', 'Title', 'Remarks'],
    ...rows.map(r => [fmtDate(r.audit.at), r.audit.action, r.audit.entity, r.ref, r.title, r.audit.detail]),
  ]);

  return (
    <div>
      <PageHeader title="Approval history" subtitle="Everything this desk has verified, returned, prepared or submitted, newest first." />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="brand" solid icon={<ListChecks />} label="Actions recorded" value={all.length} sub={all.length ? `Latest on ${fmtDate(all[0].audit.at)}` : 'Nothing recorded yet'} />
        <Stat tone="leaf" icon={<BadgeCheck />} label="Verified and forwarded" value={verified} sub="Payments, purchases and tenders" />
        <Stat tone="rose" icon={<CornerUpLeft />} label="Returned or rejected" value={sentBack} sub="Sent back with remarks" />
        <Stat tone="sky" icon={<Send />} label="Budget submissions" value={submitted} sub="Sent to the Principal" />
      </div>

      <Card className="mt-4">
        <CardTitle title="Desk record" note="Select a row to see the full history of that item">
          <Button variant="soft" size="sm" icon={<Download />} disabled={rows.length === 0} onClick={exportCsv}>Export CSV</Button>
        </CardTitle>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {(['All', ...ENTITIES] as Filter[]).map(f => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
              className={cx('flex items-center gap-2 rounded-full px-3.5 py-2 text-[13px] font-semibold transition', filter === f ? 'bg-brand text-white' : 'bg-ground text-body hover:bg-[#E9E7F2]')}>
              {f === 'All' ? 'All' : f === 'Budget head' ? 'Budget heads' : `${f}s`}
              <span className={cx('num rounded-full px-1.5 text-[11.5px] font-bold', filter === f ? 'bg-white/25' : 'bg-white text-body')}>{count(f)}</span>
            </button>
          ))}
        </div>
        <DataTable<Row>
          rows={rows}
          columns={columns}
          rowKey={r => r.audit.id}
          pageSize={10}
          search={r => `${r.audit.action} ${r.audit.entity} ${r.ref} ${r.title} ${r.audit.detail} ${fmtDate(r.audit.at)}`}
          placeholder="Search action, reference or remarks"
          onRowClick={r => setOpen(r.audit)}
          empty={<Empty icon={<History />} title={all.length ? 'Nothing matches' : 'No actions recorded yet'} body={all.length ? 'Try another filter or search word.' : 'Payments you verify and budgets you submit are recorded here as you work.'} />}
        />
      </Card>

      <Modal open={!!open} onClose={() => setOpen(null)} title={detail?.title ?? ''} note={detail?.note}
        footer={<Button variant="soft" onClick={() => setOpen(null)}>Close</Button>}>
        {detail && open && (
          <div className="space-y-5">
            <div className="flex items-start gap-3 rounded-tile bg-brand-tint p-4">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-body">Your action on {fmtDate(open.at)}</div>
                <div className="mt-0.5 font-display text-[17px] font-semibold leading-tight">{open.action}</div>
                {open.detail && open.entity !== 'Budget head' && <div className="mt-1 text-[13.5px] text-body">{remarkOf(open)}</div>}
              </div>
              {detail.status && <div className="ml-auto flex-none"><StatusPill status={detail.status} /></div>}
            </div>
            <KeyValue items={detail.facts} />
            <div className="rounded-tile bg-ground p-4">
              <div className="mb-3 font-display text-[16px] font-semibold">{detail.whole ? 'Full history' : 'Record'}</div>
              <Timeline events={detail.history} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
