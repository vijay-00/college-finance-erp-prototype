// Audit statements: the papers the office prepares by hand for the yearly internal audit, in the same layout,
// filled from the books. The figures and the layout of each paper come from lib/statements; this page only
// lets the desk choose a statement, draws it as a sheet of paper, and prints or exports it.
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Printer } from 'lucide-react';
import { useStore } from '../../lib/store';
import { BLOCK_GRANT } from '../../lib/seed';
import { isHostelRole } from '../../lib/types';
import { accountLabel } from '../../lib/selectors';
import { downloadCsv, fmtDate } from '../../lib/format';
import { STATEMENTS, money2, rupees, sheetCsv, sheetOf, type Block, type Cell, type Col, type StatementId } from '../../lib/statements';
import { PageHeader } from '../../layout/PageHeader';
import { AccountPicker, desksOf, useAccountParam, useBooks } from '../../components/AccountPicker';
import { Button, cx } from '../../ui';

type TableBlock = Extract<Block, { kind: 'table' }>;

const show = (v: Cell, col: Col) => (v === null || v === '' ? '' : typeof v === 'string' ? v : col.kind === 'money' ? money2(v) : col.kind === 'whole' ? rupees(v) : String(v));

/** One ruled table of a paper. Amounts are right-aligned; a table too wide for the paper scrolls sideways on screen. */
function PaperTable({ block }: { block: TableBlock }) {
  const wide = block.columns.length > 7;
  const cell = cx('border border-line align-top', wide ? 'px-2.5 py-1.5' : 'px-3 py-2');
  const align = (c: Col) => (c.kind === 'text' ? 'text-left' : 'num whitespace-nowrap text-right');
  return (
    <div className={cx('mt-5', block.narrow && 'max-w-[600px]')}>
      {block.caption && <div className="mb-2 text-[13.5px] font-semibold text-ink">{block.caption}</div>}
      <div className="paper-scroll scroll-thin overflow-x-auto">
        <table className={cx('w-full border-collapse leading-snug text-ink', wide ? 'paper-wide text-[12.5px]' : 'text-[13.5px]')}>
          {!block.noHeader && (
            <thead>
              <tr>
                {block.columns.map((c, i) => (
                  <th key={i} scope="col" className={cx(cell, 'bg-ground font-semibold', c.kind === 'text' ? 'text-left' : 'text-right', (c.nowrap || c.kind === 'whole') && 'whitespace-nowrap')}>{c.label}</th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {block.rows.length === 0 && block.empty && (
              <tr><td colSpan={block.columns.length} className={cx(cell, 'py-6 text-center text-body')}>{block.empty}</td></tr>
            )}
            {block.rows.map((r, ri) => (
              <tr key={ri} className={cx(r.style && 'font-semibold')}>
                {r.cells.map((v, i) => {
                  const c = block.columns[i];
                  return (
                    <td key={i} className={cx(cell, align(c), c.nowrap && 'whitespace-nowrap', i === 0 && r.indent && 'pl-8', wide && c.kind === 'text' && !c.nowrap && 'min-w-[210px]')}>{show(v, c)}</td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function AuditStatements() {
  const s = useStore();
  const role = s.role;
  const [params, setParams] = useSearchParams();
  // Statements prepared for one account use the page's ?account=<id>, limited to the accounts the desk works with.
  const [account, setAccount] = useAccountParam();

  // The Warden prepares only the hostel's statements; the Superintendent only the college office's; the others see all of them.
  const list = STATEMENTS.filter(x => (!isHostelRole(role) || x.hostel) && (role !== 'SUPERINTENDENT' || x.id !== 'hostel'));
  // the books the statements are filled from: the college office's only, for the Superintendent
  const books = useBooks();
  const current = list.find(x => x.id === params.get('statement')) ?? list[0];
  const choose = (id: StatementId) => {
    const next = new URLSearchParams(params);
    if (id === list[0].id) next.delete('statement'); else next.set('statement', id);
    setParams(next, { replace: true });
  };

  const sheet = useMemo(() => sheetOf(books, s.today, current.id, account), [books, s.today, current.id, account]);
  const covers = current.id === 'accounts' ? (role === 'SUPERINTENDENT' ? 'Covers every account of the college office.' : 'Covers every account of the college office and the hostel.')
    : current.id === 'hostel' ? 'Covers every hostel account.'
      : `Prepared for the ${accountLabel(s, BLOCK_GRANT)}.`;

  // When printing, only the paper goes on the page. The two wide statements are printed sideways, in smaller type when they have many columns.
  const printRules = `@media print {
    @page { size: A4 ${sheet.landscape ? 'landscape' : 'portrait'}; margin: 12mm; }
    body * { visibility: hidden !important; }
    #audit-paper, #audit-paper * { visibility: visible !important; }
    #audit-paper { position: absolute; left: 0; top: 0; width: 100%; max-width: none; margin: 0; padding: 0; border: 0; border-radius: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    #audit-paper .paper-scroll { overflow: visible !important; }
    #audit-paper th, #audit-paper td { border-color: #8E8CA3 !important; }
    #audit-paper table.paper-wide { font-size: 10px !important; }
    #audit-paper table.paper-wide th, #audit-paper table.paper-wide td { padding: 3px 5px !important; min-width: 0 !important; }
  }`;

  return (
    <>
      <style>{printRules}</style>

      <PageHeader title="Audit statements" subtitle={`The statements the office prepares for the yearly audit, in the same layout, filled from the books as on ${fmtDate(s.today)}.`} />

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[290px_minmax(0,1fr)]">
        <nav aria-label="Statements" className="rounded-panel bg-white p-2.5">
          {list.map((x, i) => {
            const active = x.id === current.id;
            return (
              <button key={x.id} type="button" aria-current={active ? 'true' : undefined} onClick={() => choose(x.id)}
                className={cx('flex w-full items-start gap-3 rounded-2xl px-3 py-2.5 text-left transition', active ? 'bg-brand-tint' : 'hover:bg-ground')}>
                <span className={cx('mt-0.5 grid h-6 w-6 flex-none place-items-center rounded-full text-[12px] font-bold', active ? 'bg-brand text-white' : 'bg-ground text-body')}>{i + 1}</span>
                <span className="min-w-0">
                  <span className="block text-[14px] font-semibold leading-snug text-ink">{x.title}</span>
                  <span className="block text-[12.5px] leading-snug text-body">{x.note}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="min-w-0 max-w-[900px]">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            {current.perAccount ? (
              <div className="flex items-center gap-2.5 rounded-full bg-white py-1.5 pl-4 pr-1.5 text-[13px] font-semibold text-body">
                Account
                <AccountPicker className="!w-auto min-w-[280px] !rounded-full !py-2 text-sm" value={account} onChange={setAccount} desks={desksOf(role)} />
              </div>
            ) : <span className="px-1 text-[13.5px] text-body">{covers}</span>}
            <div className="ml-auto flex items-center gap-2.5">
              <Button variant="soft" className="!bg-white hover:!bg-brand-tint" icon={<Download />} onClick={() => downloadCsv(sheet.file, sheetCsv(sheet))}>Export CSV</Button>
              <Button icon={<Printer />} onClick={() => window.print()}>Print</Button>
            </div>
          </div>

          <article id="audit-paper" className="rounded-2xl border border-line bg-white px-6 py-8 sm:px-10 sm:py-10">
            <header className="text-center">
              {sheet.heading.map((h, i) => (
                <div key={i} className={cx('leading-snug', i === 0 ? 'text-[15.5px] font-bold text-ink' : i === 1 ? 'mt-1.5 text-[14.5px] font-bold text-ink' : 'mt-1 text-[13.5px] font-medium text-body')}>{h}</div>
              ))}
            </header>

            {sheet.blocks.map((b, i) => (b.kind === 'table'
              ? <PaperTable key={i} block={b} />
              : <p key={i} className={cx('mt-3 text-[13px] leading-relaxed', b.tone === 'rose' ? 'rounded-xl bg-rose-tint px-4 py-3 font-medium text-rose-deep' : 'text-body')}>{b.text}</p>))}

            <p className="mt-8 text-[13.5px] leading-relaxed text-ink">{sheet.certificate}</p>
            <div className="mt-20 text-right text-[14px] font-bold tracking-wide text-ink">{sheet.signature}</div>
          </article>
        </div>
      </div>
    </>
  );
}
