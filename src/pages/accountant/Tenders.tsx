// Tender management. The Assistant drafts and publishes a tender, records the bids, prepares the
// comparative statement and sends it with a recommendation to the Superintendent and then the Principal.
import { useMemo, useState } from 'react';
import { Award, Check, CornerUpLeft, Download, FilePen, Gavel, Hourglass, Info, Megaphone, Pencil, Plus, Send, X } from 'lucide-react';
import { useStore, type TenderInput } from '../../lib/store';
import { ROLE_LABEL, type Bid, type BudgetHead, type Tender } from '../../lib/types';
import { HEAD_GROUPS } from '../../lib/seed';
import { headRow, lowestBid, vendorName } from '../../lib/selectors';
import { addDays, daysBetween, downloadCsv, fmtDate, inr, inrShort } from '../../lib/format';
import { PageHeader } from '../../layout/PageHeader';
import { Button, Card, DataTable, Empty, Field, Input, KeyValue, Modal, MoneyInput, Pill, Select, Stat, StatusPill, Textarea, Timeline, cx, report, toast, type Column } from '../../ui';

const STAGES = ['Draft', 'Published', 'Bids and evaluation', 'Superintendent review', 'Principal approval', 'Awarded'] as const;
const blank = (today: string): TenderInput => ({ title: '', description: '', headId: '', estimate: 0, deadline: addDays(today, 21), eligibility: '' });
const blankBid = (): Bid => ({ vendorId: '', amount: 0, technicalScore: 0, qualified: true });
const openForBids = (t: Tender) => t.status === 'Published' || t.status === 'Under Evaluation' || t.status === 'Returned';
/** A Block Grant budget head as the government prints it: code, then name. */
const headLabel = (d: { heads: BudgetHead[] }, id: string) => { const h = d.heads.find(x => x.id === id); return h ? `${h.code} · ${h.name}` : '—'; };
const lastSetback = (t: Tender) => [...t.history].reverse().find(h => /Returned|Rejected/.test(h.action));

/** Where the tender stands on the six-stage path, and whether it was sent back or turned down there. */
function stageOf(t: Tender): { index: number; flag?: 'returned' | 'rejected' | 'done' } {
  switch (t.status) {
    case 'Draft': return { index: 0 };
    case 'Published': return { index: 1 };
    case 'Under Evaluation': return { index: 2 };
    case 'Pending Verification': return { index: 3 };
    case 'Pending Principal Approval': return { index: 4 };
    case 'Awarded': return { index: 5, flag: 'done' };
    case 'Returned': return { index: 2, flag: 'returned' };
    case 'Rejected': return { index: lastSetback(t)?.by === 'PRINCIPAL' ? 4 : 3, flag: 'rejected' };
  }
}

