import { useMemo, useState, type ReactNode } from 'react';
import { Award, Gavel, Hourglass, Megaphone, Send, TriangleAlert } from 'lucide-react';
import { useStore, type Decision } from '../../lib/store';
import { headRow, lastEventAt, lowestBid, vendorName } from '../../lib/selectors';
import { daysBetween, fmtDate, inr } from '../../lib/format';
import type { BudgetHead, Tender } from '../../lib/types';
import { Button, Card, CardTitle, DataTable, DecisionPanel, Empty, KeyValue, Modal, Pill, SectionTitle, Stat, StatusPill, Timeline, cx, report, type Column } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** A Block Grant budget head as the government prints it: code, then name. */
const headLabel = (d: { heads: BudgetHead[] }, id: string) => { const h = d.heads.find(x => x.id === id); return h ? `${h.code} · ${h.name}` : '—'; };
const waitingLabel = (days: number) => (days <= 0 ? 'Came in today' : days === 1 ? 'Waiting 1 day' : `Waiting ${days} days`);
const TH = 'whitespace-nowrap bg-ground px-3.5 py-2.5 text-[11.5px] font-bold uppercase tracking-wider text-mute first:rounded-l-xl last:rounded-r-xl';
const DONE: Record<Decision, string> = {
  approve: 'Comparative statement verified and sent to the Principal',
  return: 'Tender returned to the Assistant',
  reject: 'Tender rejected',
};
/** Signed difference from the estimate, e.g. "− ₹1,14,000 (4.8% below)". */
const variance = (amount: number, estimate: number) => {
  const d = amount - estimate;
  if (d === 0 || estimate <= 0) return 'At estimate';
  return `${d > 0 ? '+ ' : '− '}${inr(Math.abs(d))} (${(Math.abs(d) / estimate * 100).toFixed(1)}% ${d > 0 ? 'above' : 'below'})`;
};
/** Bid the tender would be awarded at: the recommended bidder's, else the lowest qualified one. */
const tenderValue = (t: Tender) => t.bids.find(b => b.vendorId === (t.awardedVendorId ?? t.recommendedVendorId))?.amount ?? lowestBid(t)?.amount ?? t.estimate;

function Line({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'rose' | 'leaf' }) {
  return (
    <div className="flex items-baseline gap-3 py-1.5">
      <span className={cx('text-[13.5px]', strong ? 'font-semibold text-ink' : 'text-body')}>{label}</span>
      <span className={cx('num ml-auto', strong ? 'font-display text-[16px] font-semibold' : 'text-[14px] font-medium', tone === 'rose' && 'text-rose-deep', tone === 'leaf' && 'text-leaf')}>{value}</span>
    </div>
  );
}

