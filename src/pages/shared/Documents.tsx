// Document centre: the papers behind the figures. Each desk sees only the documents shared with it.
import { useMemo, useState } from 'react';
import { CalendarClock, Download, Eye, File as FileIcon, FileImage, FileSpreadsheet, FileText, FileType2, Files, FolderOpen, Info, LayoutGrid, List, Search, Tags, Upload, UserRound, type LucideIcon } from 'lucide-react';
import { useStore } from '../../lib/store';
import { ROLE_LABEL, ROLE_PERSON, isHostelRole, type DocumentRec, type Role } from '../../lib/types';
import { daysBetween, downloadCsv, fmtDate } from '../../lib/format';
import { Button, Card, DataTable, Empty, Field, FilePick, Input, KeyValue, Modal, Pill, Select, Stat, cx, report, type Column } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';

const WARDEN_CATEGORIES = ['Hostel Receipts', 'Hostel Payments'];
const OFFICE_CATEGORIES = [
  'Government Sanction Orders', 'Budget Documents', 'Payments and Invoices', 'Receipts', 'Payment Vouchers',
  'Purchase Quotations', 'Tender Documents', 'Bank Statements', 'Accounting Reports',
];

interface FileKind { ext: string; label: string; icon: LucideIcon }
function fileKind(name: string): FileKind {
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  if (ext === 'pdf') return { ext: 'PDF', label: 'PDF document', icon: FileText };
  if (['csv', 'xls', 'xlsx'].includes(ext)) return { ext: ext.toUpperCase(), label: 'Spreadsheet', icon: FileSpreadsheet };
  if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) return { ext: ext.toUpperCase(), label: 'Scanned image', icon: FileImage };
  if (['doc', 'docx'].includes(ext)) return { ext: ext.toUpperCase(), label: 'Word document', icon: FileType2 };
  return { ext: ext ? ext.toUpperCase().slice(0, 4) : 'FILE', label: ext ? `${ext.toUpperCase()} file` : 'File', icon: FileIcon };
}

function FileBadge({ name, size = 'md' }: { name: string; size?: 'md' | 'lg' }) {
  const k = fileKind(name);
  return (
    <span className={cx('relative grid flex-none place-items-center bg-brand-tint text-brand', size === 'lg' ? 'h-20 w-20 rounded-[24px]' : 'h-11 w-11 rounded-2xl')}>
      <k.icon className={size === 'lg' ? 'h-8 w-8' : 'h-5 w-5'} />
      <span className={cx('absolute rounded-md bg-brand font-bold leading-none text-white', size === 'lg' ? '-bottom-1.5 px-2 py-1 text-[11px]' : '-bottom-1 px-1.5 py-[3px] text-[9px]')}>{k.ext}</span>
    </span>
  );
}

const who = (r: Role) => `${ROLE_LABEL[r]} · ${ROLE_PERSON[r]}`;

