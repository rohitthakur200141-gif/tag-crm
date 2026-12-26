'use client';
import { useState } from 'react';
import { Modal } from '../../components/ui';
import { ENQUIRY_STATES } from '@/lib/admin-kinds';
import { SERVICES } from '@/lib/plans';
import { Field, useAct } from '../parts';

// Saves a contact by hand (someone who called or met you), or corrects one. contact: the one to change.
export function AddContact({ contact, onClose, onSaved }) {
  const [act, busy] = useAct(contact ? '/api/admin/enquiries/' + contact.id : '/api/admin/enquiries', onSaved);
  const [f, setF] = useState(() => Object.fromEntries(['name', 'phone', 'email', 'company', 'service', 'message', 'note'].map(k => [k, contact?.[k] ?? ''])));
  const [status, setStatus] = useState(contact?.status ?? 'new');
  const field = k => ({ value: f[k], onChange: e => setF(x => ({ ...x, [k]: e.target.value })) });
  return (
    <Modal title={contact ? 'Change contact' : 'Add a contact'} onClose={onClose}>
      <form className="adm-form" onSubmit={async e => { e.preventDefault(); if (await act({ ...f, status }, contact ? 'PATCH' : 'POST')) onClose(); }}>
        <div className="field-grid">
          <Field label="Name"><input className="input" required maxLength={90} autoFocus {...field('name')} /></Field>
          <Field label="Mobile number"><input className="input" type="tel" {...field('phone')} /></Field>
          <Field label="Email"><input className="input" type="email" maxLength={120} {...field('email')} /></Field>
          <Field label="Company"><input className="input" maxLength={120} {...field('company')} /></Field>
          <Field label="Interested in"><input className="input" maxLength={90} list="adm-services" {...field('service')} /></Field>
          <Field label="Status"><select className="select" value={status} onChange={e => setStatus(e.target.value)}>{Object.entries(ENQUIRY_STATES).map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></Field>
        </div>
        <datalist id="adm-services">{['TAG CRM', ...SERVICES.map(s => s.name)].map(s => <option key={s} value={s} />)}</datalist>
        <Field label="Note"><textarea className="textarea" rows={3} maxLength={1500} placeholder="Where you met, what they need, when to call" {...field('note')} /></Field>
        <div className="modal-actions"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save contact'}</button></div>
      </form>
    </Modal>
  );
}
