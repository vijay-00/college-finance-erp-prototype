// Purchase management. The Assistant drafts a requisition with items and vendor quotations, recommends
// a vendor, sends it for verification, and after approval issues the purchase order and records the goods.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, ClipboardList, CornerUpLeft, Download, FilePen, Hourglass, Info, PackageCheck, Pencil, Plus, Send, ShoppingCart, Store, Tags, Trash2, Truck } from 'lucide-react';
import { useStore, type PurchaseInput } from '../../lib/store';
import { ROLE_LABEL, type BudgetHead, type Purchase, type PurchaseItem, type Quotation, type Vendor } from '../../lib/types';
import { HEAD_GROUPS } from '../../lib/seed';
import { headRow, purchaseQuote, purchaseTotal, vendorName } from '../../lib/selectors';
import { downloadCsv, fmtDate, inr, inrShort } from '../../lib/format';
import { PageHeader } from '../../layout/PageHeader';
import { Button, Card, Combo, DataTable, Empty, Field, Input, KeyValue, Modal, MoneyInput, Pill, Select, Stat, StatusPill, Tabs, Textarea, Timeline, cx, report, toast, type Column } from '../../ui';

type TabId = 'requisitions' | 'vendors';
const blankItem = (): PurchaseItem => ({ name: '', qty: 1, rate: 0 });
const blankQuote = (): Quotation => ({ vendorId: '', amount: 0, deliveryDays: 7 });
const blank = (): PurchaseInput => ({ headId: '', title: '', justification: '', items: [blankItem()], quotations: [blankQuote(), blankQuote()], selectedVendorId: undefined });
const editable = (p: Purchase) => p.status === 'Draft' || p.status === 'Returned';
const lastSetback = (p: Purchase) => [...p.history].reverse().find(h => /Returned|Rejected/.test(h.action));
const itemsTotal = (items: PurchaseItem[]) => items.reduce((a, i) => a + i.qty * i.rate, 0);
/** A Block Grant budget head as the government prints it: code, then name. */
const headLabel = (d: { heads: BudgetHead[] }, id: string) => { const h = d.heads.find(x => x.id === id); return h ? `${h.code} · ${h.name}` : '—'; };
const lowestOf = (quotes: Quotation[]) => quotes.filter(q => q.amount > 0).reduce<Quotation | null>((best, q) => (!best || q.amount < best.amount ? q : best), null);