export default function Documents() {
  const s = useStore();
  const role = s.role;
  const [category, setCategory] = useState('All');
  const [fy, setFy] = useState('All');
  const [q, setQ] = useState('');
  const [view, setView] = useState<'list' | 'grid'>('list');
  const [gridCount, setGridCount] = useState(12);
  const [preview, setPreview] = useState<DocumentRec | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const allowed = isHostelRole(role) ? WARDEN_CATEGORIES : OFFICE_CATEGORIES;
  const [form, setForm] = useState<{ file?: string; category: string; linkedTo: string }>({ category: '', linkedTo: '' });
  const formCategory = allowed.includes(form.category) ? form.category : allowed[0];

  const docs = useMemo(
    () => (role ? s.documents.filter(d => d.roles.includes(role)) : []).slice().sort((a, b) => b.date.localeCompare(a.date)),
    [s.documents, role],
  );
  const years = useMemo(() => [...new Set(docs.map(d => d.fy))].sort(), [docs]);
  const inYear = useMemo(() => (fy === 'All' ? docs : docs.filter(d => d.fy === fy)), [docs, fy]);
  const categories = useMemo(() => {
    const m = new Map<string, number>();
    inYear.forEach(d => m.set(d.category, (m.get(d.category) ?? 0) + 1));
    return [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
  }, [inYear]);
  const activeCategory = category === 'All' || categories.some(c => c.name === category) ? category : 'All';
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return inYear.filter(d => (activeCategory === 'All' || d.category === activeCategory)
      && (!needle || `${d.name} ${d.category} ${d.linkedTo} ${ROLE_LABEL[d.uploadedBy]} ${fmtDate(d.date)}`.toLowerCase().includes(needle)));
  }, [inYear, activeCategory, q]);

  const mine = docs.filter(d => d.uploadedBy === role).length;
  const recent = docs.filter(d => { const n = daysBetween(d.date, s.today); return n >= 0 && n <= 30; }).length;

  const openUpload = () => { setForm({ category: allowed[0], linkedTo: '' }); setUploadOpen(true); };
  const upload = () => {
    const res = useStore.getState().uploadDocument(form.file ?? '', formCategory, form.linkedTo.trim());
    if (report(res, 'Document added to the document centre')) {
      setUploadOpen(false);
      setCategory('All');
      setQ('');
    }
  };
  const downloadDetails = (d: DocumentRec) => {
    downloadCsv(`${d.name.replace(/\.[^.]+$/, '')}-details.csv`, [
      ['Field', 'Value'],
      ['Document name', d.name],
      ['Category', d.category],
      ['Linked to', d.linkedTo || 'Not linked'],
      ['Date', fmtDate(d.date)],
      ['Financial year', d.fy],
      ['Uploaded by', who(d.uploadedBy)],
      ['File type', fileKind(d.name).label],
      ['Visible to', d.roles.map(r => ROLE_LABEL[r]).join(', ')],
    ]);
  };

  const columns: Column<DocumentRec>[] = [
    { key: 'name', header: 'Document', sort: d => d.name.toLowerCase(), render: d => (
      <div className="flex min-w-[260px] items-center gap-3">
        <FileBadge name={d.name} />
        <div className="min-w-0">
          <div className="truncate font-semibold">{d.name}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-mute"><span>{fileKind(d.name).label}</span><Pill>FY {d.fy}</Pill></div>
        </div>
      </div>
    ) },
    { key: 'category', header: 'Category', sort: d => d.category, render: d => <Pill tone="brand">{d.category}</Pill> },
    { key: 'linked', header: 'Linked to', sort: d => d.linkedTo, render: d => (d.linkedTo ? <span className="num whitespace-nowrap font-medium">{d.linkedTo}</span> : <span className="text-mute">—</span>) },
    { key: 'date', header: 'Date', sort: d => d.date, render: d => <span className="whitespace-nowrap">{fmtDate(d.date)}</span> },
    { key: 'by', header: 'Uploaded by', sort: d => ROLE_LABEL[d.uploadedBy], render: d => <span className="whitespace-nowrap text-body">{ROLE_LABEL[d.uploadedBy]}</span> },
    { key: 'open', header: '', align: 'right', render: d => <Button variant="ghost" size="sm" icon={<Eye />} onClick={e => { e.stopPropagation(); setPreview(d); }}>Preview</Button> },
  ];

  const emptyState = docs.length === 0
    ? <Empty icon={<FolderOpen />} title="No documents yet" body="Sanction orders, payments, receipts and statements appear here once they are uploaded."><Button icon={<Upload />} onClick={openUpload}>Upload document</Button></Empty>
    : <Empty icon={<Search />} title="No document matches" body="Clear the search or choose another category to see more documents."><Button variant="soft" onClick={() => { setQ(''); setCategory('All'); setFy('All'); }}>Clear filters</Button></Empty>;

  const chip = (name: string, count: number) => {
    const on = activeCategory === name;
    return (
      <button key={name} type="button" aria-pressed={on} onClick={() => { setCategory(name); setGridCount(12); }}
        className={cx('flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition', on ? 'bg-brand text-white' : 'bg-white text-body hover:bg-brand-tint hover:text-brand')}>
        {name}
        <span className={cx('rounded-full px-1.5 text-[11.5px] font-bold', on ? 'bg-white/25 text-white' : 'bg-ground text-body')}>{count}</span>
      </button>
    );
  };

  const previewKind = preview ? fileKind(preview.name) : null;

  return (
    <>
      <PageHeader title="Documents" subtitle={isHostelRole(role) ? 'Hostel receipts, expense payments and statements shared with the hostel office.' : 'Sanction orders, budgets, payments and statements, filed by category.'}>
        <Button icon={<Upload />} onClick={openUpload}>Upload document</Button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="brand" solid label="Documents you can see" value={docs.length} sub={years.length === 1 ? `Financial year ${years[0]}` : `${years.length} financial years`} icon={<Files />} />
        <Stat tone="sky" label="Categories" value={new Set(docs.map(d => d.category)).size} sub="Filed by type of document" icon={<Tags />} />
        <Stat tone="leaf" label="Uploaded by your desk" value={mine} sub={role ? ROLE_LABEL[role] : ''} icon={<UserRound />} />
        <Stat tone="brand" label="Added in the last 30 days" value={recent} sub={`Up to ${fmtDate(s.today)}`} icon={<CalendarClock />} />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {chip('All', inYear.length)}
        {categories.map(c => chip(c.name, c.count))}
      </div>

      <Card className="mt-3">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="flex w-80 max-w-full items-center gap-2 rounded-full bg-ground px-4 py-2.5 text-sm">
            <Search className="h-4 w-4 flex-none text-body" />
            <input aria-label="Search documents" className="w-full bg-transparent outline-none placeholder:text-mute" placeholder="Name, category or reference" value={q} onChange={e => { setQ(e.target.value); setGridCount(12); }} />
          </div>
          {years.length > 1 ? (
            <Select aria-label="Financial year" className="w-[190px] py-2.5" value={fy} onChange={e => setFy(e.target.value)}>
              <option value="All">All financial years</option>
              {years.map(y => <option key={y} value={y}>FY {y}</option>)}
            </Select>
          ) : years.length === 1 && <Pill tone="brand">FY {years[0]}</Pill>}
          <span className="text-[13px] text-body">{shown.length} of {docs.length} documents</span>
          <div className="ml-auto inline-flex gap-0.5 rounded-full bg-ground p-1">
            {([['list', 'List', List], ['grid', 'Grid', LayoutGrid]] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}
                className={cx('flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold transition', view === id ? 'bg-white text-ink' : 'text-body hover:text-ink')}>
                <Icon className="h-4 w-4" />{label}
              </button>
            ))}
          </div>
        </div>

        {view === 'list' ? (
          <DataTable rows={shown} columns={columns} rowKey={d => d.id} onRowClick={setPreview} pageSize={8} empty={emptyState} />
        ) : shown.length === 0 ? emptyState : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {shown.slice(0, gridCount).map(d => (
                <button key={d.id} type="button" onClick={() => setPreview(d)} className="flex h-full flex-col rounded-tile bg-ground p-4 text-left transition hover:bg-brand-tint">
                  <div className="flex items-start gap-3">
                    <FileBadge name={d.name} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14.5px] font-semibold">{d.name}</div>
                      <div className="mt-0.5 text-xs text-mute">{fileKind(d.name).label}</div>
                    </div>
                    <Pill tone="brand">FY {d.fy}</Pill>
                  </div>
                  <div className="mt-4 text-[13px] font-semibold text-ink">{d.category}</div>
                  <div className="mt-0.5 truncate text-[13px] text-body">{d.linkedTo ? `Linked to ${d.linkedTo}` : 'Not linked to a record'}</div>
                  <div className="mt-auto pt-3 text-xs text-mute">{fmtDate(d.date)} · {ROLE_LABEL[d.uploadedBy]}</div>
                </button>
              ))}
            </div>
            {shown.length > gridCount && (
              <div className="mt-4 flex justify-center">
                <Button variant="soft" size="sm" onClick={() => setGridCount(n => n + 12)}>Show more ({shown.length - gridCount} left)</Button>
              </div>
            )}
          </>
        )}
      </Card>

      <Modal open={!!preview} onClose={() => setPreview(null)} title={preview?.name ?? 'Document'} note={preview ? `${preview.category} · FY ${preview.fy}` : undefined}
        footer={preview && (<>
          <Button variant="soft" onClick={() => setPreview(null)}>Close</Button>
          <Button icon={<Download />} onClick={() => downloadDetails(preview)}>Download details</Button>
        </>)}>
        {preview && previewKind && (
          <div className="space-y-5">
            <div className="rounded-tile bg-ground p-5">
              <div className="mx-auto max-w-[340px] rounded-2xl bg-white px-6 py-7">
                <div className="flex flex-col items-center text-center">
                  <FileBadge name={preview.name} size="lg" />
                  <div className="mt-5 max-w-full truncate font-display text-[16px] font-semibold">{preview.name}</div>
                  <div className="text-[13px] text-body">{previewKind.label}</div>
                </div>
                <div className="mt-5 space-y-2" aria-hidden="true">
                  {[92, 100, 84, 96, 60].map((w, i) => <div key={i} className="h-2 rounded-full bg-line" style={{ width: `${w}%` }} />)}
                </div>
              </div>
            </div>
            <KeyValue items={[
              ['Category', preview.category],
              ['Linked to', preview.linkedTo || 'Not linked'],
              ['Date', fmtDate(preview.date)],
              ['Financial year', `FY ${preview.fy}`],
              ['Uploaded by', who(preview.uploadedBy)],
              ['Visible to', preview.roles.map(r => ROLE_LABEL[r]).join(', ')],
            ]} />
            <div className="flex items-start gap-3 rounded-2xl bg-sky-tint px-4 py-3 text-[13.5px] text-body">
              <Info className="mt-0.5 h-4 w-4 flex-none text-sky" />
              <span>This demo stores only the document's details, not the file itself, so there is no page to show here. Download details gives you the record as a small CSV file.</span>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Upload document" note="File it under a category and link it to the record it supports."
        footer={<>
          <Button variant="soft" onClick={() => setUploadOpen(false)}>Cancel</Button>
          <Button icon={<Upload />} onClick={upload}>Add document</Button>
        </>}>
        <div className="space-y-4">
          <Field label="File">
            <FilePick value={form.file} onChange={file => setForm(f => ({ ...f, file }))} label="Choose the document to upload" />
          </Field>
          <Field label="Category" hint={isHostelRole(role) ? 'The hostel office files receipts and expense payments.' : undefined}>
            <Select value={formCategory} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
              {allowed.map(c => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
          <Field label="Linked to" hint={isHostelRole(role) ? 'A reference the hostel office can search by, such as a receipt number or an expense number.' : 'A reference the office can search by, such as a payment number, receipt number or sanction order.'}>
            <Input value={form.linkedTo} onChange={e => setForm(f => ({ ...f, linkedTo: e.target.value }))} placeholder={isHostelRole(role) ? 'For example HX/26-27/0044' : 'For example TPG/B/26-27/0052'} />
          </Field>
          <div className="flex items-start gap-3 rounded-2xl bg-ground px-4 py-3 text-[13.5px] text-body">
            <Info className="mt-0.5 h-4 w-4 flex-none text-body" />
            <span>{isHostelRole(role) ? 'The Hostel accountant, the Warden and the Principal will be able to see this document.' : 'The Assistant, the Superintendent and the Principal will be able to see this document.'} Only its details are kept in this demo.</span>
          </div>
        </div>
      </Modal>
    </>
  );
}
