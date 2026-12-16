'use client';
import { useState } from 'react';
import Icon from '../../components/icons';
import { useToast } from '../../components/ui';
import { useInstall, usePush } from '../../components/pwa';

// Settings → Phone app: install TAG CRM on the home screen, and turn on notifications on this device.
export default function PhoneApp() {
  const toast = useToast();
  const app = useInstall();
  const push = usePush();
  const [testing, setTesting] = useState(false);

  async function turnOn() {
    try { await push.enable(); toast('Notifications are on for this device'); } catch (e) { toast(e.message, true); }
  }
  async function test() {
    setTesting(true);
    try { const r = await push.test(); toast(r.sent ? 'Sent. It should pop up in a moment.' : 'No device has notifications on yet.', !r.sent); } catch (e) { toast(e.message, true); }
    setTesting(false);
  }

  return (
    <section className="card settings-card">
      <div className="card-head"><div className="head-ico"><Icon name="phone" /></div><div><h2>Phone app &amp; notifications</h2>
        <span className="hint">Put TAG CRM on your home screen and get alerts for callbacks, tasks and new leads, even when it’s closed.</span></div></div>
      <div className="card-pad stack">
        <div className="pwa-row">
          <div className="grow"><strong>Home screen app</strong>
            <small>{app.installed ? 'You’re using the app. Nice.' : app.canInstall ? 'Opens full screen like any other app.' : app.ios ? 'On iPhone: tap Share, then “Add to Home Screen”.' : 'In Chrome on Android: menu ⋮, then “Install app” or “Add to Home screen”.'}</small></div>
          {app.installed ? <span className="badge ok">Installed</span> : app.canInstall && <button className="btn btn-primary btn-sm" onClick={() => app.install()}><Icon name="download" />Install app</button>}
        </div>
        <div className="pwa-row">
          <div className="grow"><strong>Notifications on this device</strong>
            <small>{!push.supported ? (app.ios && !app.installed ? 'On iPhone, add TAG CRM to your Home Screen first, then open it from there and turn these on.' : 'This browser can’t show notifications.')
              : push.permission === 'denied' ? 'Blocked in this browser’s site settings. Allow notifications for TAG CRM there, then come back.'
                : push.on ? 'On. Callbacks, tasks, reminders and new leads will pop up here.' : 'Off for this device.'}</small></div>
          {push.supported && push.permission !== 'denied' && (push.on
            ? <div className="row-gap"><button className="btn btn-sm" disabled={testing} onClick={test}>Send a test</button><button className="btn btn-sm btn-ghost" disabled={push.busy} onClick={() => push.disable()}>Turn off</button></div>
            : <button className="btn btn-primary btn-sm" disabled={push.busy} onClick={turnOn}><Icon name="bell" />Turn on</button>)}
        </div>
        <p className="hint" style={{ margin: 0 }}>Notifications need TAG CRM on a secure (https) address, which it will have once hosted. On this computer’s test copy they work in Chrome and Edge.</p>
      </div>
    </section>
  );
}
