// Bill management. The Accountant raises a bill against an approved budget head, submits it for
// verification, corrects it when it comes back, and follows it until it is approved for payment.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BadgeIndianRupee, CornerUpLeft, Download, FilePen, FilePlus2, FileText, Hourglass, Info, Pencil, Send, TriangleAlert } from 'lucide-react';
import { useStore, type BillInput } from '../../lib/store';
import { ROLE_LABEL, type Bill, type BillStatus, type HistoryEvent } from '../../lib/types';
import { BANK_LABEL, FUND_LABEL } from '../../lib/seed';
import { headName, headRow, type HeadRow } from '../../lib/selectors';
import { downloadCsv, fmtDate, inr, inrShort } from '../../lib/format';
import { PageHeader } from '../../layout/PageHeader';
import { Button, Card, Combo, DataTable, Empty, Field, FilePick, Input, KeyValue, Modal, MoneyInput, Select, Stat, StatusPill, Tabs, Textarea, Timeline, cx, report, toast, type Column } from '../../ui';

type TabId = 'all' | 'draft' | 'verification' | 'principal' | 'approved' | 'paid' | 'returned' | 'rejected';
const TABS: { id: TabId; label: string; status?: BillStatus }[] = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft', status: 'Draft' },
  { id: 'verification', label: 'Pending verification', status: 'Pending Verification' },
  { id: 'principal', label: 'With Principal', status: 'Pending Principal Approval' },
  { id: 'approved', label: 'Approved', status: 'Approved' },
  { id: 'paid', label: 'Paid', status: 'Paid' },
  { id: 'returned', label: 'Returned', status: 'Returned' },
  { id: 'rejected', label: 'Rejected', status: 'Rejected' },
];
const isTab = (v: string | null): v is TabId => TABS.some(t => t.id === v);
const PAYMENT_ACCOUNT = `${FUND_LABEL.COLLEGE} · ${BANK_LABEL.COLLEGE}`;

const blank = (today: string): BillInput => ({ date: today, headId: '', subhead: '', vendor: '', invoiceNo: '', description: '', amount: 0, tax: 0, document: undefined, remarks: '' });
const editable = (b: Bill) => b.status === 'Draft' || b.status === 'Returned';
/** GST slabs a bill can carry. The requested amount includes the tax, so tax = amount × rate ÷ (100 + rate). */
const GST_RATES = [0, 5, 12, 18, 28];
const taxOf = (amount: number, rate: number) => Math.round((amount * rate) / (100 + rate));
/** The slab a saved bill was most likely raised at, so reopening it does not change its tax. */
const rateOf = (amount: number, tax: number) => (amount > 0 ? GST_RATES.reduce((best, r) => (Math.abs(taxOf(amount, r) - tax) < Math.abs(taxOf(amount, best) - tax) ? r : best), 18) : 18);
/** The remarks of the desk that last sent the bill back or turned it down. */
const lastSetback = (b: Bill): HistoryEvent | undefined => [...b.history].reverse().find(h => /Returned|Rejected/.test(h.action));
const sumOf = (list: Bill[]) => list.reduce((a, b) => a + b.amount, 0);

