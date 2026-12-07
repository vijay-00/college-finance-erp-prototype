import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BedDouble, CalendarDays, Check, HandCoins, Landmark, Plus, ReceiptText, Search, UserCheck, Users } from 'lucide-react';
import { useStore } from '../../lib/store';
import { collectionTotal } from '../../lib/selectors';
import { MONTHS, fmtDate, fyMonthIndex, inr, pct } from '../../lib/format';
import { ROLE_PERSON, type Collection, type Student } from '../../lib/types';
import { PageHeader } from '../../layout/PageHeader';
import { Button, Card, CardTitle, DataTable, Empty, Field, Input, Modal, MoneyInput, Pill, Select, Stat, StatusPill, Tabs, cx, report, toast, type Column } from '../../ui';

const HOSTELS = ['Boys Hostel A', 'Boys Hostel B', 'Girls Hostel'];
const MODES = ['Cash', 'UPI', 'Bank transfer', 'Cheque'];
type View = 'receipts' | 'hostel' | 'student';

// ───────── amount in words, Indian numbering (lakh, crore) ─────────
const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const twoDigits = (n: number) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : ''));
const threeDigits = (n: number) => [n >= 100 ? `${ONES[Math.floor(n / 100)]} hundred` : '', n % 100 ? twoDigits(n % 100) : ''].filter(Boolean).join(' and ');
function numberWords(n: number): string {
  if (n === 0) return 'zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;
  if (crore) parts.push(`${numberWords(crore)} crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} thousand`);
  if (rest) parts.push(threeDigits(rest));
  return parts.join(' ');
}
/** 55000 → "Rupees fifty-five thousand only". */
const rupeesInWords = (amount: number) => `Rupees ${numberWords(Math.abs(Math.round(amount)))} only`;

const monthLabel = (iso: string) => `${MONTHS[fyMonthIndex(iso)]} ${iso.slice(0, 4)}`;

interface ReceiptRow extends Collection { student?: Student; name: string; roll: string; hostel: string; room: string }

