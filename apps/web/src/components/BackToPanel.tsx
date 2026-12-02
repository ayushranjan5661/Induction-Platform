import type { ReactElement } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { homeFor, useMe } from '../lib/auth';

/** Whether the signed-in person is staff (Admin, HR or Legal) rather than a candidate. */
export function useIsStaff(): boolean {
  const role = useMe().data?.role;
  return !!role && role !== 'LEARNER';
}

/**
 * Staff's "home" from the induction and the chatbot is their own panel, not the candidates'
 * welcome page: the staff app serves this at `/welcome`, so every "Save and exit", "Home" and
 * end-of-induction step takes them straight back to the Admin or HR panel.
 */
export function PanelHome(): ReactElement | null {
  const role = useMe().data?.role;
  if (!role) return null;
  return <Navigate to={homeFor(role)} replace />;
}

/**
 * Staff (Admin, HR, Legal) can take the induction and use the policy chatbot themselves from
 * their panel. On those full-screen pages this takes them back to it; candidates see nothing.
 */
export function BackToPanel({ className = '' }: { className?: string }): ReactElement | null {
  const me = useMe();
  const role = me.data?.role;
  if (!role || role === 'LEARNER') return null;
  return (
    <Link
      to={homeFor(role)}
      className={`rounded-lg border border-white/25 px-3 py-1.5 text-sm font-medium text-blue-100 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${className}`}
    >
      ← Back to panel
    </Link>
  );
}
