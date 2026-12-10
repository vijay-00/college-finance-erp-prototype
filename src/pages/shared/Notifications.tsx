import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Bell, BellRing, CheckCheck, CircleCheck, CornerUpLeft, Hourglass, Inbox, MailOpen, X } from 'lucide-react';
import { useStore } from '../../lib/store';
import { daysBetween, fmtDate } from '../../lib/format';
import { ROLE_LABEL, ROLE_PATH, type Notification } from '../../lib/types';
import { PageHeader } from '../../layout/PageHeader';
import { Button, Card, Empty, Stat, Tabs, cx, toast } from '../../ui';

type Filter = 'all' | 'unread';
type Kind = 'waiting' | 'done' | 'back' | 'rejected' | 'info';

const kindOf = (n: Notification): Kind =>
  /reject/i.test(n.title) ? 'rejected' : /return/i.test(n.title) ? 'back' : /await|submitted|waiting/i.test(n.title) ? 'waiting' : /approved|completed|recorded|awarded|verified|posted/i.test(n.title) ? 'done' : 'info';
const KIND_STYLE: Record<Kind, string> = {
  waiting: 'bg-amber-tint text-amber-deep', done: 'bg-leaf-tint text-leaf', back: 'bg-rose-tint text-rose-deep', rejected: 'bg-rose-tint text-rose-deep', info: 'bg-brand-tint text-brand',
};
const KIND_ICON: Record<Kind, JSX.Element> = { waiting: <Hourglass />, done: <CircleCheck />, back: <CornerUpLeft />, rejected: <X />, info: <Bell /> };

/** Where a notification leads, in the words of the menu. */
function destination(link: string): string {
  const path = link.split('?')[0].split('/').filter(Boolean);
  const tab = /[?&]tab=([^&]+)/.exec(link)?.[1];
  const page = path[1];
  if (!page) return 'Open dashboard';
  if (page === 'approvals') return tab === 'hostel' ? 'Open hostel approvals' : tab ? `Open ${tab} for approval` : 'Open approval centre';
  const names: Record<string, string> = {
    sanctions: 'Block Grant receipts', receipts: 'receipts', accounts: 'accounts', 'receipts-payments': 'receipts and payments', budget: 'budget', budgets: 'budget management', bills: 'payments', payments: 'payments', purchases: 'purchases', tenders: 'tenders',
    ledger: 'general ledger', history: 'approval history', expenses: 'hostel expenses', collections: 'hostel collections', students: 'student management', bank: 'bank reconciliation',
    hostel: 'hostel management', documents: 'documents', reports: 'reports',
  };
  return `Open ${names[page] ?? page}`;
}

