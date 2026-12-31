import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, CalendarDays, Check, ChevronDown, CircleHelp, Clock3, Compass, DoorOpen, Edit3, Filter, LayoutDashboard, MapPin, Menu, Plus, RefreshCw, Search, Settings2, Ticket, Trash2, Users, X } from 'lucide-react';
import './style.css';

const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();
const localApiUrl = import.meta.env.DEV ? 'http://127.0.0.1:5000' : '';
const apiUrl = configuredApiUrl || localApiUrl;
const secureRenderApiUrl = import.meta.env.PROD && /^http:\/\/.+\.onrender\.com(?::\d+)?(?:\/|$)/i.test(apiUrl)
  ? apiUrl.replace(/^http:\/\//i, 'https://')
  : apiUrl;
const API = secureRenderApiUrl.replace(/\/+$/, '');
const CATEGORIES = ['All', 'Technical', 'Cultural', 'Sports', 'Workshop', 'Summit'];
const blank = { name: '', category: 'Technical', date: '', time: '', venue: '', capacity: 100, description: '', organizer: '', image: '' };
const call = async (path, options = {}) => {
  if (!API) throw new Error('Set VITE_API_URL to the deployed CampusConnect API URL in the Vercel project settings.');
  if (import.meta.env.PROD && !API.startsWith('https://')) throw new Error('The production API URL must use HTTPS.');
  let response;
  try {
    response = await fetch(`${API}${path}`, { ...options, mode: 'cors', headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(options.headers || {}) } });
  } catch {
    throw new Error(`Could not reach the CampusConnect API at ${API}. Check the Render service and its CORS settings.`);
  }
  let data; try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
};
const normalize = e => ({ ...e, name: e.name ?? e.event_name ?? e.title ?? 'Untitled event', date: e.date ?? e.event_date ?? '', time: e.time ?? e.event_time ?? '', venue: e.venue ?? e.location ?? '', organizer: e.organizer ?? e.organizer_name ?? '', category: e.category ?? 'Campus', capacity: Number(e.capacity ?? 0), description: e.description ?? '', is_open: e.is_open !== false && e.is_open !== 0 && e.status !== 'closed', image: e.image ?? '' });
const fmtDate = value => { if (!value) return 'Date to be announced'; const d = new Date(`${value}T00:00:00`); return Number.isNaN(d.valueOf()) ? value : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(d); };
const initials = text => (text || 'CC').split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('');