function StageTrack({ tender }: { tender: Tender }) {
  const { index, flag } = stageOf(tender);
  const caption = flag === 'returned' ? 'Returned for correction' : flag === 'rejected' ? 'Rejected here' : flag === 'done' ? 'Completed' : 'Current stage';
  return (
    <div className="scroll-thin overflow-x-auto rounded-tile bg-ground px-3 py-5">
      <ol className="grid min-w-[660px] grid-cols-6">
        {STAGES.map((label, i) => {
          const done = i < index || (i === index && flag === 'done');
          const current = i === index && flag !== 'done';
          const bad = current && (flag === 'returned' || flag === 'rejected');
          return (
            <li key={label} className="relative flex flex-col items-center px-1 text-center" aria-current={current ? 'step' : undefined}>
              {i > 0 && <span className={cx('absolute right-1/2 top-[17px] h-1 w-full -translate-y-1/2 rounded-full', i <= index ? (bad ? 'bg-rose' : 'bg-leaf') : 'bg-white')} />}
              <span className={cx('relative z-[1] grid h-[34px] w-[34px] place-items-center rounded-full font-display text-[13.5px] font-semibold ring-4 ring-ground',
                done ? 'bg-leaf text-white' : bad ? 'bg-rose text-white' : current ? 'bg-brand text-white' : 'bg-white text-mute')}>
                {done ? <Check className="h-4 w-4" /> : bad ? (flag === 'rejected' ? <X className="h-4 w-4" /> : <CornerUpLeft className="h-4 w-4" />) : i + 1}
              </span>
              <span className={cx('mt-2 text-[13px] leading-tight', current || (done && i === index) ? 'font-semibold text-ink' : done ? 'font-medium text-ink' : 'text-mute')}>{label}</span>
              {i === index && <span className={cx('mt-1 rounded-full px-2 py-[2px] text-[11px] font-bold', bad ? 'bg-rose-tint text-rose-deep' : flag === 'done' ? 'bg-leaf-tint text-leaf' : 'bg-brand-tint text-brand')}>{caption}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default function Tenders() {
  const s = useStore();
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<TenderInput>(() => blank(s.today));
  const [detailId, setDetailId] = useState<string | null>(null);
  const [bid, setBid] = useState<Bid>(blankBid);
  const [recommend, setRecommend] = useState('');

  const rows = useMemo(() => [...s.tenders].sort((a, b) => b.refNo.localeCompare(a.refNo)), [s.tenders]);
  const of = (...st: Tender['status'][]) => rows.filter(t => st.includes(t.status));
  const open = of('Published', 'Under Evaluation');
  const inReview = of('Pending Verification', 'Pending Principal Approval');
  const awarded = of('Awarded');
  const withMe = of('Draft', 'Returned');
  const awardedValue = awarded.reduce((a, t) => a + (t.bids.find(b => b.vendorId === t.awardedVendorId)?.amount ?? 0), 0);
  const nextDeadline = open.map(t => t.deadline).filter(d => d >= s.today).sort()[0];
  const editing = s.tenders.find(t => t.id === editId) ?? null;
  const detail = s.tenders.find(t => t.id === detailId) ?? null;
  const minDeadline = addDays(s.today, 1);

  const set = <K extends keyof TenderInput>(k: K, v: TenderInput[K]) => setForm(f => ({ ...f, [k]: v }));
  const openNew = () => { setEditId(null); setForm(blank(s.today)); setFormOpen(true); };
  const openEdit = (t: Tender) => {
    setDetailId(null);
    setEditId(t.id);
    setForm({ title: t.title, description: t.description, headId: t.headId, estimate: t.estimate, deadline: t.deadline, eligibility: t.eligibility });
    setFormOpen(true);
  };
  const openDetail = (t: Tender) => { setBid(blankBid()); setRecommend(t.recommendedVendorId ?? lowestBid(t)?.vendorId ?? ''); setDetailId(t.id); };

  const persist = (publish: boolean) => {
    if (!form.deadline) { toast('Enter the submission deadline.', 'error'); return; }
    const input: TenderInput = { ...form, title: form.title.trim(), description: form.description.trim(), eligibility: form.eligibility.trim() };
    const saved = s.saveTender(input, editId ?? undefined);
    if (!saved.ok) { report(saved, ''); return; }
    const id = saved.id ?? editId;
    if (!id) return;
    const refNo = useStore.getState().tenders.find(t => t.id === id)?.refNo ?? 'Tender';
    if (!publish) {
      report(saved, editId ? `${refNo} updated` : `${refNo} saved as a draft`);
      setFormOpen(false);
      return;
    }
    setEditId(id);
    if (report(s.publishTender(id), `${refNo} published. Bids can be recorded until ${fmtDate(input.deadline)}`)) setFormOpen(false);
    else toast(`Your changes to ${refNo} are saved. It has not been published.`);
  };
  const publish = (t: Tender) => { report(s.publishTender(t.id), `${t.refNo} published. Bids can be recorded until ${fmtDate(t.deadline)}`); };
  const recordBid = (t: Tender) => {
    if (bid.technicalScore < 0 || bid.technicalScore > 100) { toast('The technical score must be between 0 and 100.', 'error'); return; }
    const name = vendorName(s, bid.vendorId);
    if (!report(s.addBid(t.id, bid), `Bid from ${name} recorded`)) return;
    const after = useStore.getState().tenders.find(x => x.id === t.id);
    setBid(blankBid());
    if (after && !after.bids.some(b => b.vendorId === recommend && b.qualified)) setRecommend(lowestBid(after)?.vendorId ?? '');
  };
  const sendForReview = (t: Tender) => {
    if (report(s.sendTenderForReview(t.id, recommend), `${t.refNo} sent to the Superintendent for review`)) setDetailId(null);
  };
  const exportCsv = () => downloadCsv(`tenders-${s.fy}.csv`, [
    ['Reference', 'Title', 'Block Grant budget head', 'Estimate', 'Published', 'Deadline', 'Bids', 'Status', 'Awarded to', 'Work order'],
    ...rows.map(t => [t.refNo, t.title, headLabel(s, t.headId), t.estimate, t.published, t.deadline, t.bids.length, t.status, t.awardedVendorId ? vendorName(s, t.awardedVendorId) : '', t.poNo ?? '']),
  ]);
  const exportStatement = (t: Tender) => {
    const ranked = [...t.bids].filter(b => b.qualified).sort((a, b) => a.amount - b.amount);
    downloadCsv(`${t.refNo.replace(/\//g, '-')}-comparative-statement.csv`, [
      ['Tender', t.refNo, t.title],
      ['Estimate', t.estimate],
      [],
      ['Vendor', 'Technical score', 'Qualified', 'Bid amount', 'Rank', 'Difference from estimate'],
      ...t.bids.map(b => [vendorName(s, b.vendorId), b.technicalScore, b.qualified ? 'Yes' : 'No', b.amount, b.qualified ? `L${ranked.indexOf(b) + 1}` : '', b.amount - t.estimate]),
    ]);
  };

  const columns: Column<Tender>[] = [
    { key: 'ref', header: 'Ref. no.', sort: t => t.refNo, render: t => <span className="whitespace-nowrap font-semibold">{t.refNo}</span> },
    { key: 'title', header: 'Title', sort: t => t.title, render: t => <span className="block max-w-[280px] truncate">{t.title}</span> },
    { key: 'head', header: 'Budget head', sort: t => headLabel(s, t.headId), render: t => <span className="block max-w-[230px] truncate text-body" title={headLabel(s, t.headId)}>{headLabel(s, t.headId)}</span> },
    { key: 'est', header: 'Estimate', align: 'right', sort: t => t.estimate, render: t => <span className="font-semibold">{inr(t.estimate)}</span> },
    {
      key: 'deadline', header: 'Deadline', sort: t => t.deadline, render: t => {
        const left = daysBetween(s.today, t.deadline);
        const live = t.status === 'Published' || t.status === 'Under Evaluation' || t.status === 'Draft';
        return (
          <span className="whitespace-nowrap">
            {fmtDate(t.deadline)}
            {live && <span className={cx('ml-2 text-[12px]', left < 0 ? 'text-mute' : left <= 3 ? 'font-semibold text-amber-deep' : 'text-body')}>{left < 0 ? 'closed' : left === 0 ? 'closes today' : `${left} ${left === 1 ? 'day' : 'days'} left`}</span>}
          </span>
        );
      },
    },
    { key: 'bids', header: 'Bids', align: 'right', sort: t => t.bids.length, render: t => t.bids.length },
    { key: 'status', header: 'Status', sort: t => t.status, render: t => <StatusPill status={t.status} /> },
  ];

  return (
    <>
      <PageHeader title="Tender management" subtitle="Publish tenders, record bids and send the comparative statement for review and approval.">
        <Button icon={<Plus />} onClick={openNew}>New tender</Button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="sky" label="Open for bids" value={open.length} sub={nextDeadline ? `Next deadline ${fmtDate(nextDeadline)}` : open.length ? 'Deadlines have passed, evaluate the bids' : 'No tender is open'} icon={<Megaphone />} />
        <Stat tone="amber" label="In review and approval" value={inReview.length} sub={inReview.length ? `${of('Pending Verification').length} with Superintendent · ${of('Pending Principal Approval').length} with Principal` : 'Nothing is in review'} icon={<Hourglass />} />
        <Stat tone="leaf" label="Awarded this year" value={awarded.length} sub={awarded.length ? `${inr(awardedValue)} in work orders` : 'No tender awarded yet'} icon={<Award />} />
        <Stat tone="brand" label="With you" value={withMe.length} sub={withMe.length ? `${of('Draft').length} draft, ${of('Returned').length} returned` : 'No draft or returned tender'} icon={<FilePen />} />
      </div>

      <Card className="mt-4">
        <DataTable
          rows={rows}
          columns={columns}
          rowKey={t => t.id}
          pageSize={10}
          search={t => `${t.refNo} ${t.title} ${headLabel(s, t.headId)} ${t.status}`}
          placeholder="Search tender or head"
          onRowClick={openDetail}
          toolbar={rows.length > 0 ? <Button size="sm" variant="soft" icon={<Download />} onClick={exportCsv}>Export</Button> : undefined}
          empty={(
            <Empty icon={<Gavel />} title="No tenders yet" body="Draft a tender for larger works, publish it, then record the bids as they come in.">
              <Button icon={<Plus />} onClick={openNew}>New tender</Button>
            </Empty>
          )}
        />
      </Card>

      {/* create or edit */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit ${editing.refNo}` : 'New tender'}
        note={editing ? 'A draft can be changed until it is published.' : 'Saved as a draft. The reference number is assigned on save.'}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="soft" onClick={() => persist(false)}>{editing ? 'Save changes' : 'Save draft'}</Button>
            <Button icon={<Megaphone />} onClick={() => persist(true)}>Save and publish</Button>
          </>
        )}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Title" className="sm:col-span-2">
            <Input value={form.title} onChange={e => set('title', e.target.value)} placeholder="For example, Hostel block roof repair" />
          </Field>
          <Field label="Description" className="sm:col-span-2">
            <Textarea value={form.description} onChange={e => set('description', e.target.value)} placeholder="Scope of the work or supply" />
          </Field>
          <Field label="Block Grant budget head" className="sm:col-span-2" hint="Tendered works are paid from the Block Grant, so each tender sits on one of its budget heads.">
            <Select value={form.headId} onChange={e => set('headId', e.target.value)}>
              <option value="">Choose a head</option>
              {HEAD_GROUPS.map(g => (
                <optgroup key={g} label={g}>
                  {s.heads.filter(h => h.group === g).map(h => { const r = headRow(s, h.id); return <option key={h.id} value={h.id}>{h.code} · {h.name} · {r.allocated > 0 ? `${inrShort(r.available)} available` : 'no approved budget'}</option>; })}
                </optgroup>
              ))}
            </Select>
          </Field>
          <Field label="Estimated amount">
            <MoneyInput value={form.estimate} onChange={n => set('estimate', n)} />
          </Field>
          <Field label="Submission deadline" hint={`Must be after today, ${fmtDate(s.today)}.`}>
            <Input type="date" min={minDeadline} value={form.deadline} onChange={e => set('deadline', e.target.value)} />
          </Field>
          <Field label="Eligibility criteria" className="sm:col-span-2">
            <Textarea value={form.eligibility} onChange={e => set('eligibility', e.target.value)} placeholder="Who may bid, for example registration class and past experience" />
          </Field>
        </div>
      </Modal>

      {/* detail */}
      <Modal
        wide
        open={!!detail}
        onClose={() => setDetailId(null)}
        title={detail?.title ?? ''}
        note={detail ? `${detail.refNo} · Block Grant budget head ${headLabel(s, detail.headId)}` : undefined}
        footer={detail?.status === 'Draft' ? (
          <>
            <Button variant="soft" icon={<Pencil />} onClick={() => openEdit(detail)}>Edit</Button>
            <Button icon={<Megaphone />} onClick={() => publish(detail)}>Publish</Button>
          </>
        ) : detail && detail.bids.length > 0 ? (
          <Button variant="soft" icon={<Download />} onClick={() => exportStatement(detail)}>Download comparative statement</Button>
        ) : undefined}
      >
        {detail && (
          <TenderDetail
            tender={detail}
            today={s.today}
            vendorLabel={id => vendorName(s, id)}
            vendors={s.vendors}
            bid={bid}
            setBid={setBid}
            recommend={recommend}
            setRecommend={setRecommend}
            onRecordBid={() => recordBid(detail)}
            onSend={() => sendForReview(detail)}
          />
        )}
      </Modal>
    </>
  );
}

function TenderDetail({ tender: t, today, vendorLabel, vendors, bid, setBid, recommend, setRecommend, onRecordBid, onSend }: {
  tender: Tender; today: string; vendorLabel: (id?: string) => string; vendors: { id: string; name: string; category: string }[];
  bid: Bid; setBid: (b: Bid) => void; recommend: string; setRecommend: (id: string) => void; onRecordBid: () => void; onSend: () => void;
}) {
  const qualified = [...t.bids].filter(b => b.qualified).sort((a, b) => a.amount - b.amount);
  const rank = (b: Bid) => qualified.findIndex(q => q.vendorId === b.vendorId) + 1;
  const ordered = [...t.bids].sort((a, b) => (a.qualified === b.qualified ? a.amount - b.amount : a.qualified ? -1 : 1));
  const setback = t.status === 'Returned' || t.status === 'Rejected' ? lastSetback(t) : undefined;
  const left = daysBetween(today, t.deadline);
  const awardedBid = t.bids.find(b => b.vendorId === t.awardedVendorId);
  const canBid = openForBids(t);
  const marked = t.awardedVendorId ?? t.recommendedVendorId;
  const freeVendors = vendors.filter(v => !t.bids.some(b => b.vendorId === v.id));

  return (
    <div className="grid gap-5">
      <StageTrack tender={t} />

      {setback && (
        <div className="flex items-start gap-3 rounded-tile bg-rose-tint p-4">
          <span className="grid h-10 w-10 flex-none place-items-center rounded-[14px] bg-rose text-white">{t.status === 'Rejected' ? <X className="h-[17px] w-[17px]" /> : <CornerUpLeft className="h-[17px] w-[17px]" />}</span>
          <div className="min-w-0">
            <div className="text-[12.5px] font-bold uppercase tracking-wider text-rose-deep">{t.status === 'Returned' ? 'Returned for correction' : 'Rejected'} by the {ROLE_LABEL[setback.by]} · {fmtDate(setback.at)}</div>
            <div className="mt-1 text-[15px] font-medium leading-snug text-ink">{setback.remarks ?? 'No remarks were given.'}</div>
            {t.status === 'Returned' && <div className="mt-1 text-[13px] text-body">Correct the evaluation below, then send it for review again.</div>}
          </div>
        </div>
      )}

      {t.status === 'Awarded' && (
        <div className="grid grid-cols-1 gap-3 rounded-tile bg-leaf-tint p-5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:items-center">
          <span className="grid h-11 w-11 place-items-center rounded-[15px] bg-leaf text-white"><Award className="h-[18px] w-[18px]" /></span>
          <div className="min-w-0">
            <div className="text-[12.5px] font-semibold text-body">Awarded to</div>
            <div className="truncate font-display text-[19px] font-semibold tracking-tight">{vendorLabel(t.awardedVendorId)}</div>
          </div>
          <div>
            <div className="text-[12.5px] font-semibold text-body">Awarded amount</div>
            <div className="num font-display text-[19px] font-semibold tracking-tight">{awardedBid ? inr(awardedBid.amount) : '—'}</div>
          </div>
          <div>
            <div className="text-[12.5px] font-semibold text-body">Work order</div>
            <div className="num font-display text-[19px] font-semibold tracking-tight">{t.poNo ?? '—'}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-tile bg-brand-tint p-5">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-body">Estimated amount<StatusPill status={t.status} /></div>
          <div className="num mt-1 font-display text-[26px] font-semibold leading-tight tracking-tight">{inr(t.estimate)}</div>
        </div>
        <div className="rounded-tile bg-ground p-5">
          <div className="text-[13px] font-semibold text-body">Submission deadline</div>
          <div className="mt-1 font-display text-[20px] font-semibold tracking-tight">{fmtDate(t.deadline)}</div>
          <div className="mt-0.5 text-[12.5px] text-body">{left < 0 ? `Closed ${-left} ${left === -1 ? 'day' : 'days'} ago` : left === 0 ? 'Closes today' : `${left} ${left === 1 ? 'day' : 'days'} left`}{t.published ? ` · published ${fmtDate(t.published)}` : ' · not published yet'}</div>
        </div>
        <div className="rounded-tile bg-ground p-5">
          <div className="text-[13px] font-semibold text-body">Bids received</div>
          <div className="num mt-1 font-display text-[20px] font-semibold tracking-tight">{t.bids.length}</div>
          <div className="mt-0.5 text-[12.5px] text-body">{qualified.length} technically qualified{qualified[0] ? ` · lowest ${inr(qualified[0].amount)}` : ''}</div>
        </div>
      </div>

      <KeyValue items={[
        ['Description', t.description || '—'],
        ['Eligibility criteria', t.eligibility || '—'],
      ]} />

      {/* comparative statement */}
      <div>
        <div className="mb-2 flex items-baseline gap-2">
          <div className="font-display text-[16px] font-semibold">Comparative statement</div>
          <span className="text-[13px] text-body">Ranked among technically qualified bids, lowest first</span>
        </div>
        {t.bids.length === 0 ? (
          <div className="rounded-tile bg-ground px-4 py-6 text-center text-[13.5px] text-body">{t.status === 'Draft' ? 'Publish the tender to start receiving bids.' : 'No bids recorded yet. Record each bid below as it is opened.'}</div>
        ) : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[680px] border-separate border-spacing-0 text-[14px]">
              <thead>
                <tr className="text-[11.5px] font-bold uppercase tracking-wider text-mute">
                  <th className="rounded-l-xl bg-ground px-3.5 py-2.5 text-left">Vendor</th>
                  <th className="bg-ground px-3.5 py-2.5 text-right">Technical score</th>
                  <th className="bg-ground px-3.5 py-2.5 text-left">Qualified</th>
                  <th className="bg-ground px-3.5 py-2.5 text-right">Bid amount</th>
                  <th className="bg-ground px-3.5 py-2.5 text-left">Rank</th>
                  <th className="rounded-r-xl bg-ground px-3.5 py-2.5 text-right">Difference from estimate</th>
                </tr>
              </thead>
              <tbody>
                {ordered.map(b => {
                  const r = rank(b);
                  const diff = b.amount - t.estimate;
                  const isMarked = marked === b.vendorId;
                  const cell = cx('px-3.5 py-3', isMarked && 'bg-brand-tint', !b.qualified && 'text-mute');
                  return (
                    <tr key={b.vendorId}>
                      <td className={cx(cell, 'rounded-l-xl')}>
                        <span className="flex flex-wrap items-center gap-2">
                          <span className={cx('font-semibold', b.qualified && 'text-ink')}>{vendorLabel(b.vendorId)}</span>
                          {isMarked && <span className="rounded-full bg-brand px-2.5 py-[3px] text-[11.5px] font-bold text-white">{t.awardedVendorId ? 'Awarded' : 'Recommended'}</span>}
                        </span>
                      </td>
                      <td className={cx(cell, 'num text-right')}>{b.technicalScore}</td>
                      <td className={cell}><Pill tone={b.qualified ? 'leaf' : 'rose'}>{b.qualified ? 'Yes' : 'No'}</Pill></td>
                      <td className={cx(cell, 'num text-right font-semibold')}>{inr(b.amount)}</td>
                      <td className={cell}>{r > 0 ? <Pill tone={r === 1 ? 'leaf' : 'neutral'}>L{r}{r === 1 ? ' · lowest' : ''}</Pill> : <span className="text-[12.5px]">Not ranked</span>}</td>
                      <td className={cx(cell, 'num rounded-r-xl text-right', b.qualified && (diff > 0 ? 'text-rose-deep' : 'text-leaf'))}>
                        {diff === 0 ? 'Same as estimate' : `${inr(Math.abs(diff))} ${diff > 0 ? 'above' : 'below'}`}
                        {t.estimate > 0 && diff !== 0 && <span className="ml-1.5 text-[12px] opacity-80">({Math.abs((diff / t.estimate) * 100).toFixed(1)}%)</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {canBid && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          {/* record a bid */}
          <div className="rounded-tile bg-ground p-4 [&_.field]:bg-white">
            <div className="mb-3 font-display text-[16px] font-semibold">Record bid</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Bidder" className="sm:col-span-2">
                <Select value={bid.vendorId} onChange={e => setBid({ ...bid, vendorId: e.target.value })}>
                  <option value="">{freeVendors.length ? 'Choose a vendor' : 'Every vendor has already bid'}</option>
                  {freeVendors.map(v => <option key={v.id} value={v.id}>{v.name} · {v.category}</option>)}
                </Select>
              </Field>
              <Field label="Bid amount">
                <MoneyInput value={bid.amount} onChange={n => setBid({ ...bid, amount: n })} />
              </Field>
              <Field label="Technical score" hint="Out of 100.">
                <input type="number" min={0} max={100} className="field num" value={bid.technicalScore || ''} placeholder="0" onChange={e => setBid({ ...bid, technicalScore: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) })} />
              </Field>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-full bg-white px-4 py-2.5 text-[13.5px] font-semibold">
                <input type="checkbox" className="h-4 w-4 accent-[#5B4BE6]" checked={bid.qualified} onChange={e => setBid({ ...bid, qualified: e.target.checked })} />
                Technically qualified
              </label>
              <Button className="ml-auto" icon={<Plus />} onClick={onRecordBid}>Record bid</Button>
            </div>
          </div>

          {/* send for review */}
          <div className="flex flex-col rounded-tile bg-brand-tint p-4 [&_.field]:bg-white">
            <div className="mb-3 font-display text-[16px] font-semibold">{t.status === 'Returned' ? 'Send for review again' : 'Send for review'}</div>
            <Field label="Recommended bidder" hint="Only technically qualified bidders can be recommended.">
              <Select value={recommend} disabled={qualified.length === 0} onChange={e => setRecommend(e.target.value)}>
                <option value="">{qualified.length ? 'Choose a bidder' : 'No qualified bidder yet'}</option>
                {qualified.map((b, i) => <option key={b.vendorId} value={b.vendorId}>L{i + 1} · {vendorLabel(b.vendorId)} · {inr(b.amount)}</option>)}
              </Select>
            </Field>
            {qualified.length < 2 ? (
              <div className="mt-3 flex items-start gap-2 text-[13px] font-medium leading-snug text-amber-deep">
                <Info className="mt-0.5 h-4 w-4 flex-none" />
                <span>At least two technically qualified bids are needed for a comparative statement. {qualified.length === 0 ? 'None recorded so far.' : 'One recorded so far.'}</span>
              </div>
            ) : recommend && qualified[0].vendorId !== recommend ? (
              <div className="mt-3 flex items-start gap-2 text-[13px] leading-snug text-body">
                <Info className="mt-0.5 h-4 w-4 flex-none text-brand" />
                <span>The recommended bidder is not the lowest qualified bid. The Superintendent will ask for the reason.</span>
              </div>
            ) : null}
            <div className="mt-auto flex justify-end pt-4">
              <Button icon={<Send />} disabled={!recommend} onClick={onSend}>Send to Superintendent</Button>
            </div>
          </div>
        </div>
      )}

      <div>
        <div className="mb-3 font-display text-[16px] font-semibold">History</div>
        <Timeline events={t.history} />
      </div>
    </div>
  );
}