export default function Notifications() {
  const s = useStore();
  const nav = useNavigate();
  const role = s.role;
  const [filter, setFilter] = useState<Filter>('all');

  const mine = useMemo(
    () => s.notifications.map((n, order) => ({ n, order })).filter(x => x.n.to === role).sort((a, b) => b.n.at.localeCompare(a.n.at) || b.order - a.order).map(x => x.n),
    [s.notifications, role],
  );
  const unread = mine.filter(n => !n.read);
  const shown = filter === 'unread' ? unread : mine;
  const today = mine.filter(n => n.at === s.today).length;

  const dayLabel = (iso: string) => {
    const d = daysBetween(iso, s.today);
    return d === 0 ? 'Today' : d === 1 ? 'Yesterday' : fmtDate(iso);
  };
  const groups = useMemo(() => {
    const out: { day: string; items: Notification[] }[] = [];
    shown.forEach(n => { const last = out[out.length - 1]; if (last && last.day === n.at) last.items.push(n); else out.push({ day: n.at, items: [n] }); });
    return out;
  }, [shown]);

  const open = (n: Notification) => { if (!n.read) s.markRead(n.id); nav(n.link); };
  const markAll = () => { const count = unread.length; s.markAllRead(); toast(`${count} ${count === 1 ? 'notification' : 'notifications'} marked as read`); };

  if (!role) return null;

  return (
    <div>
      <PageHeader title="Notifications" subtitle={`Everything that has reached the ${ROLE_LABEL[role]}'s desk, newest first`}>
        <Button variant="soft" className="!bg-white" icon={<CheckCheck />} disabled={unread.length === 0} onClick={markAll}>Mark all as read</Button>
      </PageHeader>

      <Tabs<Filter> value={filter} onChange={setFilter} tabs={[{ id: 'all', label: 'All' }, { id: 'unread', label: 'Unread', count: unread.length }]} />

      <div className="mt-3 grid grid-cols-12 items-start gap-4">
        <div className="col-span-12 xl:col-span-8">
          <Card className="!p-3 sm:!p-4">
            {shown.length === 0 ? (
              mine.length === 0 ? (
                <Empty icon={<Inbox />} title="No notifications yet" body="Notifications appear here as work reaches your desk or a decision is made on something you sent.">
                  <Button variant="soft" onClick={() => nav(ROLE_PATH[role])}>Go to dashboard<ArrowRight /></Button>
                </Empty>
              ) : (
                <Empty icon={<MailOpen />} title="You are all caught up" body="Every notification has been read.">
                  <Button variant="soft" onClick={() => setFilter('all')}>Show all notifications</Button>
                </Empty>
              )
            ) : (
              groups.map(g => (
                <section key={g.day} className="mb-2 last:mb-0">
                  <div className="px-3 pb-1.5 pt-2.5 text-[11.5px] font-bold uppercase tracking-[.1em] text-mute">{dayLabel(g.day)}</div>
                  <ul>
                    <AnimatePresence initial={false}>
                      {g.items.map(n => {
                        const kind = kindOf(n);
                        return (
                          <motion.li key={n.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
                            <button type="button" onClick={() => open(n)} className={cx('group flex w-full items-start gap-4 rounded-tile px-3 py-4 text-left transition hover:bg-ground', !n.read && 'bg-[#FAF9FD]')}>
                              <span className={cx('mt-[18px] h-2.5 w-2.5 flex-none rounded-full', n.read ? 'bg-line' : 'bg-brand')} aria-label={n.read ? 'Read' : 'Unread'} />
                              <span className={cx('grid h-11 w-11 flex-none place-items-center rounded-[15px] [&>svg]:h-[18px] [&>svg]:w-[18px]', KIND_STYLE[kind])}>{KIND_ICON[kind]}</span>
                              <span className="min-w-0 flex-1">
                                <span className={cx('block font-display text-[16px] leading-snug tracking-tight', n.read ? 'font-medium text-body' : 'font-semibold text-ink')}>{n.title}</span>
                                <span className="mt-0.5 block text-[14px] leading-snug text-body">{n.body}</span>
                                <span className="mt-1.5 flex items-center gap-2 text-[12.5px] text-mute">
                                  <span className="num">{fmtDate(n.at)}</span>
                                  <span className="h-1 w-1 rounded-full bg-mute" />
                                  <span className="inline-flex items-center gap-1 font-semibold text-brand">{destination(n.link)}<ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" /></span>
                                </span>
                              </span>
                            </button>
                          </motion.li>
                        );
                      })}
                    </AnimatePresence>
                  </ul>
                </section>
              ))
            )}
          </Card>
        </div>

        <div className="col-span-12 xl:col-span-4">
          <div className="grid grid-cols-2 gap-3">
            <Stat tone="brand" solid={unread.length > 0} label="Unread" value={unread.length} sub={unread.length === 0 ? 'Nothing new' : 'Open one to mark it read'} icon={<BellRing />} />
            <Stat tone="sky" label="Received today" value={today} sub={`${mine.length} in all`} icon={<Inbox />} />
          </div>
          <div className="mt-3 rounded-panel bg-white p-6">
            <h3 className="text-[19px] font-semibold tracking-tight">How to read this list</h3>
            <ul className="mt-4 space-y-3 text-[13.5px] leading-snug text-body">
              {([
                ['waiting', 'Waiting', 'Something has been sent on and needs a decision.'],
                ['done', 'Done', 'Approved, posted or recorded. Nothing more is needed.'],
                ['back', 'Sent back', 'Returned for correction or rejected, with remarks.'],
              ] as [Kind, string, string][]).map(([k, head, body]) => (
                <li key={k} className="flex items-start gap-3">
                  <span className={cx('grid h-9 w-9 flex-none place-items-center rounded-xl [&>svg]:h-4 [&>svg]:w-4', KIND_STYLE[k])}>{KIND_ICON[k]}</span>
                  <span><span className="block font-semibold text-ink">{head}</span>{body}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 rounded-2xl bg-ground px-4 py-3 text-[13px] leading-snug text-body">Selecting a notification marks it as read and takes you to the page where the work is. The bell at the top shows the six most recent.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
