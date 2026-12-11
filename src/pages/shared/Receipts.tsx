// Receipts: every amount that comes into one account, each under one receipt head and with its supporting document.
// The page works on one account at a time, chosen with the account picker and kept in ?account=<id>.
// The Assistant records for the college accounts and the Warden for the hostel accounts; the Principal and the
// Superintendent read. Underneath, a Block Grant instalment is kept as a sanction (budgets are prepared against it),
// money from a hostel student as a collection (so each student's payments stay known) and anything else as a receipt.
// Money moved in from another account also shows here, read-only.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, BedDouble, Check, Download, FileClock, HandCoins, Info, Landmark, Layers, Paperclip, Pencil, PieChart, Plus, ReceiptText, Search, Tags, Users } from 'lucide-react';
import { useStore, type ReceiptInput, type SanctionInput } from '../../lib/store';
import { ROLE_LABEL, ROLE_PERSON, type Desk, type Fund, type HistoryEvent, type ReceiptHead, type ReceiptUse } from '../../lib/types';
import { BLOCK_GRANT, GRANT_HEAD, HOSTEL_FEES_HEAD, INSTALMENT, MAIN_HOSTEL, RECEIPT_HEAD_SUGGESTIONS, SUGGESTED_RECEIPT_USE } from '../../lib/seed';
import { TRANSFER_HEAD, accountLabel, accountName, advancesDue, bankOf, deskOf, receiptCredit, receiptHeadsFor, receiptHeadsToRecord, receiptRows, receiptsByHead, studentPaid, type ReceiptRow } from '../../lib/selectors';
import { MONTHS, downloadCsv, fmtDate, fyMonthIndex, inr, pct } from '../../lib/format';
import { PageHeader } from '../../layout/PageHeader';
import { AccountPicker, desksOf, keptDesk, useAccountParam } from '../../components/AccountPicker';
import { DoubleEntry, EntryView } from '../../components/DoubleEntry';
import { RECEIPT_USES, UsePicker, receiptSideNote, useTag } from '../../components/HeadUse';
import { Button, Card, CardTitle, Combo, DataTable, Empty, Field, FilePick, Input, KeyValue, Modal, MoneyInput, Pill, SectionTitle, Select, Stat, StatusPill, Tabs, Textarea, Timeline, cx, report, toast, type Column } from '../../ui';
import { Logo } from '../../components/Logo';

type TabId = 'all' | 'recorded' | 'drafts';
type Kind = ReceiptHead['kind'];
/** A receipt that can still be changed: a draft Block Grant instalment or a draft receipt under another head. */
interface Target { source: 'sanction' | 'receipt'; id: string }

const MODES = ['Cash', 'UPI', 'Bank transfer', 'Cheque'];
const OTHER_MODES = [...MODES, 'Demand draft'];
/** The Block Grant comes in four instalments a year. `Sanction.quarter` holds the instalment number. */
const INSTALMENTS = [1, 2, 3, 4] as const;
const ORDINAL: Record<number, string> = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th' };
const REF_TYPE: Record<ReceiptRow['source'], string> = { sanction: 'Sanction', collection: 'Collection', receipt: 'Receipt', transfer: 'Transfer' };
/** What a head tile says under the head's name. The last one is the line for money moved in from other accounts. */
const KIND_LABEL: Record<string, string> = { grant: 'Block Grant instalments', fees: 'Collected from students', other: 'Other receipts', transfer: 'Moved in, not a new receipt' };
/** Suggested hostel heads that are normally collected from a student, so the box starts ticked for them. */
const STUDENT_HEADS = ['Mess charges', 'Caution deposit', 'Fines'];

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const monthLabel = (iso: string) => `${MONTHS[fyMonthIndex(iso)]} ${iso.slice(0, 4)}`;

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

/** Everything the three kinds of receipt form can hold. Only the fields of the chosen head's kind are used. */
interface Form {
  /** The account the money is received into. Starts on the account the page shows; can be changed in the form. */
  fund: Fund;
  headId: string; amount: number; document?: string; date: string; mode: string; refNo: string; description: string;
  quarter: 1 | 2 | 3 | 4; department: string; remarks: string; studentId: string; from: string;
}
const blank = (today: string, desk: Desk, fund: Fund, headId: string, studentId = '', instalment: 1 | 2 | 3 | 4 = 1): Form => ({
  fund, headId, amount: 0, document: undefined, date: today, mode: desk === 'COLLEGE' ? 'Bank transfer' : 'Cash', refNo: '', description: '',
  quarter: instalment, department: 'Higher Education Department', remarks: '', studentId, from: '',
});

