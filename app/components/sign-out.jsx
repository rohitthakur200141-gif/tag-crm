'use client';
import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import SoftRing, { SwapText, pause, wantsStill } from './soft-ring';
import { api, useT, useToast } from './ui';

// Signing out, the same way everywhere: const signOut = useSignOut(); <button onClick={signOut}>
// The sign-in animation runs backwards: the tick turns back into the fingerprint and the ring empties.
const SignOut = createContext(async () => {});
export const useSignOut = () => useContext(SignOut);

// path, body: what to ask the server. to: where to go afterwards.
export function SignOutProvider({ name, path = '/api/auth/logout', body, to = '/login', children }) {
  const t = useT();
  const toast = useToast();
  const [stage, setStage] = useState(null); // null · 'going' (asking the server) · 'gone'
  const started = useRef(false);

  const signOut = useCallback(async () => {
    if (started.current) return;
    started.current = true;
    setStage('going');
    const still = wantsStill();
    const [asked] = await Promise.allSettled([api(path, { method: 'POST', body: body ?? {} }), pause(still ? 0 : 900)]);
    if (asked.status === 'rejected') {
      // Still signed in: say so instead of showing a goodbye that isn't true.
      started.current = false;
      setStage(null);
      toast(t('You’re still signed in. Check your internet and try again.'), true);
      return;
    }
    setStage('gone');
    await pause(still ? 600 : 1500);
    window.location.assign(to);
  }, [t, toast, path, body, to]);

  return (
    <SignOut.Provider value={signOut}>
      {children}
      {stage && createPortal(
        <div className="soft-leave" role="status">
          <i className="leave-back" />
          <div className="soft-card">
            <SoftRing state={stage === 'gone' ? 'open' : 'done'} />
            <SwapText as="h2">{t(stage === 'gone' ? 'You’re signed out' : 'Signing you out…')}</SwapText>
            <SwapText as="p">{stage === 'gone' ? t('See you soon, {name}', { name: String(name || '').trim().split(/\s+/)[0] }) : t('Please wait…')}</SwapText>
          </div>
        </div>, document.body)}
    </SignOut.Provider>
  );
}
