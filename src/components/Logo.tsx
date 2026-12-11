// The institute's emblem. It has a transparent background, so it is shown on white or a light tint.
import logoUrl from '../assets/tpgit-logo.png';
import { cx } from '../ui';

export const LOGO_URL = logoUrl;

/** The emblem at the given height (Tailwind class); the width follows its own proportions. */
export function Logo({ className }: { className?: string }) {
  return <img src={logoUrl} alt="Thanthai Periyar Government Institute of Technology, Vellore" className={cx('w-auto flex-none select-none object-contain', className)} draggable={false} />;
}
