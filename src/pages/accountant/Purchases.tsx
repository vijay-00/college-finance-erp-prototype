// Purchases. Every purchase goes through an open tender, so one record carries it from the need to the payment:
// the Assistant raises the requisition, publishes the tender once the need is approved, records the bids and
// recommends one, records the goods once the award is approved, and pays the order from Payments.
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Building2, ClipboardCheck, Download, FilePen, Gavel, Hourglass, IndianRupee, Info, Megaphone, PackageCheck, Pencil, Plus, Send, ShoppingCart, Store, Tags, Trash2 } from 'lucide-react';
import { useStore, type PurchaseInput, type TenderInput } from '../../lib/store';
import type { Bid, BudgetHead, Purchase, PurchaseItem, Vendor } from '../../lib/types';
import { HEAD_GROUPS } from '../../lib/seed';
import { headRow, isOnOrder, orderLeft, purchasePaid, purchaseTotal, purchaseValue, qualifiedBids, vendorName } from '../../lib/selectors';
import { addDays, daysBetween, downloadCsv, fmtDate, inr, inrShort } from '../../lib/format';
import { PageHeader } from '../../layout/PageHeader';
import { Button, Card, Combo, DataTable, Empty, Field, Input, KeyValue, Modal, MoneyInput, Pill, Select, Stat, StatusPill, Tabs, Textarea, Timeline, cx, report, toast, type Column } from '../../ui';
import { ComparativeStatement, ItemsTable, OrderPanel, PurchaseTrack, SetbackNote, Warn, nextStep } from '../../components/PurchaseParts';