function App() {
  const [role, setRole] = useState('Student');
  const [userId, setUserId] = useState(localStorage.getItem('cc-user-id') || '');
  const [events, setEvents] = useState([]), [registrations, setRegistrations] = useState([]), [attendees, setAttendees] = useState({});
  const [page, setPage] = useState('Explore events'), [query, setQuery] = useState(''), [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(''), [error, setError] = useState(''), [toast, setToast] = useState('');
  const [form, setForm] = useState(blank), [editing, setEditing] = useState(null), [selected, setSelected] = useState(null), [editOpen, setEditOpen] = useState(false);
  const [eventFilter, setEventFilter] = useState('All events');
  const notice = message => { setToast(message); window.setTimeout(() => setToast(''), 2800); };
  const refresh = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true); setError('');
    try {
      const data = await call('/api/events'); setEvents((Array.isArray(data) ? data : []).map(normalize));
      if (userId) {
        const mine = await call(`/api/me/registrations?user_id=${encodeURIComponent(userId)}`);
        setRegistrations(Array.isArray(mine) ? mine : []);
      } else setRegistrations([]);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [userId]);
  useEffect(() => { refresh(); const timer = setInterval(() => refresh(true), 12000); return () => clearInterval(timer); }, [refresh]);
  useEffect(() => { if (selected?.id) call(`/api/events/${selected.id}/registrations`).then(data => setAttendees(v => ({ ...v, [selected.id]: data }))).catch(e => setError(e.message)); }, [selected]);
  const registered = useMemo(() => new Set(registrations.map(r => String(r.event_id))), [registrations]);
  const counts = useMemo(() => registrations.reduce((o, r) => ({ ...o, [r.event_id]: (o[r.event_id] || 0) + 1 }), {}), [registrations]);
  const filtered = events.filter(e => (role === 'Organizer' && page === 'My events' ? true : true) && (category === 'All' || e.category === category) && `${e.name} ${e.venue} ${e.organizer} ${e.description}`.toLowerCase().includes(query.toLowerCase()) && (role === 'Student' && page === 'My registrations' ? registered.has(String(e.id)) : true));
  const saveUser = value => { setUserId(value.trim()); localStorage.setItem('cc-user-id', value.trim()); setRegistrations([]); };
  const enroll = async event => {
    if (!userId) { setError('Enter your Supabase user UUID in the top bar to register.'); return; }
    if (!event.is_open || (event.capacity > 0 && (event.registered_count ?? event.registration_count ?? 0) >= event.capacity)) return;
    setBusy(String(event.id)); setError('');
    try { await call('/api/registrations', { method: 'POST', body: JSON.stringify({ user_id: userId, event_id: event.id }) }); notice(`You're registered for ${event.name}.`); await refresh(true); }
    catch (e) { setError(e.message); await refresh(true); } finally { setBusy(''); }
  };
  const unenroll = async event => {
    setBusy(String(event.id)); setError('');
    try { await call(`/api/registrations?user_id=${encodeURIComponent(userId)}&event_id=${encodeURIComponent(event.id)}`, { method: 'DELETE' }); notice(`Registration removed from ${event.name}.`); await refresh(true); }
    catch (e) { setError(e.message); } finally { setBusy(''); }
  };
  const beginCreate = () => { setEditing(null); setForm({ ...blank, organizer: role === 'Organizer' ? (localStorage.getItem('cc-organizer') || '') : '' }); setEditOpen(true); };
  const beginEdit = event => { setEditing(event.id); setForm({ ...blank, ...event, capacity: event.capacity || 0 }); setEditOpen(true); };
  const saveEvent = async e => {
    e.preventDefault(); setBusy('save'); setError('');
    const payload = { ...form, capacity: Number(form.capacity), organizer: form.organizer.trim() };
    try {
      await call(editing ? `/api/events/${editing}` : '/api/events', { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
      localStorage.setItem('cc-organizer', payload.organizer); setEditOpen(false); setForm(blank); notice(editing ? 'Event updated.' : 'Event published.'); await refresh(true);
    } catch (err) { setError(err.message); } finally { setBusy(''); }
  };
  const closeEvent = async event => { setBusy(String(event.id)); try { await call(`/api/events/${event.id}`, { method: 'PATCH', body: JSON.stringify({ is_open: !event.is_open }) }); notice(event.is_open ? 'Registration closed.' : 'Registration reopened.'); await refresh(true); } catch (e) { setError(e.message); } finally { setBusy(''); } };
  const removeEvent = async event => { if (!window.confirm(`Delete “${event.name}”?`)) return; setBusy(String(event.id)); try { await call(`/api/events/${event.id}`, { method: 'DELETE' }); notice('Event deleted.'); await refresh(true); } catch (e) { setError(e.message); } finally { setBusy(''); } };
  const loadRoster = async event => { setSelected(event); try { const data = await call(`/api/events/${event.id}/registrations`); setAttendees(v => ({ ...v, [event.id]: data })); } catch (e) { setError(e.message); } };
  const nav = role === 'Student' ? [['Explore events', Compass], ['My registrations', Ticket]] : [['Dashboard', LayoutDashboard], ['Create event', Plus], ['My events', CalendarDays]];
  const totalRegistered = events.reduce((n, e) => n + Number(e.registration_count ?? e.registered_count ?? 0), 0);
  const title = role === 'Student' ? (page === 'My registrations' ? 'My registrations' : 'Explore campus events') : page === 'Create event' ? 'Create an event' : page === 'My events' ? 'Your events' : 'Organizer dashboard';
  return <div className="shell">
    <aside className="sidebar"><a className="brand" href="#home" onClick={() => setPage(nav[0][0])}><span className="brand-mark">CC</span><span>Campus<span>Connect</span></span></a>
      <div className="workspace-label">WORKSPACE</div><nav>{nav.map(([label, Icon]) => <button key={label} className={`nav-link ${page === label ? 'active' : ''}`} onClick={() => { setPage(label); setCategory('All'); }}><Icon size={18}/>{label}</button>)}</nav>
      {role === 'Organizer' && <button className="create-side" onClick={beginCreate}><Plus size={18}/> Create new event</button>}
      <div className="side-bottom"><div className="help-card"><div className="help-icon"><CircleHelp size={18}/></div><b>Need a hand?</b><span>Campus events, all in one place.</span></div><div className="profile-row"><div className="avatar">{initials(userId)}</div><div className="profile-text"><b>{userId ? userId.slice(0, 18) : 'Set your user ID'}</b><span>{role} workspace</span></div><Settings2 size={17}/></div></div>
    </aside>
    <main className="main"><header className="topbar"><div className="mobile-brand"><span className="brand-mark">CC</span>CampusConnect</div><div className="breadcrumb">CampusConnect <span>/</span> {page}</div><div className="top-actions"><label className="user-input"><span>USER ID</span><input aria-label="Supabase user ID" value={userId} onChange={e => saveUser(e.target.value)} placeholder="Paste user UUID"/></label><div className="role-select"><Users size={16}/><select value={role} onChange={e => { const r = e.target.value; setRole(r); setPage(r === 'Student' ? 'Explore events' : 'Dashboard'); setCategory('All'); }} aria-label="Switch user role"><option>Student</option><option>Organizer</option></select><ChevronDown size={14}/></div><button className="icon-btn" title="Refresh data" onClick={() => refresh()}><RefreshCw size={17}/></button><div className="avatar top-avatar">{initials(userId)}</div></div></header>
      <section className="content"><div className="page-heading"><div><div className="eyebrow">{role === 'Student' ? 'YOUR CAMPUS, IN MOTION' : 'ORGANIZER STUDIO'}</div><h1>{title}</h1><p>{role === 'Student' ? 'Find your next idea, connection, or experience.' : 'Create meaningful campus experiences and keep every detail in sync.'}</p></div>{role === 'Organizer' && <button className="primary-btn" onClick={beginCreate}><Plus size={17}/> Create event</button>}</div>
      {error && <div className="alert"><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss"><X size={16}/></button></div>}
      {role === 'Organizer' && <div className="metric-grid"><Metric icon={CalendarDays} label="Published events" value={events.length} detail="Across your workspace"/><Metric icon={Users} label="Registrations" value={totalRegistered} detail="Across listed events"/><Metric icon={Activity} label="Open for registration" value={events.filter(e => e.is_open).length} detail="Accepting students"/></div>}
      <div className="toolbar"><div className="search-box"><Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search events, venues, organizers..."/></div><div className="category-row"><Filter size={15}/>{CATEGORIES.map(c => <button key={c} onClick={() => setCategory(c)} className={`chip ${category === c ? 'chosen' : ''}`}>{c}</button>)}</div></div>
      <div className="section-head"><div><h2>{role === 'Student' && page === 'My registrations' ? 'Your registered events' : role === 'Organizer' && page === 'My events' ? 'Manage events' : 'Campus events'}</h2><span>{filtered.length} {filtered.length === 1 ? 'event' : 'events'} {loading ? '· refreshing' : ''}</span></div>{role === 'Organizer' && <select className="subtle-select" value={eventFilter} onChange={e => setEventFilter(e.target.value)}><option>All events</option><option>Open</option><option>Closed</option></select>}</div>
      {loading ? <div className="loading"><span className="spinner"/>Loading events from Supabase…</div> : filtered.filter(e => role !== 'Organizer' || page !== 'My events' || eventFilter === 'All events' || (eventFilter === 'Open') === e.is_open).length === 0 ? <div className="empty"><div className="empty-icon"><CalendarDays size={24}/></div><h3>{error ? 'Could not load events' : 'Nothing here yet'}</h3><p>{error ? 'Check the API URL and backend connection, then try again.' : role === 'Organizer' ? 'Create your first event and students will see it here.' : 'Try another search or category, or check back soon.'}</p>{role === 'Organizer' && <button className="primary-btn" onClick={beginCreate}><Plus size={16}/> Create event</button>}</div> : <div className="event-grid">{filtered.filter(e => role !== 'Organizer' || page !== 'My events' || eventFilter === 'All events' || (eventFilter === 'Open') === e.is_open).map(event => <EventCard key={event.id} event={event} role={role} enrolled={registered.has(String(event.id))} busy={busy === String(event.id)} count={Number(event.registration_count ?? event.registered_count ?? counts[event.id] ?? 0)} onOpen={() => role === 'Organizer' ? loadRoster(event) : setSelected(event)} onRegister={() => registered.has(String(event.id)) ? unenroll(event) : enroll(event)} onEdit={() => beginEdit(event)} onClose={() => closeEvent(event)} onDelete={() => removeEvent(event)}/>)}</div>}
      <div className="sync-note"><span className="live-dot"/>Live data · refreshes automatically every 12 seconds <span className="sync-sep">·</span><button onClick={() => refresh()}><RefreshCw size={13}/> Refresh now</button></div>
      </section></main>
    {editOpen && <div className="overlay" onMouseDown={e => e.target === e.currentTarget && setEditOpen(false)}><form className="dialog form-dialog" onSubmit={saveEvent}><div className="dialog-head"><div><div className="eyebrow">EVENT DETAILS</div><h2>{editing ? 'Edit event' : 'Create new event'}</h2></div><button type="button" className="icon-btn" onClick={() => setEditOpen(false)}><X size={18}/></button></div><div className="form-grid">
      <Field label="Event name" wide><input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Spring innovation showcase"/></Field>
      <Field label="Category"><select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{CATEGORIES.slice(1).map(c => <option key={c}>{c}</option>)}</select></Field>
      <Field label="Organizer"><input required value={form.organizer} onChange={e => setForm({ ...form, organizer: e.target.value })} placeholder="Club or department"/></Field>
      <Field label="Date"><input required type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })}/></Field>
      <Field label="Time"><input required value={form.time} onChange={e => setForm({ ...form, time: e.target.value })} placeholder="10:00 – 14:00"/></Field>
      <Field label="Venue"><input required value={form.venue} onChange={e => setForm({ ...form, venue: e.target.value })} placeholder="Building and room"/></Field>
      <Field label="Seat capacity"><input required type="number" min="1" value={form.capacity} onChange={e => setForm({ ...form, capacity: e.target.value })}/></Field>
      <Field label="Banner image URL" wide><input type="url" value={form.image} onChange={e => setForm({ ...form, image: e.target.value })} placeholder="https://… (optional)"/></Field>
      <Field label="Description" wide><textarea required rows="4" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="What should students know?"/></Field>
      </div><div className="dialog-actions"><button type="button" className="secondary-btn" onClick={() => setEditOpen(false)}>Cancel</button><button className="primary-btn" disabled={busy === 'save'}>{busy === 'save' ? 'Saving…' : editing ? 'Save changes' : 'Publish event'}</button></div></form></div>}
    {selected && <div className="overlay" onMouseDown={e => e.target === e.currentTarget && setSelected(null)}><div className="dialog detail-dialog"><button className="dialog-x icon-btn" onClick={() => setSelected(null)}><X size={18}/></button><div className="detail-cover" style={selected.image ? { backgroundImage: `linear-gradient(0deg,rgba(0,21,57,.6),transparent),url("${selected.image}")` } : {}}><span className="category-tag">{selected.category}</span></div><div className="detail-body"><div className="eyebrow">{selected.organizer}</div><h2>{selected.name}</h2><div className="detail-meta"><span><CalendarDays size={16}/>{fmtDate(selected.date)}</span><span><Clock3 size={16}/>{selected.time || 'Time to be announced'}</span><span><MapPin size={16}/>{selected.venue || 'Venue to be announced'}</span></div><p>{selected.description || 'More event details will be shared by the organizer.'}</p><div className="seat-row"><span><Users size={16}/> {Number(selected.registration_count ?? selected.registered_count ?? counts[selected.id] ?? (role === 'Student' ? 0 : attendees[selected.id]?.length) ?? 0)} registered</span><span>{selected.capacity ? `${Math.max(0, selected.capacity - Number(selected.registration_count ?? selected.registered_count ?? counts[selected.id] ?? (role === 'Student' ? 0 : attendees[selected.id]?.length) ?? 0))} seats left` : 'Capacity not set'}</span></div>
      {role === 'Student' ? <button className={`primary-btn full-btn ${registered.has(String(selected.id)) ? 'success-btn' : ''}`} disabled={busy === String(selected.id) || (!registered.has(String(selected.id)) && (!selected.is_open || (selected.capacity && Number(selected.registration_count ?? selected.registered_count ?? counts[selected.id] ?? 0) >= selected.capacity)))} onClick={() => registered.has(String(selected.id)) ? unenroll(selected) : enroll(selected)}>{busy === String(selected.id) ? 'Please wait…' : registered.has(String(selected.id)) ? 'Cancel registration' : !selected.is_open ? 'Registration closed' : 'Register for event'}</button> : <><h3 className="attendee-title">Registered students <span>{attendees[selected.id]?.length ?? '…'}</span></h3><div className="attendee-list">{(attendees[selected.id] || []).map((row, i) => <div className="attendee" key={row.id || row.user_id || i}><div className="avatar small-avatar">{initials(row.user?.name || row.user?.full_name || row.user?.email || row.user_id)}</div><div><b>{row.user?.name || row.user?.full_name || row.user?.email || row.user_id}</b><span>{row.user?.student_id || row.user?.department || row.user?.email || `Registered ${row.created_at ? new Date(row.created_at).toLocaleDateString() : ''}`}</span></div></div>)}{attendees[selected.id]?.length === 0 && <p className="quiet">No students have registered yet.</p>}</div></>}</div></div></div>}
    {toast && <div role="status" className="toast"><Check size={17}/>{toast}</div>}
  </div>;
}
function Metric({ icon: Icon, label, value, detail }) { return <article className="metric"><div className="metric-top"><span>{label}</span><span className="metric-icon"><Icon size={18}/></span></div><strong>{value}</strong><small>{detail}</small></article>; }
function Field({ label, wide, children }) { return <label className={`field ${wide ? 'wide' : ''}`}><span>{label}</span>{children}</label>; }
function EventCard({ event, role, enrolled, busy, count, onOpen, onRegister, onEdit, onClose, onDelete }) {
  const full = event.capacity > 0 && count >= event.capacity;
  return <article className="event-card"><button className="event-art" onClick={onOpen} style={event.image ? { backgroundImage: `linear-gradient(0deg,rgba(0,21,57,.30),transparent 70%),url("${event.image}")` } : {}} aria-label={`View ${event.name}`}><span className="category-tag">{event.category}</span><span className={`status-tag ${event.is_open ? 'open' : 'closed'}`}><i/>{event.is_open ? full ? 'Full' : 'Open' : 'Closed'}</span></button><div className="card-body"><div className="event-overline">{event.organizer || 'Campus organization'}</div><button className="event-title" onClick={onOpen}>{event.name}</button><p className="event-description">{event.description || 'Join students from across campus for this upcoming event.'}</p><div className="event-facts"><span><CalendarDays size={15}/>{fmtDate(event.date)}</span><span><MapPin size={15}/>{event.venue || 'Venue announced soon'}</span></div><div className="capacity"><div className="capacity-copy"><span><Users size={14}/>{count} registered</span><span>{event.capacity ? `${Math.max(0, event.capacity - count)} seats left` : 'Open capacity'}</span></div>{event.capacity > 0 && <div className="capacity-track"><i style={{ width: `${Math.min(100, count / event.capacity * 100)}%` }}/></div>}</div></div><footer className="card-footer">{role === 'Student' ? <><button className="secondary-btn" onClick={onOpen}>View details</button><button className={`primary-btn ${enrolled ? 'success-btn' : ''}`} disabled={busy || (!enrolled && (!event.is_open || full))} onClick={onRegister}>{busy ? 'Please wait…' : enrolled ? 'Registered' : full ? 'Full' : !event.is_open ? 'Closed' : 'Register'}</button></> : <><button className="secondary-btn" onClick={onOpen}><Users size={15}/> {count} attendees</button><button className="icon-btn" title="Edit event" onClick={onEdit}><Edit3 size={16}/></button><button className="icon-btn" title={event.is_open ? 'Close registration' : 'Open registration'} onClick={onClose}><DoorOpen size={16}/></button><button className="icon-btn danger-icon" title="Delete event" onClick={onDelete}><Trash2 size={16}/></button></>}</footer></article>;
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
