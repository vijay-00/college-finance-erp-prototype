import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BedDouble, HandCoins, Pencil, Plus, UserPlus, Users } from 'lucide-react';
import { useStore, type StudentInput } from '../../lib/store';
import { receiptHeadName, studentPaid } from '../../lib/selectors';
import { HOSTEL_FEES_HEAD } from '../../lib/seed';
import { fmtDate, inr } from '../../lib/format';
import type { Student } from '../../lib/types';
import { PageHeader } from '../../layout/PageHeader';
import { Button, Card, CardTitle, DataTable, Empty, Field, Input, KeyValue, Modal, Select, Stat, StatusPill, cx, report, toast, type Column } from '../../ui';

const DEPARTMENTS = ['Civil', 'Mechanical', 'EEE', 'ECE', 'CSE'];
const HOSTELS = ['Boys Hostel A', 'Boys Hostel B', 'Girls Hostel'];
const YEAR_LABEL: Record<number, string> = { 1: 'First year', 2: 'Second year', 3: 'Third year', 4: 'Final year' };

type Row = Student & { paid: number };

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={cx('relative h-7 w-12 flex-none rounded-full transition', on ? 'bg-leaf' : 'bg-[#D5D2E3]')}>
      <span className={cx('absolute top-1 h-5 w-5 rounded-full bg-white transition-all', on ? 'left-6' : 'left-1')} />
    </button>
  );
}