function TenderBody({ tender: t, onDone }: { tender: Tender; onDone: () => void }) {
  const s = useStore();
  const pending = t.status === 'Pending Verification';
  const row = headRow(s, t.headId);
  const qualified = t.bids.filter(b => b.qualified).sort((a, b) => a.amount - b.amount);
  const ordered = [...qualified, ...t.bids.filter(b => !b.qualified).sort((a, b) => a.amount - b.amount)];
  const l1 = lowestBid(t);
  const recommended = t.bids.find(b => b.vendorId === t.recommendedVendorId);
  const recRank = recommended ? qualified.findIndex(b => b.vendorId === recommended.vendorId) + 1 : 0;
  const scored = t.bids.some(b => b.technicalScore > 0);
  const decide = (decision: Decision, remarks: string) => { if (report(s.verifyTender(t.id, decision, remarks), DONE[decision])) onDone(); };
  const facts: [string, ReactNode][] = [
    ['Tender reference', <span className="num">{t.refNo}</span>],
    ['Block Grant budget head', `${row.code} · ${row.name}`],
    ['Published', t.published ? fmtDate(t.published) : 'Not published'],
    ['Bid deadline', fmtDate(t.deadline)],
    ['Bids received', `${t.bids.length} · ${qualified.length} technically qualified`],
    ['Work order', t.poNo ? <span className="num">{t.poNo}</span> : 'Not issued'],
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-12 gap-5">
        <div className="col-span-12 space-y-4 md:col-span-7">
          <div className="flex items-center gap-4 rounded-tile bg-brand-tint p-4">
            <div>
              <div className="text-[13px] font-semibold text-body">Estimated amount</div>
              <div className="num font-display text-[26px] font-semibold leading-tight tracking-tight">{inr(t.estimate)}</div>
            </div>
            <div className="ml-auto"><StatusPill status={t.status} /></div>
          </div>
          <KeyValue items={facts} />
          <div>
            <div className="text-xs font-semibold text-mute">Scope of work</div>
            <div className="mt-1 rounded-2xl bg-ground px-4 py-3 text-[14.5px] text-ink">{t.description || 'No description given.'}</div>
          </div>
          <div>
            <div className="text-xs font-semibold text-mute">Eligibility</div>
            <div className="mt-1 text-[14px] text-body">{t.eligibility || 'No eligibility conditions recorded.'}</div>
          </div>
        </div>
        <div className="col-span-12 space-y-3 md:col-span-5">
          <div className="rounded-tile bg-sky-tint p-4">
            <div className="mb-1 font-display text-[16px] font-semibold">Estimate and lowest bid</div>
            <Line label="Estimate" value={inr(t.estimate)} />
            <Line label="Lowest qualified bid (L1)" value={l1 ? inr(l1.amount) : 'No qualified bid'} />
            {l1 && <Line label={l1.amount <= t.estimate ? 'Saving against estimate' : 'Excess over estimate'} value={inr(Math.abs(t.estimate - l1.amount))} strong tone={l1.amount <= t.estimate ? 'leaf' : 'rose'} />}
            <div className="my-1 h-0.5 rounded-full bg-white/70" />
            <Line label={`Available under ${row.code} · ${row.name}`} value={inr(row.available)} />
          </div>
          <div className="rounded-tile bg-brand-tint p-4">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-body"><Award className="h-4 w-4 text-brand" />{t.awardedVendorId ? 'Awarded to' : 'Recommended bidder'}</div>
            {recommended ? (
              <>
                <div className="mt-1.5 font-display text-[18px] font-semibold leading-tight">{vendorName(s, recommended.vendorId)}</div>
                <div className="num mt-0.5 text-[14px] font-semibold">{inr(recommended.amount)}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {recRank > 0 && <Pill tone={recRank === 1 ? 'leaf' : 'amber'}>L{recRank}{recRank === 1 ? ' · lowest qualified' : ''}</Pill>}
                  {scored && <Pill tone="sky">Technical score {recommended.technicalScore}</Pill>}
                </div>
              </>
            ) : <div className="mt-1.5 text-[14px] text-body">The Assistant recommends a bidder when the evaluation is sent for review.</div>}
          </div>
          {recommended && recRank > 1 && l1 && (
            <div className="flex items-start gap-3 rounded-2xl bg-amber-tint px-4 py-3 text-[13.5px] text-amber-deep">
              <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />
              <span>The recommended bidder is not L1. The bid is {inr(recommended.amount - l1.amount)} above {vendorName(s, l1.vendorId)}.</span>
            </div>
          )}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-baseline gap-3">
          <div className="font-display text-[16px] font-semibold">Comparative statement</div>
          <span className="text-[12.5px] text-body">{t.bids.length ? 'Qualified bids ranked by amount' : ''}</span>
        </div>
        {t.bids.length === 0 ? (
          <div className="rounded-2xl bg-ground px-4 py-4 text-[14px] text-body">No bids are recorded on this tender yet.</div>
        ) : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full border-separate border-spacing-y-1 text-[14px]">
              <thead>
                <tr>
                  <th className={cx(TH, 'text-left')}>Bidder</th>
                  <th className={cx(TH, 'text-right')}>Technical score</th>
                  <th className={cx(TH, 'text-left')}>Qualified</th>
                  <th className={cx(TH, 'text-right')}>Bid amount</th>
                  <th className={cx(TH, 'text-left')}>Rank</th>
                  <th className={cx(TH, 'text-right')}>Variance from estimate</th>
                </tr>
              </thead>
              <tbody>
                {ordered.map(b => {
                  const rank = b.qualified ? qualified.findIndex(x => x.vendorId === b.vendorId) + 1 : 0;
                  const cell = cx('px-3.5 py-2.5 first:rounded-l-xl last:rounded-r-xl', rank === 1 && 'bg-leaf-tint', !b.qualified && 'text-mute');
                  return (
                    <tr key={b.vendorId}>
                      <td className={cell}>
                        <span className="font-medium">{vendorName(s, b.vendorId)}</span>
                        {b.vendorId === t.recommendedVendorId && <span className="ml-2"><Pill tone="brand">{t.awardedVendorId === b.vendorId ? 'Awarded' : 'Recommended'}</Pill></span>}
                      </td>
                      <td className={cx(cell, 'num text-right')}>{b.technicalScore > 0 ? `${b.technicalScore} / 100` : 'Not scored'}</td>
                      <td className={cell}><Pill tone={b.qualified ? 'leaf' : 'rose'}>{b.qualified ? 'Qualified' : 'Not qualified'}</Pill></td>
                      <td className={cx(cell, 'num text-right font-semibold')}>{inr(b.amount)}</td>
                      <td className={cell}>{rank > 0 ? <span className={cx('num font-display font-semibold', rank === 1 ? 'text-leaf' : 'text-ink')}>L{rank}</span> : '—'}</td>
                      <td className={cx(cell, 'num text-right', b.qualified && (b.amount > t.estimate ? 'text-rose-deep' : 'text-leaf'))}>{variance(b.amount, t.estimate)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {pending && <DecisionPanel approveLabel="Verify and forward" onDecide={decide} />}

      <div className="rounded-tile bg-ground p-4">
        <div className="mb-3 font-display text-[16px] font-semibold">History</div>
        <Timeline events={t.history} />
      </div>
    </div>
  );
}

export default function TenderReview() {
  const s = useStore();
  const [openId, setOpenId] = useState<string | null>(null);

  const m = useMemo(() => {
    const queue = s.tenders.filter(t => t.status === 'Pending Verification').sort((a, b) => lastEventAt(a).localeCompare(lastEventAt(b)));
    const others = s.tenders.filter(t => t.status !== 'Pending Verification').sort((a, b) => (b.published || '9999').localeCompare(a.published || '9999'));
    const of = (...st: Tender['status'][]) => s.tenders.filter(t => st.includes(t.status));
    return { queue, others, withPrincipal: of('Pending Principal Approval'), awarded: of('Awarded'), openBids: of('Published', 'Under Evaluation') };
  }, [s]);

  const open = s.tenders.find(t => t.id === openId);
  const openPending = open?.status === 'Pending Verification';

  const columns: Column<Tender>[] = [
    { key: 'ref', header: 'Tender ref', render: t => <span className="num font-semibold">{t.refNo}</span>, sort: t => t.refNo },
    { key: 'title', header: 'Title', render: t => <span className="font-medium">{t.title}</span>, sort: t => t.title },
    { key: 'head', header: 'Budget head', render: t => <span className="text-body">{headLabel(s, t.headId)}</span>, sort: t => headLabel(s, t.headId) },
    { key: 'deadline', header: 'Bid deadline', render: t => fmtDate(t.deadline), sort: t => t.deadline },
    { key: 'bids', header: 'Bids', align: 'right', render: t => t.bids.length, sort: t => t.bids.length },
    { key: 'estimate', header: 'Estimate', align: 'right', render: t => <span className="font-semibold">{inr(t.estimate)}</span>, sort: t => t.estimate },
    { key: 'status', header: 'Status', render: t => <StatusPill status={t.status} />, sort: t => t.status },
  ];

  return (
    <div>
      <PageHeader title="Tender review" subtitle="Check the comparative statement and the recommended bidder before the tender goes to the Principal." />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="amber" solid={m.queue.length > 0} icon={<Hourglass />} label="Awaiting review" value={m.queue.length} sub={m.queue.length ? `Estimate ${inr(sum(m.queue.map(t => t.estimate)))}` : 'Your queue is clear'} />
        <Stat tone="sky" icon={<Send />} label="With the Principal" value={m.withPrincipal.length} sub={m.withPrincipal.length ? inr(sum(m.withPrincipal.map(tenderValue))) : 'Nothing forwarded and waiting'} />
        <Stat tone="leaf" icon={<Award />} label="Awarded this year" value={m.awarded.length} sub={m.awarded.length ? inr(sum(m.awarded.map(tenderValue))) : 'None awarded yet'} />
        <Stat tone="brand" icon={<Megaphone />} label="Open or under evaluation" value={m.openBids.length} sub={m.openBids.length ? 'With the Assistant' : 'No tender is open'} />
      </div>

      <SectionTitle title="Waiting for you" note={m.queue.length ? 'Oldest first' : undefined} />
      {m.queue.length === 0 ? (
        <Card>
          <Empty icon={<Gavel />} title="No tenders to review" body="When the Assistant completes a bid evaluation and sends it for review, the comparative statement appears here." />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {m.queue.map(t => {
            const l1 = lowestBid(t);
            return (
              <div key={t.id} role="button" tabIndex={0} onClick={() => setOpenId(t.id)} onKeyDown={e => { if (e.key === 'Enter') setOpenId(t.id); }}
                className="flex cursor-pointer flex-col rounded-[26px] bg-white p-5 transition hover:bg-[#FAF9FD]">
                <div className="flex items-center gap-2">
                  <span className="num text-[12.5px] font-semibold text-body">{t.refNo}</span>
                  <span className="ml-auto"><Pill tone="amber">{waitingLabel(daysBetween(lastEventAt(t), s.today))}</Pill></span>
                </div>
                <div className="mt-2.5 truncate font-display text-[18px] font-semibold tracking-tight">{t.title}</div>
                <div className="mt-0.5 line-clamp-2 min-h-[40px] text-[13.5px] leading-5 text-body">{t.description}</div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Pill tone="brand">{headLabel(s, t.headId)}</Pill>
                  <Pill>{t.bids.length} bids · {t.bids.filter(b => b.qualified).length} qualified</Pill>
                  <Pill tone="sky">Recommended · {vendorName(s, t.recommendedVendorId)}</Pill>
                </div>
                <div className="mt-auto flex items-end gap-5 pt-4">
                  <div>
                    <div className="text-xs font-semibold text-mute">Estimate</div>
                    <div className="num font-display text-[20px] font-semibold leading-tight tracking-tight">{inr(t.estimate)}</div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-mute">Lowest qualified bid</div>
                    <div className="num font-display text-[20px] font-semibold leading-tight tracking-tight text-leaf">{l1 ? inr(l1.amount) : '—'}</div>
                  </div>
                  <Button size="sm" className="ml-auto" icon={<Gavel />} onClick={e => { e.stopPropagation(); setOpenId(t.id); }}>Review</Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Card className="mt-4">
        <CardTitle title="All other tenders" note="Read-only. Select a row to see its bids and history." />
        <DataTable<Tender>
          rows={m.others}
          columns={columns}
          rowKey={t => t.id}
          search={t => `${t.refNo} ${t.title} ${headLabel(s, t.headId)} ${t.status}`}
          placeholder="Search tender or head"
          onRowClick={t => setOpenId(t.id)}
          empty={<Empty title="No other tenders" body="Tenders the Assistant publishes, and those already decided, are listed here." />}
        />
      </Card>

      <Modal open={!!open} onClose={() => setOpenId(null)} wide
        title={open ? (openPending ? `Review ${open.refNo}` : open.refNo) : ''}
        note={open ? open.title : undefined}
        footer={open && !openPending ? <Button variant="soft" onClick={() => setOpenId(null)}>Close</Button> : undefined}>
        {open && <TenderBody key={open.id} tender={open} onDone={() => setOpenId(null)} />}
      </Modal>
    </div>
  );
}
