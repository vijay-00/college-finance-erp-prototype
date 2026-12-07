import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useStore } from '../lib/store';
import { ROLE_PATH } from '../lib/types';
import { fmtDate, quarterOf } from '../lib/format';
import { cx } from '../ui';

/** Bell with unread count and the latest notifications for the signed-in role. */
export function NotificationBell() {
  const role = useStore(s => s.role)!;
  const all = useStore(s => s.notifications);
  const markRead = useStore(s => s.markRead);
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const mine = all.filter(n => n.to === role).slice().reverse();
  const unread = mine.filter(n => !n.read).length;
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={`Notifications, ${unread} unread`} onClick={() => setOpen(o => !o)} className="relative grid h-[46px] w-[46px] place-items-center rounded-full bg-white text-ink transition hover:bg-brand-tint">
        <Bell className="h-[18px] w-[18px]" />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-rose px-1 text-[11px] font-bold text-white">{unread}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="absolute right-0 top-[54px] z-40 w-[380px] rounded-tile bg-white p-3 ring-1 ring-line">
            <div className="flex items-center px-2 pb-2 pt-1">
              <div className="font-display text-[17px] font-semibold">Notifications</div>
              <span className="ml-2 text-xs text-body">{unread} unread</span>
            </div>
            {mine.length === 0 && <div className="px-2 py-6 text-center text-sm text-body">Nothing yet. Notifications appear here as work reaches your desk.</div>}
            {mine.slice(0, 6).map(n => (
              <button key={n.id} type="button" onClick={() => { markRead(n.id); setOpen(false); nav(n.link); }} className="flex w-full items-start gap-3 rounded-2xl px-2 py-2.5 text-left hover:bg-ground">
                <span className={cx('mt-1.5 h-2 w-2 flex-none rounded-full', n.read ? 'bg-line' : 'bg-brand')} />
                <span className="min-w-0">
                  <span className={cx('block text-[13.5px]', n.read ? 'font-medium text-body' : 'font-semibold text-ink')}>{n.title}</span>
                  <span className="block truncate text-[12.5px] text-body">{n.body}</span>
                  <span className="block text-[11.5px] text-mute">{fmtDate(n.at)}</span>
                </span>
              </button>
            ))}
            <button type="button" onClick={() => { setOpen(false); nav(`${ROLE_PATH[role]}/notifications`); }} className="mt-1 w-full rounded-full bg-ground py-2.5 text-[13px] font-semibold text-brand hover:bg-brand-tint">See all notifications</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Top of every page: title and one-line context on the left; page actions, the FY chip and the bell on the right. */
export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  const fy = useStore(s => s.fy);
  const today = useStore(s => s.today);
  return (
    <header className="mb-5 flex flex-wrap items-end gap-3">
      <div className="min-w-0">
        <h1 className="text-[34px] font-semibold leading-tight tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1.5 text-[15px] text-body">{subtitle}</p>}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2.5">
        {children}
        <div className="hidden rounded-full bg-white px-4 py-3 text-sm font-medium text-body md:block">FY {fy} · Q{quarterOf(today)}</div>
        <NotificationBell />
      </div>
    </header>
  );
}
