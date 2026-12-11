// Audit trail: every action of every desk, newest first. Entries carry the entity they touched as a string
// ('Payment' for a college payment, 'Receipt', 'Sanction', 'Budget' and so on), which the entity filter uses.
import { useMemo, useState } from 'react';
import { BadgeIndianRupee, BedDouble, ClipboardCheck, Download, Search, ShieldCheck, Stamp, Wallet, X } from 'lucide-react';
import { useStore } from '../../lib/store';
import { downloadCsv, fmtDate } from '../../lib/format';
import { ROLE_LABEL, ROLE_PERSON, type AuditEvent, type Role } from '../../lib/types';
import { PageHeader } from '../../layout/PageHeader';
import { Button, Card, CardTitle, DataTable, Empty, Pill, Select, Stat, cx, toast, type Column, type Tone } from '../../ui';

const ROLES: Role[] = ['ACCOUNTANT', 'SUPERINTENDENT', 'HOSTEL_ACCOUNTANT', 'WARDEN', 'PRINCIPAL'];
const ROLE_TONE: Record<Role, Tone> = { ACCOUNTANT: 'brand', SUPERINTENDENT: 'sky', PRINCIPAL: 'amber', WARDEN: 'leaf', HOSTEL_ACCOUNTANT: 'rose' };
const ROLE_ICON: Record<Role, JSX.Element> = { ACCOUNTANT: <BadgeIndianRupee />, SUPERINTENDENT: <ClipboardCheck />, PRINCIPAL: <Stamp />, WARDEN: <BedDouble />, HOSTEL_ACCOUNTANT: <Wallet /> };

interface Row extends AuditEvent { order: number; reference: string }

/** Entities whose stored name is older than the word the desks now use. Shown with today's word; filtered by the stored one. */
const ENTITY_LABEL: Record<string, string> = { 'Hostel expense': 'Hostel payment', Collection: 'Hostel receipt', Sanction: 'Block Grant instalment' };
const entityLabel = (entity: string) => ENTITY_LABEL[entity] ?? entity;

const actionTone = (action: string): Tone =>
  /reject|return/i.test(action) ? 'rose'
    : /submit|forward|sent for|for approval|for verification/i.test(action) ? 'amber' // "Submitted for Principal approval" is a hand-over, not an approval
    : /approved|awarded/i.test(action) ? 'sky'
    : /post|paid|collection|recorded|received|matched|booked/i.test(action) ? 'leaf' // the word "payment" alone is not enough: "Payment updated" is only an edit
    : 'neutral';