/** Whole-number input (quantity, delivery days). */
function Num({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return <input type="number" min={0} aria-label={label} className="field num" value={value || ''} placeholder="0" onChange={e => onChange(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />;
}
const RowHead = ({ children, className }: { children: string; className?: string }) => <span className={cx('text-[11.5px] font-bold uppercase tracking-wider text-mute', className)}>{children}</span>;

function SetbackNote({ purchase }: { purchase: Purchase }) {
  const e = lastSetback(purchase);
  if (!e || (purchase.status !== 'Returned' && purchase.status !== 'Rejected')) return null;
  return (
    <div className="flex items-start gap-3 rounded-tile bg-rose-tint p-4">
      <span className="grid h-10 w-10 flex-none place-items-center rounded-[14px] bg-rose text-white"><CornerUpLeft className="h-[17px] w-[17px]" /></span>
      <div className="min-w-0">
        <div className="text-[12.5px] font-bold uppercase tracking-wider text-rose-deep">{purchase.status === 'Returned' ? 'Returned for correction' : 'Rejected'} by the {ROLE_LABEL[e.by]} · {fmtDate(e.at)}</div>
        <div className="mt-1 text-[15px] font-medium leading-snug text-ink">{e.remarks ?? 'No remarks were given.'}</div>
      </div>
    </div>
  );
}

export default function Purchases() {
  const s = useStore();
  const [params, setParams] = useSearchParams();
  const tab: TabId = params.get('tab') === 'vendors' ? 'vendors' : 'requisitions';
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<PurchaseInput>(blank);
  const [detailId, setDetailId] = useState<string | null>(null);

  const rows = useMemo(() => [...s.purchases].sort((a, b) => b.date.localeCompare(a.date) || b.reqNo.localeCompare(a.reqNo)), [s.purchases]);
  const count = (...st: Purchase['status'][]) => rows.filter(p => st.includes(p.status));
  const withMe = count('Draft', 'Returned');
  const inApproval = count('Pending Verification', 'Pending Principal Approval');
  const toOrder = count('Approved');
  const onOrder = count('Ordered');
  const received = count('Received');
  const editing = s.purchases.find(p => p.id === editId) ?? null;
  const detail = s.purchases.find(p => p.id === detailId) ?? null;

  const setTab = (id: TabId) => setParams(id === 'requisitions' ? {} : { tab: id }, { replace: true });
  const openNew = () => { setEditId(null); setForm(blank()); setFormOpen(true); };
  const openEdit = (p: Purchase) => {
    setDetailId(null);
    setEditId(p.id);
    setForm({ headId: p.headId, title: p.title, justification: p.justification, items: p.items.map(i => ({ ...i })), quotations: p.quotations.map(q => ({ ...q })), selectedVendorId: p.selectedVendorId });
    setFormOpen(true);
  };

  // ── form helpers ──
  const setItem = (i: number, patch: Partial<PurchaseItem>) => setForm(f => ({ ...f, items: f.items.map((x, k) => (k === i ? { ...x, ...patch } : x)) }));
  const removeItem = (i: number) => setForm(f => ({ ...f, items: f.items.filter((_, k) => k !== i) }));
  const setQuote = (i: number, patch: Partial<Quotation>) => setForm(f => {
    const old = f.quotations[i];
    const quotations = f.quotations.map((x, k) => (k === i ? { ...x, ...patch } : x));
    // keep the recommendation attached to the row when its vendor is changed
    const selectedVendorId = patch.vendorId !== undefined && f.selectedVendorId && f.selectedVendorId === old.vendorId ? (patch.vendorId || undefined) : f.selectedVendorId;
    return { ...f, quotations, selectedVendorId };
  });
  const removeQuote = (i: number) => setForm(f => ({ ...f, quotations: f.quotations.filter((_, k) => k !== i), selectedVendorId: f.quotations[i].vendorId === f.selectedVendorId ? undefined : f.selectedVendorId }));

  const estimate = itemsTotal(form.items);
  const filledQuotes = form.quotations.filter(q => q.vendorId && q.amount > 0);
  const lowest = lowestOf(filledQuotes);
  const recommended = filledQuotes.find(q => q.vendorId === form.selectedVendorId);
  const readyToSubmit = filledQuotes.length >= 2 && !!recommended;
  const formHead = form.headId ? headRow(s, form.headId) : null;

  const persist = (submit: boolean) => {
    const items = form.items.filter(i => i.name.trim() || i.rate > 0).map(i => ({ name: i.name.trim(), qty: i.qty, rate: i.rate }));
    const quotations = form.quotations.filter(q => q.vendorId || q.amount > 0);
    if (quotations.some(q => !q.vendorId || !(q.amount > 0))) { toast('Each quotation needs a vendor and an amount. Remove the rows you do not need.', 'error'); return; }
    if (new Set(quotations.map(q => q.vendorId)).size !== quotations.length) { toast('A vendor can give only one quotation for a requisition.', 'error'); return; }
    const selectedVendorId = quotations.some(q => q.vendorId === form.selectedVendorId) ? form.selectedVendorId : undefined;
    const input: PurchaseInput = { headId: form.headId, title: form.title.trim(), justification: form.justification.trim(), items, quotations, selectedVendorId };
    const wasReturned = editing?.status === 'Returned';
    const saved = s.savePurchase(input, editId ?? undefined);
    if (!saved.ok) { report(saved, ''); return; }
    const id = saved.id ?? editId;
    if (!id) return;
    const reqNo = useStore.getState().purchases.find(p => p.id === id)?.reqNo ?? 'Requisition';
    if (!submit) {
      report(saved, editId ? `${reqNo} updated` : `${reqNo} saved as a draft`);
      setFormOpen(false);
      return;
    }
    // The requisition is saved, so a failed submission keeps the form on it rather than creating another.
    setEditId(id);
    if (report(s.submitPurchase(id), wasReturned ? `${reqNo} corrected and sent for verification` : `${reqNo} submitted for verification`)) setFormOpen(false);
    else toast(`Your changes to ${reqNo} are saved. It has not been submitted.`);
  };
  const submitFromDetail = (p: Purchase) => {
    if (report(s.submitPurchase(p.id), `${p.reqNo} submitted for verification`)) setDetailId(null);
  };
  const exportCsv = () => downloadCsv(`purchase-requisitions-${s.fy}.csv`, [
    ['Requisition', 'Date', 'Title', 'Block Grant budget head', 'Estimated total', 'Recommended vendor', 'Recommended quotation', 'Purchase order', 'Goods received', 'Status'],
    ...rows.map(p => [p.reqNo, p.date, p.title, headLabel(s, p.headId), purchaseTotal(p), p.selectedVendorId ? vendorName(s, p.selectedVendorId) : '', p.selectedVendorId ? purchaseQuote(p) : '', p.poNo ?? '', p.grnDate ?? '', p.status]),
  ]);

  const columns: Column<Purchase>[] = [
    { key: 'no', header: 'Req. no.', sort: p => p.reqNo, render: p => <span className="whitespace-nowrap font-semibold">{p.reqNo}</span> },
    { key: 'date', header: 'Date', sort: p => p.date, render: p => <span className="whitespace-nowrap text-body">{fmtDate(p.date)}</span> },
    { key: 'title', header: 'Title', sort: p => p.title, render: p => <span className="block max-w-[240px] truncate">{p.title}</span> },
    { key: 'head', header: 'Budget head', sort: p => headLabel(s, p.headId), render: p => <span className="block max-w-[230px] truncate text-body" title={headLabel(s, p.headId)}>{headLabel(s, p.headId)}</span> },
    { key: 'est', header: 'Estimated total', align: 'right', sort: p => purchaseTotal(p), render: p => inr(purchaseTotal(p)) },
    {
      key: 'quote', header: 'Recommended quotation', align: 'right', sort: p => (p.selectedVendorId ? purchaseQuote(p) : 0), render: p => p.selectedVendorId ? (
        <span>
          <span className="block font-semibold">{inr(purchaseQuote(p))}</span>
          <span className="block max-w-[190px] truncate text-[12px] text-body">{vendorName(s, p.selectedVendorId)}</span>
        </span>
      ) : <span className="font-sans text-[12.5px] text-mute">Not chosen yet</span>,
    },
    { key: 'status', header: 'Status', sort: p => p.status, render: p => <StatusPill status={p.status} /> },
  ];
  const vendorColumns: Column<Vendor>[] = [
    { key: 'name', header: 'Vendor', sort: v => v.name, render: v => <span className="font-semibold">{v.name}</span> },
    { key: 'cat', header: 'Category', sort: v => v.category, render: v => <Pill tone="brand">{v.category}</Pill> },
    { key: 'gstin', header: 'GSTIN', render: v => <span className="num text-body">{v.gstin}</span> },
    { key: 'phone', header: 'Phone', render: v => <span className="num whitespace-nowrap text-body">{v.phone}</span> },
    { key: 'city', header: 'City', sort: v => v.city, render: v => v.city },
  ];
  const quotedVendors = new Set(s.purchases.flatMap(p => p.quotations.map(q => q.vendorId))).size;
  // Vendors listed by what they supply, so two quotations for the same goods are easy to pick.
  const vendorGroups = useMemo(() => {
    const m = new Map<string, Vendor[]>();
    s.vendors.forEach(v => m.set(v.category, [...(m.get(v.category) ?? []), v]));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [s.vendors]);
  const sameSupply = (row: number) => new Set(form.quotations.filter((q, k) => k !== row && q.vendorId).map(q => s.vendors.find(v => v.id === q.vendorId)?.category ?? ''));
  const [vendorOpen, setVendorOpen] = useState(false);
  const [nv, setNv] = useState({ name: '', category: '', gstin: '', phone: '', city: '' });
  const addVendor = () => { if (report(s.saveVendor(nv), 'Vendor added to the directory')) { setVendorOpen(false); setNv({ name: '', category: '', gstin: '', phone: '', city: '' }); } };

  return (
    <>
      <PageHeader title="Purchase management" subtitle="Requisitions with vendor quotations, purchase orders and goods received.">
        <Button icon={<Plus />} onClick={openNew}>New requisition</Button>
      </PageHeader>

      <Tabs tabs={[{ id: 'requisitions', label: 'Requisitions', count: withMe.length + toOrder.length + onOrder.length }, { id: 'vendors', label: 'Vendors' }]} value={tab} onChange={setTab} />

      {tab === 'requisitions' ? (
        <>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat tone="brand" label="With you" value={withMe.length} sub={withMe.length ? `${count('Draft').length} draft, ${count('Returned').length} returned` : 'No draft or returned requisition'} icon={<FilePen />} />
            <Stat tone="amber" label="In verification and approval" value={inApproval.length} sub={inApproval.length ? `${inr(inApproval.reduce((a, p) => a + purchaseQuote(p), 0))} recommended` : 'Nothing is in the workflow'} icon={<Hourglass />} />
            <Stat tone="sky" label="Purchase orders" value={toOrder.length + onOrder.length} sub={`${toOrder.length} to issue · ${onOrder.length} on order, goods awaited`} icon={<Truck />} />
            <Stat tone="leaf" label="Goods received" value={received.length} sub={received.length ? `${inr(received.reduce((a, p) => a + purchaseQuote(p), 0))} worth this year` : 'Nothing received yet'} icon={<PackageCheck />} />
          </div>
          <Card className="mt-4">
            <DataTable
              rows={rows}
              columns={columns}
              rowKey={p => p.id}
              pageSize={10}
              search={p => `${p.reqNo} ${p.title} ${headLabel(s, p.headId)} ${p.status} ${vendorName(s, p.selectedVendorId)} ${p.poNo ?? ''}`}
              placeholder="Search requisition, head or vendor"
              onRowClick={p => setDetailId(p.id)}
              toolbar={rows.length > 0 ? <Button size="sm" variant="soft" icon={<Download />} onClick={exportCsv}>Export</Button> : undefined}
              empty={(
                <Empty icon={<ShoppingCart />} title="No purchase requisitions yet" body="Start a requisition with the items needed, add at least two vendor quotations and recommend one.">
                  <Button icon={<Plus />} onClick={openNew}>New requisition</Button>
                </Empty>
              )}
            />
          </Card>
        </>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat tone="brand" label="Vendors in the directory" value={s.vendors.length} sub="Two or more for goods and works" icon={<Store />} />
            <Stat tone="sky" label="Categories" value={new Set(s.vendors.map(v => v.category)).size} sub="Kinds of supply and service" icon={<Tags />} />
            <Stat tone="leaf" label="Vendors who have quoted" value={quotedVendors} sub="On requisitions this year" icon={<Building2 />} />
          </div>
          <Card className="mt-4">
            <DataTable
              rows={s.vendors}
              columns={vendorColumns}
              rowKey={v => v.id}
              pageSize={12}
              search={v => `${v.name} ${v.category} ${v.gstin} ${v.phone} ${v.city}`}
              placeholder="Search vendor, category or city"
              toolbar={<Button size="sm" icon={<Plus />} onClick={() => setVendorOpen(true)}>Add vendor</Button>}
              empty={<Empty icon={<Store />} title="No vendors match" body="Try a different name, category or city." />}
            />
          </Card>
        </>
      )}

      <Modal open={vendorOpen} onClose={() => setVendorOpen(false)} title="Add vendor" note="The vendor can be chosen for quotations and payments straight away."
        footer={<><Button variant="soft" onClick={() => setVendorOpen(false)}>Cancel</Button><Button icon={<Plus />} onClick={addVendor}>Add vendor</Button></>}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Vendor name" className="sm:col-span-2"><Input autoFocus value={nv.name} onChange={e => setNv({ ...nv, name: e.target.value })} placeholder="For example, Vellore Lab Instruments" /></Field>
          <Field label="Supplies" hint="Pick a kind of goods or service, or type a new one." className="sm:col-span-2">
            <Combo value={nv.category} onChange={v => setNv({ ...nv, category: v })} placeholder="For example, IT equipment" newLabel="New kind of supply" options={vendorGroups.map(([c, list]) => ({ value: c, hint: `${list.length} ${list.length === 1 ? 'vendor' : 'vendors'}` }))} />
          </Field>
          <Field label="GSTIN"><Input value={nv.gstin} onChange={e => setNv({ ...nv, gstin: e.target.value })} placeholder="15-character GST number" /></Field>
          <Field label="Phone"><Input value={nv.phone} onChange={e => setNv({ ...nv, phone: e.target.value })} placeholder="Office number" /></Field>
          <Field label="City" className="sm:col-span-2"><Input value={nv.city} onChange={e => setNv({ ...nv, city: e.target.value })} placeholder="For example, Vellore" /></Field>
        </div>
      </Modal>

      {/* create or edit a requisition */}
      <Modal
        wide
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? (editing.status === 'Returned' ? `Correct ${editing.reqNo}` : `Edit ${editing.reqNo}`) : 'New requisition'}
        note="List what is needed, compare vendor quotations and recommend one."
        footer={(
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="soft" onClick={() => persist(false)}>{editing ? 'Save changes' : 'Save draft'}</Button>
            <Button icon={<Send />} onClick={() => persist(true)}>{editing?.status === 'Returned' ? 'Save and resubmit' : 'Submit for verification'}</Button>
          </>
        )}
      >
        <div className="grid gap-5">
          {editing && <SetbackNote purchase={editing} />}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Title">
              <Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="For example, Laboratory stools, 60 nos" />
            </Field>
            <Field label="Block Grant budget head" hint={formHead ? (formHead.allocated > 0 ? `${inr(formHead.available)} available under ${formHead.code} · ${formHead.name}.` : `${formHead.code} · ${formHead.name} has no approved budget, so this cannot be approved yet.`) : 'Purchases are paid from the Block Grant, so each one sits on one of its budget heads.'}>
              <Select value={form.headId} onChange={e => setForm(f => ({ ...f, headId: e.target.value }))}>
                <option value="">Choose a head</option>
                {HEAD_GROUPS.map(g => (
                  <optgroup key={g} label={g}>
                    {s.heads.filter(h => h.group === g).map(h => { const r = headRow(s, h.id); return <option key={h.id} value={h.id}>{h.code} · {h.name} · {r.allocated > 0 ? `${inrShort(r.available)} available` : 'no approved budget'}</option>; })}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <Field label="Justification" className="sm:col-span-2">
              <Textarea rows={2} value={form.justification} onChange={e => setForm(f => ({ ...f, justification: e.target.value }))} placeholder="Why this purchase is needed" />
            </Field>
          </div>

          {/* items */}
          <div className="rounded-tile bg-ground p-4">
            <div className="mb-3 flex items-center gap-3">
              <div className="font-display text-[16px] font-semibold">Items</div>
              <span className="text-[13px] text-body">Estimated total</span>
              <b className="num font-display text-[16px] font-semibold">{inr(estimate)}</b>
              <Button size="sm" variant="soft" className="ml-auto !bg-white" icon={<Plus />} onClick={() => setForm(f => ({ ...f, items: [...f.items, blankItem()] }))}>Add item</Button>
            </div>
            <div className="scroll-thin overflow-x-auto">
              <div className="grid min-w-[600px] gap-2">
                <div className="grid grid-cols-[minmax(0,1fr)_92px_150px_124px_40px] gap-2 px-1">
                  <RowHead>Item</RowHead><RowHead>Quantity</RowHead><RowHead>Estimated rate</RowHead><RowHead className="text-right">Amount</RowHead><span />
                </div>
                {form.items.map((it, i) => (
                  <div key={i} className="grid grid-cols-[minmax(0,1fr)_92px_150px_124px_40px] items-center gap-2 [&_.field]:bg-white">
                    <Input aria-label="Item name" value={it.name} onChange={e => setItem(i, { name: e.target.value })} placeholder="Item and specification" />
                    <Num label="Quantity" value={it.qty} onChange={n => setItem(i, { qty: n })} />
                    <MoneyInput value={it.rate} onChange={n => setItem(i, { rate: n })} />
                    <span className="num pr-1 text-right text-[14.5px] font-semibold">{inr(it.qty * it.rate)}</span>
                    <button type="button" aria-label="Remove item" disabled={form.items.length === 1} onClick={() => removeItem(i)} className="grid h-10 w-10 place-items-center rounded-full text-body transition hover:bg-rose-tint hover:text-rose-deep disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-body"><Trash2 className="h-4 w-4" /></button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* quotations */}
          <div className="rounded-tile bg-ground p-4">
            <div className="mb-3 flex items-center gap-3">
              <div className="font-display text-[16px] font-semibold">Vendor quotations</div>
              <span className="text-[13px] text-body">{filledQuotes.length} entered</span>
              <Button size="sm" variant="soft" className="ml-auto !bg-white" icon={<Plus />} onClick={() => setForm(f => ({ ...f, quotations: [...f.quotations, blankQuote()] }))}>Add quotation</Button>
            </div>
            {form.quotations.length === 0 ? (
              <div className="rounded-2xl bg-white px-4 py-5 text-center text-[13.5px] text-body">No quotations yet. Add at least two before you submit.</div>
            ) : (
              <div className="scroll-thin overflow-x-auto">
                <div className="grid min-w-[640px] gap-2" role="radiogroup" aria-label="Recommended vendor">
                  <div className="grid grid-cols-[minmax(0,1fr)_160px_110px_150px_40px] gap-2 px-1">
                    <RowHead>Vendor</RowHead><RowHead>Quoted amount</RowHead><RowHead>Delivery days</RowHead><RowHead>Recommendation</RowHead><span />
                  </div>
                  {form.quotations.map((q, i) => {
                    const picked = !!q.vendorId && form.selectedVendorId === q.vendorId;
                    const isLowest = !!lowest && lowest === q;
                    return (
                      <div key={i} className="grid grid-cols-[minmax(0,1fr)_160px_110px_150px_40px] items-center gap-2 [&_.field]:bg-white">
                        <Select aria-label="Vendor" value={q.vendorId} onChange={e => setQuote(i, { vendorId: e.target.value })}>
                          <option value="">Choose a vendor</option>
                          {/* suppliers of the same goods as the other quotations come first, so a like-for-like second quote is one click */}
                          {[...vendorGroups].sort((a, b) => +sameSupply(i).has(b[0]) - +sameSupply(i).has(a[0])).map(([category, list]) => (
                            <optgroup key={category} label={`${category} · ${sameSupply(i).has(category) ? 'same supply' : `${list.length} ${list.length === 1 ? 'vendor' : 'vendors'}`}`}>
                              {list.map(v => <option key={v.id} value={v.id} disabled={form.quotations.some((o, k) => k !== i && o.vendorId === v.id)}>{v.name}</option>)}
                            </optgroup>
                          ))}
                        </Select>
                        <div>
                          <MoneyInput value={q.amount} onChange={n => setQuote(i, { amount: n })} />
                        </div>
                        <Num label="Delivery days" value={q.deliveryDays} onChange={n => setQuote(i, { deliveryDays: n })} />
                        <button type="button" role="radio" aria-checked={picked} disabled={!q.vendorId} onClick={() => setForm(f => ({ ...f, selectedVendorId: q.vendorId }))}
                          className={cx('flex items-center gap-2 rounded-full px-3.5 py-2.5 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40', picked ? 'bg-brand text-white' : 'bg-white text-body hover:bg-brand-tint hover:text-brand')}>
                          <span className={cx('grid h-4 w-4 flex-none place-items-center rounded-full', picked ? 'bg-white' : 'bg-ground')}>{picked && <span className="h-2 w-2 rounded-full bg-brand" />}</span>
                          {picked ? 'Recommended' : 'Recommend'}
                          {isLowest && <span className={cx('ml-auto rounded-full px-1.5 text-[10.5px] font-bold', picked ? 'bg-white/25' : 'bg-leaf-tint text-leaf')}>L1</span>}
                        </button>
                        <button type="button" aria-label="Remove quotation" onClick={() => removeQuote(i)} className="grid h-10 w-10 place-items-center rounded-full text-body transition hover:bg-rose-tint hover:text-rose-deep"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <div className={cx('mt-3 flex items-start gap-2 text-[13px] leading-snug', readyToSubmit ? 'text-body' : 'font-medium text-amber-deep')}>
              <Info className="mt-0.5 h-4 w-4 flex-none" />
              <span>
                {readyToSubmit
                  ? recommended && lowest && recommended.amount > lowest.amount
                    ? `The recommended vendor is ${inr(recommended.amount - lowest.amount)} above the lowest quotation (L1). Explain the reason in the justification.`
                    : `Recommended quotation ${inr(recommended?.amount ?? 0)}${estimate > 0 ? `, ${recommended && recommended.amount <= estimate ? `${inr(estimate - recommended.amount)} below` : `${inr((recommended?.amount ?? 0) - estimate)} above`} the estimate` : ''}.`
                  : 'To submit for verification, enter at least two quotations and mark one vendor as recommended. You can save a draft before that.'}
              </span>
            </div>
          </div>
        </div>
      </Modal>

      {/* detail */}
      <Modal
        wide
        open={!!detail}
        onClose={() => setDetailId(null)}
        title={detail?.title ?? ''}
        note={detail ? `${detail.reqNo} · raised on ${fmtDate(detail.date)}` : undefined}
        footer={detail ? (
          editable(detail) ? (
            <>
              <Button variant="soft" icon={<Pencil />} onClick={() => openEdit(detail)}>{detail.status === 'Returned' ? 'Edit and resubmit' : 'Edit'}</Button>
              {detail.status === 'Draft' && <Button icon={<Send />} onClick={() => submitFromDetail(detail)}>Submit for verification</Button>}
            </>
          ) : detail.status === 'Approved' ? (
            <Button icon={<ClipboardList />} onClick={() => report(s.issuePurchaseOrder(detail.id), `Purchase order issued for ${detail.reqNo}`)}>Issue purchase order</Button>
          ) : detail.status === 'Ordered' ? (
            <Button variant="success" icon={<PackageCheck />} onClick={() => report(s.receiveGoods(detail.id), `Goods received against ${detail.poNo ?? detail.reqNo}`)}>Record goods received</Button>
          ) : undefined
        ) : undefined}
      >
        {detail && <PurchaseDetail purchase={detail} vendorLabel={id => vendorName(s, id)} head={headLabel(s, detail.headId)} />}
      </Modal>
    </>
  );
}

function PurchaseDetail({ purchase: p, vendorLabel, head }: { purchase: Purchase; vendorLabel: (id?: string) => string; head: string }) {
  const estimate = purchaseTotal(p);
  const lowest = lowestOf(p.quotations);
  const chosen = p.quotations.find(q => q.vendorId === p.selectedVendorId);
  const tone = p.status === 'Received' ? 'bg-leaf-tint' : p.status === 'Approved' || p.status === 'Ordered' ? 'bg-sky-tint' : p.status === 'Draft' ? 'bg-brand-tint' : p.status === 'Returned' || p.status === 'Rejected' ? 'bg-ground' : 'bg-amber-tint';
  const next: Partial<Record<Purchase['status'], string>> = {
    Draft: 'Add quotations, recommend a vendor and submit.',
    'Pending Verification': 'With the Superintendent for verification.',
    'Pending Principal Approval': 'Verified. Waiting for the Principal.',
    Approved: 'Approved. Issue the purchase order to the vendor.',
    Ordered: 'Order placed. Record the goods when they arrive.',
    Received: 'Goods received. Raise the payment for payment from payment management.',
    Returned: 'Correct it and submit again.',
    Rejected: 'Closed. No further action.',
  };
  return (
    <div className="grid gap-5">
      <SetbackNote purchase={p} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className={cx('rounded-tile p-5 sm:col-span-2', tone)}>
          <div className="flex items-center gap-2 text-[13px] font-semibold text-body">{chosen ? 'Recommended quotation' : 'Estimated total'}<StatusPill status={p.status} /></div>
          <div className="num mt-1 font-display text-[30px] font-semibold leading-tight tracking-tight">{inr(chosen ? chosen.amount : estimate)}</div>
          <div className="mt-0.5 text-[13px] text-body">{next[p.status]}</div>
        </div>
        <div className="rounded-tile bg-ground p-5">
          <div className="text-[13px] font-semibold text-body">Purchase order</div>
          <div className="num mt-1 font-display text-[22px] font-semibold tracking-tight">{p.poNo ?? 'Not issued'}</div>
          <div className="mt-0.5 text-[12.5px] text-body">{p.grnDate ? `Goods received on ${fmtDate(p.grnDate)}` : p.poNo ? 'Goods not yet received' : 'Issued after the Principal approves'}</div>
        </div>
      </div>

      <KeyValue cols={3} items={[
        ['Requisition number', p.reqNo],
        ['Block Grant budget head', head],
        ['Recommended vendor', chosen ? vendorLabel(chosen.vendorId) : 'Not chosen yet'],
      ]} />
      {p.justification && (
        <div>
          <div className="text-xs font-semibold text-mute">Justification</div>
          <div className="mt-1 text-[14.5px]">{p.justification}</div>
        </div>
      )}

      <div>
        <div className="mb-2 font-display text-[16px] font-semibold">Items</div>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[480px] border-separate border-spacing-0 text-[14px]">
            <thead>
              <tr className="text-[11.5px] font-bold uppercase tracking-wider text-mute">
                <th className="rounded-l-xl bg-ground px-3.5 py-2.5 text-left">Item</th>
                <th className="bg-ground px-3.5 py-2.5 text-right">Quantity</th>
                <th className="bg-ground px-3.5 py-2.5 text-right">Estimated rate</th>
                <th className="rounded-r-xl bg-ground px-3.5 py-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {p.items.map((it, i) => (
                <tr key={i}>
                  <td className="px-3.5 py-2.5">{it.name}</td>
                  <td className="num px-3.5 py-2.5 text-right">{it.qty}</td>
                  <td className="num px-3.5 py-2.5 text-right">{inr(it.rate)}</td>
                  <td className="num px-3.5 py-2.5 text-right font-semibold">{inr(it.qty * it.rate)}</td>
                </tr>
              ))}
              <tr>
                <td colSpan={3} className="px-3.5 py-2.5 text-right text-[13px] font-semibold text-body">Estimated total</td>
                <td className="num px-3.5 py-2.5 text-right font-display text-[16px] font-semibold">{inr(estimate)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-baseline gap-2">
          <div className="font-display text-[16px] font-semibold">Quotation comparison</div>
          <span className="text-[13px] text-body">{p.quotations.length} {p.quotations.length === 1 ? 'quotation' : 'quotations'}</span>
        </div>
        {p.quotations.length === 0 ? (
          <div className="rounded-tile bg-amber-tint px-4 py-4 text-[13.5px] font-medium text-amber-deep">No quotations have been added. At least two are needed before this can be submitted.</div>
        ) : (
          <div className="grid gap-2">
            {[...p.quotations].sort((a, b) => a.amount - b.amount).map(q => {
              const isLowest = lowest?.vendorId === q.vendorId;
              const isChosen = p.selectedVendorId === q.vendorId;
              const diff = q.amount - estimate;
              return (
                <div key={q.vendorId} className={cx('grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-tile px-4 py-3 sm:grid-cols-[minmax(0,1fr)_110px_150px_130px]', isChosen ? 'bg-brand-tint' : isLowest ? 'bg-leaf-tint' : 'bg-ground')}>
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="truncate text-[14.5px] font-semibold">{vendorLabel(q.vendorId)}</span>
                    {isLowest && <Pill tone="leaf">Lowest</Pill>}
                    {isChosen && <span className="rounded-full bg-brand px-2.5 py-[3px] text-[11.5px] font-bold text-white">Recommended</span>}
                  </span>
                  <span className="hidden text-[13px] text-body sm:block">{q.deliveryDays} {q.deliveryDays === 1 ? 'day' : 'days'} delivery</span>
                  <span className={cx('num hidden text-right text-[13px] sm:block', diff > 0 ? 'text-rose-deep' : 'text-leaf')}>{diff === 0 ? 'Same as estimate' : `${inr(Math.abs(diff))} ${diff > 0 ? 'above' : 'below'} estimate`}</span>
                  <b className="num text-right font-display text-[16px] font-semibold">{inr(q.amount)}</b>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <div className="mb-3 font-display text-[16px] font-semibold">History</div>
        <Timeline events={p.history} />
      </div>
    </div>
  );
}
