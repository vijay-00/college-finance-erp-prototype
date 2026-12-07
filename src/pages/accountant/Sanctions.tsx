// Government sanction management. The Accountant records each quarterly sanction order as a draft,
// then posts it: posting is the moment the money enters the college account ledger.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck, Check, Download, FileClock, Info, Landmark, Pencil, Plus, Send, Stamp } from 'lucide-react';
import { useStore, type SanctionInput } from '../../lib/store';
import type { Sanction } from '../../lib/types';
import { ACC, FUND_LABEL } from '../../lib/seed';
import { accountName, sanctionTotal } from '../../lib/selectors';
import { downloadCsv, fmtDate, inr, quarterOf } from '../../lib/format';
import { PageHeader } from '../../layout/PageHeader';
import { Button, Card, CardTitle, DataTable, Empty, Field, FilePick, Input, KeyValue, Modal, MoneyInput, Select, Stat, StatusPill, Textarea, Timeline, cx, report, toast, type Column } from '../../ui';

/** Sanctions are always received in the college account; the store records the same label on the sanction. */
const BANK_ACCOUNT = FUND_LABEL.COLLEGE;
const QUARTER_MONTHS: Record<number, string> = { 1: 'April to June', 2: 'July to September', 3: 'October to December', 4: 'January to March' };
const QUARTERS = [1, 2, 3, 4] as const;

const blank = (today: string): SanctionInput => ({ quarter: quarterOf(today), refNo: '', date: today, department: 'Higher Education Department', amount: 0, document: undefined, remarks: '' });