type TabId = 'purchases' | 'vendors';
const blankItem = (): PurchaseItem => ({ name: '', qty: 1, rate: 0 });
const blank = (): PurchaseInput => ({ headId: '', title: '', justification: '', items: [blankItem()] });
const blankBid = (): Bid => ({ vendorId: '', amount: 0, technicalScore: 0, qualified: true });
const itemsTotal = (items: PurchaseItem[]) => items.reduce((a, i) => a + i.qty * i.rate, 0);
/** A Block Grant budget head as the government prints it: code, then name. */
const headLabel = (d: { heads: BudgetHead[] }, id: string) => { const h = d.heads.find(x => x.id === id); return h ? `${h.code} · ${h.name}` : '—'; };
const WITH_ME: Purchase['status'][] = ['Draft', 'Returned', 'Ready to Tender', 'Tender Open', 'Evaluation Returned'];
const IN_APPROVAL: Purchase['status'][] = ['Need Verification', 'Need Approval', 'Award Verification', 'Award Approval'];
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** Whole-number input (quantity). */
function Num({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return <input type="number" min={0} aria-label={label} className="field num" value={value || ''} placeholder="0" onChange={e => onChange(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />;
}
const RowHead = ({ children, className }: { children: string; className?: string }) => <span className={cx('text-[11.5px] font-bold uppercase tracking-wider text-mute', className)}>{children}</span>;

export default function Purchases() {
  const s = useStore();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab: TabId = params.get('tab') === 'vendors' ? 'vendors' : 'purchases';
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<PurchaseInput>(blank);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [tenderId, setTenderId] = useState<string | null>(null);
  const [tender, setTender] = useState<TenderInput>({ scope: '', deadline: '', eligibility: '' });
  const [bid, setBid] = useState<Bid>(blankBid);
  const [recommend, setRecommend] = useState('');

  const rows = useMemo(() => [...s.purchases].sort((a, b) => b.date.localeCompare(a.date) || b.reqNo.localeCompare(a.reqNo)), [s.purchases]);
  const of = (st: Purchase['status'][]) => rows.filter(p => st.includes(p.status));
  const withMe = of(WITH_ME);
  const inApproval = of(IN_APPROVAL);
  const tendersOpen = of(['Tender Open', 'Evaluation Returned']);
  const orders = rows.filter(isOnOrder);
  const orderValue = orders.reduce((a, p) => a + (p.award?.amount ?? 0), 0);
  const orderPaid = orders.reduce((a, p) => a + purchasePaid(s, p), 0);
  const toPay = orders.filter(p => orderLeft(s, p) > 0);
  const editing = s.purchases.find(p => p.id === editId) ?? null;
  const detail = s.purchases.find(p => p.id === detailId) ?? null;
  const tendering = s.purchases.find(p => p.id === tenderId) ?? null;

  const setTab = (id: TabId) => setParams(id === 'purchases' ? {} : { tab: id }, { replace: true });
  const openNew = () => { setEditId(null); setForm(blank()); setFormOpen(true); };
  const openEdit = (p: Purchase) => {
    setDetailId(null);
    setEditId(p.id);
    setForm({ headId: p.headId, title: p.title, justification: p.justification, items: p.items.map(i => ({ ...i })) });
    setFormOpen(true);
  };
  const openDetail = (p: Purchase) => {
    setBid(blankBid());
    setRecommend(p.tender?.recommendedVendorId ?? qualifiedBids(p)[0]?.vendorId ?? '');
    setDetailId(p.id);
  };
  const openTender = (p: Purchase) => {
    setDetailId(null);
    setTender({ scope: `${p.title}. ${p.items.map(i => `${i.name}, ${i.qty} ${i.qty === 1 ? 'no' : 'nos'}`).join('; ')}.`, deadline: addDays(s.today, 21), eligibility: 'Registered suppliers who have completed three similar supplies or works in the last five years.' });
    setTenderId(p.id);
  };
  const pay = (p: Purchase) => navigate(`/accountant/payments?purchase=${p.id}`);

  // ── requisition form ──
  const setItem = (i: number, patch: Partial<PurchaseItem>) => setForm(f => ({ ...f, items: f.items.map((x, k) => (k === i ? { ...x, ...patch } : x)) }));
  const removeItem = (i: number) => setForm(f => ({ ...f, items: f.items.filter((_, k) => k !== i) }));
  const estimate = itemsTotal(form.items);
  const formHead = form.headId ? headRow(s, form.headId) : null;
  const persist = (submit: boolean) => {
    const items = form.items.filter(i => i.name.trim() || i.rate > 0).map(i => ({ name: i.name.trim(), qty: i.qty, rate: i.rate }));
    const input: PurchaseInput = { headId: form.headId, title: form.title.trim(), justification: form.justification.trim(), items };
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
    if (report(s.submitPurchase(id), wasReturned ? `${reqNo} corrected and sent for verification` : `${reqNo} sent to the Superintendent for verification`)) setFormOpen(false);
    else toast(`Your changes to ${reqNo} are saved. It has not been submitted.`);
  };
  const publish = () => {
    if (!tendering) return;
    if (report(s.publishTender(tendering.id, tender), `Tender published for ${tendering.reqNo}. Record the bids as they are opened`)) { setTenderId(null); openDetail(useStore.getState().purchases.find(p => p.id === tendering.id)!); }
  };
  const recordBid = (p: Purchase) => {
    if (bid.technicalScore < 0 || bid.technicalScore > 100) { toast('The technical score must be between 0 and 100.', 'error'); return; }
    if (!report(s.addBid(p.id, bid), `Bid from ${vendorName(s, bid.vendorId)} recorded`)) return;
    const after = useStore.getState().purchases.find(x => x.id === p.id);
    setBid(blankBid());
    if (after && !after.tender?.bids.some(b => b.vendorId === recommend && b.qualified)) setRecommend(qualifiedBids(after)[0]?.vendorId ?? '');
  };
  const sendForReview = (p: Purchase) => { if (report(s.sendTenderForReview(p.id, recommend), `${p.tender?.refNo ?? p.reqNo} sent to the Superintendent for review`)) setDetailId(null); };
  const exportCsv = () => downloadCsv(`purchases-${s.fy}.csv`, [
    ['Requisition', 'Date', 'Title', 'Block Grant budget head', 'Estimate', 'Tender', 'Bids', 'Recommended or awarded vendor', 'Order value', 'Purchase order', 'Goods received', 'Paid', 'Status'],
    ...rows.map(p => [p.reqNo, p.date, p.title, headLabel(s, p.headId), purchaseTotal(p), p.tender?.refNo ?? '', p.tender?.bids.length ?? '', vendorName(s, p.award?.vendorId ?? p.tender?.recommendedVendorId), p.award?.amount ?? '', p.award?.poNo ?? '', p.grnDate ?? '', purchasePaid(s, p), p.status]),
  ]);
  const exportStatement = (p: Purchase) => {
    const ranked = qualifiedBids(p);
    downloadCsv(`${(p.tender?.refNo ?? p.reqNo).replace(/\//g, '-')}-comparative-statement.csv`, [
      ['Tender', p.tender?.refNo ?? '', p.title],
      ['Estimate', purchaseTotal(p)],
      [],
      ['Vendor', 'Technical score', 'Qualified', 'Bid amount', 'Rank', 'Difference from estimate'],
      ...(p.tender?.bids ?? []).map(b => [vendorName(s, b.vendorId), b.technicalScore, b.qualified ? 'Yes' : 'No', b.amount, b.qualified ? `L${ranked.indexOf(b) + 1}` : '', b.amount - purchaseTotal(p)]),
    ]);
  };

  const valueLabel = (p: Purchase) => (p.award ? 'Order value' : p.tender?.recommendedVendorId ? 'Recommended bid' : 'Estimate');
  const columns: Column<Purchase>[] = [
    { key: 'no', header: 'Req. no.', sort: p => p.reqNo, render: p => <span className="whitespace-nowrap font-semibold">{p.reqNo}</span> },
    { key: 'date', header: 'Date', sort: p => p.date, render: p => <span className="whitespace-nowrap text-body">{fmtDate(p.date)}</span> },
    { key: 'title', header: 'Title', sort: p => p.title, render: p => <span className="block max-w-[240px] truncate">{p.title}</span> },
    { key: 'head', header: 'Budget head', sort: p => headLabel(s, p.headId), render: p => <span className="block max-w-[200px] truncate text-body" title={headLabel(s, p.headId)}>{headLabel(s, p.headId)}</span> },
    { key: 'ref', header: 'Tender · order', sort: p => p.award?.poNo ?? p.tender?.refNo ?? '', render: p => <span className="num block whitespace-nowrap text-[13px] text-body">{p.award?.poNo ?? p.tender?.refNo ?? '—'}</span> },
    {
      key: 'value', header: 'Value', align: 'right', sort: p => purchaseValue(p), render: p => (
        <span><span className="block font-semibold">{inr(purchaseValue(p))}</span><span className="block text-[12px] text-body">{valueLabel(p)}</span></span>
      ),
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
  const biddingVendors = new Set(s.purchases.flatMap(p => p.tender?.bids.map(b => b.vendorId) ?? [])).size;
  const vendorGroups = useMemo(() => {
    const m = new Map<string, Vendor[]>();
    s.vendors.forEach(v => m.set(v.category, [...(m.get(v.category) ?? []), v]));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [s.vendors]);
  const [vendorOpen, setVendorOpen] = useState(false);
  const [nv, setNv] = useState({ name: '', category: '', gstin: '', phone: '', city: '' });
  const addVendor = () => { if (report(s.saveVendor(nv), 'Vendor added to the directory')) { setVendorOpen(false); setNv({ name: '', category: '', gstin: '', phone: '', city: '' }); } };

  // the footer action that moves the open purchase to its next step
  const detailFooter = (p: Purchase) => {
    switch (p.status) {
      case 'Draft': case 'Returned':
        return (
          <>
            <Button variant="soft" icon={<Pencil />} onClick={() => openEdit(p)}>{p.status === 'Returned' ? 'Edit and resubmit' : 'Edit'}</Button>
            {p.status === 'Draft' && <Button icon={<Send />} onClick={() => { if (report(s.submitPurchase(p.id), `${p.reqNo} sent to the Superintendent for verification`)) setDetailId(null); }}>Send need for verification</Button>}
          </>
        );
      case 'Ready to Tender': return <Button icon={<Megaphone />} onClick={() => openTender(p)}>Publish tender</Button>;
      case 'Ordered':
        return (
          <>
            {orderLeft(s, p) > 0 && <Button variant="soft" icon={<IndianRupee />} onClick={() => pay(p)}>Make payment</Button>}
            <Button variant="success" icon={<PackageCheck />} onClick={() => report(s.receiveGoods(p.id), `Goods received against ${p.award?.poNo ?? p.reqNo}`)}>Record goods received</Button>
          </>
        );
      case 'Received': return orderLeft(s, p) > 0 ? <Button icon={<IndianRupee />} onClick={() => pay(p)}>Make payment</Button> : undefined;
      default: return p.tender?.bids.length ? <Button variant="soft" icon={<Download />} onClick={() => exportStatement(p)}>Download comparative statement</Button> : undefined;
    }
  };

  return (
    <>
      <PageHeader title="Purchases" subtitle="Every purchase goes through an open tender: need, tender, award, order, then payment.">
        <Button icon={<Plus />} onClick={openNew}>New requisition</Button>
      </PageHeader>

      <Tabs tabs={[{ id: 'purchases', label: 'Purchases', count: withMe.length + toPay.length }, { id: 'vendors', label: 'Vendors' }]} value={tab} onChange={setTab} />

      {tab === 'purchases' ? (
        <>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat tone="brand" label="With you" value={withMe.length} sub={withMe.length ? `${n(of(['Draft', 'Returned']).length, 'requisition')} · ${of(['Ready to Tender']).length} to publish · ${n(tendersOpen.length, 'tender')} open` : 'Nothing waiting for you'} icon={<FilePen />} />
            <Stat tone="amber" label="With Superintendent and Principal" value={inApproval.length} sub={inApproval.length ? `${n(of(['Need Verification', 'Need Approval']).length, 'need')} · ${n(of(['Award Verification', 'Award Approval']).length, 'award')}` : 'Nothing is in approval'} icon={<Hourglass />} />
            <Stat tone="sky" label="Tenders open" value={tendersOpen.length} sub={tendersOpen.length ? `${n(tendersOpen.reduce((a, p) => a + (p.tender?.bids.length ?? 0), 0), 'bid')} recorded so far` : 'No tender is open'} icon={<Gavel />} />
            <Stat tone="leaf" label="Purchase orders" value={inr(orderValue)} sub={orders.length ? `${n(orders.length, 'order')} · ${inr(orderPaid)} paid · ${toPay.length} still to pay` : 'No order awarded yet'} icon={<ClipboardCheck />} />
          </div>
          <Card className="mt-4">
            <DataTable
              rows={rows}
              columns={columns}
              rowKey={p => p.id}
              pageSize={10}
              search={p => `${p.reqNo} ${p.title} ${headLabel(s, p.headId)} ${p.status} ${p.tender?.refNo ?? ''} ${p.award?.poNo ?? ''} ${vendorName(s, p.award?.vendorId ?? p.tender?.recommendedVendorId)}`}
              placeholder="Search requisition, tender, order or vendor"
              onRowClick={openDetail}
              toolbar={rows.length > 0 ? <Button size="sm" variant="soft" icon={<Download />} onClick={exportCsv}>Export</Button> : undefined}
              empty={(
                <Empty icon={<ShoppingCart />} title="No purchases yet" body="Start with a requisition: the items needed, their estimated rates and the budget head. Once the Principal approves the need, the tender is published.">
                  <Button icon={<Plus />} onClick={openNew}>New requisition</Button>
                </Empty>
              )}
            />
          </Card>
        </>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat tone="brand" label="Vendors in the directory" value={s.vendors.length} sub="Bidders and suppliers" icon={<Store />} />
            <Stat tone="sky" label="Categories" value={new Set(s.vendors.map(v => v.category)).size} sub="Kinds of supply and service" icon={<Tags />} />
            <Stat tone="leaf" label="Vendors who have bid" value={biddingVendors} sub="On tenders this year" icon={<Building2 />} />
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

      <Modal open={vendorOpen} onClose={() => setVendorOpen(false)} title="Add vendor" note="The vendor can bid on tenders straight away."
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

      {/* create or edit a requisition: the need, at estimated rates */}
      <Modal
        wide
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? (editing.status === 'Returned' ? `Correct ${editing.reqNo}` : `Edit ${editing.reqNo}`) : 'New requisition'}
        note="Say what is needed and roughly what it costs. Once the need is approved, the tender finds the vendor."
        footer={(
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="soft" onClick={() => persist(false)}>{editing ? 'Save changes' : 'Save draft'}</Button>
            <Button icon={<Send />} onClick={() => persist(true)}>{editing?.status === 'Returned' ? 'Save and resubmit' : 'Send need for verification'}</Button>
          </>
        )}
      >
        <div className="grid gap-5">
          {editing && <SetbackNote p={editing} />}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Title">
              <Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="For example, Laboratory stools, 60 nos" />
            </Field>
            <Field label="Block Grant budget head" hint={formHead ? (formHead.allocated > 0 ? `${inr(formHead.available)} available under ${formHead.code} · ${formHead.name}.` : `${formHead.code} · ${formHead.name} has no approved budget, so the need cannot be verified yet.`) : 'Purchases are paid from the Block Grant, so each one sits on one of its budget heads.'}>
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
            {formHead && formHead.allocated > 0 && estimate > formHead.available && (
              <div className="mt-3 flex items-start gap-2 text-[13px] font-medium leading-snug text-amber-deep">
                <Info className="mt-0.5 h-4 w-4 flex-none" />
                <span>The estimate is {inr(estimate - formHead.available)} more than is available under this head. The Superintendent will not be able to verify it.</span>
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* publish the tender for an approved need */}
      <Modal
        open={!!tendering}
        onClose={() => setTenderId(null)}
        title={tendering ? `Publish tender · ${tendering.title}` : ''}
        note={tendering ? `${tendering.reqNo} · need approved · estimate ${inr(purchaseTotal(tendering))}. The tender number is given on publishing.` : undefined}
        footer={<><Button variant="ghost" onClick={() => setTenderId(null)}>Cancel</Button><Button icon={<Megaphone />} onClick={publish}>Publish tender</Button></>}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Scope of supply or work" className="sm:col-span-2">
            <Textarea rows={3} value={tender.scope} onChange={e => setTender(t => ({ ...t, scope: e.target.value }))} />
          </Field>
          <Field label="Last date for bids" hint={`Must be after today, ${fmtDate(s.today)}.`}>
            <Input type="date" min={addDays(s.today, 1)} value={tender.deadline} onChange={e => setTender(t => ({ ...t, deadline: e.target.value }))} />
          </Field>
          <Field label="Estimate" hint="From the approved requisition.">
            <div className="num flex h-[46px] items-center rounded-2xl bg-ground px-4 text-[14.5px] font-semibold">{tendering ? inr(purchaseTotal(tendering)) : ''}</div>
          </Field>
          <Field label="Eligibility criteria" className="sm:col-span-2">
            <Textarea rows={2} value={tender.eligibility} onChange={e => setTender(t => ({ ...t, eligibility: e.target.value }))} placeholder="Who may bid, for example registration class and past experience" />
          </Field>
        </div>
      </Modal>

      {/* one purchase from need to payment */}
      <Modal
        wide
        open={!!detail}
        onClose={() => setDetailId(null)}
        title={detail?.title ?? ''}
        note={detail ? `${detail.reqNo} · raised on ${fmtDate(detail.date)} · ${headLabel(s, detail.headId)}` : undefined}
        footer={detail ? detailFooter(detail) : undefined}
      >
        {detail && (
          <div className="grid gap-5">
            <PurchaseTrack d={s} p={detail} />
            <SetbackNote p={detail} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-tile bg-brand-tint p-5 sm:col-span-2">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-body">{valueLabel(detail)}<StatusPill status={detail.status} /></div>
                <div className="num mt-1 font-display text-[30px] font-semibold leading-tight tracking-tight">{inr(purchaseValue(detail))}</div>
                <div className="mt-0.5 text-[13px] text-body">{nextStep(s, detail)}</div>
              </div>
              <div className="rounded-tile bg-ground p-5">
                <div className="text-[13px] font-semibold text-body">{detail.award || detail.tender?.recommendedVendorId ? 'Estimate' : 'Available under the head'}</div>
                <div className="num mt-1 font-display text-[22px] font-semibold tracking-tight">{inr(detail.award || detail.tender?.recommendedVendorId ? purchaseTotal(detail) : headRow(s, detail.headId).available)}</div>
                <div className="mt-0.5 text-[12.5px] text-body">{detail.award || detail.tender?.recommendedVendorId ? `${inr(headRow(s, detail.headId).available)} available under the head` : headLabel(s, detail.headId)}</div>
              </div>
            </div>

            {detail.award && <OrderPanel d={s} p={detail} />}

            {detail.justification && (
              <div>
                <div className="text-xs font-semibold text-mute">Justification</div>
                <div className="mt-1 text-[14.5px]">{detail.justification}</div>
              </div>
            )}
            <div>
              <div className="mb-2 font-display text-[16px] font-semibold">Items needed</div>
              <ItemsTable p={detail} />
            </div>

            {detail.tender && (
              <div className="grid gap-3">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <div className="font-display text-[16px] font-semibold">Tender {detail.tender.refNo}</div>
                  <span className="text-[13px] text-body">Published {fmtDate(detail.tender.published)} · bids due {fmtDate(detail.tender.deadline)}{deadlineNote(s.today, detail.tender.deadline)}</span>
                </div>
                <KeyValue items={[['Scope', detail.tender.scope || '—'], ['Eligibility', detail.tender.eligibility || '—']]} />
                <ComparativeStatement d={s} p={detail} />
                {(detail.status === 'Tender Open' || detail.status === 'Evaluation Returned') && (
                  <BidDesk p={detail} bid={bid} setBid={setBid} recommend={recommend} setRecommend={setRecommend} onRecord={() => recordBid(detail)} onSend={() => sendForReview(detail)} />
                )}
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

const deadlineNote = (today: string, deadline: string) => {
  const left = daysBetween(today, deadline);
  return left < 0 ? ' · closed' : left === 0 ? ' · closes today' : ` · ${left} ${left === 1 ? 'day' : 'days'} left`;
};

/** Record each bid as it is opened, then recommend a qualified bidder and send the evaluation for review. */
function BidDesk({ p, bid, setBid, recommend, setRecommend, onRecord, onSend }: {
  p: Purchase; bid: Bid; setBid: (b: Bid) => void; recommend: string; setRecommend: (id: string) => void; onRecord: () => void; onSend: () => void;
}) {
  const s = useStore();
  const qualified = qualifiedBids(p);
  const freeVendors = s.vendors.filter(v => !p.tender?.bids.some(b => b.vendorId === v.id));
  const rec = qualified.find(b => b.vendorId === recommend);
  const row = headRow(s, p.headId);
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="rounded-tile bg-ground p-4 [&_.field]:bg-white">
        <div className="mb-3 font-display text-[16px] font-semibold">Record bid</div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Bidder" className="sm:col-span-2">
            <Select value={bid.vendorId} onChange={e => setBid({ ...bid, vendorId: e.target.value })}>
              <option value="">{freeVendors.length ? 'Choose a vendor' : 'Every vendor has already bid'}</option>
              {freeVendors.map(v => <option key={v.id} value={v.id}>{v.name} · {v.category}</option>)}
            </Select>
          </Field>
          <Field label="Bid amount"><MoneyInput value={bid.amount} onChange={n => setBid({ ...bid, amount: n })} /></Field>
          <Field label="Technical score" hint="Out of 100.">
            <input type="number" min={0} max={100} className="field num" value={bid.technicalScore || ''} placeholder="0" onChange={e => setBid({ ...bid, technicalScore: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) })} />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2.5 rounded-full bg-white px-4 py-2.5 text-[13.5px] font-semibold">
            <input type="checkbox" className="h-4 w-4 accent-[#5B4BE6]" checked={bid.qualified} onChange={e => setBid({ ...bid, qualified: e.target.checked })} />
            Technically qualified
          </label>
          <Button className="ml-auto" icon={<Plus />} onClick={onRecord}>Record bid</Button>
        </div>
      </div>
      <div className="flex flex-col gap-3 rounded-tile bg-brand-tint p-4 [&_.field]:bg-white">
        <div className="font-display text-[16px] font-semibold">{p.status === 'Evaluation Returned' ? 'Send for review again' : 'Send for review'}</div>
        <Field label="Recommended bidder" hint="Only technically qualified bidders can be recommended.">
          <Select value={recommend} disabled={qualified.length === 0} onChange={e => setRecommend(e.target.value)}>
            <option value="">{qualified.length ? 'Choose a bidder' : 'No qualified bidder yet'}</option>
            {qualified.map((b, i) => <option key={b.vendorId} value={b.vendorId}>L{i + 1} · {vendorName(s, b.vendorId)} · {inr(b.amount)}</option>)}
          </Select>
        </Field>
        {qualified.length < 2 ? (
          <Warn tone="amber">At least two technically qualified bids are needed for a comparative statement. {qualified.length === 0 ? 'None recorded so far.' : 'One recorded so far.'}</Warn>
        ) : rec && rec.amount > row.available ? (
          <Warn>The recommended bid is {inr(rec.amount - row.available)} more than is available under the head. It cannot be awarded as it stands.</Warn>
        ) : rec && qualified[0].vendorId !== rec.vendorId ? (
          <Warn tone="amber">The recommended bidder is not the lowest qualified bid. The Superintendent will ask for the reason.</Warn>
        ) : null}
        <div className="mt-auto flex justify-end">
          <Button icon={<Send />} disabled={!recommend} onClick={onSend}>Send to Superintendent</Button>
        </div>
      </div>
    </div>
  );
}
