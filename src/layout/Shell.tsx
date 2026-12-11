import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { BellRing, CalendarDays, Check, ChevronDown, ChevronRight, CircleAlert, CircleCheck, Clock3, CornerUpLeft, LogOut, Menu, RotateCcw, X } from 'lucide-react';
import { useStore, type State } from '../lib/store';
import { ROLE_LABEL, ROLE_PATH, ROLE_PERSON, type Notification, type Role } from '../lib/types';
import { SCENARIOS } from '../lib/seed';
import { checks } from '../lib/selectors';
import { fmtDate, fmtDay } from '../lib/format';
import { Button, Modal, Toaster, cx } from '../ui';
import { DetailPop } from '../components/Detail';
import { NAV } from './nav';
import { Logo } from '../components/Logo';

// the college desks, the hostel desks, then the Principal who approves for both
const ROLES: Role[] = ['ACCOUNTANT', 'SUPERINTENDENT', 'HOSTEL_ACCOUNTANT', 'WARDEN', 'PRINCIPAL'];
const chip = 'inline-flex items-center gap-1.5 rounded-full bg-ground px-3 py-1.5 text-xs font-semibold text-body transition hover:bg-brand-tint hover:text-brand';

/** The strip that makes this a demo: switch desk, move the clock, change the starting data, and see the books being checked. */
function DemoBar({ onMenu }: { onMenu: () => void }) {
  const role = useStore(s => s.role)!;
  const today = useStore(s => s.today);
  const scenario = useStore(s => s.scenario);
  const { switchRole, advanceDays, nextQuarter, loadScenario } = useStore.getState();
  const whole = useStore();
  const results = useMemo(() => checks(whole), [whole]);
  const nav = useNavigate();
  const [menu, setMenu] = useState(false);
  const [showChecks, setShowChecks] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const passing = results.filter(c => c.ok).length;
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const go = (r: Role) => { switchRole(r); nav(ROLE_PATH[r]); };
  return (
    <div className="z-30 bg-ground px-3 pt-3 sm:px-[26px] sm:pt-4 lg:sticky lg:top-0">
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-center gap-2 rounded-[26px] bg-white px-3.5 py-2">
        <button type="button" aria-label="Open menu" onClick={onMenu} className="grid h-8 w-8 place-items-center rounded-full bg-ground lg:hidden"><Menu className="h-4 w-4" /></button>
        <span className="rounded-md bg-brand px-2 py-[3px] text-[10px] font-extrabold tracking-[.14em] text-white">DEMO</span>
        <span className="hidden text-xs font-semibold text-body sm:inline">Viewing as</span>
        <div className="flex max-w-full gap-0.5 overflow-x-auto rounded-full bg-ground p-[3px]">
          {ROLES.map(r => (
            <button key={r} type="button" onClick={() => go(r)} className={cx('rounded-full px-3 py-1.5 text-xs font-semibold transition', r === role ? 'bg-brand text-white' : 'text-body hover:text-ink')}>{ROLE_LABEL[r]}</button>
          ))}
        </div>
        <span className="mx-1 hidden h-[18px] w-px bg-line md:block" />
        <span className={cx(chip, 'pointer-events-none')}><CalendarDays className="h-3.5 w-3.5" />{fmtDay(today)}</span>
        <button type="button" className={chip} onClick={() => advanceDays(1)}>+1 day</button>
        <button type="button" className={chip} onClick={() => nextQuarter()}>+1 quarter</button>
        <span className="mx-1 hidden h-[18px] w-px bg-line md:block" />
        <div ref={ref} className="relative">
          <button type="button" className={chip} onClick={() => setMenu(m => !m)}>{(SCENARIOS.find(x => x.id === scenario) ?? SCENARIOS[0]).label}<ChevronDown className="h-3.5 w-3.5" /></button>
          <AnimatePresence>
            {menu && (
              <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="absolute left-0 top-10 z-40 w-[360px] rounded-tile bg-white p-2 ring-1 ring-line">
                <div className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-mute">Starting data</div>
                {SCENARIOS.map(x => (
                  <button key={x.id} type="button" onClick={() => { loadScenario(x.id); setMenu(false); nav(ROLE_PATH[role]); }} className="flex w-full items-start gap-2.5 rounded-2xl px-3 py-2.5 text-left hover:bg-ground">
                    <span className={cx('mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full', x.id === scenario ? 'bg-brand text-white' : 'bg-ground')}>{x.id === scenario && <Check className="h-3 w-3" />}</span>
                    <span><span className="block text-[13.5px] font-semibold">{x.label}</span><span className="block text-[12.5px] leading-snug text-body">{x.note}</span></span>
                  </button>
                ))}
                <button type="button" onClick={() => { loadScenario(scenario); setMenu(false); nav(ROLE_PATH[role]); }} className="mt-1 flex w-full items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left text-[13.5px] font-semibold text-rose-deep hover:bg-rose-tint"><RotateCcw className="h-4 w-4" />Reset demo data</button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <button type="button" onClick={() => setShowChecks(true)} className={cx('ml-auto inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold', passing === results.length ? 'bg-leaf-tint text-leaf' : 'bg-rose-tint text-rose-deep')}>
          <span className={cx('h-2 w-2 rounded-full', passing === results.length ? 'bg-leaf' : 'bg-rose')} />Checks {passing} / {results.length}
        </button>
      </div>
      <Modal open={showChecks} onClose={() => setShowChecks(false)} title="Book checks" note="Run against the ledger after every change. A failed check is a bug, not a warning.">
        <ul className="space-y-1.5">
          {results.map(c => (
            <li key={c.label} className="flex items-start gap-3 rounded-2xl bg-ground px-4 py-3 text-[14px]">
              <span className={cx('mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full text-white', c.ok ? 'bg-leaf' : 'bg-rose')}>{c.ok ? <Check className="h-3 w-3" /> : <CircleAlert className="h-3 w-3" />}</span>
              <span><span className="font-medium">{c.label}</span>{!c.ok && c.detail && <span className="block text-[12.5px] text-rose-deep">{c.detail}</span>}</span>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const role = useStore(s => s.role)!;
  const state = useStore() as State;
  const nav = useNavigate();
  const base = ROLE_PATH[role];
  return (
    <aside className="flex h-full flex-col gap-0.5 rounded-panel bg-white px-3.5 pb-3.5 pt-[22px]">
      <div className="flex items-center gap-[11px] px-1.5 pb-[18px]">
        <Logo className="h-[46px]" />
        <span><span className="block font-display text-[18px] font-semibold leading-tight">TPGIT Finance</span><span className="block text-[11.5px] leading-tight text-mute">Finance and accounts</span></span>
      </div>
      <nav className="scroll-thin -mx-1 flex-1 overflow-y-auto px-1">
        {NAV[role].map((g, gi) => (
          <div key={gi}>
            {g.title && <div className="mx-3 mb-1.5 mt-3.5 text-[11px] font-bold uppercase tracking-[.1em] text-mute">{g.title}</div>}
            {g.items.map(it => {
              const n = it.count?.(state) ?? 0;
              return (
                <NavLink key={it.to} to={it.to ? `${base}/${it.to}` : base} end={!it.to} onClick={onNavigate}
                  className={({ isActive }) => cx('flex items-center gap-3 rounded-2xl px-3 py-[11px] text-[14.5px] font-medium transition', isActive ? 'bg-brand text-white' : 'text-body hover:bg-ground hover:text-ink')}>
                  {({ isActive }) => (<>
                    <it.icon className="h-[18px] w-[18px] flex-none" />
                    <span className="truncate">{it.label}</span>
                    {n > 0 && <span className={cx('ml-auto rounded-full px-2 py-px text-[11.5px] font-bold', isActive ? 'bg-white/25 text-white' : 'bg-amber-tint text-amber-deep')}>{n}</span>}
                  </>)}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="mt-3 flex items-center gap-2.5 rounded-[20px] bg-ground p-2.5">
        <span className="grid h-10 w-10 flex-none place-items-center rounded-[14px] bg-[#FBD9A0] font-display text-[13px] font-semibold text-[#4A2A00]">{ROLE_PERSON[role].replace(/[^A-Z]/g, '').slice(0, 2)}</span>
        <span className="min-w-0"><span className="block font-display text-[13.5px] font-semibold leading-tight">{ROLE_PERSON[role]}</span><span className="block text-xs text-body">{ROLE_LABEL[role]} · demo</span></span>
        <button type="button" aria-label="Sign out" title="Sign out" onClick={() => { useStore.getState().logout(); nav('/login'); }} className="ml-auto grid h-9 w-9 flex-none place-items-center rounded-full bg-white text-body hover:text-rose-deep"><LogOut className="h-4 w-4" /></button>
      </div>
    </aside>
  );
}

/** What kind of news a notification is, so approvals, returns and new work each read differently at a glance. */
function newsKind(n: Notification) {
  if (/reject|return/i.test(n.title)) return { icon: CornerUpLeft, tint: 'bg-rose-tint', solid: 'bg-rose', label: /reject/i.test(n.title) ? 'Rejected' : 'Returned' };
  if (/approved|awarded|completed|verified|recorded/i.test(n.title)) return { icon: CircleCheck, tint: 'bg-leaf-tint', solid: 'bg-leaf', label: /approved|awarded/i.test(n.title) ? 'Approved' : 'Done' };
  return { icon: Clock3, tint: 'bg-amber-tint', solid: 'bg-amber', label: 'Needs you' };
}

/**
 * Shown each time someone arrives at a desk (sign-in or role switch) with unread news:
 * what was approved, what came back, and what is now waiting for them.
 */
function ArrivalPopup() {
  const role = useStore(s => s.role)!;
  const nav = useNavigate();
  const [items, setItems] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const unread = useStore.getState().notifications.filter(n => n.to === role && !n.read).reverse();
    setItems(unread);
    setOpen(unread.length > 0);
  }, [role]);
  // Closing the pop-up counts as having seen everything in it, so the same news is not shown again at the next sign-in.
  const seen = () => { items.forEach(n => useStore.getState().markRead(n.id)); setOpen(false); };
  const openOne = (n: Notification) => { seen(); nav(n.link); };
  const first = ROLE_PERSON[role];
  return (
    <Modal open={open} onClose={seen} title={`Welcome back, ${first}`}
      note={items.length === 1 ? 'One update is waiting at your desk.' : `${items.length} updates are waiting at your desk.`}
      footer={<>
        <Button variant="soft" onClick={() => { seen(); nav(`${ROLE_PATH[role]}/notifications`); }}>See all notifications</Button>
        <Button onClick={seen}>Got it</Button>
      </>}>
      <div className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-body"><BellRing className="h-4 w-4 text-brand" />Since you were last here</div>
      <ul className="space-y-2">
        {items.slice(0, 5).map(n => {
          const k = newsKind(n);
          return (
            <li key={n.id}>
              <button type="button" onClick={() => openOne(n)} className={cx('flex w-full items-center gap-3.5 rounded-tile p-3.5 text-left transition hover:brightness-[.97]', k.tint)}>
                <span className={cx('grid h-11 w-11 flex-none place-items-center rounded-[15px] text-white', k.solid)}><k.icon className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-[15.5px] font-semibold leading-tight">{n.title}</span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-body">{n.body}</span>
                  <span className="mt-0.5 block text-[11.5px] text-mute">{k.label} · {fmtDate(n.at)}</span>
                </span>
                <ChevronRight className="h-4 w-4 flex-none text-body" />
              </button>
            </li>
          );
        })}
      </ul>
      {items.length > 5 && <div className="mt-3 text-center text-[13px] text-body">and {items.length - 5} more in your notifications</div>}
    </Modal>
  );
}

/** Everything behind the login for one role. A different role, or a pasted URL, is sent back to its own desk. */
export function RoleArea({ role }: { role: Role }) {
  const current = useStore(s => s.role);
  const { pathname } = useLocation();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  if (!current) return <Navigate to="/login" replace />;
  if (current !== role) return <Navigate to={ROLE_PATH[current]} replace />;
  return (
    <div className="min-h-screen bg-ground">
      <DemoBar onMenu={() => setDrawer(true)} />
      <div className="mx-auto grid max-w-[1480px] grid-cols-1 gap-[22px] px-3 pb-10 pt-4 sm:px-[26px] lg:grid-cols-[252px_minmax(0,1fr)]">
        <div className="sticky top-[84px] hidden h-[calc(100vh-100px)] lg:block"><Sidebar /></div>
        <main className="min-w-0">
          <motion.div key={pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: 'easeOut' }}>
            <Outlet />
          </motion.div>
        </main>
      </div>
      <AnimatePresence>
        {drawer && (
          <motion.div className="fixed inset-0 z-40 bg-ink/35 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)}>
            <motion.div className="h-full w-[280px] p-3" initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ type: 'tween', duration: 0.2 }} onClick={e => e.stopPropagation()}>
              <div className="relative h-full">
                <Sidebar onNavigate={() => setDrawer(false)} />
                <button type="button" aria-label="Close menu" onClick={() => setDrawer(false)} className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-ground"><X className="h-4 w-4" /></button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <ArrivalPopup />
      <DetailPop />
      <Toaster />
    </div>
  );
}
