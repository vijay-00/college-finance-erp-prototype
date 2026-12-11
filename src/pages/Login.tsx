import { Suspense, lazy, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, BedDouble, Calculator, ClipboardCheck, LockKeyhole, ShieldCheck, UserRound, Wallet } from 'lucide-react';
import { useStore } from '../lib/store';
import { ROLE_LABEL, ROLE_PATH, ROLE_PERSON, type Role } from '../lib/types';
import { Button, Field, Input, Modal, cx } from '../ui';
import { Logo } from '../components/Logo';

const LoginScene = lazy(() => import('./LoginScene'));

/** Demo sign-in only: these five accounts exist in the browser, nowhere else. */
const DEMO_PASSWORD = 'tpgit-demo';
const ACCOUNTS: { role: Role; username: string; does: string; icon: typeof Calculator; tint: string; solid: string }[] = [
  { role: 'ACCOUNTANT', username: 'accountant', does: 'Records receipts, enters payments and pays them once approved, for every college account', icon: Calculator, tint: 'bg-sky-tint', solid: 'bg-sky' },
  { role: 'SUPERINTENDENT', username: 'superintendent', does: 'Prepares the Block Grant budget, verifies payments', icon: ClipboardCheck, tint: 'bg-amber-tint', solid: 'bg-amber' },
  { role: 'HOSTEL_ACCOUNTANT', username: 'hostelaccountant', does: 'Records hostel receipts, enters hostel payments and pays them once approved, for every hostel account', icon: Wallet, tint: 'bg-leaf-tint', solid: 'bg-leaf' },
  { role: 'WARDEN', username: 'warden', does: 'Keeps the hostel student register, verifies hostel payments', icon: BedDouble, tint: 'bg-rose-tint', solid: 'bg-rose' },
  { role: 'PRINCIPAL', username: 'principal', does: 'Approves budgets, college payments and hostel payments', icon: ShieldCheck, tint: 'bg-brand-tint', solid: 'bg-brand' },
];

