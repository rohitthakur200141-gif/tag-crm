'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../../components/icons';
import { Empty, Modal, api, isAdmin, useSession, useToast } from '../../components/ui';
import { nameFromFile, readBrochure, shrinkImage, sizeText, uploadFile } from '../../components/media';
import ShareDialog from '../share';
import { setupOf } from '@/lib/industries';

const dateText = iso => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const toDate = iso => (iso ? new Date(iso).toLocaleDateString('en-CA') : '');
const endOfDay = value => (value ? new Date(value + 'T23:59:59').toISOString() : null);
const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const isImage = f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(f.name);

// Reads a brochure and asks Ask TAG to fill in the details. Returns { cover, details }.
async function understand(file) {
  const { cover, text } = await readBrochure(file);
  let details = null;
  if (text.length > 40) details = await api('/api/ai/property', { method: 'POST', body: { text, fileName: file.name } }).catch(() => null);
  return { cover, details };
}

export default function Brochures() {
  const user = useSession();
  const T = setupOf(user).terms;
  const toast = useToast();
  const admin = isAdmin(user);
  const canWork = user.access.active;
  const [items, setItems] = useState(null);
  const [filter, setFilter] = useState('active');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // property, or {} for a new one
  const [sharing, setSharing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [queue, setQueue] = useState([]); // bulk upload progress
  const [dragging, setDragging] = useState(false);
  const bulkInput = useRef(null);

  const load = useCallback(() => api('/api/properties').then(d => { setItems(d.properties); return d.properties; }).catch(e => { toast(e.message, true); setItems([]); }), [toast]);
  useEffect(() => { load(); }, [load]);

  const mine = p => admin || p.createdBy === user.id;
  const counts = useMemo(() => ({ active: items?.filter(p => !p.expired).length ?? 0, expired: items?.filter(p => p.expired).length ?? 0 }), [items]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (items ?? []).filter(p => (filter === 'all' || (filter === 'expired') === p.expired)
      && (!q || [p.name, p.kind, p.location, p.price, ...p.features].join(' ').toLowerCase().includes(q)));
  }, [items, filter, search]);

  // Many brochures at once: one property per PDF, details read from the brochure, first page as cover.
  async function bulk(files) {
    const pdfs = [...files].filter(isPdf);
    if (!pdfs.length) { toast(`Choose PDF brochures. Add photos inside a ${T.item}.`, true); return; }
    if (!canWork) { toast('Your plan has ended. Renew to add brochures.', true); return; }
    const jobs = pdfs.map((f, i) => ({ key: Date.now() + '-' + i, name: nameFromFile(f.name), file: f, state: 'waiting', progress: 0 }));
    setQueue(q => [...q.filter(j => j.state !== 'done'), ...jobs]);
    const set = (key, patch) => setQueue(q => q.map(j => (j.key === key ? { ...j, ...patch } : j)));
    for (const job of jobs) {
      try {
        set(job.key, { state: 'reading' });
        const { cover, details } = await understand(job.file);
        const name = details?.name?.trim() || job.name;
        set(job.key, { state: 'uploading', name });
        const { property } = await api('/api/properties', { method: 'POST', body: {
          name, kind: details?.kind ?? '', price: details?.price ?? '', location: details?.location ?? '',
          features: details?.features ?? [], description: details?.description ?? '',
        } });
        await uploadFile(property.id, job.file, 'brochure', p => set(job.key, { progress: p * 0.9 }));
        if (cover) await uploadFile(property.id, cover, 'image').catch(() => {});
        set(job.key, { state: 'done', progress: 1 });
      } catch (e) {
        set(job.key, { state: 'error', error: e.message });
      }
      load();
    }
    setTimeout(() => setQueue(q => q.filter(j => j.state !== 'done')), 4000);
  }

  async function remove(p) {
    try {
      await api(`/api/properties/${p.id}`, { method: 'DELETE' });
      setItems(list => list.filter(x => x.id !== p.id));
      toast(`${p.name} deleted`);
    } catch (e) { toast(e.message, true); }
    setRemoving(null);
  }

  return (
    <div className="page brochures-page"
      onDragOver={e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={e => { if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
      onDrop={e => { e.preventDefault(); setDragging(false); if (!editing) bulk(e.dataTransfer.files); }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">{T.Item} library</div>
          <h1>{T.catalog}</h1>
          <p className="sub">Keep every {T.item}’s brochures, photos, highlights{T.places ? ' and location' : ' and price'} in one place, and send them on WhatsApp in one tap.</p>
        </div>
        <div className="head-actions">
          <button className="btn btn-lg" disabled={!canWork} onClick={() => bulkInput.current?.click()}><Icon name="upload" />Upload many brochures</button>
          <button className="btn btn-primary btn-lg" disabled={!canWork} onClick={() => setEditing({})}><Icon name="plus" />Add {T.item}</button>
          <input ref={bulkInput} type="file" accept="application/pdf,.pdf" multiple hidden onChange={e => { bulk(e.target.files); e.target.value = ''; }} />
        </div>
      </div>

      {queue.length > 0 && (
        <div className="card upload-queue" role="status" aria-live="polite">
          <div className="section-title"><Icon name="upload" size={14} />Adding {queue.length} brochure{queue.length === 1 ? '' : 's'}</div>
          {queue.map(j => (
            <div key={j.key} className={'q-row ' + j.state}>
              <Icon name={j.state === 'done' ? 'check' : j.state === 'error' ? 'alert' : 'file'} size={16} />
              <span className="grow"><strong>{j.name}</strong><small>{j.state === 'waiting' ? 'Waiting…' : j.state === 'reading' ? 'Ask TAG is reading the brochure…' : j.state === 'uploading' ? `Uploading ${Math.round(j.progress * 100)}%` : j.state === 'done' ? 'Added' : j.error}</small></span>
              {(j.state === 'uploading' || j.state === 'reading') && <span className="bar"><span style={{ width: `${Math.max(6, j.progress * 100)}%` }} /></span>}
            </div>
          ))}
        </div>
      )}

      <div className="lib-tools">
        <div className="segmented">
          <button className={filter === 'active' ? 'on' : ''} onClick={() => setFilter('active')}>Available <span className="count">{counts.active}</span></button>
          <button className={filter === 'expired' ? 'on' : ''} onClick={() => setFilter('expired')}>Ended <span className="count">{counts.expired}</span></button>
          <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>All</button>
        </div>
        <div className="search lib-search"><Icon name="search" size={16} /><input className="input" value={search} onChange={e => setSearch(e.target.value)} placeholder={T.places ? 'Search name, location, BHK, price…' : 'Search name, type, price, highlights…'} aria-label={`Search ${T.items}`} /></div>
      </div>

      {items === null ? <div className="lib-grid">{[0, 1, 2].map(i => <div key={i} className="card prop-card skeleton" />)}</div>
        : shown.length === 0 ? (
          items.length === 0 ? (
            <button className={'card drop-big' + (dragging ? ' over' : '')} onClick={() => canWork && bulkInput.current?.click()}>
              <span className="drop-ic"><Icon name={T.places ? 'building' : 'file'} /></span>
              <strong>Drop your {T.places ? 'project' : T.item} brochures here</strong>
              <span>Add as many PDFs as you like. Ask TAG reads each one, fills in the {T.places ? 'BHK' : 'type'}, price and highlights, and uses the first page as the cover.</span>
              <span className="btn btn-primary">Choose brochures</span>
            </button>
          ) : <Empty icon="search" title="Nothing matches">Try another word, or look under {filter === 'active' ? 'Ended' : 'Available'}.</Empty>
        ) : (
          <div className="lib-grid">
            {shown.map(p => (
              <article key={p.id} className={'card prop-card rise' + (p.expired ? ' ended' : '')}>
                <div className="prop-cover">
                  {p.coverId ? <img src={`/api/files/${p.coverId}`} alt={'Cover of ' + p.name} loading="lazy" /> : <span className="ph"><Icon name="building" /></span>}
                  <span className={'keep-tag' + (p.expired ? ' ended' : '')}>{p.expired ? 'Ended' : p.keepUntil ? `Until ${dateText(p.keepUntil)}` : 'Long term'}</span>
                </div>
                <div className="prop-body">
                  <h3>{p.name}</h3>
                  {p.kind && <div className="prop-kind">{p.kind}</div>}
                  <div className="prop-meta">
                    {p.location && <span><Icon name="pin" size={14} />{p.location}</span>}
                    {p.price && <span className="price">{p.price}</span>}
                  </div>
                  {p.features.length > 0 && <div className="prop-tags">{p.features.slice(0, 3).map(f => <span key={f}>{f}</span>)}{p.features.length > 3 && <span>+{p.features.length - 3}</span>}</div>}
                  <div className="prop-stats">
                    <span><Icon name="file" size={13} />{p.brochures.length} brochure{p.brochures.length === 1 ? '' : 's'}</span>
                    <span><Icon name="image" size={13} />{p.images.length} photo{p.images.length === 1 ? '' : 's'}</span>
                    <span title="Times sent on WhatsApp, and times customers opened the page"><Icon name="share" size={13} />Sent {p.shares} · Opened {p.opens}</span>
                  </div>
                </div>
                <div className="prop-actions">
                  <button className="btn btn-wa" disabled={p.expired || !canWork} onClick={() => setSharing(p)} title={p.expired ? 'This listing has ended. Edit it to extend the date.' : ''}><Icon name="chat" />Share</button>
                  {p.brochures[0] && <a className="btn" href={`/api/files/${p.brochures[0].id}`} target="_blank" rel="noopener noreferrer"><Icon name="eye" />Brochure</a>}
                  <span className="grow" />
                  {mine(p) && <button className="icon-btn dark" onClick={() => setEditing(p)} aria-label={'Edit ' + p.name} title="Edit"><Icon name="edit" /></button>}
                  {mine(p) && <button className="icon-btn dark danger" onClick={() => setRemoving(p)} aria-label={'Delete ' + p.name} title="Delete"><Icon name="trash" /></button>}
                </div>
              </article>
            ))}
          </div>
        )}

      {dragging && !editing && <div className="drop-overlay"><div><Icon name="upload" /><strong>Drop brochures to add them</strong><span>One {T.item} per PDF</span></div></div>}

      {editing && <Editor property={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={() => load()} />}
      {sharing && <ShareDialog property={sharing} onClose={() => setSharing(null)} onSent={() => load()} />}
      {removing && (
        <Modal title={`Delete ${removing.name}?`} onClose={() => setRemoving(null)}>
          <p className="hint">Its brochures and photos are deleted, and links already sent on WhatsApp will stop working. This can’t be undone.</p>
          <div className="row">
            <button className="btn" onClick={() => setRemoving(null)}>Cancel</button>
            <button className="btn btn-danger" onClick={() => remove(removing)}><Icon name="trash" />Delete</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Editor({ property, onClose, onSaved }) {
  const toast = useToast();
  const T = setupOf(useSession()).terms;
  const [form, setForm] = useState(() => ({
    name: property?.name ?? '', kind: property?.kind ?? '', price: property?.price ?? '', location: property?.location ?? '',
    mapUrl: property?.mapUrl ?? '', features: (property?.features ?? []).join('\n'), description: property?.description ?? '',
    term: property?.keepUntil ? 'short' : 'long', keepUntil: toDate(property?.keepUntil),
  }));
  const [files, setFiles] = useState({ brochures: property?.brochures ?? [], images: property?.images ?? [] });
  const [coverId, setCoverId] = useState(property?.coverId ?? null);
  const [staged, setStaged] = useState([]); // { key, file, kind, url }
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const brochureInput = useRef(null);
  const imageInput = useRef(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const stagedRef = useRef(staged);
  stagedRef.current = staged;
  useEffect(() => () => stagedRef.current.forEach(s => s.url && URL.revokeObjectURL(s.url)), []);

  async function addBrochures(list) {
    const pdfs = [...list].filter(isPdf);
    if (!pdfs.length) { toast('Brochures must be PDF files.', true); return; }
    setStaged(s => [...s, ...pdfs.map((file, i) => ({ key: `b${Date.now()}${i}`, file, kind: 'brochure' }))]);
    // Fill empty fields from the first brochure, and use its first page as a cover if there are no photos.
    const empty = !form.kind && !form.price && !form.location && !form.features.trim();
    const needCover = !files.images.length && !staged.some(s => s.kind === 'image');
    if (!empty && !needCover) return;
    setBusy('reading');
    const { cover, details } = await understand(pdfs[0]);
    if (cover && needCover) setStaged(s => [...s, { key: 'c' + Date.now(), file: cover, kind: 'image', url: URL.createObjectURL(cover) }]);
    if (details && empty) {
      setForm(f => ({
        ...f, name: f.name || details.name || nameFromFile(pdfs[0].name), kind: details.kind || f.kind, price: details.price || f.price,
        location: details.location || f.location, features: details.features?.length ? details.features.join('\n') : f.features,
        description: f.description || details.description || '',
      }));
      setNote('Ask TAG filled in the details from the brochure. Please check them.');
    } else if (!form.name) set('name', nameFromFile(pdfs[0].name));
    setBusy('');
  }

  async function addImages(list) {
    const pics = [...list].filter(isImage);
    if (!pics.length) { toast('Choose JPG, PNG or WebP photos.', true); return; }
    setBusy('photos');
    const small = await Promise.all(pics.map(f => shrinkImage(f)));
    setStaged(s => [...s, ...small.map((file, i) => ({ key: `i${Date.now()}${i}`, file, kind: 'image', url: URL.createObjectURL(file) }))]);
    setBusy('');
  }

  async function removeFile(f) {
    if (!property) return;
    try {
      await api(`/api/properties/${property.id}/files/${f.id}`, { method: 'DELETE' });
      setFiles(x => ({ brochures: x.brochures.filter(b => b.id !== f.id), images: x.images.filter(b => b.id !== f.id) }));
      if (coverId === f.id) setCoverId(null);
      onSaved();
    } catch (e) { toast(e.message, true); }
  }

  async function save(e) {
    e.preventDefault();
    if (!form.name.trim()) { toast(`Give the ${T.item} a name.`, true); return; }
    if (form.term === 'short' && !form.keepUntil) { toast('Choose the date to keep it until.', true); return; }
    setBusy('saving');
    try {
      const body = {
        name: form.name, kind: form.kind, price: form.price, location: form.location, mapUrl: form.mapUrl,
        features: form.features.split('\n'), description: form.description,
        keepUntil: form.term === 'short' ? endOfDay(form.keepUntil) : null,
      };
      if (property && coverId !== property.coverFileId) body.coverFileId = coverId;
      const { property: saved } = property
        ? await api(`/api/properties/${property.id}`, { method: 'PATCH', body })
        : await api('/api/properties', { method: 'POST', body });
      let failed = 0;
      for (let i = 0; i < staged.length; i++) {
        setBusy(`Uploading ${i + 1} of ${staged.length}…`);
        await uploadFile(saved.id, staged[i].file, staged[i].kind).catch(err => { failed++; toast(err.message, true); });
      }
      onSaved();
      if (!failed) { toast(property ? 'Saved' : `${saved.name} added`); onClose(); }
      else setBusy('');
    } catch (err) { toast(err.message, true); setBusy(''); }
  }

  const stagedBrochures = staged.filter(s => s.kind === 'brochure');
  const stagedImages = staged.filter(s => s.kind === 'image');
  const today = new Date().toLocaleDateString('en-CA');

  return (
    <Modal title={property ? `Edit ${property.name}` : `Add a ${T.item}`} onClose={busy ? undefined : onClose} wide>
      <form method="post" className="prop-form" onSubmit={save}>
        {note && <p className="ai-note"><Icon name="spark" size={14} />{note}</p>}
        <div className="form-grid">
          <div className="full"><label className="label" htmlFor="pf-name">{T.Item} name</label><input id="pf-name" className="input" value={form.name} onChange={e => set('name', e.target.value)} placeholder={T.places ? 'e.g. Skyline Residency' : 'The name customers know it by'} required maxLength={140} /></div>
          <div><label className="label" htmlFor="pf-kind">Type</label><input id="pf-kind" className="input" value={form.kind} onChange={e => set('kind', e.target.value)} placeholder={T.kindHint} maxLength={140} /></div>
          <div><label className="label" htmlFor="pf-price">Price</label><input id="pf-price" className="input" value={form.price} onChange={e => set('price', e.target.value)} placeholder={T.priceHint} maxLength={100} /></div>
          {(T.places || form.location || form.mapUrl) && <>
          <div><label className="label" htmlFor="pf-loc">Location</label><input id="pf-loc" className="input" value={form.location} onChange={e => set('location', e.target.value)} placeholder="Baner, Pune" maxLength={300} /></div>
          <div><label className="label" htmlFor="pf-map">Google Maps link <span className="opt">optional</span></label><input id="pf-map" className="input" value={form.mapUrl} onChange={e => set('mapUrl', e.target.value)} placeholder="https://maps.app.goo.gl/…" inputMode="url" /></div>
          </>}
          <div className="full"><label className="label" htmlFor="pf-feat">Highlights <span className="opt">one per line</span></label><textarea id="pf-feat" className="textarea" rows={4} value={form.features} onChange={e => set('features', e.target.value)} placeholder={T.places ? 'Clubhouse and swimming pool\n5 min from Hinjewadi IT park\nRERA: P52100012345' : 'What makes it worth buying\nWhat’s included\nOffer or discount'} /></div>
          <div className="full"><label className="label" htmlFor="pf-desc">About the {T.places ? 'project' : T.item} <span className="opt">optional</span></label><textarea id="pf-desc" className="textarea" rows={2} value={form.description} onChange={e => set('description', e.target.value)} maxLength={4000} /></div>
          <div className="full keep-row">
            <span className="label" style={{ margin: 0 }}>Keep it</span>
            <label className="radio"><input type="radio" name="term" checked={form.term === 'long'} onChange={() => set('term', 'long')} /> Long term</label>
            <label className="radio"><input type="radio" name="term" checked={form.term === 'short'} onChange={() => set('term', 'short')} /> Short term, until</label>
            <input type="date" className="input" value={form.keepUntil} min={today} onChange={e => { set('keepUntil', e.target.value); set('term', 'short'); }} aria-label="Keep until date" />
          </div>
        </div>

        <div className="file-block">
          <div className="fb-head"><strong><Icon name="file" size={15} />Brochures</strong><button type="button" className="btn btn-sm" onClick={() => brochureInput.current?.click()}><Icon name="plus" />Add PDFs</button></div>
          <input ref={brochureInput} type="file" accept="application/pdf,.pdf" multiple hidden onChange={e => { addBrochures(e.target.files); e.target.value = ''; }} />
          {files.brochures.length + stagedBrochures.length === 0 ? <p className="hint">No brochure yet. Add one or more PDFs.</p> : (
            <ul className="file-list">
              {files.brochures.map(f => (
                <li key={f.id}><Icon name="file" size={16} /><a href={`/api/files/${f.id}`} target="_blank" rel="noopener noreferrer" className="grow">{f.name}</a><small>{sizeText(f.size)}</small>
                  <button type="button" className="icon-btn dark danger" onClick={() => removeFile(f)} aria-label={'Remove ' + f.name}><Icon name="trash" /></button></li>
              ))}
              {stagedBrochures.map(s => (
                <li key={s.key} className="new"><Icon name="file" size={16} /><span className="grow">{s.file.name}</span><small>{sizeText(s.file.size)} · new</small>
                  <button type="button" className="icon-btn dark" onClick={() => setStaged(x => x.filter(y => y.key !== s.key))} aria-label={'Remove ' + s.file.name}><Icon name="x" /></button></li>
              ))}
            </ul>
          )}
        </div>

        <div className="file-block">
          <div className="fb-head"><strong><Icon name="image" size={15} />Photos</strong><button type="button" className="btn btn-sm" onClick={() => imageInput.current?.click()}><Icon name="plus" />Add photos</button></div>
          <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={e => { addImages(e.target.files); e.target.value = ''; }} />
          {files.images.length + stagedImages.length === 0 ? <p className="hint">No photos yet. The first photo is the cover.</p> : (
            <div className="thumbs">
              {files.images.map(f => (
                <figure key={f.id} className={(coverId ?? files.images[0]?.id) === f.id ? 'cover' : ''}>
                  <img src={`/api/files/${f.id}`} alt={f.name} />
                  <button type="button" className="t-cover" onClick={() => setCoverId(f.id)} title="Use as cover" aria-label="Use as cover"><Icon name="star" size={14} /></button>
                  <button type="button" className="t-del" onClick={() => removeFile(f)} title="Remove" aria-label={'Remove ' + f.name}><Icon name="trash" size={14} /></button>
                </figure>
              ))}
              {stagedImages.map(s => (
                <figure key={s.key} className="new">
                  <img src={s.url} alt={s.file.name} />
                  <span className="t-new">New</span>
                  <button type="button" className="t-del" onClick={() => setStaged(x => x.filter(y => y.key !== s.key))} aria-label={'Remove ' + s.file.name}><Icon name="x" size={14} /></button>
                </figure>
              ))}
            </div>
          )}
        </div>

        <div className="row">
          {busy && busy !== 'saving' && <span className="hint grow">{busy === 'reading' ? 'Ask TAG is reading the brochure…' : busy === 'photos' ? 'Preparing photos…' : busy}</span>}
          <button type="button" className="btn" onClick={onClose} disabled={Boolean(busy)}>Cancel</button>
          <button className="btn btn-primary" disabled={Boolean(busy)}>{busy ? <span className="spinner" /> : <Icon name="check" />}{property ? 'Save changes' : `Add ${T.item}`}</button>
        </div>
      </form>
    </Modal>
  );
}