/** A value the Accountant can see but not change. */
const ReadOnly = ({ children }: { children: ReactNode }) => <div className="rounded-2xl bg-ground px-4 py-3 text-[14.5px] text-body">{children}</div>;
/** Label for a control that is not a plain input (so a click on the label does not trigger it). */
function Labelled({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <div className={className}><div className="mb-1.5 text-[13px] font-semibold text-body">{label}</div>{children}</div>;
}

export default function Sanctions() {
  const s = useStore();
  const [params, setParams] = useSearchParams();
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<SanctionInput>(() => blank(s.today));
  const [detailId, setDetailId] = useState<string | null>(null);
  const [postId, setPostId] = useState<string | null>(null);

  const rows = useMemo(() => [...s.sanctions].sort((a, b) => b.date.localeCompare(a.date)), [s.sanctions]);
  const posted = rows.filter(x => x.status === 'Posted');
  const drafts = rows.filter(x => x.status === 'Draft');
  const total = useMemo(() => sanctionTotal(s), [s]);
  const receivedQuarters = [...new Set(posted.map(x => x.quarter))].sort();
  const detail = s.sanctions.find(x => x.id === detailId) ?? null;
  const posting = s.sanctions.find(x => x.id === postId) ?? null;
  const voucherOf = (id: string) => s.journals.find(j => j.refType === 'Sanction' && j.refId === id)?.voucherNo;

  const set = <K extends keyof SanctionInput>(k: K, v: SanctionInput[K]) => setForm(f => ({ ...f, [k]: v }));
  const openNew = () => { setEditId(null); setForm(blank(s.today)); setFormOpen(true); };
  const openEdit = (x: Sanction) => {
    setDetailId(null);
    setEditId(x.id);
    setForm({ quarter: x.quarter, refNo: x.refNo, date: x.date, department: x.department, amount: x.amount, document: x.document, remarks: x.remarks });
    setFormOpen(true);
  };
  const askPost = (id: string) => { setDetailId(null); setPostId(id); };

  // The dashboard's "Record sanction" button lands here with ?new=1.
  useEffect(() => {
    if (params.get('new') !== '1') return;
    openNew();
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const save = (thenPost: boolean) => {
    if (!form.date) { toast('Enter the sanction date.', 'error'); return; }
    if (form.date > s.today) { toast('The sanction date cannot be after today.', 'error'); return; }
    if (!form.department.trim()) { toast('Enter the government department that issued the sanction.', 'error'); return; }
    const before = editId ? s.sanctions.find(x => x.id === editId)?.document : undefined;
    const input: SanctionInput = { ...form, refNo: form.refNo.trim(), department: form.department.trim(), remarks: form.remarks.trim() };
    const res = s.saveSanction(input, editId ?? undefined);
    if (!report(res, editId ? 'Draft updated' : 'Sanction saved as a draft')) return;
    if (input.document && input.document !== before) {
      const up = s.uploadDocument(input.document, 'Government Sanction Orders', input.refNo);
      if (!up.ok) toast(up.error, 'error');
    }
    setFormOpen(false);
    if (thenPost && res.ok && res.id) setPostId(res.id);
  };
  const post = () => {
    if (!posting) return;
    if (report(s.postSanction(posting.id), `${inr(posting.amount)} posted to the college account ledger`)) setPostId(null);
  };
  const exportCsv = () => downloadCsv(`government-sanctions-${s.fy}.csv`, [
    ['Reference number', 'Quarter', 'Sanction date', 'Government department', 'Amount', 'Status', 'Ledger voucher', 'Remarks'],
    ...rows.map(x => [x.refNo, `Q${x.quarter}`, x.date, x.department, x.amount, x.status, voucherOf(x.id) ?? '', x.remarks]),
  ]);

  const columns: Column<Sanction>[] = [
    { key: 'ref', header: 'Reference no.', sort: x => x.refNo, render: x => <span className="font-semibold">{x.refNo}</span> },
    { key: 'q', header: 'Quarter', sort: x => x.quarter, render: x => `Q${x.quarter}` },
    { key: 'date', header: 'Date', sort: x => x.date, render: x => <span className="whitespace-nowrap">{fmtDate(x.date)}</span> },
    { key: 'dept', header: 'Department', sort: x => x.department, render: x => <span className="text-body">{x.department}</span> },
    { key: 'amount', header: 'Amount', align: 'right', sort: x => x.amount, render: x => <span className="font-semibold">{inr(x.amount)}</span> },
    { key: 'status', header: 'Status', sort: x => x.status, render: x => <StatusPill status={x.status} /> },
    {
      key: 'act', header: '', align: 'right', render: x => x.status === 'Draft' ? (
        <span className="flex justify-end gap-1.5">
          <Button size="sm" variant="soft" icon={<Pencil />} onClick={e => { e.stopPropagation(); openEdit(x); }}>Edit</Button>
          <Button size="sm" icon={<Send />} onClick={e => { e.stopPropagation(); askPost(x.id); }}>Post</Button>
        </span>
      ) : <span className="text-[12.5px] text-mute">{voucherOf(x.id) ?? ''}</span>,
    },
  ];

  const sameQuarter = posted.filter(x => x.quarter === form.quarter && x.id !== editId);

  return (
    <>
      <PageHeader title="Government sanction" subtitle="Record each quarterly sanction order, then post it to bring the money into the college account ledger.">
        <Button icon={<Plus />} onClick={openNew}>Record sanction</Button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat solid tone="leaf" label={`Total sanctioned in FY ${s.fy}`} value={inr(total)} sub="Posted to the college account" icon={<Landmark />} />
        <Stat tone="leaf" label="Sanctions posted" value={posted.length} sub={posted.length ? `Latest on ${fmtDate(posted[0].date)}` : 'None posted yet'} icon={<Stamp />} />
        <Stat tone="amber" label="Drafts" value={drafts.length} sub={drafts.length ? `${inr(drafts.reduce((a, x) => a + x.amount, 0))} not yet in the ledger` : 'Nothing waiting to be posted'} icon={<FileClock />} />
        <Stat tone="sky" label="Quarters received" value={`${receivedQuarters.length} of 4`} sub={receivedQuarters.length ? receivedQuarters.map(q => `Q${q}`).join(', ') : 'No quarter received yet'} icon={<CalendarCheck />} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <CardTitle title="Sanction register" note="Drafts can be edited. A posted sanction is final." />
          <DataTable
            rows={rows}
            columns={columns}
            rowKey={x => x.id}
            search={x => `${x.refNo} ${x.department} Q${x.quarter} ${x.status}`}
            placeholder="Search by reference or department"
            onRowClick={x => setDetailId(x.id)}
            toolbar={rows.length > 0 ? <Button size="sm" variant="soft" icon={<Download />} onClick={exportCsv}>Export</Button> : undefined}
            empty={(
              <Empty icon={<Landmark />} title="No sanction recorded yet" body="When the government releases a quarter's funds, record the sanction order here. Once it is posted, the Superintendent can prepare the budget.">
                <Button icon={<Plus />} onClick={openNew}>Record sanction</Button>
              </Empty>
            )}
          />
        </Card>

        <div className="flex flex-col gap-4 xl:col-span-4">
          <Card className="flex-1">
            <CardTitle title="Quarter by quarter" note={`FY ${s.fy}`} />
            <div className="grid gap-2.5">
              {QUARTERS.map(q => {
                const got = posted.filter(x => x.quarter === q);
                const draft = drafts.filter(x => x.quarter === q);
                const sum = got.reduce((a, x) => a + x.amount, 0);
                const state = got.length ? 'got' : draft.length ? 'draft' : 'none';
                return (
                  <div key={q} className={cx('grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 rounded-tile p-3', state === 'got' ? 'bg-leaf-tint' : state === 'draft' ? 'bg-amber-tint' : 'bg-ground')}>
                    <span className={cx('grid h-11 w-11 place-items-center rounded-[15px] font-display text-[15px] font-semibold', state === 'got' ? 'bg-leaf text-white' : state === 'draft' ? 'bg-amber text-white' : 'bg-white text-mute')}>
                      {state === 'got' ? <Check className="h-[18px] w-[18px]" /> : `Q${q}`}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[14px] font-semibold">Quarter {q}</span>
                      <span className="block truncate text-[12.5px] text-body">{state === 'got' ? `Received ${fmtDate(got[0].date)}` : state === 'draft' ? 'Draft waiting to be posted' : QUARTER_MONTHS[q]}</span>
                    </span>
                    <b className={cx('num font-display text-[15px] font-semibold', state === 'none' && 'font-sans text-[12.5px] font-medium text-mute')}>
                      {state === 'got' ? inr(sum) : state === 'draft' ? inr(draft.reduce((a, x) => a + x.amount, 0)) : 'Not received'}
                    </b>
                  </div>
                );
              })}
            </div>
          </Card>
          <div className="flex items-start gap-3 rounded-tile bg-brand-tint p-4 text-[13.5px] leading-relaxed text-body">
            <Info className="mt-0.5 h-4 w-4 flex-none text-brand" />
            <span>You record and post sanctions. Budgets are prepared by the Superintendent and approved by the Principal, so the Accountant cannot create or allocate a budget.</span>
          </div>
        </div>
      </div>

      {/* record or edit a draft */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editId ? 'Edit sanction draft' : 'Record sanction'}
        note="Saved as a draft first. Nothing reaches the ledger until you post it."
        footer={(
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="soft" onClick={() => save(false)}>Save draft</Button>
            <Button icon={<Send />} onClick={() => save(true)}>Save and review for posting</Button>
          </>
        )}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Quarter" hint={sameQuarter.length ? `Q${form.quarter} already has ${inr(sameQuarter.reduce((a, x) => a + x.amount, 0))} posted. Record another only for an additional release.` : undefined}>
            <Select value={form.quarter} onChange={e => set('quarter', Number(e.target.value) as 1 | 2 | 3 | 4)}>
              {QUARTERS.map(q => <option key={q} value={q}>Q{q} · {QUARTER_MONTHS[q]}</option>)}
            </Select>
          </Field>
          <Field label="Sanction date">
            <Input type="date" max={s.today} value={form.date} onChange={e => set('date', e.target.value)} />
          </Field>
          <Field label="Sanction reference number" className="sm:col-span-2">
            <Input value={form.refNo} onChange={e => set('refNo', e.target.value)} placeholder="As printed on the sanction order, for example HE/TE/2026/Q4/0117" />
          </Field>
          <Field label="Government department">
            <Input value={form.department} onChange={e => set('department', e.target.value)} placeholder="Issuing department" />
          </Field>
          <Field label="Sanctioned amount">
            <MoneyInput value={form.amount} onChange={n => set('amount', n)} />
          </Field>
          <Field label="Receiving bank account" hint="Sanctions are always received in the college account." className="sm:col-span-2">
            <ReadOnly>{BANK_ACCOUNT}</ReadOnly>
          </Field>
          <Labelled label="Supporting sanction order" className="sm:col-span-2">
            <FilePick value={form.document} onChange={name => set('document', name)} label="Attach the signed sanction order" />
          </Labelled>
          <Field label="Remarks" className="sm:col-span-2">
            <Textarea value={form.remarks} onChange={e => set('remarks', e.target.value)} placeholder="Anything the Superintendent should know about this release" />
          </Field>
        </div>
      </Modal>

      {/* post confirmation */}
      <Modal
        open={!!posting}
        onClose={() => setPostId(null)}
        title="Post this sanction"
        note={posting ? `${posting.refNo} · Q${posting.quarter}` : undefined}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setPostId(null)}>Not yet</Button>
            <Button variant="success" icon={<Check />} onClick={post}>Post to ledger</Button>
          </>
        )}
      >
        {posting && (
          <div className="grid gap-4">
            <div className="rounded-tile bg-leaf-tint p-5">
              <div className="text-[13px] font-semibold text-body">Amount entering the college account</div>
              <div className="num mt-1 font-display text-[32px] font-semibold leading-tight tracking-tight">{inr(posting.amount)}</div>
              <div className="mt-1 text-[13px] text-body">{posting.department} · sanction dated {fmtDate(posting.date)} · posting date {fmtDate(s.today)}</div>
            </div>
            <div className="rounded-tile bg-ground p-4">
              <div className="mb-2 text-xs font-bold uppercase tracking-wider text-mute">Ledger entry that will be made</div>
              {[['Dr', accountName(s, ACC.COLLEGE_BANK)], ['Cr', accountName(s, ACC.SANCTION)]].map(([side, name]) => (
                <div key={side} className="flex items-center gap-3 py-1.5 text-[14px]">
                  <span className={cx('w-8 rounded-md px-1.5 py-0.5 text-center text-[11px] font-bold', side === 'Dr' ? 'bg-brand-tint text-brand' : 'bg-leaf-tint text-leaf')}>{side}</span>
                  <span className={cx(side === 'Cr' && 'pl-4')}>{name}</span>
                  <span className="num ml-auto font-semibold">{inr(posting.amount)}</span>
                </div>
              ))}
            </div>
            <div className="flex items-start gap-3 rounded-tile bg-amber-tint p-4 text-[13.5px] leading-relaxed text-amber-deep">
              <Info className="mt-0.5 h-4 w-4 flex-none" />
              <span>Posting records this amount in the ledger and notifies the Superintendent, who can then prepare the budget. A posted sanction cannot be edited afterwards.</span>
            </div>
          </div>
        )}
      </Modal>

      {/* detail */}
      <Modal
        open={!!detail}
        onClose={() => setDetailId(null)}
        title={detail?.refNo ?? ''}
        note={detail ? `Quarter ${detail.quarter} · FY ${detail.fy}` : undefined}
        footer={detail?.status === 'Draft' ? (
          <>
            <Button variant="soft" icon={<Pencil />} onClick={() => openEdit(detail)}>Edit draft</Button>
            <Button icon={<Send />} onClick={() => askPost(detail.id)}>Post sanction</Button>
          </>
        ) : undefined}
      >
        {detail && (
          <div className="grid gap-5">
            <div className={cx('flex flex-wrap items-center gap-3 rounded-tile p-5', detail.status === 'Posted' ? 'bg-leaf-tint' : 'bg-amber-tint')}>
              <div>
                <div className="text-[13px] font-semibold text-body">Sanctioned amount</div>
                <div className="num font-display text-[30px] font-semibold leading-tight tracking-tight">{inr(detail.amount)}</div>
              </div>
              <div className="ml-auto text-right">
                <StatusPill status={detail.status} />
                <div className="mt-1 text-[12.5px] text-body">{detail.status === 'Posted' ? `Voucher ${voucherOf(detail.id) ?? ''}` : 'Not in the ledger yet'}</div>
              </div>
            </div>
            <KeyValue items={[
              ['Sanction reference number', detail.refNo],
              ['Quarter', `Q${detail.quarter} · ${QUARTER_MONTHS[detail.quarter]}`],
              ['Sanction date', fmtDate(detail.date)],
              ['Government department', detail.department],
              ['Receiving bank account', detail.bankAccount],
              ['Supporting sanction order', detail.document ?? 'Not attached'],
            ]} />
            {detail.remarks && (
              <div>
                <div className="text-xs font-semibold text-mute">Remarks</div>
                <div className="mt-1 text-[14.5px] text-ink">{detail.remarks}</div>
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