export default function Login() {
  const role = useStore(s => s.role);
  const login = useStore(s => s.login);
  const nav = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [forgot, setForgot] = useState(false);
  const [forgotUser, setForgotUser] = useState('');
  const [forgotSent, setForgotSent] = useState(false);

  if (role) return <Navigate to={ROLE_PATH[role]} replace />;

  const enter = (r: Role) => { login(r); nav(ROLE_PATH[r]); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const acct = ACCOUNTS.find(a => a.username === username.trim().toLowerCase());
    if (!acct) { setError('That username is not one of the five demo accounts.'); return; }
    if (password !== DEMO_PASSWORD) { setError('That password is not right. Pick a demo account below to fill it in.'); return; }
    enter(acct.role);
  };

  return (
    <div className="min-h-screen bg-ground p-4 lg:p-6">
      <div className="mx-auto grid min-h-[calc(100vh-48px)] max-w-[1400px] grid-cols-1 gap-4 lg:grid-cols-[1.05fr_1fr]">
        {/* brand panel */}
        <div className="relative hidden flex-col overflow-hidden rounded-panel bg-brand-tint p-10 lg:flex">
          <div className="flex items-center gap-3">
            <span className="grid h-[76px] w-[76px] flex-none place-items-center rounded-[22px] bg-white p-1.5"><Logo className="h-full" /></span>
            <div>
              <div className="font-display text-lg font-semibold leading-tight">Thanthai Periyar Government Institute of Technology</div>
              <div className="text-[13px] text-body">Finance and accounts</div>
            </div>
          </div>
          <div className="relative -mx-6 min-h-[340px] flex-1">
            <Suspense fallback={<div className="absolute inset-10 animate-pulse rounded-panel bg-white/50" />}>
              <LoginScene />
            </Suspense>
          </div>
          <h1 className="max-w-lg text-[40px] font-semibold leading-[1.08] tracking-tight">Every rupee, from sanction to payment.</h1>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-body">Receipts, budgets and payments for every college and hostel account, with each desk seeing exactly what it is responsible for.</p>
          <div className="mt-6 inline-flex items-center gap-2 self-start rounded-full bg-white px-3.5 py-2 text-xs font-semibold text-body">
            <span className="rounded-md bg-brand px-2 py-[3px] text-[10px] font-extrabold tracking-[.14em] text-white">DEMO</span>
            Proof of concept. All names and figures are invented.
          </div>
        </div>

        {/* sign-in panel */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: 'easeOut' }} className="flex flex-col justify-center rounded-panel bg-white px-6 py-10 sm:px-12">
          <div className="mx-auto w-full max-w-[460px]">
            <div className="mb-8 flex items-center gap-3 lg:hidden">
              <Logo className="h-12" />
              <div className="font-display text-base font-semibold leading-tight">TPGIT Finance</div>
            </div>
            <h2 className="text-[32px] font-semibold tracking-tight">Sign in</h2>
            <p className="mt-1 text-[15px] text-body">Use your office account to open your desk.</p>

            <form onSubmit={submit} className="mt-7 space-y-4" noValidate>
              <Field label="Username">
                <div className="relative">
                  <UserRound className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" />
                  <Input className="pl-11" autoComplete="username" placeholder="principal" value={username} onChange={e => { setUsername(e.target.value); setError(''); }} />
                </div>
              </Field>
              <Field label="Password">
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" />
                  <Input className="pl-11" type="password" autoComplete="current-password" placeholder="Your password" value={password} onChange={e => { setPassword(e.target.value); setError(''); }} />
                </div>
              </Field>
              {error && <div role="alert" className="rounded-2xl bg-rose-tint px-4 py-3 text-[13.5px] font-medium text-rose-deep">{error}</div>}
              <div className="flex items-center justify-between pt-1">
                <button type="button" className="text-[13.5px] font-semibold text-brand" onClick={() => { setForgot(true); setForgotSent(false); setForgotUser(username); }}>Forgot password?</button>
                <Button type="submit" icon={<ArrowRight />} className="flex-row-reverse">Sign in</Button>
              </div>
            </form>

            <div className="mt-9">
              <div className="mb-3 flex items-baseline gap-2">
                <div className="font-display text-[17px] font-semibold">Demo accounts</div>
                <div className="text-[13px] text-body">Pick one to sign in straight away</div>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {ACCOUNTS.map(a => (
                  <button key={a.role} type="button" onClick={() => enter(a.role)} onMouseEnter={() => { setUsername(a.username); setPassword(DEMO_PASSWORD); setError(''); }}
                    className={cx('group flex items-start gap-3 rounded-tile p-4 text-left transition hover:brightness-[.97] active:scale-[.99]', a.tint)}>
                    <span className={cx('grid h-10 w-10 flex-none place-items-center rounded-[14px] text-white', a.solid)}><a.icon className="h-[18px] w-[18px]" /></span>
                    <span className="min-w-0">
                      <span className="block font-display text-[15.5px] font-semibold leading-tight">{ROLE_LABEL[a.role]}</span>
                      <span className="block text-[12px] text-body">{ROLE_PERSON[a.role]}</span>
                      <span className="mt-1 block text-[12.5px] leading-snug text-body">{a.does}</span>
                    </span>
                  </button>
                ))}
              </div>
              <p className="mt-3 text-xs text-mute">Demo sign-in only. Accounts and data live in this browser and can be reset from the demo bar.</p>
            </div>
          </div>
        </motion.div>
      </div>

      <Modal open={forgot} onClose={() => setForgot(false)} title="Reset your password" note="Enter your username and we will tell you what happens next."
        footer={forgotSent ? <Button onClick={() => setForgot(false)}>Back to sign in</Button> : <><Button variant="soft" onClick={() => setForgot(false)}>Cancel</Button><Button onClick={() => setForgotSent(true)} disabled={!forgotUser.trim()}>Send reset link</Button></>}>
        {forgotSent ? (
          <div className="rounded-tile bg-leaf-tint p-5 text-[14.5px] leading-relaxed text-ink">
            In the live system a reset link would now go to the office email registered for <b>{forgotUser.trim()}</b>, valid for 30 minutes. This demo sends no email. Use a demo account on the sign-in page instead.
          </div>
        ) : (
          <Field label="Username"><Input autoFocus placeholder="principal" value={forgotUser} onChange={e => setForgotUser(e.target.value)} /></Field>
        )}
      </Modal>
    </div>
  );
}