const ReadOnly = ({ children }: { children: ReactNode }) => <div className="rounded-2xl bg-ground px-4 py-3 text-[14.5px] text-body">{children}</div>;
function Labelled({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <div className={className}><div className="mb-1.5 text-[13px] font-semibold text-body">{label}</div>{children}</div>;
}

/** Remarks from the desk that returned or rejected the bill, shown where they cannot be missed. */
function SetbackNote({ bill }: { bill: Bill }) {
  const e = lastSetback(bill);
  if (!e || (bill.status !== 'Returned' && bill.status !== 'Rejected')) return null;
  return (
    <div className="flex items-start gap-3 rounded-tile bg-rose-tint p-4">
      <span className="grid h-10 w-10 flex-none place-items-center rounded-[14px] bg-rose text-white"><CornerUpLeft className="h-[17px] w-[17px]" /></span>
      <div className="min-w-0">
        <div className="text-[12.5px] font-bold uppercase tracking-wider text-rose-deep">{bill.status === 'Returned' ? 'Returned for correction' : 'Rejected'} by the {ROLE_LABEL[e.by]} · {fmtDate(e.at)}</div>
        <div className="mt-1 text-[15px] font-medium leading-snug text-ink">{e.remarks ?? 'No remarks were given.'}</div>
      </div>
    </div>
  );
}

/** Live budget position of the chosen head, and what this bill would leave. */
function BudgetPanel({ row, amount }: { row: HeadRow | null; amount: number }) {
  if (!row) {
    return (
      <div className="rounded-tile bg-brand-tint p-5">
        <div className="font-display text-[17px] font-semibold">Budget position</div>
        <p className="mt-2 text-[13.5px] leading-relaxed text-body">Choose a budget head to see what has been allocated, what is already paid or committed, and what this payment will leave.</p>
      </div>
    );
  }
  const over = amount > row.available;
  const after = row.available - amount;
  const w = (n: number) => `${row.allocated > 0 ? Math.max(0, (n / row.allocated) * 100) : 0}%`;
  const lines: [string, number, string][] = [
    ['Total allocated', row.allocated, 'bg-white'],
    ['Total paid', row.paid, 'bg-leaf'],
    ['Pending commitments', row.committed, 'bg-amber'],
  ];
  return (
    <div className={cx('rounded-tile p-5 transition-colors', over ? 'bg-rose-tint' : 'bg-brand-tint')}>
      <div className="text-[12px] font-bold uppercase tracking-wider text-body">Budget position</div>
      <div className="mt-0.5 font-display text-[18px] font-semibold leading-tight">{row.name}</div>

      <div className="mt-4 flex h-3.5 overflow-hidden rounded-full bg-white">
        <div className="h-full bg-leaf" style={{ width: w(row.paid) }} />
        <div className="h-full bg-amber" style={{ width: w(row.committed) }} />
        <div className={cx('h-full transition-all', over ? 'bg-rose' : 'bg-brand')} style={{ width: w(amount) }} />
      </div>

      <dl className="mt-4 grid gap-2.5 text-[13.5px]">
        {lines.map(([k, v, dot]) => (
          <div key={k} className="flex items-center gap-2">
            <i className={cx('h-2.5 w-2.5 flex-none rounded-full', dot)} />
            <dt className="text-body">{k}</dt>
            <dd className="num ml-auto font-semibold">{inr(v)}</dd>
          </div>
        ))}
        <div className="flex items-center gap-2 pt-1">
          <i className="h-2.5 w-2.5 flex-none rounded-full bg-transparent" />
          <dt className="font-semibold text-ink">Available now</dt>
          <dd className="num ml-auto font-display text-[16px] font-semibold">{inr(row.available)}</dd>
        </div>
        <div className="flex items-center gap-2">
          <i className={cx('h-2.5 w-2.5 flex-none rounded-full', over ? 'bg-rose' : 'bg-brand')} />
          <dt className="text-body">This payment</dt>
          <dd className="num ml-auto font-semibold">{amount > 0 ? `− ${inr(amount)}` : inr(0)}</dd>
        </div>
      </dl>

      <div className={cx('mt-4 rounded-[20px] p-4 text-white transition-colors', over ? 'bg-rose' : 'bg-brand')}>
        <div className="text-[12.5px] font-semibold opacity-90">Will remain after this payment</div>
        <div className="num mt-1 font-display text-[24px] font-semibold leading-tight tracking-tight">{inr(after)}</div>
      </div>
      {over && (
        <div className="mt-3 flex items-start gap-2 text-[13px] font-medium leading-snug text-rose-deep">
          <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />
          <span>This bill is {inr(amount - row.available)} more than what is available under {row.name}. It will not be accepted until the amount is reduced or a revised budget is approved.</span>
        </div>
      )}
    </div>
  );
}

export default function Bills() {
  const s = useStore();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const tab: TabId = isTab(tabParam) ? tabParam : 'all';
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<BillInput>(() => blank(s.today));
  const [detailId, setDetailId] = useState<string | null>(null);

  const sorted = useMemo(() => [...s.bills].sort((a, b) => b.date.localeCompare(a.date) || b.billNo.localeCompare(a.billNo)), [s.bills]);
  const by = useMemo(() => {
    const m = {} as Record<BillStatus, Bill[]>;
    (['Draft', 'Pending Verification', 'Pending Principal Approval', 'Approved', 'Returned', 'Rejected', 'Paid'] as BillStatus[]).forEach(k => { m[k] = []; });
    sorted.forEach(b => m[b.status].push(b));
    return m;
  }, [sorted]);
  const status = TABS.find(t => t.id === tab)?.status;
  const rows = status ? by[status] : sorted;
  const inApproval = [...by['Pending Verification'], ...by['Pending Principal Approval']];

  const editing = s.bills.find(b => b.id === editId) ?? null;
  const detail = s.bills.find(b => b.id === detailId) ?? null;
  const heads = useMemo(() => s.heads.map(h => ({ head: h, row: headRow(s, h.id, editId ?? undefined) })), [s, editId]);
  const chosen = heads.find(x => x.head.id === form.headId) ?? null;

  const set = <K extends keyof BillInput>(k: K, v: BillInput[K]) => setForm(f => ({ ...f, [k]: v }));
  const [gst, setGst] = useState(18);
  // Tax is never typed: it follows the amount and the GST rate.
  const setAmount = (n: number) => setForm(f => ({ ...f, amount: n, tax: taxOf(n, gst) }));
  const changeGst = (r: number) => { setGst(r); setForm(f => ({ ...f, tax: taxOf(f.amount, r) })); };
  const setTab = (id: TabId) => setParams(id === 'all' ? {} : { tab: id }, { replace: true });
  const openNew = () => { setEditId(null); setGst(18); setForm(blank(s.today)); setFormOpen(true); };
  const openEdit = (b: Bill) => {
    setDetailId(null);
    setEditId(b.id);
    setGst(rateOf(b.amount, b.tax));
    setForm({ date: b.date, headId: b.headId, subhead: b.subhead, vendor: b.vendor, invoiceNo: b.invoiceNo, description: b.description, amount: b.amount, tax: b.tax, document: b.document, remarks: b.remarks });
    setFormOpen(true);
  };

  // The dashboard's "New payment" button lands here with ?new=1.
  useEffect(() => {
    if (params.get('new') !== '1') return;
    openNew();
    const next = new URLSearchParams(params);
    next.delete('new');
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const persist = (submit: boolean) => {
    if (!form.date) { toast('Enter the payment date.', 'error'); return; }
    if (form.date > s.today) { toast('The payment date cannot be after today.', 'error'); return; }
    if (form.tax > form.amount) { toast('The tax amount cannot be more than the requested amount.', 'error'); return; }
    const input: BillInput = { ...form, subhead: form.subhead, vendor: form.vendor.trim(), invoiceNo: form.invoiceNo.trim(), description: form.description.trim(), remarks: form.remarks.trim() };
    const before = editing?.document;
    const wasReturned = editing?.status === 'Returned';
    const saved = s.saveBill(input, editId ?? undefined);
    if (!saved.ok) { report(saved, ''); return; }
    const id = saved.id ?? editId;
    if (!id) return;
    const billNo = useStore.getState().bills.find(b => b.id === id)?.billNo ?? 'Payment';
    if (input.document && input.document !== before) {
      const up = s.uploadDocument(input.document, 'Payments and Invoices', billNo);
      if (!up.ok) toast(up.error, 'error');
    }
    if (!submit) {
      report(saved, editId ? `${billNo} updated` : `${billNo} saved as a draft`);
      setFormOpen(false);
      return;
    }
    // The bill now exists, so if submitting fails the form keeps editing it instead of creating a second one.
    setEditId(id);
    if (report(s.submitBill(id), wasReturned ? `${billNo} corrected and sent for verification` : `${billNo} submitted for verification`)) setFormOpen(false);
    else toast(`Your changes to ${billNo} are saved. It has not been submitted.`);
  };
  const submitFromDetail = (b: Bill) => {
    if (report(s.submitBill(b.id), b.status === 'Returned' ? `${b.billNo} sent again for verification` : `${b.billNo} submitted for verification`)) setDetailId(null);
  };
  const exportCsv = () => downloadCsv(`bills-${tab}-${s.fy}.csv`, [
    ['Payment number', 'Payment date', 'Budget head', 'Subhead', 'Vendor', 'Invoice number', 'Description', 'Amount', 'Tax', 'Status'],
    ...rows.map(b => [b.billNo, b.date, headName(s, b.headId), b.subhead, b.vendor, b.invoiceNo, b.description, b.amount, b.tax, b.status]),
  ]);

  const columns: Column<Bill>[] = [
    { key: 'no', header: 'Payment no.', sort: b => b.billNo, render: b => <span className="whitespace-nowrap font-semibold">{b.billNo}</span> },
    { key: 'date', header: 'Date', sort: b => b.date, render: b => <span className="whitespace-nowrap text-body">{fmtDate(b.date)}</span> },
    { key: 'head', header: 'Head', sort: b => headName(s, b.headId), render: b => <span className="whitespace-nowrap">{headName(s, b.headId)}</span> },
    { key: 'vendor', header: 'Vendor', sort: b => b.vendor, render: b => <span className="block max-w-[190px] truncate">{b.vendor}</span> },
    {
      key: 'desc', header: 'Description', render: b => {
        const back = b.status === 'Returned' ? lastSetback(b) : undefined;
        return (
          <span className="block max-w-[260px]">
            <span className="block truncate text-body">{b.description}</span>
            {back?.remarks && <span className="mt-0.5 block truncate text-[12.5px] font-medium text-rose-deep">{ROLE_LABEL[back.by]}: {back.remarks}</span>}
          </span>
        );
      },
    },
    { key: 'amount', header: 'Amount', align: 'right', sort: b => b.amount, render: b => <span className="font-semibold">{inr(b.amount)}</span> },
    { key: 'status', header: 'Status', sort: b => b.status, render: b => <StatusPill status={b.status} /> },
  ];

  const returned = by.Returned;
  const emptyFor: Record<TabId, { title: string; body: string }> = {
    all: { title: 'No payments yet', body: 'Raise the first payment against an approved budget head. It goes to the Superintendent for verification and then to the Principal.' },
    draft: { title: 'No drafts', body: 'Payments you save without submitting wait here until you send them for verification.' },
    verification: { title: 'Nothing is with the Superintendent', body: 'Submitted payments wait here until they are verified.' },
    principal: { title: 'Nothing is with the Principal', body: 'Verified payments wait here for the final approval.' },
    approved: { title: 'No approved payments are waiting', body: 'Approved payments move to the payments page, where you pay them.' },
    paid: { title: 'No payments have been paid yet', body: 'A payment appears here once you process its payment.' },
    returned: { title: 'Nothing has been returned', body: 'Payments sent back for correction appear here with the remarks of the desk that returned them.' },
    rejected: { title: 'No rejected payments', body: 'Payments turned down by the Superintendent or the Principal are kept here for the record.' },
  };

  return (
    <>
      <PageHeader title="Payment management" subtitle="Raise payments against approved budget heads and follow each one from draft to payment.">
        <Button icon={<FilePlus2 />} onClick={openNew}>New payment</Button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="brand" label="Drafts with you" value={by.Draft.length} sub={by.Draft.length ? `${inr(sumOf(by.Draft))} not yet submitted` : 'Nothing waiting to be submitted'} icon={<FilePen />} />
        <Stat tone="amber" label="In verification and approval" value={inApproval.length} sub={inApproval.length ? `${inr(sumOf(inApproval))} reserved against budget` : 'No payment is in the workflow'} icon={<Hourglass />} />
        <Stat tone="sky" label="Approved, waiting for payment" value={by.Approved.length} sub={by.Approved.length ? `${inr(sumOf(by.Approved))} ready to pay` : 'No payment is due'} icon={<BadgeIndianRupee />} />
        <Stat tone="rose" label="Returned to you" value={returned.length} sub={returned.length ? `${inr(sumOf(returned))} to correct and resubmit` : 'Nothing to correct'} icon={<CornerUpLeft />} />
      </div>

      {returned.length > 0 && tab !== 'returned' && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-tile bg-rose-tint px-5 py-3.5">
          <CornerUpLeft className="h-4 w-4 flex-none text-rose-deep" />
          <div className="min-w-0 flex-1 text-[14px]">
            <b className="font-semibold">{returned.length === 1 ? `${returned[0].billNo} was returned for correction.` : `${returned.length} payments were returned for correction.`}</b>
            <span className="ml-1.5 text-body">{returned.length === 1 ? lastSetback(returned[0])?.remarks : 'Read the remarks, correct them and send them again.'}</span>
          </div>
          <Button size="sm" variant="danger" className="!bg-white" onClick={() => (returned.length === 1 ? openEdit(returned[0]) : setTab('returned'))}>{returned.length === 1 ? 'Correct it now' : 'Show returned payments'}</Button>
        </div>
      )}

      <div className="mt-4">
        <Tabs tabs={TABS.map(t => ({ id: t.id, label: t.label, count: t.status ? by[t.status].length : sorted.length }))} value={tab} onChange={setTab} />
      </div>

      <Card className="mt-3">
        <DataTable
          key={tab}
          rows={rows}
          columns={columns}
          rowKey={b => b.id}
          pageSize={10}
          search={b => `${b.billNo} ${b.vendor} ${b.description} ${headName(s, b.headId)} ${b.invoiceNo} ${b.status}`}
          placeholder="Search payment, vendor or head"
          onRowClick={b => setDetailId(b.id)}
          toolbar={rows.length > 0 ? <Button size="sm" variant="soft" icon={<Download />} onClick={exportCsv}>Export</Button> : undefined}
          empty={(
            <Empty icon={<FileText />} title={emptyFor[tab].title} body={emptyFor[tab].body}>
              {(tab === 'all' || tab === 'draft') && <Button icon={<FilePlus2 />} onClick={openNew}>New payment</Button>}
            </Empty>
          )}
        />
      </Card>

      {/* create or edit */}
      <Modal
        wide
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? (editing.status === 'Returned' ? `Correct ${editing.billNo}` : `Edit ${editing.billNo}`) : 'New payment'}
        note={editing ? 'Change what is needed, then save or send it for verification.' : 'A payment reserves budget as soon as it is submitted, and reaches the ledger only when it is paid.'}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="soft" onClick={() => persist(false)}>{editing ? 'Save changes' : 'Save draft'}</Button>
            <Button icon={<Send />} onClick={() => persist(true)}>{editing?.status === 'Returned' ? 'Save and resubmit' : 'Save and submit'}</Button>
          </>
        )}
      >
        <div className="grid gap-4">
          {editing && <SetbackNote bill={editing} />}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_292px]">
            <div className="grid grid-cols-1 content-start gap-4 sm:grid-cols-2">
              <Field label="Payment number">
                <ReadOnly>{editing ? editing.billNo : 'Assigned on save'}</ReadOnly>
              </Field>
              <Field label="Payment date">
                <Input type="date" max={s.today} value={form.date} onChange={e => set('date', e.target.value)} />
              </Field>
              <Field label="Financial year">
                <ReadOnly>FY {s.fy}</ReadOnly>
              </Field>
              <Field label="Payment account">
                <ReadOnly>{PAYMENT_ACCOUNT}</ReadOnly>
              </Field>
              <Field label="Budget head" hint="Only heads with an approved budget can be chosen.">
                <Select value={form.headId} onChange={e => { const h = s.heads.find(x => x.id === e.target.value); setForm(f => ({ ...f, headId: e.target.value, subhead: h?.subheads[0] ?? '' })); }}>
                  <option value="">Choose a head</option>
                  {heads.map(({ head, row }) => (
                    <option key={head.id} value={head.id} disabled={row.allocated <= 0}>
                      {head.code} · {head.name} · {row.allocated > 0 ? `${inrShort(row.available)} available` : 'no approved budget'}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Subhead">
                <Select value={form.subhead} disabled={!chosen} onChange={e => set('subhead', e.target.value)}>
                  {!chosen && <option value="">Choose a head first</option>}
                  {chosen?.head.subheads.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                </Select>
              </Field>
              <Field label="Vendor name">
                <Combo value={form.vendor} onChange={v => set('vendor', v)} placeholder="Type a name or pick one" newLabel="New vendor, used as typed" options={s.vendors.map(v => ({ value: v.name, hint: v.category }))} />
              </Field>
              <Field label="Invoice number">
                <Input value={form.invoiceNo} onChange={e => set('invoiceNo', e.target.value)} placeholder="As printed on the vendor invoice" />
              </Field>
              <Field label="Description" className="sm:col-span-2">
                <Textarea rows={2} value={form.description} onChange={e => set('description', e.target.value)} placeholder="What the payment is for" />
              </Field>
              <Field label="Requested amount" hint="Total payable to the vendor, tax included.">
                <MoneyInput value={form.amount} onChange={setAmount} />
              </Field>
              <Labelled label="Tax amount">
                <div className="flex gap-2">
                  <Select aria-label="GST rate" className="!w-[112px] flex-none" value={gst} onChange={e => changeGst(Number(e.target.value))}>
                    {GST_RATES.map(r => <option key={r} value={r}>{r === 0 ? 'No GST' : `GST ${r}%`}</option>)}
                  </Select>
                  <div aria-live="polite" className="num flex min-w-0 flex-1 items-center rounded-2xl bg-brand-tint px-4 text-[14.5px] font-semibold text-ink">{inr(form.tax)}</div>
                </div>
                <span className="mt-1 block text-xs text-mute">{gst === 0 ? 'No tax on this payment.' : `Worked out for you: GST at ${gst}% inside the requested amount.`}</span>
              </Labelled>
              <Labelled label="Supporting document" className="sm:col-span-2">
                <FilePick value={form.document} onChange={name => set('document', name)} label="Attach the invoice or payment copy" />
              </Labelled>
              <Field label="Remarks" className="sm:col-span-2">
                <Textarea rows={2} value={form.remarks} onChange={e => set('remarks', e.target.value)} placeholder="Notes for the Superintendent" />
              </Field>
            </div>
            <div className="md:sticky md:top-0 md:self-start">
              <BudgetPanel row={chosen?.row ?? null} amount={form.amount} />
              <div className="mt-3 flex items-start gap-2 px-1 text-[12.5px] leading-relaxed text-body">
                <Info className="mt-0.5 h-3.5 w-3.5 flex-none text-brand" />
                <span>Pending commitments are payments already submitted or approved under this head but not yet paid.</span>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      {/* detail */}
      <Modal
        wide
        open={!!detail}
        onClose={() => setDetailId(null)}
        title={detail?.billNo ?? ''}
        note={detail ? `${detail.vendor} · ${headName(s, detail.headId)}` : undefined}
        footer={detail && editable(detail) ? (
          <>
            <Button variant="soft" icon={<Pencil />} onClick={() => openEdit(detail)}>{detail.status === 'Returned' ? 'Correct this payment' : 'Edit'}</Button>
            <Button icon={<Send />} onClick={() => submitFromDetail(detail)}>{detail.status === 'Returned' ? 'Resubmit for verification' : 'Submit for verification'}</Button>
          </>
        ) : detail?.status === 'Approved' ? (
          <Button icon={<BadgeIndianRupee />} onClick={() => nav(`/accountant/payments?pay=${detail.id}`)}>Process payment</Button>
        ) : undefined}
      >
        {detail && (
          <div className="grid gap-5">
            <SetbackNote bill={detail} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <div className={cx('rounded-tile p-5', detail.status === 'Paid' ? 'bg-leaf-tint' : detail.status === 'Approved' ? 'bg-sky-tint' : detail.status === 'Returned' || detail.status === 'Rejected' ? 'bg-ground' : detail.status === 'Draft' ? 'bg-brand-tint' : 'bg-amber-tint')}>
                <div className="flex items-center gap-2 text-[13px] font-semibold text-body">Requested amount<StatusPill status={detail.status} /></div>
                <div className="num mt-1 font-display text-[30px] font-semibold leading-tight tracking-tight">{inr(detail.amount)}</div>
                <div className="mt-0.5 text-[13px] text-body">{detail.tax > 0 ? `Includes tax of ${inr(detail.tax)}` : 'No tax recorded'}</div>
              </div>
              <div className="rounded-tile bg-ground p-5 sm:min-w-[250px]">
                <div className="text-[13px] font-semibold text-body">{headName(s, detail.headId)} · available now</div>
                <div className="num mt-1 font-display text-[22px] font-semibold tracking-tight">{inr(headRow(s, detail.headId).available)}</div>
                <div className="mt-0.5 text-[12.5px] text-body">{detail.status === 'Paid' ? 'This payment is already counted as paid' : detail.status === 'Draft' || detail.status === 'Returned' || detail.status === 'Rejected' ? 'This payment is not reserving budget' : 'After reserving this payment'}</div>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-mute">Description</div>
              <div className="mt-1 text-[15px]">{detail.description}</div>
            </div>
            <KeyValue cols={3} items={[
              ['Payment number', detail.billNo],
              ['Payment date', fmtDate(detail.date)],
              ['Financial year', `FY ${detail.fy}`],
              ['Budget head', headName(s, detail.headId)],
              ['Subhead', detail.subhead || '—'],
              ['Vendor', detail.vendor],
              ['Invoice number', detail.invoiceNo || '—'],
              ['Payment account', PAYMENT_ACCOUNT],
              ['Supporting document', detail.document ?? 'Not attached'],
            ]} />
            {detail.remarks && (
              <div>
                <div className="text-xs font-semibold text-mute">Remarks</div>
                <div className="mt-1 text-[14.5px]">{detail.remarks}</div>
              </div>
            )}

            {detail.payment && (
              <div className="rounded-tile bg-leaf-tint p-5">
                <div className="mb-3 flex items-center gap-2 font-display text-[16px] font-semibold"><BadgeIndianRupee className="h-4 w-4 text-leaf" />Payment details</div>
                <KeyValue cols={3} items={[
                  ['Voucher number', detail.payment.voucherNo],
                  ['Payment date', fmtDate(detail.payment.date)],
                  ['Payment mode', detail.payment.mode],
                  ['Transaction reference', detail.payment.ref],
                  ['Paid from', PAYMENT_ACCOUNT],
                  ['Amount paid', inr(detail.amount)],
                ]} />
              </div>
            )}

            <div>
              <div className="mb-3 font-display text-[16px] font-semibold">History</div>
              <Timeline events={detail.history} />
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