/** A value the desk can see but not change. */
const ReadOnly = ({ children }: { children: ReactNode }) => <div className="rounded-2xl bg-ground px-4 py-3 text-[14.5px] text-body">{children}</div>;
/** Label for a control that is not a plain input (so a click on the label does not trigger it). */
function Labelled({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <div className={className}><div className="mb-1.5 text-[13px] font-semibold text-body">{label}</div>{children}</div>;
}
const Quiet = ({ children }: { children: ReactNode }) => <span className="font-sans text-[12.5px] font-normal text-mute">{children}</span>;

/** The supporting document of a receipt. Never compulsory, but always asked for. */
function DocumentField({ value, onChange, label }: { value?: string; onChange: (name?: string) => void; label: string }) {
  return (
    <Labelled label="Supporting document" className="sm:col-span-2">
      <FilePick value={value} onChange={onChange} label={label} />
      <span className="mt-1 block text-xs text-mute">{value ? 'Kept with this receipt and in the document register.' : 'Nothing attached yet. Every receipt is expected to carry its supporting document, so attach it when you have it.'}</span>
    </Labelled>
  );
}

function SlipLine({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-4 py-2">
      <span className="w-[132px] flex-none text-[12.5px] font-semibold text-mute">{label}</span>
      <span className="min-w-0 flex-1 text-[14.5px] font-medium text-ink">{children}</span>
    </div>
  );
}

export default function Receipts() {
  const s = useStore();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const role = s.role;

  // The one account the page is about, kept in ?account=<id>. A desk sees the accounts of its own office (the Principal both).
  const [fund, setFund] = useAccountParam();
  const desk = deskOf(s, fund);
  const isGrant = fund === BLOCK_GRANT;
  const isHostel = desk === 'HOSTEL';
  // Only the desk that keeps the account records in it: the Assistant on college accounts, the Hostel accountant on hostel accounts.
  const canRecord = keptDesk(role) === desk;
  const account = accountLabel(s, fund);
  const ownerDesk = ROLE_LABEL[desk === 'COLLEGE' ? 'ACCOUNTANT' : 'HOSTEL_ACCOUNTANT'];

  const [tab, setTab] = useState<TabId>('all');
  const [headFilter, setHeadFilter] = useState('all');
  const [studentView, setStudentView] = useState<'student' | 'hostel'>('student');
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [edit, setEdit] = useState<Target | null>(null);
  const [form, setForm] = useState<Form>(() => blank(s.today, desk, fund, ''));
  const [confirm, setConfirm] = useState<Target | null>(null);
  const [slip, setSlip] = useState<{ id: string; fresh: boolean } | null>(null);
  // The add-head dialog, opened from the page or from inside the receipt form.
  const [headOpen, setHeadOpen] = useState<null | 'page' | 'form'>(null);
  const [newHead, setNewHead] = useState<{ name: string; fromStudents: boolean; use: ReceiptUse | '' }>({ name: '', fromStudents: false, use: '' });

  // ───────── figures ─────────
  // Heads that can be used on this account: the heads of its office; the government grant head only on the Block Grant account.
  const heads = useMemo(() => receiptHeadsFor(s, fund), [s, fund]);
  const rows = useMemo(() => receiptRows(s, fund), [s, fund]);
  // Totals by head, plus one line for money moved in from other accounts when there is any.
  // A head that does not fit this account is left out unless something was received or drafted under it.
  const byHead = useMemo(() => {
    const fit = new Set(receiptHeadsToRecord(s, fund).map(h => h.id));
    const used = new Set(rows.map(r => r.headId));
    return receiptsByHead(s, fund).filter(h => h.headId === TRANSFER_HEAD || fit.has(h.headId) || used.has(h.headId));
  }, [s, fund, rows]);
  const posted = rows.filter(r => r.status === 'Posted');
  const drafts = rows.filter(r => r.status === 'Draft');
  // Money moved in from the college's other accounts is not a receipt: it has its own tile and stays out of the total.
  const movedIn = byHead.find(h => h.headId === TRANSFER_HEAD)?.amount ?? 0;
  const postedReceipts = posted.filter(r => r.source !== 'transfer');
  const total = sum(byHead.filter(h => h.headId !== TRANSFER_HEAD).map(h => h.amount));
  // The head the second tile is about: the grant on the Block Grant account, hostel fees on a hostel account,
  // and on any other college account the head with the most money received.
  const main = isGrant ? byHead.find(h => h.headId === GRANT_HEAD)
    : isHostel ? byHead.find(h => h.headId === HOSTEL_FEES_HEAD)
      : byHead.filter(h => h.headId !== TRANSFER_HEAD && h.amount > 0).sort((a, b) => b.amount - a.amount)[0];
  const others = byHead.filter(h => h.headId !== main?.headId && h.headId !== TRANSFER_HEAD);
  const othersCount = sum(others.map(h => h.count));
  const thisMonth = posted.filter(r => r.date.slice(0, 7) === s.today.slice(0, 7));
  const activeHead = byHead.some(h => h.headId === headFilter) ? headFilter : 'all';
  const activeHeadName = byHead.find(h => h.headId === activeHead)?.name;
  const shown = rows.filter(r => (tab === 'all' || (tab === 'recorded' ? r.status === 'Posted' : r.status === 'Draft')) && (activeHead === 'all' || r.headId === activeHead));
  const voucherOf = (r: ReceiptRow) => s.journals.find(j => j.refType === REF_TYPE[r.source] && j.refId === r.id)?.voucherNo;
  const numberOf = (r: ReceiptRow) => (r.source === 'sanction' ? voucherOf(r) ?? '' : r.receiptNo);

  // Block Grant, instalment by instalment (Block Grant account only)
  const grantPosted = s.sanctions.filter(x => x.status === 'Posted');
  const grantDrafts = s.sanctions.filter(x => x.status === 'Draft');
  const instalmentsReceived = new Set(grantPosted.map(x => x.quarter)).size;

  // collected from students into this account (hostel accounts only)
  const collections = useMemo(() => s.collections.filter(c => (c.fund ?? MAIN_HOSTEL) === fund), [s.collections, fund]);
  const paidIds = useMemo(() => new Set(collections.map(c => c.studentId)), [collections]);
  const activeStudents = s.students.filter(x => x.active);
  const activePaid = activeStudents.filter(x => paidIds.has(x.id)).length;
  const collected = sum(collections.map(c => c.amount));
  const byStudent = useMemo(() => s.students.map(st => {
    const mine = collections.filter(c => c.studentId === st.id);
    return { ...st, receipts: mine.length, paid: sum(mine.map(c => c.amount)), last: mine.map(c => c.date).sort().pop() ?? '' };
  }), [s.students, collections]);
  const byHostel = useMemo(() => [...new Set(s.students.map(x => x.hostel))].sort().map(h => {
    const students = s.students.filter(x => x.hostel === h);
    const ids = new Set(students.map(x => x.id));
    const mine = collections.filter(c => ids.has(c.studentId));
    return { hostel: h, students: students.length, paid: students.filter(x => paidIds.has(x.id)).length, receipts: mine.length, amount: sum(mine.map(c => c.amount)) };
  }), [s.students, collections, paidIds]);
  const byMode = useMemo(() => {
    const m = new Map<string, { receipts: number; amount: number }>();
    collections.forEach(c => { const x = m.get(c.mode) ?? { receipts: 0, amount: 0 }; x.receipts++; x.amount += c.amount; m.set(c.mode, x); });
    return [...m.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.amount - a.amount);
  }, [collections]);

  // ───────── the receipt form ─────────
  // The form has its own account ("Received into"), so a receipt can go into any account of the desk without leaving the form.
  // It offers the heads that fit that account; a draft keeps its own head even if it would not be offered today.
  const formAccount = accountLabel(s, form.fund);
  const formHeads = useMemo(() => {
    const fit = receiptHeadsToRecord(s, form.fund);
    const own = edit ? receiptHeadsFor(s, form.fund).find(h => h.id === form.headId && !fit.some(x => x.id === h.id)) : undefined;
    return own ? [...fit, own] : fit;
  }, [s, form.fund, form.headId, edit]);
  const formHead = formHeads.find(h => h.id === form.headId);
  const kind: Kind | undefined = formHead?.kind;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => ({ ...f, [k]: v }));
  /** Changing the account keeps the head when it fits the new account, and otherwise picks the first head that does. */
  const setFormFund = (id: Fund) => setForm(f => {
    const fit = receiptHeadsToRecord(useStore.getState(), id);
    // a draft stays the kind of receipt it is; a new receipt can become any kind the account takes
    const allowed = edit?.source === 'receipt' ? fit.filter(h => h.kind === 'other') : fit;
    const head = allowed.find(h => h.id === f.headId) ?? allowed[0];
    return { ...f, fund: id, headId: head?.id ?? '' };
  });
  // Double entry: the head and amount of the form are the credit side; the chosen account is debited for the desk.
  const entryPanel = formHead && (
    <DoubleEntry what="receipt" amount={form.amount}
      debit={{ account: accountName(s, bankOf(s, form.fund)), note: 'Money comes into this account' }}
      credit={{ account: formHead.use ? `${formHead.name} · ${accountName(s, receiptCredit(s, form.fund, formHead))}` : accountName(s, formHead.account), note: receiptSideNote(formHead.use) }} />
  );
  // an advance is paid back by someone who owes one: offer those people, with what each still owes
  const owing = useMemo(() => formHead?.use === 'recovery' ? advancesDue(s, deskOf(s, form.fund)).filter(r => r.due > 0) : [], [s, formHead, form.fund]);
  const editing = !!edit;
  const formStudent = s.students.find(x => x.id === form.studentId);
  const studentOptions = useMemo(() => s.students.filter(x => x.active || x.id === form.studentId).sort((a, b) => a.name.localeCompare(b.name)), [s.students, form.studentId]);
  const modeOptions = (list: string[]) => (list.includes(form.mode) ? list : [form.mode, ...list]);
  const sameInstalment = grantPosted.filter(x => x.quarter === form.quarter && !(edit?.source === 'sanction' && edit.id === x.id));

  const openNew = (headId?: string, studentId = '') => {
    const st = useStore.getState();
    const list = receiptHeadsToRecord(st, fund);
    // A student can only pay under a head that is collected from students (hostel accounts), hostel fees unless another is asked for.
    const student = isHostel && st.students.some(x => x.id === studentId) ? studentId : '';
    const fees = list.filter(h => h.kind === 'fees');
    const start = student
      ? fees.find(h => h.id === headId) ?? fees.find(h => h.id === HOSTEL_FEES_HEAD) ?? fees[0] ?? list[0]
      : list.find(h => h.id === headId) ?? list.find(h => h.id === activeHead) ?? list[0];
    // A new Block Grant receipt starts on the first instalment that has nothing against it yet.
    const next = INSTALMENTS.find(n => !st.sanctions.some(x => x.quarter === n)) ?? 4;
    setDetailKey(null);
    setEdit(null);
    setForm(blank(st.today, desk, fund, start?.id ?? '', student, next));
    setFormOpen(true);
  };
  const openEdit = (r: ReceiptRow) => {
    if (r.source === 'sanction') {
      const x = s.sanctions.find(y => y.id === r.id);
      if (!x) return;
      setEdit({ source: 'sanction', id: x.id });
      setForm({ ...blank(s.today, desk, BLOCK_GRANT, GRANT_HEAD), quarter: x.quarter, refNo: x.refNo, date: x.date, department: x.department, amount: x.amount, document: x.document, remarks: x.remarks });
    } else if (r.source === 'receipt') {
      const x = s.receipts.find(y => y.id === r.id);
      if (!x) return;
      setEdit({ source: 'receipt', id: x.id });
      setForm({ ...blank(s.today, desk, x.fund, x.headId), from: x.from, amount: x.amount, date: x.date, mode: x.mode, refNo: x.refNo, description: x.description, document: x.document });
    } else return; // student receipts and transfers are recorded at once and cannot be edited
    setDetailKey(null);
    setFormOpen(true);
  };
  // Changing the account starts the page afresh on it.
  const pickAccount = (id: Fund) => { setFund(id); setHeadFilter('all'); setDetailKey(null); };

  // Deep links: ?new=1 opens the form, ?head=<headId> picks the receipt head, ?student=<id> picks the paying student.
  // ?account=<id> says which account and stays in the address when the others are taken out.
  useEffect(() => {
    if (params.get('new') !== '1') return;
    if (canRecord) openNew(params.get('head') ?? undefined, params.get('student') ?? '');
    const rest = new URLSearchParams(params);
    ['new', 'head', 'student'].forEach(k => rest.delete(k));
    setParams(rest, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const keepDocument = (name: string, category: string, linkedTo: string) => {
    const up = s.uploadDocument(name, category, linkedTo);
    if (!up.ok) toast(up.error, 'error');
  };
  const checkCommon = (): boolean => {
    if (!formHead) { toast('Choose a receipt head.', 'error'); return false; }
    if (!Number.isInteger(form.amount)) { toast('Enter the amount in whole rupees.', 'error'); return false; }
    return true;
  };

  const saveGrant = (thenRecord: boolean) => {
    if (!checkCommon()) return;
    if (!form.date) { toast('Enter the date of the sanction order.', 'error'); return; }
    if (form.date > s.today) { toast('The order date cannot be after today.', 'error'); return; }
    if (!form.department.trim()) { toast('Enter the government department that issued the order.', 'error'); return; }
    const editId = edit?.source === 'sanction' ? edit.id : undefined;
    const before = editId ? s.sanctions.find(x => x.id === editId)?.document : undefined;
    const input: SanctionInput = { quarter: form.quarter, refNo: form.refNo.trim(), date: form.date, department: form.department.trim(), amount: form.amount, contra: form.amount, document: form.document, remarks: form.remarks.trim() };
    const res = s.saveSanction(input, editId);
    if (!res.ok) { report(res, ''); return; }
    const id = res.id ?? editId;
    if (!id) return;
    if (input.document && input.document !== before) keepDocument(input.document, 'Government Sanction Orders', input.refNo);
    setFormOpen(false);
    if (thenRecord) setConfirm({ source: 'sanction', id });
    else toast(editId ? 'Draft updated' : 'Receipt saved as a draft');
  };
  const saveOther = (thenRecord: boolean) => {
    if (!checkCommon()) return;
    if (!form.date) { toast('Enter the date the money was received.', 'error'); return; }
    if (form.date > s.today) { toast('The receipt date cannot be after today.', 'error'); return; }
    const editId = edit?.source === 'receipt' ? edit.id : undefined;
    const before = editId ? s.receipts.find(x => x.id === editId)?.document : undefined;
    const input: ReceiptInput = { fund: form.fund, headId: form.headId, date: form.date, from: form.from.trim(), amount: form.amount, contra: form.amount, mode: form.mode, refNo: form.refNo.trim(), description: form.description.trim(), document: form.document };
    const res = s.saveReceipt(input, editId);
    if (!res.ok) { report(res, ''); return; }
    const id = res.id ?? editId;
    if (!id) return;
    const receiptNo = useStore.getState().receipts.find(x => x.id === id)?.receiptNo ?? 'Receipt';
    if (input.document && input.document !== before) keepDocument(input.document, desk === 'COLLEGE' ? 'Receipts' : 'Hostel Receipts', receiptNo);
    setFormOpen(false);
    // the page follows the receipt to the account it went into
    if (form.fund !== fund) pickAccount(form.fund);
    if (thenRecord) setConfirm({ source: 'receipt', id });
    else toast(editId ? `${receiptNo} updated` : `${receiptNo} saved as a draft`);
  };
  const saveFees = () => {
    if (!checkCommon()) return;
    const res = s.recordCollection({ fund: form.fund, studentId: form.studentId, amount: form.amount, contra: form.amount, mode: form.mode, description: form.description.trim(), headId: form.headId, document: form.document });
    if (!report(res, 'Receipt recorded and issued') || !res.ok || !res.id) return;
    const id = res.id;
    const receiptNo = useStore.getState().collections.find(c => c.id === id)?.receiptNo ?? 'Receipt';
    if (form.document) keepDocument(form.document, 'Hostel Receipts', receiptNo);
    setFormOpen(false);
    if (form.fund !== fund) pickAccount(form.fund);
    setSlip({ id, fresh: true });
  };

  // ───────── recording a draft ─────────
  const confirming = confirm ? rows.find(r => r.source === confirm.source && r.id === confirm.id && r.status === 'Draft') ?? null : null;
  const confirmHead = confirming ? heads.find(h => h.id === confirming.headId) : undefined;
  const askRecord = (r: ReceiptRow) => { if (r.source === 'sanction' || r.source === 'receipt') { setDetailKey(null); setConfirm({ source: r.source, id: r.id }); } };
  const record = () => {
    if (!confirming) return;
    const res = confirming.source === 'sanction' ? s.postSanction(confirming.id) : s.postReceipt(confirming.id);
    if (report(res, `${inr(confirming.amount)} recorded in the ${account}`)) setConfirm(null);
  };

  // ───────── receipt heads ─────────
  // A head belongs to the office, not to one account, so a name is taken once it exists anywhere in the office.
  const officeHeads = s.receiptHeads.filter(h => h.desk === desk);
  const office = isHostel ? 'hostel' : 'college office';
  const offers = RECEIPT_HEAD_SUGGESTIONS[desk].filter(n => !officeHeads.some(h => h.name.toLowerCase() === n.toLowerCase()));
  const openAddHead = (from: 'page' | 'form') => { setNewHead({ name: '', fromStudents: false, use: '' }); setHeadOpen(from); };
  const addHead = () => {
    const name = newHead.name.trim();
    const res = s.addReceiptHead(desk, name, isHostel && newHead.fromStudents, newHead.use || undefined);
    if (!report(res, `${name} added. You can add as many receipt heads as you need.`) || !res.ok) return;
    if (headOpen === 'form') {
      // Back to the receipt being entered, with the new head chosen.
      if (res.id) set('headId', res.id);
      setHeadOpen(null);
    } else setNewHead({ name: '', fromStudents: false, use: '' });
  };

  // ───────── detail and receipt slip ─────────
  const detail = detailKey ? rows.find(r => r.key === detailKey) ?? null : null;
  const detailSanction = detail?.source === 'sanction' ? s.sanctions.find(x => x.id === detail.id) : undefined;
  const detailCollection = detail?.source === 'collection' ? s.collections.find(x => x.id === detail.id) : undefined;
  const detailReceipt = detail?.source === 'receipt' ? s.receipts.find(x => x.id === detail.id) : undefined;
  // Money moved in from another account: read-only here, it was recorded on the Accounts page.
  const detailTransfer = detail?.source === 'transfer' ? s.transfers.find(x => x.id === detail.id) : undefined;
  const detailStudent = detailCollection ? s.students.find(x => x.id === detailCollection.studentId) : undefined;
  const detailVoucher = detail ? voucherOf(detail) : undefined;
  const detailHead = detail ? heads.find(h => h.id === detail.headId) : undefined;
  const detailHistory: HistoryEvent[] = detailSanction?.history ?? detailReceipt?.history ?? detailTransfer?.history
    ?? (detail ? [{ at: detail.date, by: 'HOSTEL_ACCOUNTANT', action: 'Receipt recorded and posted', remarks: inr(detail.amount) }] : []);
  const detailItems: [string, ReactNode][] = !detail ? [] : detailSanction ? [
    ['Receipt number', detailVoucher ?? <Quiet>Given when it is recorded</Quiet>],
    ['Receipt head', detail.headName],
    ['Sanction order number', detailSanction.refNo],
    ['Instalment', INSTALMENT[detailSanction.quarter]],
    ['Order date', fmtDate(detailSanction.date)],
    ['Government department', detailSanction.department],
    ['Received into', account],
    ['Financial year', `FY ${detailSanction.fy}`],
  ] : detailCollection ? [
    ['Receipt number', <span className="num">{detail.receiptNo}</span>],
    ['Receipt head', detail.headName],
    ['Date', fmtDate(detail.date)],
    ['Received from', detail.from],
    ['Student ID', detailStudent ? <span className="num">{detailStudent.roll}</span> : <Quiet>Not on the register</Quiet>],
    ['Hostel and room', detailStudent ? `${detailStudent.hostel} · Room ${detailStudent.room}` : <Quiet>Not on the register</Quiet>],
    ['Mode', detail.mode],
    ['Received into', account],
  ] : detail.source === 'transfer' ? [
    ['Transfer number', <span className="num">{detail.receiptNo}</span>],
    ['Receipt head', 'Transfer from another account'],
    ['Date', fmtDate(detail.date)],
    ['Received from', detailTransfer ? accountLabel(s, detailTransfer.from) : detail.from],
    ['Reference number', detail.refNo || <Quiet>None</Quiet>],
    ['Received into', account],
    ['Ledger voucher', detailVoucher ?? <Quiet>In the ledger</Quiet>],
  ] : [
    ['Receipt number', <span className="num">{detail.receiptNo}</span>],
    ['Receipt head', detail.headName],
    ['Date', fmtDate(detail.date)],
    ['Received from', detail.from],
    ['Mode', detail.mode],
    ['Reference number', detail.refNo || <Quiet>None</Quiet>],
    ['Received into', account],
    ['Ledger voucher', detailVoucher ?? <Quiet>Given when it is recorded</Quiet>],
  ];

  const slipCollection = slip ? s.collections.find(c => c.id === slip.id) : undefined;
  const slipStudent = slipCollection ? s.students.find(x => x.id === slipCollection.studentId) : undefined;
  const slipHead = slipCollection ? heads.find(h => h.id === (slipCollection.headId ?? HOSTEL_FEES_HEAD))?.name ?? 'Hostel fees' : '';

  // ───────── the list ─────────
  /** Money moved in from another account has no receipt head of its own. */
  const headLabel = (r: ReceiptRow) => (r.source === 'transfer' ? 'Transfer from another account' : r.headName);
  const columns: Column<ReceiptRow>[] = [
    { key: 'no', header: 'Receipt no.', sort: r => numberOf(r), render: r => (numberOf(r) ? <span className="num whitespace-nowrap font-semibold">{numberOf(r)}</span> : <Quiet>Given when recorded</Quiet>) },
    { key: 'date', header: 'Date', sort: r => r.date, render: r => <span className="whitespace-nowrap text-body">{fmtDate(r.date)}</span> },
    { key: 'head', header: 'Receipt head', sort: r => headLabel(r), render: r => <span className="whitespace-nowrap font-medium">{headLabel(r)}</span> },
    { key: 'from', header: 'Received from', sort: r => r.from, render: r => <span className="block max-w-[210px] truncate">{r.from}</span> },
    { key: 'ref', header: 'Reference', sort: r => r.refNo, render: r => (r.refNo ? <span className="num block max-w-[190px] truncate text-body">{r.refNo}</span> : <Quiet>None</Quiet>) },
    { key: 'amount', header: 'Amount', align: 'right', sort: r => r.amount, render: r => <span className="whitespace-nowrap font-semibold">{inr(r.amount)}</span> },
    {
      key: 'doc', header: 'Document', sort: r => r.document ?? '', render: r => r.document
        ? <span className="flex max-w-[190px] items-center gap-1.5"><Paperclip className="h-3.5 w-3.5 flex-none text-body" /><span className="truncate text-[13px]">{r.document}</span></span>
        : <Quiet>None</Quiet>,
    },
    { key: 'status', header: 'Status', sort: r => r.status, render: r => (r.status === 'Posted' ? <Pill tone="leaf">Recorded</Pill> : <StatusPill status="Draft" />) },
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

  const exportCsv = () => downloadCsv(`receipts-${fund.toLowerCase()}-${tab}-${s.fy}.csv`, [
    ['Receipt number', 'Date', 'Receipt head', 'Received from', 'Reference', 'Mode', 'Description', 'Amount', 'Supporting document', 'Status', 'Ledger voucher'],
    ...shown.map(r => [numberOf(r), r.date, headLabel(r), r.from, r.refNo, r.mode, r.description, r.amount, r.document ?? '', r.status === 'Posted' ? 'Recorded' : 'Draft', voucherOf(r) ?? '']),
  ]);

  const subtitle = role === 'PRINCIPAL' ? `Money received into the ${account}. The ${ownerDesk} records it, and you can read every college and hostel account here.`
    : role === 'SUPERINTENDENT' ? `Money received into the ${account}. The ${ownerDesk} records it${isGrant ? ', and you budget against the Block Grant.' : ', and you can read every college account here.'}`
      : role === 'WARDEN' ? `Money received into the ${account}. The ${ownerDesk} records it, and you can read every hostel account here.`
      : `Every amount received into the ${account}, each under its receipt head and with its supporting document.`;
  const headIcon = (k: string) => (k === 'grant' ? <Landmark /> : k === 'fees' ? <Users /> : k === 'transfer' ? <ArrowLeftRight /> : <HandCoins />);
  const headTint = (k: string) => (k === 'grant' ? 'bg-brand-tint text-brand' : k === 'fees' ? 'bg-leaf-tint text-leaf' : k === 'transfer' ? 'bg-amber-tint text-amber-deep' : 'bg-sky-tint text-sky');
  const tabEmpty = tab === 'drafts'
    ? { title: 'No drafts', body: canRecord ? 'A receipt you save without recording waits here until you record it.' : `Receipts the ${ownerDesk} has saved but not yet recorded appear here.` }
    : { title: 'Nothing recorded here yet', body: activeHead === 'all' ? 'Recorded receipts appear here as soon as they reach the ledger.' : 'Nothing has been recorded under this receipt head yet.' };

  return (
    <>
      <PageHeader title="Receipts" subtitle={subtitle}>
        <AccountPicker value={fund} onChange={pickAccount} desks={desksOf(role)} label="Account whose receipts are shown" className="!w-auto max-w-[300px] !rounded-full !bg-white text-sm font-medium" />
        {canRecord ? <Button icon={<Plus />} onClick={() => openNew()}>New receipt</Button>
          : role === 'SUPERINTENDENT' ? <Button icon={<PieChart />} onClick={() => nav('/superintendent/budgets')}>Prepare budget</Button>
            : role === 'PRINCIPAL' ? <Button icon={<PieChart />} onClick={() => nav('/principal/budget')}>Budget monitoring</Button> : null}
      </PageHeader>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat solid tone="leaf" label={`Total received in FY ${s.fy}`} value={inr(total)} icon={<HandCoins />}
          sub={postedReceipts.length ? `${plural(postedReceipts.length, 'receipt', 'receipts')} recorded · ${inr(sum(thisMonth.filter(r => r.source !== 'transfer').map(r => r.amount)))} in ${monthLabel(s.today)}${movedIn > 0 ? ` · not counting ${inr(movedIn)} moved in` : ''}` : movedIn > 0 ? `No receipt yet · ${inr(movedIn)} moved in from other accounts` : 'Nothing recorded yet'} />
        <Stat tone={isHostel ? 'leaf' : 'brand'} label={main?.name ?? (isGrant ? 'Block Grant' : isHostel ? 'Hostel fees' : 'Largest receipt head')} value={inr(main?.amount ?? 0)} icon={isGrant ? <Landmark /> : isHostel ? <Users /> : <HandCoins />}
          sub={isGrant
            ? (grantPosted.length ? `${plural(grantPosted.length, 'sanction order', 'sanction orders')} · ${instalmentsReceived} of 4 instalments received` : 'No Block Grant instalment recorded yet')
            : isHostel
              ? (main?.count ? `${plural(main.count, 'receipt', 'receipts')} · ${activePaid} of ${activeStudents.length} active students have paid` : 'No hostel fees received yet')
              : (main?.count ? `${plural(main.count, 'receipt', 'receipts')} · the head with the most received in this account` : 'Nothing received under any head yet')} />
        <Stat tone="sky" label="All other heads" value={inr(sum(others.map(h => h.amount)))} icon={<Layers />}
          sub={othersCount ? `${plural(othersCount, 'receipt', 'receipts')} under ${plural(others.length, 'other head', 'other heads')}` : others.length ? `Nothing received under the ${plural(others.length, 'other head', 'other heads')} yet` : 'No other receipt head yet'} />
        <Stat tone="amber" label="Drafts not yet recorded" value={drafts.length} icon={<FileClock />}
          sub={drafts.length ? `${inr(sum(drafts.map(r => r.amount)))} not yet in the ledger` : 'Nothing waiting to be recorded'} />
      </div>

      {/* receipt heads */}
      <SectionTitle title="Receipt heads" note={canRecord ? `One head for each kind of money that comes in. Totals are for the ${account}.` : `Totals are for the ${account}. Select a head to see only its receipts.`}>
        {activeHead !== 'all' && <Button size="sm" variant="ghost" onClick={() => setHeadFilter('all')}>Show all heads</Button>}
        {canRecord && <Button size="sm" variant="soft" className="!bg-white hover:!bg-brand-tint" icon={<Plus />} onClick={() => openAddHead('page')}>Add head</Button>}
      </SectionTitle>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {byHead.map(h => {
          const on = activeHead === h.headId;
          const waiting = drafts.filter(r => r.headId === h.headId).length;
          return (
            <button key={h.headId} type="button" aria-pressed={on} title={on ? 'Show receipts under every head' : `Show only receipts under ${h.name}`} onClick={() => setHeadFilter(on ? 'all' : h.headId)}
              className={cx('flex min-h-[132px] flex-col rounded-[26px] p-[18px] text-left transition duration-150 hover:-translate-y-0.5 active:translate-y-0', on ? 'bg-brand text-white' : 'bg-white')}>
              <span className="flex w-full items-center gap-2.5">
                <span className={cx('grid h-9 w-9 flex-none place-items-center rounded-xl [&>svg]:h-[17px] [&>svg]:w-[17px]', on ? 'bg-white/20 text-white' : headTint(h.kind))}>{headIcon(h.kind)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-semibold leading-tight">{h.name}</span>
                  <span className={cx('block truncate text-xs', on ? 'text-white/85' : 'text-mute')}>{KIND_LABEL[h.kind] ?? 'Other receipts'}</span>
                </span>
                {on && <Check className="h-4 w-4 flex-none" />}
              </span>
              <span className={cx('num mt-auto pt-3.5 font-display text-2xl font-semibold tracking-tight', h.amount === 0 && !on && 'text-mute')}>{inr(h.amount)}</span>
              <span className={cx('mt-0.5 text-xs', on ? 'text-white/90' : 'text-body')}>
                {h.count ? (h.headId === TRANSFER_HEAD ? plural(h.count, 'transfer', 'transfers') : plural(h.count, 'receipt', 'receipts')) : 'Nothing received yet'}{waiting > 0 && ` · ${plural(waiting, 'draft', 'drafts')}`}
              </span>
            </button>
          );
        })}
        {canRecord && (
          <button type="button" onClick={() => openAddHead('page')} className="flex min-h-[132px] flex-col rounded-[26px] bg-brand-tint p-[18px] text-left text-brand transition duration-150 hover:-translate-y-0.5 active:translate-y-0">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand text-white"><Plus className="h-[17px] w-[17px]" /></span>
            <span className="mt-auto pt-3.5 font-display text-[17px] font-semibold tracking-tight">Add a receipt head</span>
            <span className="mt-0.5 text-xs text-body">For any account of the {office}, each with its own total</span>
          </button>
        )}
      </div>

      {/* the list */}
      <div className="mt-7">
        <Tabs<TabId> value={tab} onChange={setTab} tabs={[
          { id: 'all', label: 'All', count: activeHead === 'all' ? rows.length : rows.filter(r => r.headId === activeHead).length },
          { id: 'recorded', label: 'Recorded', count: (activeHead === 'all' ? posted : posted.filter(r => r.headId === activeHead)).length },
          { id: 'drafts', label: 'Drafts', count: (activeHead === 'all' ? drafts : drafts.filter(r => r.headId === activeHead)).length },
        ]} />
      </div>
      <Card className="mt-3">
        <CardTitle title={activeHead === 'all' ? `Receipts of the ${account}` : `${activeHeadName ?? 'Receipts'} · ${account}`}
          note={canRecord ? 'Newest first. Select a row for its details, document and history. A recorded receipt is final.' : `Newest first. Select a row for its details, document and history. The ${ownerDesk} records these.`} />
        <DataTable
          key={`${fund}-${tab}-${activeHead}`}
          rows={shown}
          columns={columns}
          rowKey={r => r.key}
          pageSize={10}
          search={r => `${numberOf(r)} ${headLabel(r)} ${r.from} ${r.refNo} ${r.description} ${r.mode} ${r.document ?? ''} ${r.status === 'Posted' ? 'Recorded' : 'Draft'}`}
          placeholder="Search receipt, head or who paid"
          onRowClick={r => setDetailKey(r.key)}
          toolbar={(
            <>
              <Select aria-label="Filter by receipt head" className="!w-auto !py-2.5 text-sm" value={activeHead} onChange={e => setHeadFilter(e.target.value)}>
                <option value="all">All receipt heads</option>
                {byHead.map(h => <option key={h.headId} value={h.headId}>{h.name}</option>)}
              </Select>
              {shown.length > 0 && <Button size="sm" variant="soft" icon={<Download />} onClick={exportCsv}>Export</Button>}
            </>
          )}
          empty={rows.length === 0 ? (
            <Empty icon={<ReceiptText />} title="No receipts yet"
              body={canRecord
                ? (isGrant ? 'Record the first receipt, for example a Block Grant instalment with its sanction order. Once it is recorded, the Superintendent can prepare the budget.'
                  : isHostel ? 'Record the first receipt, for example a hostel fee from a student. Its receipt is issued straight away.'
                    : 'Record the first receipt under one of the receipt heads. You can save it as a draft, or record it to bring the money into the ledger.')
                : `Nothing has been received into the ${account} yet. Receipts appear here as soon as the ${ownerDesk} records them.`}>
              {canRecord && <Button icon={<Plus />} onClick={() => openNew()}>New receipt</Button>}
            </Empty>
          ) : shown.length === 0 ? (
            <Empty icon={<ReceiptText />} title={tabEmpty.title} body={tabEmpty.body}>
              {canRecord && <Button icon={<Plus />} onClick={() => openNew()}>New receipt</Button>}
            </Empty>
          ) : <Empty icon={<Search />} title="No receipt matches" body="Try a different receipt number, head or name." />}
        />
      </Card>

      {/* Block Grant, instalment by instalment */}
      {isGrant && (
        <>
          <SectionTitle title="Block Grant by instalment" note={`FY ${s.fy} · ${instalmentsReceived} of 4 instalments received`} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {INSTALMENTS.map(q => {
              const got = grantPosted.filter(x => x.quarter === q);
              const draft = grantDrafts.filter(x => x.quarter === q);
              const state = got.length ? 'got' : draft.length ? 'draft' : 'none';
              return (
                <div key={q} className={cx('grid grid-cols-[44px_minmax(0,1fr)] items-center gap-3 rounded-[26px] p-[18px]', state === 'got' ? 'bg-leaf-tint' : state === 'draft' ? 'bg-amber-tint' : 'bg-white')}>
                  <span className={cx('grid h-11 w-11 place-items-center rounded-[15px] font-display text-[15px] font-semibold', state === 'got' ? 'bg-leaf text-white' : state === 'draft' ? 'bg-amber text-white' : 'bg-ground text-mute')}>
                    {state === 'got' ? <Check className="h-[18px] w-[18px]" /> : ORDINAL[q]}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-semibold text-body">{INSTALMENT[q]}</span>
                    <span className={cx('num block font-display text-[19px] font-semibold tracking-tight', state === 'none' && 'text-mute')}>
                      {state === 'got' ? inr(sum(got.map(x => x.amount))) : state === 'draft' ? inr(sum(draft.map(x => x.amount))) : 'Not received'}
                    </span>
                    <span className="block truncate text-xs text-body">{state === 'got' ? `Received ${fmtDate(got.map(x => x.date).sort()[0])}` : state === 'draft' ? 'Draft waiting to be recorded' : 'No sanction order yet'}</span>
                  </span>
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex items-start gap-3 rounded-tile bg-brand-tint p-4 text-[13.5px] leading-relaxed text-body">
            <Info className="mt-0.5 h-4 w-4 flex-none text-brand" />
            <span>{role === 'ACCOUNTANT'
              ? 'You record receipts. Budgets are prepared by the Superintendent against the Block Grant and approved by the Principal, so the Assistant cannot create or allocate a budget.'
              : `The Assistant records each Block Grant instalment, with its sanction order, as a receipt under ${heads.find(h => h.id === GRANT_HEAD)?.name ?? 'the grant head'}. The Superintendent prepares the budget against it and the Principal approves it.`}</span>
          </div>
        </>
      )}

      {/* collected from students into this hostel account */}
      {isHostel && (
        <>
          <SectionTitle title="Collected from students" note={`${inr(collected)} into the ${account} · ${activePaid} of ${activeStudents.length} active students have paid`}>
            <Tabs<'student' | 'hostel'> value={studentView} onChange={setStudentView} tabs={[{ id: 'student', label: 'By student' }, { id: 'hostel', label: 'By hostel' }]} />
          </SectionTitle>
          {studentView === 'student' ? (
            <Card>
              <CardTitle title="Student by student" note={canRecord ? `Total paid into the ${account} by each student on the hostel register. Select a student to record a receipt.` : `Total paid into the ${account} by each student on the hostel register.`} />
              <DataTable
                rows={byStudent}
                columns={studentColumns}
                rowKey={r => r.id}
                pageSize={8}
                placeholder="Search by ID, name or room"
                search={r => `${r.roll} ${r.name} ${r.hostel} ${r.room}`}
                onRowClick={canRecord ? r => openNew(undefined, r.id) : undefined}
                empty={s.students.length === 0
                  ? <Empty icon={<Users />} title="No students on the register" body={canRecord ? 'The Warden adds students to the hostel register. Then record what they pay here.' : 'Students appear here once the Warden adds them to the hostel register.'}>{canRecord && <Button variant="soft" icon={<Users />} onClick={() => nav('/hostel-accountant/students')}>Open hostel students</Button>}</Empty>
                  : <Empty icon={<Search />} title="No student matches" body="Try a different name, ID or room." />}
              />
            </Card>
          ) : (
            <div className="grid grid-cols-12 gap-4">
              <Card className="col-span-12 xl:col-span-8">
                <CardTitle title="By hostel" note={`Receipts issued to students for money received into the ${account} this financial year`} />
                {byHostel.length === 0 ? <Empty icon={<BedDouble />} title="No hostels yet" body="Hostels appear here once students are on the register." /> : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    {byHostel.map(h => (
                      <div key={h.hostel} className="flex flex-col rounded-tile bg-leaf-tint p-5">
                        <div className="flex items-center gap-2.5">
                          <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-leaf text-white"><BedDouble className="h-[17px] w-[17px]" /></span>
                          <span className="min-w-0 truncate font-display text-[15.5px] font-semibold">{h.hostel}</span>
                        </div>
                        <div className="num mt-4 font-display text-2xl font-semibold tracking-tight">{inr(h.amount)}</div>
                        <div className="mt-0.5 text-xs text-body">{pct(h.amount, collected)}% of everything collected</div>
                        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white">
                          <div className="h-full rounded-full bg-leaf" style={{ width: `${pct(h.amount, collected)}%` }} />
                        </div>
                        <dl className="mt-4 grid grid-cols-2 gap-2 text-[13px]">
                          <div className="rounded-xl bg-white px-3 py-2"><dt className="text-[11.5px] font-semibold text-mute">Receipts</dt><dd className="num font-semibold">{h.receipts}</dd></div>
                          <div className="rounded-xl bg-white px-3 py-2"><dt className="text-[11.5px] font-semibold text-mute">Students paid</dt><dd className="num font-semibold">{h.paid} of {h.students}</dd></div>
                        </dl>
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex items-center gap-3 rounded-2xl bg-ground px-5 py-3.5">
                  <span className="text-[14px] font-semibold">All hostels</span>
                  <span className="text-[13px] text-body">{plural(collections.length, 'receipt', 'receipts')}</span>
                  <span className="num ml-auto font-display text-lg font-semibold">{inr(collected)}</span>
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
                          <span className="text-xs text-mute">{plural(m.receipts, 'receipt', 'receipts')}</span>
                          <span className="num ml-auto font-semibold">{inr(m.amount)}</span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-[#EFEDF8]"><div className="h-full rounded-full bg-leaf" style={{ width: `${pct(m.amount, collected)}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          )}
        </>
      )}

      {/* new receipt, or edit a draft. It steps aside while a head is being added. */}
      <Modal
        open={formOpen && headOpen !== 'form'}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit draft receipt' : 'New receipt'}
        note={kind === 'fees' ? `Goes into the ${formAccount} at once. The receipt number is given automatically.` : `Save it as a draft, or record it to bring the money into the ${formAccount} ledger.`}
        footer={kind === 'fees' ? (
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="success" icon={<Check />} disabled={!form.studentId || !(form.amount > 0)} onClick={saveFees}>Record receipt</Button>
          </>
        ) : kind ? (
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="soft" onClick={() => (kind === 'grant' ? saveGrant(false) : saveOther(false))}>Save draft</Button>
            <Button icon={<Check />} onClick={() => (kind === 'grant' ? saveGrant(true) : saveOther(true))}>Record receipt</Button>
          </>
        ) : <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancel</Button>}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* where the money goes (the debit side) first, then what it is (the credit side), as Zoho Books asks "Deposit to" */}
          <Labelled label="Received into" className="sm:col-span-2">
            {edit?.source === 'sanction' || !keptDesk(role)
              ? <ReadOnly>{formAccount}</ReadOnly>
              : <AccountPicker label="Received into" desks={[keptDesk(role)!]} value={form.fund} onChange={setFormFund} />}
            <span className="mt-1 block text-xs text-mute">{kind === 'grant' ? `The Block Grant is always received in the ${accountLabel(s, BLOCK_GRANT)}.` : 'The bank account the money comes into. The receipt heads below follow the account you choose.'}</span>
          </Labelled>
          <div className="sm:col-span-2">
            <div className="mb-1.5 flex items-center gap-3">
              <span className="text-[13px] font-semibold text-body">Receipt head</span>
              {!editing && <button type="button" className="ml-auto inline-flex items-center gap-1 text-[13px] font-semibold text-brand" onClick={() => openAddHead('form')}><Plus className="h-3.5 w-3.5" />Add head</button>}
            </div>
            <Select aria-label="Receipt head" value={form.headId} disabled={edit?.source === 'sanction'} onChange={e => set('headId', e.target.value)}>
              {!formHead && <option value="">Choose a receipt head</option>}
              {formHeads.map(h => <option key={h.id} value={h.id} disabled={edit?.source === 'receipt' && h.kind !== 'other'}>{h.name}</option>)}
            </Select>
            <span className="mt-1 block text-xs text-mute">
              {kind === 'grant' ? 'A Block Grant instalment is recorded with the details of its sanction order.'
                : kind === 'fees' ? 'Collected from a student on the hostel register. The receipt is issued as soon as you record it.'
                  : kind === 'other' ? `Money received into the ${formAccount} under this head. Only the heads that fit this account are listed; add a head if the one you need is not there.`
                    : 'Every receipt goes under one head. Add a head if the one you need is not in the list.'}
            </span>
          </div>

          {kind === 'grant' && (
            <>
              <Field label="Instalment" hint={sameInstalment.length ? `The ${INSTALMENT[form.quarter]} already has ${inr(sum(sameInstalment.map(x => x.amount)))} recorded. Record another only for an additional release.` : undefined}>
                <Select value={form.quarter} onChange={e => set('quarter', Number(e.target.value) as 1 | 2 | 3 | 4)}>
                  {INSTALMENTS.map(q => <option key={q} value={q}>{INSTALMENT[q]}</option>)}
                </Select>
              </Field>
              <Field label="Order date">
                <Input type="date" max={s.today} value={form.date} onChange={e => set('date', e.target.value)} />
              </Field>
              <Field label="Sanction order number" className="sm:col-span-2">
                <Input value={form.refNo} onChange={e => set('refNo', e.target.value)} placeholder="As printed on the sanction order, for example HE/TE/2026/BG4/0117" />
              </Field>
              <Field label="Government department">
                <Input value={form.department} onChange={e => set('department', e.target.value)} placeholder="Issuing department" />
              </Field>
              <Field label="Amount">
                <MoneyInput value={form.amount} onChange={n => set('amount', n)} />
              </Field>
              {entryPanel}
              <DocumentField value={form.document} onChange={name => set('document', name)} label="Attach the signed sanction order" />
              <Field label="Remarks" className="sm:col-span-2">
                <Textarea value={form.remarks} onChange={e => set('remarks', e.target.value)} placeholder="Anything the Superintendent should know about this release" />
              </Field>
            </>
          )}

          {kind === 'fees' && (
            <>
              <div className="sm:col-span-2">
                <Field label="Student" hint={s.students.length === 0 ? 'No students on the register yet. Add the student in Student management first.' : undefined}>
                  <Select value={form.studentId} onChange={e => set('studentId', e.target.value)}>
                    <option value="">Choose the student who is paying</option>
                    {studentOptions.map(x => <option key={x.id} value={x.id}>{x.roll} · {x.name}</option>)}
                  </Select>
                </Field>
                {formStudent && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-leaf-tint px-4 py-2.5 text-[13px] text-body">
                    <span className="font-semibold text-ink">{formStudent.hostel} · Room <span className="num">{formStudent.room}</span></span>
                    {!formStudent.active && <StatusPill status="Inactive" />}
                    <span className="ml-auto">Paid so far <b className="num font-semibold text-ink">{inr(studentPaid(s, formStudent.id))}</b></span>
                  </div>
                )}
              </div>
              <Field label="Amount"><MoneyInput value={form.amount} onChange={n => set('amount', n)} /></Field>
              <Field label="Mode">
                <Select value={form.mode} onChange={e => set('mode', e.target.value)}>{modeOptions(MODES).map(m => <option key={m}>{m}</option>)}</Select>
              </Field>
              {entryPanel}
              <Field label="Date" hint="Money from a student is always dated today.">
                <Input readOnly tabIndex={-1} value={fmtDate(s.today)} className="cursor-default !text-body focus:!bg-ground focus:!ring-0" />
              </Field>
              <Field label="Description">
                <Input value={form.description} onChange={e => set('description', e.target.value)} placeholder={formHead?.name ?? 'Hostel fee'} />
              </Field>
              <DocumentField value={form.document} onChange={name => set('document', name)} label="Attach the payment slip or challan" />
            </>
          )}

          {kind === 'other' && (
            <>
              <Field label={formHead?.use === 'recovery' ? 'Paid back by' : 'Received from'} className="sm:col-span-2" hint={formHead?.use === 'recovery' ? (owing.length ? 'The staff member repaying an advance. Only what they still owe can be received.' : 'Nobody owes an advance to this office yet.') : formHead?.use === 'held' ? 'Who the money is held for, or who paid it in. It is owed back, so it is not income.' : undefined}>
                {formHead?.use === 'recovery'
                  ? <Combo value={form.from} onChange={v => set('from', v)} placeholder="Name as on the advance payment" newLabel="Use as typed" options={owing.map(r => ({ value: r.name, hint: `owes ${inr(r.due)}` }))} />
                  : <Input value={form.from} onChange={e => set('from', e.target.value)} placeholder="Person, office or organisation that paid" />}
              </Field>
              <Field label="Amount"><MoneyInput value={form.amount} onChange={n => set('amount', n)} /></Field>
              <Field label="Date">
                <Input type="date" max={s.today} value={form.date} onChange={e => set('date', e.target.value)} />
              </Field>
              {entryPanel}
              <Field label="Mode">
                <Select value={form.mode} onChange={e => set('mode', e.target.value)}>{modeOptions(OTHER_MODES).map(m => <option key={m}>{m}</option>)}</Select>
              </Field>
              <Field label="Reference number">
                <Input value={form.refNo} onChange={e => set('refNo', e.target.value)} placeholder="Cheque, challan or transfer number" />
              </Field>
              <Field label="Description" className="sm:col-span-2">
                <Textarea rows={2} value={form.description} onChange={e => set('description', e.target.value)} placeholder="What the money was received for" />
              </Field>
              <DocumentField value={form.document} onChange={name => set('document', name)} label="Attach the challan, letter or payment advice" />
            </>
          )}

          {kind && form.amount > 0 && (
            <div className="rounded-2xl bg-leaf-tint px-4 py-3 text-[13.5px] text-ink sm:col-span-2"><span className="num font-semibold">{inr(form.amount)}</span> · {rupeesInWords(form.amount)}</div>
          )}
        </div>
      </Modal>

      {/* add a receipt head */}
      <Modal
        open={!!headOpen}
        onClose={() => setHeadOpen(null)}
        title="Add receipt head"
        note={`A receipt head can be used on any account of the ${office}, not only the ${account}. Add as many as you need: each one gets its own total here and its own line in the receipts and payments account.`}
        footer={(
          <>
            <Button variant="soft" onClick={() => setHeadOpen(null)}>{headOpen === 'form' ? 'Back to the receipt' : 'Done'}</Button>
            <Button icon={<Plus />} disabled={!newHead.name.trim()} onClick={addHead}>Add head</Button>
          </>
        )}
      >
        <div className="space-y-5">
          {offers.length > 0 && (
            <div>
              <div className="mb-2 text-[13px] font-semibold text-body">Pick a common head, or type your own below</div>
              <div className="flex flex-wrap gap-2">
                {offers.map(n => (
                  <button key={n} type="button" onClick={() => setNewHead({ name: n, fromStudents: isHostel && STUDENT_HEADS.includes(n), use: SUGGESTED_RECEIPT_USE[n] ?? '' })}
                    className={cx('rounded-full px-3.5 py-2 text-[13px] font-semibold transition', newHead.name === n ? 'bg-brand text-white' : 'bg-brand-tint text-brand hover:bg-[#DDD9F9]')}>{n}</button>
                ))}
              </div>
            </div>
          )}
          <Field label="Name of the receipt head">
            <Input autoFocus value={newHead.name} onChange={e => setNewHead(h => ({ ...h, name: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter' && newHead.name.trim()) addHead(); }} placeholder={isHostel ? 'For example, Mess charges' : 'For example, Tuition fees'} />
          </Field>
          <div className="-mt-4"><UsePicker label="What is received under it" options={RECEIPT_USES} value={newHead.use} onChange={use => setNewHead(h => ({ ...h, use, fromStudents: use === 'recovery' ? false : h.fromStudents }))} /></div>
          {isHostel && (
            <label className={cx('flex items-start gap-3 rounded-2xl bg-ground px-4 py-3', newHead.use === 'recovery' ? 'cursor-not-allowed opacity-60' : 'cursor-pointer')}>
              <input type="checkbox" disabled={newHead.use === 'recovery'} className="mt-0.5 h-4 w-4 flex-none accent-[#5B4BE6]" checked={newHead.fromStudents && newHead.use !== 'recovery'} onChange={e => setNewHead(h => ({ ...h, fromStudents: e.target.checked }))} />
              <span>
                <span className="block text-[14px] font-semibold">Collected from students</span>
                <span className="block text-[12.5px] text-body">Tick this when every receipt under the head comes from a student on the hostel register. Each receipt then names the student and is issued at once.</span>
              </span>
            </label>
          )}
          <div>
            <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-body"><Tags className="h-3.5 w-3.5" />{plural(heads.length, 'head', 'heads')} so far</div>
            <div className="flex flex-wrap gap-1.5">{heads.map(h => <Pill key={h.id} tone={h.use ? 'brand' : 'neutral'}>{h.use ? `${h.name} · ${useTag(h.use)}` : h.name}</Pill>)}</div>
          </div>
        </div>
      </Modal>

      {/* record a draft: the moment the money reaches the ledger */}
      <Modal
        open={!!confirming}
        onClose={() => setConfirm(null)}
        title="Record this receipt"
        note={confirming ? `${confirming.headName} · saved as a draft. Nothing reaches the ledger until you record it.` : undefined}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>Not yet, keep the draft</Button>
            <Button variant="success" icon={<Check />} onClick={record}>Record receipt</Button>
          </>
        )}
      >
        {confirming && (
          <div className="grid grid-cols-1 gap-4">
            <div className="rounded-tile bg-leaf-tint p-5">
              <div className="text-[13px] font-semibold text-body">Amount entering the {account}</div>
              <div className="num mt-1 font-display text-[32px] font-semibold leading-tight tracking-tight">{inr(confirming.amount)}</div>
              <div className="mt-1 text-[13px] text-body">{confirming.from} · dated {fmtDate(confirming.date)} · recorded on {fmtDate(s.today)}</div>
            </div>
            <div className="rounded-tile bg-ground p-4">
              <div className="mb-2 text-xs font-bold uppercase tracking-wider text-mute">Ledger entry that will be made</div>
              {[['Dr', accountName(s, bankOf(s, fund))], ['Cr', confirmHead ? accountName(s, receiptCredit(s, confirming.fund, confirmHead)) : confirming.headName]].map(([side, name]) => (
                <div key={side} className="flex items-center gap-3 py-1.5 text-[14px]">
                  <span className={cx('w-8 rounded-md px-1.5 py-0.5 text-center text-[11px] font-bold', side === 'Dr' ? 'bg-brand-tint text-brand' : 'bg-leaf-tint text-leaf')}>{side}</span>
                  <span className={cx(side === 'Cr' && 'pl-4')}>{name}</span>
                  <span className="num ml-auto font-semibold">{inr(confirming.amount)}</span>
                </div>
              ))}
            </div>
            <div className={cx('flex items-center gap-3 rounded-2xl px-4 py-3 text-[14px]', confirming.document ? 'bg-ground' : 'bg-amber-tint')}>
              <Paperclip className={cx('h-4 w-4 flex-none', confirming.document ? 'text-body' : 'text-amber-deep')} />
              <span className={cx('min-w-0', confirming.document ? 'truncate font-medium text-ink' : 'text-amber-deep')}>{confirming.document ?? 'No supporting document is attached. You can still record it, or keep the draft and attach the document first.'}</span>
            </div>
            <div className="flex items-start gap-3 rounded-tile bg-amber-tint p-4 text-[13.5px] leading-relaxed text-amber-deep">
              <Info className="mt-0.5 h-4 w-4 flex-none" />
              <span>{confirming.source === 'sanction'
                ? 'Recording puts this amount in the ledger and tells the Principal. The Superintendent can then prepare the budget against it. A recorded receipt cannot be edited afterwards.'
                : 'Recording puts this amount in the ledger and tells the Principal. A recorded receipt cannot be edited afterwards.'}</span>
            </div>
          </div>
        )}
      </Modal>

      {/* detail */}
      <Modal
        open={!!detail}
        onClose={() => setDetailKey(null)}
        title={detail ? (detail.source === 'sanction' ? detail.refNo : detail.receiptNo) : ''}
        note={detail ? `${headLabel(detail)} · ${detail.from}` : undefined}
        footer={detail?.source === 'transfer' ? undefined : detail?.status === 'Draft' && canRecord ? (
          <>
            <Button variant="soft" icon={<Pencil />} onClick={() => openEdit(detail)}>Edit</Button>
            <Button icon={<Check />} onClick={() => askRecord(detail)}>Record receipt</Button>
          </>
        ) : detail?.source === 'collection' ? (
          <Button variant="soft" icon={<ReceiptText />} onClick={() => { setSlip({ id: detail.id, fresh: false }); setDetailKey(null); }}>Show receipt slip</Button>
        ) : undefined}
      >
        {detail && (
          <div className="grid grid-cols-1 gap-5">
            <div className={cx('flex flex-wrap items-center gap-3 rounded-tile p-5', detail.status === 'Posted' ? 'bg-leaf-tint' : 'bg-amber-tint')}>
              <div>
                <div className="text-[13px] font-semibold text-body">Amount received</div>
                <div className="num font-display text-[30px] font-semibold leading-tight tracking-tight">{inr(detail.amount)}</div>
                <div className="mt-0.5 text-[12.5px] text-body">{rupeesInWords(detail.amount)}</div>
              </div>
              <div className="ml-auto text-right">
                {detail.status === 'Posted' ? <Pill tone="leaf">Recorded</Pill> : <StatusPill status="Draft" />}
                <div className="mt-1 text-[12.5px] text-body">{detail.status === 'Posted' ? (detailVoucher ? `Voucher ${detailVoucher}` : 'In the ledger') : 'Not in the ledger yet'}</div>
              </div>
            </div>
            <KeyValue items={detailItems} />
            <EntryView amount={detail.amount} state={detail.status === 'Posted' ? 'In the ledger' : 'Reaches the ledger when you record it'}
              debit={{ account: accountName(s, bankOf(s, fund)), note: 'Money comes into this account' }}
              credit={detail.source === 'transfer'
                ? { account: detailTransfer ? accountLabel(s, detailTransfer.from) : detail.from, note: 'Money goes out of this account' }
                : { account: detailHead ? (detailHead.use ? `${detailHead.name} · ${accountName(s, receiptCredit(s, fund, detailHead))}` : accountName(s, detailHead.account)) : detail.headName, note: receiptSideNote(detailHead?.use) }} />
            {detail.description && (
              <div>
                <div className="text-xs font-semibold text-mute">{detail.source === 'sanction' ? 'Remarks' : 'Description'}</div>
                <div className="mt-1 text-[14.5px] text-ink">{detail.description}</div>
              </div>
            )}
            <div>
              <div className="mb-1.5 text-xs font-semibold text-mute">Supporting document</div>
              <div className="flex items-center gap-3 rounded-2xl bg-ground px-4 py-3 text-[14px]">
                <Paperclip className="h-4 w-4 flex-none text-body" />
                <span className={cx('min-w-0 truncate', detail.document ? 'font-medium text-ink' : 'text-mute')}>{detail.document ?? (detail.source === 'transfer' ? 'No document attached to this transfer.' : 'No document attached. A receipt is expected to carry its supporting document.')}</span>
              </div>
            </div>
            <div>
              <div className="mb-3 font-display text-[16px] font-semibold">History</div>
              <Timeline events={detailHistory} />
              {detail.source === 'collection' && <div className="mt-3 text-[12.5px] text-body">Money collected from a student is recorded at once, on {fmtDate(detail.date)}, so it has no draft stage.</div>}
              {detail.source === 'transfer' && <div className="mt-3 text-[12.5px] text-body">Money moved in from another account is recorded at once, on {fmtDate(detail.date)}. It is shown here for reading only and cannot be changed on this page.</div>}
            </div>
          </div>
        )}
      </Modal>

      {/* receipt slip for money collected from a student */}
      <Modal open={!!slipCollection} onClose={() => setSlip(null)} title={slip?.fresh ? 'Receipt issued' : 'Receipt'} note={slip?.fresh ? `The amount is now in the ${account} ledger.` : undefined}
        footer={(
          <>
            {slip?.fresh && canRecord && <Button variant="soft" icon={<Plus />} onClick={() => { const head = slipCollection?.headId; setSlip(null); openNew(head); }}>Record another</Button>}
            <Button onClick={() => setSlip(null)}>Done</Button>
          </>
        )}>
        {slipCollection && (
          <div className="rounded-tile bg-ground p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="grid h-14 w-14 flex-none place-items-center rounded-[14px] bg-white p-1"><Logo className="h-full" /></span>
              <div className="min-w-0">
                <div className="font-display text-[16.5px] font-semibold leading-snug">Thanthai Periyar Government Institute of Technology · Hostel</div>
                <div className="text-[12.5px] text-body">{slipHead} receipt</div>
              </div>
              <span className="ml-auto flex-none"><Pill tone="amber">DEMO receipt</Pill></span>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white px-4 py-3">
                <div className="text-[11.5px] font-bold uppercase tracking-wider text-mute">Receipt no</div>
                <div className="num mt-0.5 font-display text-[17px] font-semibold">{slipCollection.receiptNo}</div>
              </div>
              <div className="rounded-2xl bg-white px-4 py-3">
                <div className="text-[11.5px] font-bold uppercase tracking-wider text-mute">Date</div>
                <div className="num mt-0.5 font-display text-[17px] font-semibold">{fmtDate(slipCollection.date)}</div>
              </div>
            </div>

            <div className="mt-3 rounded-2xl bg-white px-4 py-2">
              <SlipLine label="Received from">{slipStudent?.name ?? 'Student'}</SlipLine>
              <SlipLine label="Student ID"><span className="num">{slipStudent?.roll ?? 'Not on the register'}</span></SlipLine>
              <SlipLine label="Hostel and room">{slipStudent ? <>{slipStudent.hostel} · Room <span className="num">{slipStudent.room}</span></> : 'Not on the register'}</SlipLine>
              <SlipLine label="Receipt head">{slipHead}</SlipLine>
              <SlipLine label="Towards">{slipCollection.description}</SlipLine>
              <SlipLine label="Payment mode">{slipCollection.mode}</SlipLine>
              <SlipLine label="Document">{slipCollection.document ?? <Quiet>None attached</Quiet>}</SlipLine>
            </div>

            <div className="mt-3 rounded-2xl bg-leaf px-5 py-4 text-white">
              <div className="flex items-baseline gap-3">
                <span className="text-[13px] font-semibold text-white/90">Amount received</span>
                <span className="num ml-auto font-display text-[28px] font-semibold leading-none tracking-tight">{inr(slipCollection.amount)}</span>
              </div>
              <div className="mt-2 text-[13.5px] text-white/95">{rupeesInWords(slipCollection.amount)}</div>
            </div>

            <div className="mt-4 flex flex-wrap items-end gap-3 text-[12.5px] text-body">
              <span>Computer-generated demo receipt. No signature is needed.</span>
              <span className="ml-auto text-right">Received by<span className="block font-semibold text-ink">{ROLE_PERSON.HOSTEL_ACCOUNTANT}, Hostel accountant</span></span>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