/** Search-and-pick for the paying student: roll number, name, hostel and room in every option. */
function StudentPicker({ students, value, onChange }: { students: Student[]; value: string; onChange: (id: string) => void }) {
  const [q, setQ] = useState('');
  const selected = students.find(x => x.id === value);
  const matches = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = needle ? students.filter(x => `${x.roll} ${x.name} ${x.hostel} ${x.room}`.toLowerCase().includes(needle)) : students;
    return [...list].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  }, [students, q]);

  if (selected) {
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-leaf-tint px-4 py-3">
        <span className="grid h-10 w-10 flex-none place-items-center rounded-[14px] bg-leaf text-white"><Check className="h-4 w-4" /></span>
        <div className="min-w-0">
          <div className="truncate text-[14.5px] font-semibold">{selected.name}</div>
          <div className="truncate text-[12.5px] text-body"><span className="num">{selected.roll}</span> · {selected.hostel} · Room <span className="num">{selected.room}</span></div>
        </div>
        <button type="button" className="ml-auto flex-none text-[13px] font-semibold text-brand" onClick={() => { setQ(''); onChange(''); }}>Change</button>
      </div>
    );
  }
  return (
    <div className="rounded-2xl bg-ground p-2">
      <div className="flex items-center gap-2 rounded-xl bg-white px-3.5 py-2.5">
        <Search className="h-4 w-4 flex-none text-body" />
        <input autoFocus aria-label="Search student" className="w-full bg-transparent text-[14.5px] outline-none placeholder:text-mute" placeholder="Search by roll number, name, hostel or room" value={q} onChange={e => setQ(e.target.value)} />
      </div>
      <div className="scroll-thin mt-1.5 max-h-[188px] overflow-y-auto">
        {matches.length === 0 && <div className="px-3 py-5 text-center text-[13px] text-body">No student matches. Add the student in Student management first.</div>}
        {matches.map(x => (
          <button key={x.id} type="button" onClick={() => onChange(x.id)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-white">
            <span className="num w-[78px] flex-none text-[13px] font-semibold text-ink">{x.roll}</span>
            <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{x.name}</span>
            {!x.active && <StatusPill status="Inactive" />}
            <span className="flex-none whitespace-nowrap text-[12.5px] text-body">{x.hostel} · <span className="num">{x.room}</span></span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ReceiptLine({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-4 py-2">
      <span className="w-[132px] flex-none text-[12.5px] font-semibold text-mute">{label}</span>
      <span className="min-w-0 flex-1 text-[14.5px] font-medium text-ink">{children}</span>
    </div>
  );
}

export default function Collections() {
  const s = useStore();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();

  const [view, setView] = useState<View>('receipts');
  const [hostel, setHostel] = useState('All');
  const [open, setOpen] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [amount, setAmount] = useState(0);
  const [mode, setMode] = useState(MODES[0]);
  const [description, setDescription] = useState('Hostel fee');
  const [receipt, setReceipt] = useState<{ id: string; fresh: boolean } | null>(null);

  const openNew = (preselect = '') => {
    setStudentId(preselect); setAmount(0); setMode(MODES[0]); setDescription('Hostel fee'); setOpen(true);
  };

  // deep links: ?new=1 opens the form, ?student=<id> picks the student
  useEffect(() => {
    if (params.get('new') !== '1') return;
    const sid = params.get('student') ?? '';
    openNew(useStore.getState().students.some(x => x.id === sid) ? sid : '');
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const rows: ReceiptRow[] = useMemo(() => {
    const byId = new Map(s.students.map(x => [x.id, x]));
    return s.collections.map(c => {
      const st = byId.get(c.studentId);
      return { ...c, student: st, name: st?.name ?? '—', roll: st?.roll ?? '—', hostel: st?.hostel ?? '—', room: st?.room ?? '—' };
    }).reverse();
  }, [s.collections, s.students]);
  const shown = useMemo(() => (hostel === 'All' ? rows : rows.filter(r => r.hostel === hostel)), [rows, hostel]);

  const total = collectionTotal(s);
  const thisMonth = rows.filter(r => r.date.slice(0, 7) === s.today.slice(0, 7));
  const paidIds = useMemo(() => new Set(s.collections.map(c => c.studentId)), [s.collections]);
  const activeStudents = s.students.filter(x => x.active);
  const activePaid = activeStudents.filter(x => paidIds.has(x.id)).length;

  const byHostel = useMemo(() => HOSTELS.map(h => {
    const mine = rows.filter(r => r.hostel === h);
    const students = s.students.filter(x => x.hostel === h);
    return { hostel: h, students: students.length, paid: students.filter(x => paidIds.has(x.id)).length, receipts: mine.length, amount: mine.reduce((a, r) => a + r.amount, 0) };
  }), [rows, s.students, paidIds]);
  const byMode = useMemo(() => {
    const m = new Map<string, { receipts: number; amount: number }>();
    rows.forEach(r => { const x = m.get(r.mode) ?? { receipts: 0, amount: 0 }; x.receipts++; x.amount += r.amount; m.set(r.mode, x); });
    return [...m.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.amount - a.amount);
  }, [rows]);
  const byStudent = useMemo(() => s.students.map(st => {
    const mine = rows.filter(r => r.studentId === st.id);
    return { ...st, receipts: mine.length, paid: mine.reduce((a, r) => a + r.amount, 0), last: mine[0]?.date ?? '' };
  }), [rows, s.students]);

  const save = () => {
    if (!Number.isInteger(amount)) { toast('Enter the amount in whole rupees.', 'error'); return; }
    const res = useStore.getState().recordCollection({ studentId, amount, mode, description });
    if (report(res, 'Collection recorded and receipt issued') && res.ok) {
      setOpen(false);
      if (res.id) setReceipt({ id: res.id, fresh: true });
    }
  };

  const shownReceipt = receipt ? rows.find(r => r.id === receipt.id) : undefined;

  const columns: Column<ReceiptRow>[] = [
    { key: 'receiptNo', header: 'Receipt no', sort: r => r.receiptNo, render: r => <span className="num whitespace-nowrap font-semibold">{r.receiptNo}</span> },
    { key: 'date', header: 'Date', sort: r => r.date, render: r => <span className="whitespace-nowrap text-body">{fmtDate(r.date)}</span> },
    { key: 'student', header: 'Student', sort: r => r.name, render: r => <span className="whitespace-nowrap"><span className="font-medium">{r.name}</span> <span className="num text-[12.5px] text-mute">{r.roll}</span></span> },
    { key: 'hostel', header: 'Hostel', sort: r => r.hostel, render: r => <span className="whitespace-nowrap">{r.hostel}</span> },
    { key: 'room', header: 'Room', sort: r => r.room, render: r => <span className="num">{r.room}</span> },
    { key: 'description', header: 'Description', render: r => r.description },
    { key: 'mode', header: 'Mode', sort: r => r.mode, render: r => <Pill>{r.mode}</Pill> },
    { key: 'amount', header: 'Amount', align: 'right', sort: r => r.amount, render: r => <span className="font-semibold">{inr(r.amount)}</span> },
  ];
  type StudentRow = (typeof byStudent)[number];
  const studentColumns: Column<StudentRow>[] = [
    { key: 'roll', header: 'Student ID', sort: r => r.roll, render: r => <span className="num font-semibold">{r.roll}</span> },
    { key: 'name', header: 'Name', sort: r => r.name, render: r => <span className="whitespace-nowrap font-medium">{r.name}</span> },
    { key: 'hostel', header: 'Hostel', sort: r => r.hostel, render: r => <span className="whitespace-nowrap">{r.hostel}</span> },
    { key: 'room', header: 'Room', sort: r => r.room, render: r => <span className="num">{r.room}</span> },
    { key: 'receipts', header: 'Receipts', align: 'right', sort: r => r.receipts, render: r => r.receipts },
    { key: 'last', header: 'Last payment', sort: r => r.last, render: r => <span className="whitespace-nowrap text-body">{r.last ? fmtDate(r.last) : 'Not paid yet'}</span> },
    { key: 'paid', header: 'Total paid', align: 'right', sort: r => r.paid, render: r => <span className={cx('font-semibold', r.paid === 0 && 'text-mute')}>{inr(r.paid)}</span> },
  ];

  return (
    <div>
      <PageHeader title="Hostel collections" subtitle="Hostel fees received from students. Every collection issues a numbered receipt and is posted to the hostel account.">
        <Button icon={<Plus />} onClick={() => openNew()}>Record collection</Button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="leaf" solid label="Total collection" value={inr(total)} sub={`Since 1 April · FY ${s.fy}`} icon={<HandCoins />} />
        <Stat tone="leaf" label={`This month · ${monthLabel(s.today)}`} value={inr(thisMonth.reduce((a, r) => a + r.amount, 0))} sub={`${thisMonth.length} ${thisMonth.length === 1 ? 'receipt' : 'receipts'}`} icon={<CalendarDays />} />
        <Stat tone="sky" label="Receipts issued" value={rows.length} sub={rows.length ? `Latest ${rows[0].receiptNo}` : 'No receipts issued yet'} icon={<ReceiptText />} />
        <Stat tone="sky" label="Students who have paid" value={`${activePaid} of ${activeStudents.length}`} sub={activeStudents.length - activePaid === 0 ? 'Every active student has paid' : `${activeStudents.length - activePaid} active ${activeStudents.length - activePaid === 1 ? 'student has' : 'students have'} not paid yet`} icon={<UserCheck />} />
      </div>

      <div className="mt-5">
        <Tabs<View> value={view} onChange={setView} tabs={[{ id: 'receipts', label: 'All receipts' }, { id: 'hostel', label: 'By hostel' }, { id: 'student', label: 'By student' }]} />
      </div>

      {view === 'receipts' && (
        <Card className="mt-3">
          <CardTitle title="All collections" note="Newest first. Select a row to open its receipt." />
          <DataTable
            rows={shown}
            columns={columns}
            rowKey={r => r.id}
            pageSize={10}
            placeholder="Search receipt, student or description"
            search={r => `${r.receiptNo} ${r.name} ${r.roll} ${r.hostel} ${r.room} ${r.description} ${r.mode}`}
            onRowClick={r => setReceipt({ id: r.id, fresh: false })}
            toolbar={
              <Select aria-label="Filter by hostel" className="!w-auto !py-2.5 text-sm" value={hostel} onChange={e => setHostel(e.target.value)}>
                <option value="All">All hostels</option>
                {HOSTELS.map(h => <option key={h}>{h}</option>)}
              </Select>
            }
            empty={rows.length === 0
              ? <Empty icon={<HandCoins />} title="No collections recorded yet" body="Record the first hostel fee and its receipt is issued straight away."><Button icon={<Plus />} onClick={() => openNew()}>Record collection</Button></Empty>
              : <Empty icon={<Search />} title="No receipt matches" body="Try a different student, receipt number or hostel." />}
          />
        </Card>
      )}

      {view === 'hostel' && (
        <div className="mt-3 grid grid-cols-12 gap-4">
          <Card className="col-span-12 xl:col-span-8">
            <CardTitle title="Collection by hostel" note="Totals of every receipt issued this financial year" />
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {byHostel.map(h => (
                <div key={h.hostel} className="flex flex-col rounded-tile bg-leaf-tint p-5">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-leaf text-white"><BedDouble className="h-[17px] w-[17px]" /></span>
                    <span className="font-display text-[15.5px] font-semibold">{h.hostel}</span>
                  </div>
                  <div className="num mt-4 font-display text-2xl font-semibold tracking-tight">{inr(h.amount)}</div>
                  <div className="mt-0.5 text-xs text-body">{pct(h.amount, total)}% of all collection</div>
                  <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white">
                    <div className="h-full rounded-full bg-leaf" style={{ width: `${pct(h.amount, total)}%` }} />
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-2 text-[13px]">
                    <div className="rounded-xl bg-white px-3 py-2"><dt className="text-[11.5px] font-semibold text-mute">Receipts</dt><dd className="num font-semibold">{h.receipts}</dd></div>
                    <div className="rounded-xl bg-white px-3 py-2"><dt className="text-[11.5px] font-semibold text-mute">Students paid</dt><dd className="num font-semibold">{h.paid} of {h.students}</dd></div>
                  </dl>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-3 rounded-2xl bg-ground px-5 py-3.5">
              <span className="text-[14px] font-semibold">All hostels</span>
              <span className="text-[13px] text-body">{rows.length} receipts</span>
              <span className="num ml-auto font-display text-lg font-semibold">{inr(total)}</span>
            </div>
          </Card>
          <Card className="col-span-12 xl:col-span-4">
            <CardTitle title="By payment mode" note="How the money was received" />
            {byMode.length === 0 ? <Empty icon={<HandCoins />} title="Nothing collected yet" body="Payment modes appear once receipts are issued." /> : (
              <ul className="space-y-3.5">
                {byMode.map(m => (
                  <li key={m.name}>
                    <div className="mb-1.5 flex items-baseline gap-2 text-[13.5px]">
                      <span className="font-medium">{m.name}</span>
                      <span className="text-xs text-mute">{m.receipts} {m.receipts === 1 ? 'receipt' : 'receipts'}</span>
                      <span className="num ml-auto font-semibold">{inr(m.amount)}</span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-[#EFEDF8]"><div className="h-full rounded-full bg-leaf" style={{ width: `${pct(m.amount, total)}%` }} /></div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {view === 'student' && (
        <Card className="mt-3">
          <CardTitle title="Collection by student" note="Total paid by each student on the hostel register. Select a student to record a collection." />
          <DataTable
            rows={byStudent}
            columns={studentColumns}
            rowKey={r => r.id}
            pageSize={10}
            placeholder="Search by ID, name or room"
            search={r => `${r.roll} ${r.name} ${r.hostel} ${r.room}`}
            onRowClick={r => openNew(r.id)}
            empty={<Empty icon={<Users />} title="No students on the register" body="Add students in Student management, then record their hostel fees here."><Button variant="soft" icon={<Users />} onClick={() => nav('/warden/students')}>Open student management</Button></Empty>}
          />
        </Card>
      )}

      {/* record a collection */}
      <Modal open={open} onClose={() => setOpen(false)} title="Record collection" note="The receipt number is given automatically when you save."
        footer={<>
          <Button variant="soft" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="success" icon={<Check />} disabled={!studentId || !(amount > 0)} onClick={save}>Record and issue receipt</Button>
        </>}>
        <div className="space-y-4">
          <div>
            <span className="mb-1.5 block text-[13px] font-semibold text-body">Student</span>
            <StudentPicker students={s.students} value={studentId} onChange={setStudentId} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Collection date" hint="Collections are always dated today."><Input readOnly tabIndex={-1} value={fmtDate(s.today)} className="cursor-default !text-body focus:!bg-ground focus:!ring-0" /></Field>
            <Field label="Amount"><MoneyInput value={amount} onChange={setAmount} /></Field>
            <Field label="Payment mode">
              <Select value={mode} onChange={e => setMode(e.target.value)}>{MODES.map(m => <option key={m}>{m}</option>)}</Select>
            </Field>
            <Field label="Description"><Input value={description} onChange={e => setDescription(e.target.value)} placeholder="Hostel fee" /></Field>
          </div>
          {amount > 0 && <div className="rounded-2xl bg-leaf-tint px-4 py-3 text-[13.5px] text-ink"><span className="font-semibold">{inr(amount)}</span> · {rupeesInWords(amount)}</div>}
        </div>
      </Modal>

      {/* receipt */}
      <Modal open={!!shownReceipt} onClose={() => setReceipt(null)} title={receipt?.fresh ? 'Receipt issued' : 'Receipt'} note={receipt?.fresh ? 'The amount is now in the hostel account ledger.' : undefined}
        footer={<>
          {receipt?.fresh && <Button variant="soft" icon={<Plus />} onClick={() => { setReceipt(null); openNew(); }}>Record another</Button>}
          <Button onClick={() => setReceipt(null)}>Done</Button>
        </>}>
        {shownReceipt && (
          <div className="rounded-tile bg-ground p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="grid h-11 w-11 flex-none place-items-center rounded-[14px] bg-leaf text-white"><Landmark className="h-[18px] w-[18px]" /></span>
              <div className="min-w-0">
                <div className="font-display text-[16.5px] font-semibold leading-snug">Thanthai Periyar Government Institute of Technology · Hostel</div>
                <div className="text-[12.5px] text-body">Hostel fee receipt</div>
              </div>
              <span className="ml-auto flex-none"><Pill tone="amber">DEMO receipt</Pill></span>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white px-4 py-3">
                <div className="text-[11.5px] font-bold uppercase tracking-wider text-mute">Receipt no</div>
                <div className="num mt-0.5 font-display text-[17px] font-semibold">{shownReceipt.receiptNo}</div>
              </div>
              <div className="rounded-2xl bg-white px-4 py-3">
                <div className="text-[11.5px] font-bold uppercase tracking-wider text-mute">Date</div>
                <div className="num mt-0.5 font-display text-[17px] font-semibold">{fmtDate(shownReceipt.date)}</div>
              </div>
            </div>

            <div className="mt-3 rounded-2xl bg-white px-4 py-2">
              <ReceiptLine label="Received from">{shownReceipt.name}</ReceiptLine>
              <ReceiptLine label="Student ID"><span className="num">{shownReceipt.roll}</span></ReceiptLine>
              <ReceiptLine label="Hostel and room">{shownReceipt.hostel} · Room <span className="num">{shownReceipt.room}</span></ReceiptLine>
              <ReceiptLine label="Towards">{shownReceipt.description}</ReceiptLine>
              <ReceiptLine label="Payment mode">{shownReceipt.mode}</ReceiptLine>
            </div>

            <div className="mt-3 rounded-2xl bg-leaf px-5 py-4 text-white">
              <div className="flex items-baseline gap-3">
                <span className="text-[13px] font-semibold text-white/90">Amount received</span>
                <span className="num ml-auto font-display text-[28px] font-semibold leading-none tracking-tight">{inr(shownReceipt.amount)}</span>
              </div>
              <div className="mt-2 text-[13.5px] text-white/95">{rupeesInWords(shownReceipt.amount)}</div>
            </div>

            <div className="mt-4 flex flex-wrap items-end gap-3 text-[12.5px] text-body">
              <span>Computer-generated demo receipt. No signature is needed.</span>
              <span className="ml-auto text-right">Received by<span className="block font-semibold text-ink">{ROLE_PERSON.WARDEN}, Warden</span></span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