export default function AuditTrail() {
  const s = useStore();

  const [role, setRole] = useState<'ALL' | Role>('ALL');
  const [entity, setEntity] = useState('All');
  const [q, setQ] = useState('');

  /** The number an office would quote for each record, in place of the internal id. */
  const references = useMemo(() => {
    const m = new Map<string, string>();
    s.bills.forEach(x => m.set(`Payment|${x.id}`, x.billNo));
    s.budgets.forEach(x => m.set(`Budget|${x.id}`, x.refNo));
    s.sanctions.forEach(x => m.set(`Sanction|${x.id}`, x.refNo));
    s.purchases.forEach(x => m.set(`Purchase|${x.id}`, x.reqNo));
    s.expenses.forEach(x => m.set(`Hostel expense|${x.id}`, x.expNo));
    s.collections.forEach(x => m.set(`Collection|${x.id}`, x.receiptNo));
    s.receipts.forEach(x => m.set(`Receipt|${x.id}`, x.receiptNo));
    s.receiptHeads.forEach(x => m.set(`Receipt head|${x.id}`, x.name));
    s.vendors.forEach(x => m.set(`Vendor|${x.id}`, x.name));
    s.students.forEach(x => m.set(`Student|${x.id}`, x.roll));
    s.documents.forEach(x => m.set(`Document|${x.id}`, x.name));
    s.heads.forEach(x => m.set(`Budget head|${x.id}`, `${x.code} · ${x.name}`));
    // an account is named, never shown by its id; a bank statement is imported into one account
    s.accounts.forEach(x => { m.set(`Account|${x.id}`, x.name); m.set(`Bank statement|${x.id}`, x.name); });
    s.transfers.forEach(x => m.set(`Transfer|${x.id}`, x.transferNo));
    return m;
  }, [s.bills, s.budgets, s.sanctions, s.purchases, s.expenses, s.collections, s.receipts, s.receiptHeads, s.vendors, s.students, s.documents, s.heads, s.accounts, s.transfers]);

  const all: Row[] = useMemo(() => s.audit
    .map((a, order) => ({ ...a, order, reference: references.get(`${a.entity}|${a.entityId}`) ?? (a.entity === 'Bank statement' ? 'Statement line' : a.entityId) }))
    .sort((x, y) => y.at.localeCompare(x.at) || y.order - x.order), [s.audit, references]);

  const entities = useMemo(() => [...new Set(all.map(a => a.entity))].sort(), [all]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter(a => (role === 'ALL' || a.by === role) && (entity === 'All' || a.entity === entity)
      && (!needle || `${fmtDate(a.at)} ${ROLE_LABEL[a.by]} ${ROLE_PERSON[a.by]} ${a.action} ${entityLabel(a.entity)} ${a.reference} ${a.detail}`.toLowerCase().includes(needle)));
  }, [all, role, entity, q]);
  const countBy = (r: Role) => all.filter(a => a.by === r).length;
  const filtered = role !== 'ALL' || entity !== 'All' || q.trim() !== '';
  const clear = () => { setRole('ALL'); setEntity('All'); setQ(''); };

  const exportCsv = () => {
    const name = `audit-trail-${s.today}.csv`;
    downloadCsv(name, [
      ['Date', 'Role', 'Person', 'Action', 'Entity', 'Reference', 'Detail'],
      ...shown.map(a => [fmtDate(a.at), ROLE_LABEL[a.by], ROLE_PERSON[a.by], a.action, entityLabel(a.entity), a.reference, a.detail]),
    ]);
    toast(`Exported ${shown.length} ${shown.length === 1 ? 'event' : 'events'} to ${name}`);
  };

  const columns: Column<Row>[] = [
    { key: 'at', header: 'Date', width: '120px', sort: a => a.at, render: a => <span className="num whitespace-nowrap text-body">{fmtDate(a.at)}</span> },
    { key: 'by', header: 'Who', sort: a => ROLE_LABEL[a.by], render: a => (
      <span className="flex items-center gap-2.5 whitespace-nowrap">
        <span className={cx('grid h-8 w-8 flex-none place-items-center rounded-[11px] [&>svg]:h-[15px] [&>svg]:w-[15px]', a.by === 'ACCOUNTANT' && 'bg-brand-tint text-brand', a.by === 'SUPERINTENDENT' && 'bg-sky-tint text-sky', a.by === 'PRINCIPAL' && 'bg-amber-tint text-amber-deep', a.by === 'WARDEN' && 'bg-leaf-tint text-leaf', a.by === 'HOSTEL_ACCOUNTANT' && 'bg-rose-tint text-rose-deep')}>{ROLE_ICON[a.by]}</span>
        <span><span className="block text-[13.5px] font-semibold leading-tight">{ROLE_LABEL[a.by]}</span><span className="block text-[12px] leading-tight text-mute">{ROLE_PERSON[a.by]}</span></span>
      </span>
    ) },
    { key: 'action', header: 'Action', sort: a => a.action, render: a => (
      <span className="flex min-w-[220px] items-start gap-2">
        <span className={cx('mt-[7px] h-2 w-2 flex-none rounded-full', { rose: 'bg-rose', sky: 'bg-sky', leaf: 'bg-leaf', amber: 'bg-amber', neutral: 'bg-mute', brand: 'bg-brand', ink: 'bg-ink' }[actionTone(a.action)])} />
        <span className="font-medium">{a.action}</span>
      </span>
    ) },
    { key: 'entity', header: 'Entity', sort: a => `${entityLabel(a.entity)} ${a.reference}`, render: a => (
      <span className="block whitespace-nowrap"><span className="block text-[13.5px] font-medium leading-tight">{entityLabel(a.entity)}</span><span className="num block max-w-[220px] truncate text-[12px] leading-tight text-mute">{a.reference}</span></span>
    ) },
    { key: 'detail', header: 'Detail', render: a => <span className="block min-w-[200px] text-[13.5px] text-body">{a.detail || '—'}</span> },
  ];

  return (
    <div>
      <PageHeader title="Audit trail" subtitle="Every action taken in the system, by whom and when. Entries are written automatically and cannot be edited.">
        <Button icon={<Download />} disabled={shown.length === 0} onClick={exportCsv}>Export CSV</Button>
      </PageHeader>

      <div className="five-up">
        <Stat tone="brand" solid label="Events recorded" value={all.length} sub={all.length ? `Latest on ${fmtDate(all[0].at)}` : 'Nothing has been recorded yet'} icon={<ShieldCheck />} />
        {ROLES.map(r => (
          <Stat key={r} tone={ROLE_TONE[r]} label={ROLE_LABEL[r]} value={countBy(r)} sub={ROLE_PERSON[r]} icon={ROLE_ICON[r]} />
        ))}
      </div>

      <Card className="mt-4">
        <CardTitle title="All events" note={filtered ? `${shown.length} of ${all.length} events match your filters` : 'Newest first'}>
          {filtered && <Button size="sm" variant="soft" icon={<X />} onClick={clear}>Clear filters</Button>}
        </CardTitle>

        <div className="mb-4 flex flex-wrap items-center gap-2.5">
          <div className="flex w-full items-center gap-2 rounded-full bg-ground px-4 py-2.5 text-sm sm:w-72">
            <Search className="h-4 w-4 flex-none text-body" />
            <input aria-label="Search the audit trail" className="w-full bg-transparent outline-none placeholder:text-mute" placeholder="Search action, reference or detail" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center gap-1 rounded-full bg-ground p-1" role="group" aria-label="Filter by role">
            {(['ALL', ...ROLES] as const).map(r => (
              <button key={r} type="button" aria-pressed={role === r} onClick={() => setRole(r)}
                className={cx('rounded-full px-3.5 py-2 text-[13px] font-semibold transition', role === r ? 'bg-brand text-white' : 'text-body hover:bg-white hover:text-ink')}>
                {r === 'ALL' ? 'All' : ROLE_LABEL[r]}
              </button>
            ))}
          </div>
          <Select aria-label="Filter by entity" className="!w-auto !rounded-full !py-2.5 text-sm sm:ml-auto" value={entity} onChange={e => setEntity(e.target.value)}>
            <option value="All">Every entity</option>
            {entities.map(x => <option key={x} value={x}>{entityLabel(x)}</option>)}
          </Select>
        </div>

        <DataTable
          key={`${role}|${entity}`}
          rows={shown}
          columns={columns}
          rowKey={a => a.id}
          pageSize={12}
          empty={all.length === 0
            ? <Empty icon={<ShieldCheck />} title="No events yet" body="The trail fills in as the Assistant, Superintendent, Warden and you work in the system." />
            : <Empty icon={<Search />} title="No event matches" body="Try a different role, entity or search word."><Button size="sm" variant="soft" onClick={clear}>Clear filters</Button></Empty>}
        />

        {shown.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-[12.5px] text-body">
            <span>Dots show the kind of action:</span>
            <Pill tone="amber">Sent on</Pill><Pill tone="sky">Approved</Pill><Pill tone="leaf">Money or record posted</Pill><Pill tone="rose">Returned or rejected</Pill>
          </div>
        )}
      </Card>
    </div>
  );
}