export default function Students() {
  const s = useStore();
  const nav = useNavigate();

  const blank = (): StudentInput => ({ roll: '', name: '', dept: DEPARTMENTS[0], year: 1, hostel: HOSTELS[0], room: '', phone: '', joined: s.today, active: true });
  const [form, setForm] = useState<StudentInput>(blank);
  const [editId, setEditId] = useState<string | undefined>();
  const [formOpen, setFormOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [hostel, setHostel] = useState('All');
  const [status, setStatus] = useState('All');
  // the Warden keeps the register; the Hostel accountant reads it and records what each student pays
  const keeps = s.role === 'WARDEN';
  const records = s.role === 'HOSTEL_ACCOUNTANT';

  const rows: Row[] = useMemo(() => s.students.map(st => ({ ...st, paid: studentPaid(s, st.id) })), [s]);
  const shown = useMemo(() => rows.filter(r => (hostel === 'All' || r.hostel === hostel) && (status === 'All' || (status === 'Active') === r.active)), [rows, hostel, status]);
  const active = rows.filter(r => r.active).length;
  // money received from students only; receipts from anyone else are on the Receipts page
  const totalCollected = rows.reduce((a, r) => a + r.paid, 0);

  const detail = detailId ? rows.find(r => r.id === detailId) : undefined;
  const history = useMemo(() => (detailId ? s.collections.filter(c => c.studentId === detailId).slice().reverse() : []), [s.collections, detailId]);

  const set = <K extends keyof StudentInput>(k: K, v: StudentInput[K]) => setForm(f => ({ ...f, [k]: v }));
  const openNew = () => { setEditId(undefined); setForm(blank()); setFormOpen(true); };
  const openEdit = (st: Student) => {
    setEditId(st.id);
    setForm({ roll: st.roll, name: st.name, dept: st.dept, year: st.year, hostel: st.hostel, room: st.room, phone: st.phone, joined: st.joined, active: st.active });
    setFormOpen(true);
  };
  const save = () => {
    if (!form.room.trim()) { toast('Enter the room number.', 'error'); return; }
    if (!/^\d{10}$/.test(form.phone.trim())) { toast('Enter a 10-digit contact number.', 'error'); return; }
    if (!form.joined) { toast('Choose the hostel joining date.', 'error'); return; }
    if (form.joined > s.today) { toast('The joining date cannot be after today.', 'error'); return; }
    const input: StudentInput = { ...form, roll: form.roll.trim().toUpperCase(), name: form.name.trim(), room: form.room.trim().toUpperCase(), phone: form.phone.trim() };
    const res = useStore.getState().saveStudent(input, editId);
    if (report(res, editId ? 'Student details updated' : 'Student added to the hostel register')) setFormOpen(false);
  };

  const columns: Column<Row>[] = [
    { key: 'roll', header: 'Student ID', sort: r => r.roll, render: r => <span className="num font-semibold">{r.roll}</span> },
    { key: 'name', header: 'Name', sort: r => r.name, render: r => <span className="whitespace-nowrap font-medium">{r.name}</span> },
    { key: 'dept', header: 'Department', sort: r => r.dept, render: r => r.dept },
    { key: 'year', header: 'Year', sort: r => r.year, render: r => <span className="whitespace-nowrap">{YEAR_LABEL[r.year]}</span> },
    { key: 'hostel', header: 'Hostel', sort: r => r.hostel, render: r => <span className="whitespace-nowrap">{r.hostel}</span> },
    { key: 'room', header: 'Room', sort: r => r.room, render: r => <span className="num">{r.room}</span> },
    { key: 'phone', header: 'Phone', render: r => <span className="num whitespace-nowrap text-body">{r.phone}</span> },
    { key: 'joined', header: 'Joined', sort: r => r.joined, render: r => <span className="whitespace-nowrap text-body">{fmtDate(r.joined)}</span> },
    { key: 'status', header: 'Status', sort: r => (r.active ? 0 : 1), render: r => <StatusPill status={r.active ? 'Active' : 'Inactive'} /> },
    { key: 'paid', header: 'Total paid', align: 'right', sort: r => r.paid, render: r => <span className="font-semibold">{inr(r.paid)}</span> },
  ];

  return (
    <div>
      <PageHeader title={keeps ? 'Student management' : 'Hostel students'} subtitle={keeps ? 'The hostel register: who stays where, and what has been received from each student' : 'The hostel register the Warden keeps, and what you have received from each student'}>
        {keeps && <Button icon={<UserPlus />} onClick={openNew}>Add student</Button>}
      </PageHeader>

      <div className="five-up">
        <Stat tone="brand" label="Students on the register" value={rows.length} sub={`${active} active · ${rows.length - active} inactive`} icon={<Users />} />
        {HOSTELS.map(h => {
          const inHostel = rows.filter(r => r.hostel === h);
          return <Stat key={h} tone="sky" label={h} value={inHostel.filter(r => r.active).length} sub={`${inHostel.length} on the register`} icon={<BedDouble />} />;
        })}
        <Stat tone="leaf" solid label="Received from students" value={inr(totalCollected)} sub={`${s.collections.length} ${s.collections.length === 1 ? 'receipt' : 'receipts'} issued`} icon={<HandCoins />} />
      </div>

      <Card className="mt-4">
        <CardTitle title="Hostel register" note="Select a student to see every receipt issued to them" />
        <DataTable
          rows={shown}
          columns={columns}
          rowKey={r => r.id}
          pageSize={10}
          placeholder="Search by ID, name, room or phone"
          search={r => `${r.roll} ${r.name} ${r.dept} ${r.hostel} ${r.room} ${r.phone}`}
          onRowClick={r => setDetailId(r.id)}
          toolbar={<>
            <Select aria-label="Filter by hostel" className="!w-auto !py-2.5 text-sm" value={hostel} onChange={e => setHostel(e.target.value)}>
              <option value="All">All hostels</option>
              {HOSTELS.map(h => <option key={h}>{h}</option>)}
            </Select>
            <Select aria-label="Filter by status" className="!w-auto !py-2.5 text-sm" value={status} onChange={e => setStatus(e.target.value)}>
              <option value="All">Active and inactive</option>
              <option>Active</option>
              <option>Inactive</option>
            </Select>
          </>}
          empty={rows.length === 0
            ? <Empty icon={<Users />} title="The hostel register is empty" body={keeps ? 'Add the first student. The Hostel accountant then records what each student pays.' : 'Students appear here once the Warden adds them to the register.'}>{keeps && <Button icon={<UserPlus />} onClick={openNew}>Add student</Button>}</Empty>
            : <Empty icon={<Users />} title="No student matches" body="Try a different name, room or hostel." />}
        />
      </Card>

      {/* add or edit */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editId ? 'Edit student details' : 'Add student'} note={editId ? 'Changes are recorded in the audit trail.' : 'New hostel admission for this financial year.'}
        footer={<>
          <Button variant="soft" onClick={() => setFormOpen(false)}>Cancel</Button>
          <Button icon={editId ? <Pencil /> : <Plus />} onClick={save}>{editId ? 'Save changes' : 'Add student'}</Button>
        </>}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Student ID" hint="College roll number, for example 26CS131"><Input value={form.roll} onChange={e => set('roll', e.target.value)} placeholder="26CS131" /></Field>
          <Field label="Student name"><Input value={form.name} onChange={e => set('name', e.target.value)} placeholder="Full name" /></Field>
          <Field label="Department">
            <Select value={form.dept} onChange={e => set('dept', e.target.value)}>
              {(DEPARTMENTS.includes(form.dept) ? DEPARTMENTS : [form.dept, ...DEPARTMENTS]).map(d => <option key={d}>{d}</option>)}
            </Select>
          </Field>
          <Field label="Year of study">
            <Select value={form.year} onChange={e => set('year', Number(e.target.value) as 1 | 2 | 3 | 4)}>
              {[1, 2, 3, 4].map(y => <option key={y} value={y}>{YEAR_LABEL[y]}</option>)}
            </Select>
          </Field>
          <Field label="Hostel name">
            <Select value={form.hostel} onChange={e => set('hostel', e.target.value)}>
              {(HOSTELS.includes(form.hostel) ? HOSTELS : [form.hostel, ...HOSTELS]).map(h => <option key={h}>{h}</option>)}
            </Select>
          </Field>
          <Field label="Room number"><Input value={form.room} onChange={e => set('room', e.target.value)} placeholder="A-104" /></Field>
          <Field label="Contact number"><Input inputMode="numeric" maxLength={10} className="num" value={form.phone} onChange={e => set('phone', e.target.value.replace(/\D/g, ''))} placeholder="10-digit mobile number" /></Field>
          <Field label="Hostel joining date"><Input type="date" max={s.today} value={form.joined} onChange={e => set('joined', e.target.value)} /></Field>
        </div>
        <div className="mt-4 flex items-center gap-3 rounded-2xl bg-ground px-4 py-3.5">
          <div className="min-w-0">
            <div className="text-[14px] font-semibold">{form.active ? 'Active in the hostel' : 'Inactive'}</div>
            <div className="text-[12.5px] text-body">{form.active ? 'Counted in the hostel strength.' : 'Has left the hostel. The receipts already issued are kept.'}</div>
          </div>
          <div className="ml-auto"><Toggle on={form.active} onChange={v => set('active', v)} label="Active in the hostel" /></div>
        </div>
      </Modal>

      {/* student detail */}
      <Modal wide open={!!detail} onClose={() => setDetailId(null)} title={detail?.name ?? ''} note={detail ? `${detail.roll} · ${detail.hostel} · Room ${detail.room}` : undefined}
        footer={detail && <>
          {keeps && <Button variant="soft" icon={<Pencil />} onClick={() => { const st = detail; setDetailId(null); openEdit(st); }}>Edit details</Button>}
          {records && <Button icon={<HandCoins />} onClick={() => nav(`/hostel-accountant/receipts?new=1&student=${encodeURIComponent(detail.id)}`)}>New receipt for this student</Button>}
          {!keeps && !records && <Button variant="soft" onClick={() => setDetailId(null)}>Close</Button>}
        </>}>
        {detail && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              <div className="rounded-tile bg-leaf p-5 text-white">
                <div className="text-[13px] font-semibold text-white/90">Total paid</div>
                <div className="num mt-1 font-display text-[30px] font-semibold leading-none tracking-tight">{inr(detail.paid)}</div>
                <div className="mt-2 text-xs text-white/90">{history.length === 0 ? 'No receipts yet' : `${history.length} ${history.length === 1 ? 'receipt' : 'receipts'} · last on ${fmtDate(history[0].date)}`}</div>
              </div>
              <div className="rounded-tile bg-ground p-5">
                <div className="mb-3 flex items-center gap-2">
                  <span className="font-display text-[15px] font-semibold">Profile</span>
                  <span className="ml-auto"><StatusPill status={detail.active ? 'Active' : 'Inactive'} /></span>
                </div>
                <KeyValue items={[
                  ['Student ID', <span className="num">{detail.roll}</span>],
                  ['Department', detail.dept],
                  ['Year of study', YEAR_LABEL[detail.year]],
                  ['Hostel', detail.hostel],
                  ['Room number', <span className="num">{detail.room}</span>],
                  ['Contact number', <span className="num">{detail.phone}</span>],
                  ['Joined the hostel', fmtDate(detail.joined)],
                ]} />
              </div>
            </div>
            <div className="lg:col-span-7">
              <div className="mb-2.5 font-display text-[15px] font-semibold">Receipts from this student</div>
              {history.length === 0 ? (
                <div className="rounded-tile bg-ground">
                  <Empty icon={<HandCoins />} title="No receipts yet" body="Record the first receipt from this student and it appears here." />
                </div>
              ) : (
                <div>
                  <div className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_auto] gap-3 rounded-xl bg-ground px-3.5 py-2.5 text-[11.5px] font-bold uppercase tracking-wider text-mute">
                    <span>Receipt no · date</span><span>Description · receipt head</span><span className="text-right">Amount</span>
                  </div>
                  <ul>
                    {history.map(c => (
                      <li key={c.id} className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_auto] items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13.5px] transition hover:bg-[#FAF9FD]">
                        <span className="min-w-0"><span className="num block truncate font-semibold">{c.receiptNo}</span><span className="block text-[12.5px] text-body">{fmtDate(c.date)}</span></span>
                        <span className="min-w-0"><span className="block truncate">{c.description}</span><span className="block truncate text-[12.5px] text-body">{receiptHeadName(s, c.headId ?? HOSTEL_FEES_HEAD)} · {c.mode}</span></span>
                        <span className="num whitespace-nowrap text-right font-semibold">{inr(c.amount)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-1 flex items-baseline gap-3 rounded-xl bg-leaf-tint px-3.5 py-3">
                    <span className="text-[13.5px] font-semibold">Total paid</span>
                    <span className="text-[12.5px] text-body">{history.length} {history.length === 1 ? 'receipt' : 'receipts'}</span>
                    <span className="num ml-auto font-display text-[16px] font-semibold">{inr(detail.paid)}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
