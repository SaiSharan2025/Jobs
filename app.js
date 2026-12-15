'use strict';

const STATUSES = ['saved', 'applied', 'screening', 'interview', 'offer', 'rejected'];
const RANK = { saved: 0, applied: 1, screening: 2, interview: 3, offer: 4 };
const KEY = 'jt.v1';
const UA_DAYS_NEW = 14;

/* ---------- storage ---------- */
function load() {
  const base = { jobs: [], watched: [], goal: 10 };
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      jobs: Array.isArray(d.jobs) ? d.jobs : [],
      watched: Array.isArray(d.watched) ? d.watched : [],
      goal: Number(d.goal) > 0 ? Number(d.goal) : 10,
    };
  } catch { return base; }
}
let db = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(db));

/* ---------- helpers ---------- */
const uid = () => crypto.randomUUID();
const $ = (s, r = document) => r.querySelector(s);
const pad = (n) => String(n).padStart(2, '0');
const dayStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dayStr(new Date());
const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

function safeUrl(u) {
  if (!u) return null;
  try {
    const p = new URL(u);
    return p.protocol === 'https:' || p.protocol === 'http:' ? p.toString() : null;
  } catch { return null; }
}

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  let value;
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'value') value = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    n.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  if (value !== undefined) n.value = value;
  return n;
}
const clear = (n) => { while (n.firstChild) n.removeChild(n.firstChild); };

/* ---------- job model ---------- */
function setStatus(job, status) {
  if (job.status === status) return;
  job.status = status;
  job.history.push({ to: status, at: Date.now() });
  if (status === 'applied' && !job.appliedAt) job.appliedAt = today();
}

function maxRank(job) {
  let r = RANK[job.status] ?? -1;
  for (const h of job.history) r = Math.max(r, RANK[h.to] ?? -1);
  return r;
}

function addJob(f) {
  db.jobs.push({
    id: uid(), title: f.title, company: f.company || '', location: f.location || '',
    url: safeUrl(f.url) || '', status: 'saved', appliedAt: '', followup: f.followup || '',
    notes: '', interviews: [], contacts: [], sourceKey: f.sourceKey || '',
    history: [{ to: 'saved', at: Date.now() }], createdAt: Date.now(),
  });
  save();
}

/* ---------- tabs ---------- */
function showTab(name) {
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  ['tracker', 'dashboard', 'watch'].forEach((t) => { $(`#tab-${t}`).hidden = t !== name; });
  render(name);
}
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
const activeTab = () => document.querySelector('.tab.active').dataset.tab;
const render = (name = activeTab()) => {
  if (name === 'tracker') renderBoard();
  else if (name === 'dashboard') renderDashboard();
  else renderWatch();
};

/* ---------- tracker ---------- */
$('#addForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  if (!f.title.trim()) return;
  f.title = f.title.trim();
  addJob(f);
  e.target.reset();
  renderBoard();
});

let dragId = null;
function renderBoard() {
  const board = $('#board');
  clear(board);
  const t = today();
  for (const status of STATUSES) {
    const jobs = db.jobs.filter((j) => j.status === status);
    const col = el('section', { class: 'col' }, el('h3', {}, status, ' ', el('span', {}, `(${jobs.length})`)));
    col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('over'); });
    col.addEventListener('dragleave', () => col.classList.remove('over'));
    col.addEventListener('drop', () => {
      col.classList.remove('over');
      const job = db.jobs.find((j) => j.id === dragId);
      if (job) { setStatus(job, status); save(); renderBoard(); }
      dragId = null;
    });
    for (const j of jobs) {
      const card = el('article', { class: 'job', draggable: 'true' },
        el('div', { class: 't' }, j.title),
        j.company && el('div', { class: 'm' }, j.company),
        j.followup && el('div', { class: `due${j.followup < t ? ' late' : ''}` }, `follow-up ${j.followup}`),
        el('select', {
          value: j.status,
          onclick: (e) => e.stopPropagation(),
          onchange: (e) => { setStatus(j, e.target.value); save(); renderBoard(); },
        }, STATUSES.map((s) => el('option', { value: s }, s))));
      card.addEventListener('dragstart', () => { dragId = j.id; });
      card.addEventListener('click', () => openDrawer(j.id));
      col.append(card);
    }
    board.append(col);
  }
}

/* ---------- drawer ---------- */
const drawer = $('#drawer');
drawer.addEventListener('click', (e) => { if (e.target === drawer) drawer.close(); });

function openDrawer(id, tab = 'overview') {
  const job = db.jobs.find((j) => j.id === id);
  if (!job) return;
  clear(drawer);
  const body = el('div');
  const tabs = el('div', { class: 'dtabs' }, ['overview', 'interviews', 'contacts'].map((t) =>
    el('button', { class: t === tab ? 'active' : '', onclick: () => openDrawer(id, t) }, t)));

  if (tab === 'overview') {
    const follow = el('input', { type: 'date', value: job.followup });
    const notes = el('textarea', { rows: '7', value: job.notes });
    body.append(
      el('label', {}, 'Status', el('select', {
        value: job.status,
        onchange: (e) => { setStatus(job, e.target.value); save(); renderBoard(); },
      }, STATUSES.map((s) => el('option', { value: s }, s)))),
      el('label', {}, 'Follow-up date', follow),
      el('label', {}, 'Notes', notes),
      el('div', { class: 'btnrow' },
        el('button', { class: 'primary', onclick: () => {
          job.followup = follow.value; job.notes = notes.value; save(); renderBoard(); drawer.close();
        } }, 'Save'),
        el('button', { class: 'danger', onclick: () => {
          if (confirm('Delete this job?')) {
            db.jobs = db.jobs.filter((j) => j.id !== id); save(); renderBoard(); drawer.close();
          }
        } }, 'Delete')));
  }

  if (tab === 'interviews') {
    const round = el('input', { placeholder: 'Round (e.g. Round 1)' });
    const when = el('input', { type: 'datetime-local' });
    const list = el('ul', { class: 'list' },
      job.interviews.length === 0 ? el('li', { class: 'muted' }, 'No interviews yet.') :
        job.interviews.map((iv) => el('li', {},
          el('div', {}, el('strong', {}, iv.round || 'Interview'),
            el('div', { class: 'muted' }, iv.when ? new Date(iv.when).toLocaleString() : 'No date')),
          el('div', { class: 'actions' },
            el('select', { value: iv.outcome, onchange: (e) => { iv.outcome = e.target.value; save(); } },
              ['pending', 'passed', 'failed', 'cancelled'].map((o) => el('option', { value: o }, o))),
            el('button', { class: 'danger', onclick: () => {
              job.interviews = job.interviews.filter((x) => x !== iv); save(); openDrawer(id, tab);
            } }, 'Delete')))));
    body.append(list, el('div', { class: 'sub' }, round, when,
      el('div', { class: 'btnrow' }, el('button', { class: 'primary', onclick: () => {
        job.interviews.push({
          round: round.value.trim(),
          when: when.value ? new Date(when.value).toISOString() : '',
          outcome: 'pending',
        });
        save(); openDrawer(id, tab);
      } }, 'Add interview'))));
  }

  if (tab === 'contacts') {
    const name = el('input', { placeholder: 'Name' });
    const role = el('input', { placeholder: 'Role' });
    const email = el('input', { type: 'email', placeholder: 'Email' });
    const list = el('ul', { class: 'list' },
      job.contacts.length === 0 ? el('li', { class: 'muted' }, 'No contacts yet.') :
        job.contacts.map((c) => el('li', {},
          el('div', {}, el('strong', {}, c.name), c.role && ` , ${c.role}`,
            c.email && el('div', {}, el('a', { href: `mailto:${c.email}` }, c.email))),
          el('button', { class: 'danger', onclick: () => {
            job.contacts = job.contacts.filter((x) => x !== c); save(); openDrawer(id, tab);
          } }, 'Delete'))));
    body.append(list, el('div', { class: 'sub' }, name, role, email,
      el('div', { class: 'btnrow' }, el('button', { class: 'primary', onclick: () => {
        if (!name.value.trim()) return;
        job.contacts.push({ name: name.value.trim(), role: role.value.trim(), email: email.value.trim() });
        save(); openDrawer(id, tab);
      } }, 'Add contact'))));
  }

  const link = safeUrl(job.url);
  drawer.append(
    el('button', { class: 'ghost', style: 'float:right', onclick: () => drawer.close() }, 'Close'),
    el('h2', {}, job.title),
    el('div', { class: 'muted' }, [job.company, job.location].filter(Boolean).join(' · ')),
    link && el('a', { href: link, target: '_blank', rel: 'noopener noreferrer' }, 'Open apply page'),
    tabs, body);
  if (!drawer.open) drawer.showModal();
}

/* ---------- dashboard ---------- */
function weekStart(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

function renderDashboard() {
  const jobs = db.jobs;
  const applied = jobs.filter((j) => j.appliedAt);
  const responded = applied.filter((j) => maxRank(j) >= 2).length;
  const rate = applied.length ? Math.round((responded / applied.length) * 100) : 0;
  const count = (s) => jobs.filter((j) => j.status === s).length;
  const active = count('applied') + count('screening') + count('interview');

  const tiles = $('#tiles'); clear(tiles);
  [['Applied', applied.length, ''], ['Active', active, 'applied, screening, interview'],
   ['Interviews', count('interview'), ''], ['Offers', count('offer'), `Response rate ${rate}%`]]
    .forEach(([l, n, h]) => tiles.append(el('div', { class: 'tile' },
      el('div', { class: 'l' }, l), el('div', { class: 'n' }, n), el('div', { class: 'h' }, h))));

  const start = weekStart(new Date());
  const weeks = [];
  for (let i = 7; i >= 0; i--) {
    const s = new Date(start); s.setDate(s.getDate() - i * 7);
    const e = new Date(s); e.setDate(e.getDate() + 7);
    const n = applied.filter((j) => { const d = parseDay(j.appliedAt); return d >= s && d < e; }).length;
    weeks.push({ label: `${s.getMonth() + 1}/${s.getDate()}`, n });
  }
  drawChart(weeks, db.goal);
  const thisWeek = weeks[weeks.length - 1].n;
  $('#goalText').textContent = `This week: ${thisWeek} / ${db.goal}`;
  $('#goalBar').style.width = `${Math.min(100, Math.round((thisWeek / db.goal) * 100))}%`;
  $('#goalInput').value = db.goal;

  const fun = $('#funnel'); clear(fun);
  const stages = ['saved', 'applied', 'screening', 'interview', 'offer'];
  const counts = stages.map((_, k) => jobs.filter((j) => maxRank(j) >= k).length);
  const max = Math.max(1, ...counts);
  stages.forEach((s, i) => {
    const conv = i > 0 && counts[i - 1] > 0 ? ` (${Math.round((counts[i] / counts[i - 1]) * 100)}%)` : '';
    fun.append(el('div', { class: 'frow' },
      el('div', { class: 'top' }, el('span', {}, s), el('span', {}, `${counts[i]}${conv}`)),
      el('div', { class: 'bar' }, el('div', { style: `width:${(counts[i] / max) * 100}%` }))));
  });

  const t = today();
  const limit = new Date(); limit.setDate(limit.getDate() + 3);
  const fu = jobs
    .filter((j) => j.followup && j.followup <= dayStr(limit) && ['saved', 'applied', 'screening', 'interview'].includes(j.status))
    .sort((a, b) => a.followup.localeCompare(b.followup)).slice(0, 10);
  const fl = $('#followups'); clear(fl);
  if (!fu.length) fl.append(el('li', { class: 'muted' }, 'Nothing due in the next 3 days.'));
  fu.forEach((j) => fl.append(el('li', { style: 'cursor:pointer', onclick: () => openDrawer(j.id) },
    el('span', {}, j.title, j.company && `, ${j.company}`),
    el('span', { class: j.followup < t ? 'late' : 'muted' }, `${j.followup < t ? 'overdue ' : ''}${j.followup}`))));

  const up = [];
  jobs.forEach((j) => j.interviews.forEach((iv) => {
    if (iv.when && new Date(iv.when) >= new Date()) up.push({ j, iv });
  }));
  up.sort((a, b) => new Date(a.iv.when) - new Date(b.iv.when));
  const il = $('#interviews'); clear(il);
  if (!up.length) il.append(el('li', { class: 'muted' }, 'No interviews scheduled.'));
  up.slice(0, 5).forEach(({ j, iv }) => il.append(el('li', { style: 'cursor:pointer', onclick: () => openDrawer(j.id, 'interviews') },
    el('span', {}, j.title, j.company && `, ${j.company}`, iv.round && ` (${iv.round})`),
    el('span', { class: 'muted' }, new Date(iv.when).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })))));
}

$('#goalInput').addEventListener('change', (e) => {
  const v = parseInt(e.target.value, 10);
  if (v > 0 && v <= 100) { db.goal = v; save(); renderDashboard(); }
});

function drawChart(weeks, goal) {
  const NS = 'http://www.w3.org/2000/svg';
  const W = 560, H = 190, padL = 28, padB = 24, padT = 10;
  const max = Math.max(goal, ...weeks.map((w) => w.n), 1);
  const bw = (W - padL) / weeks.length;
  const y = (v) => padT + (H - padT - padB) * (1 - v / max);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('width', '100%');
  const add = (tag, attrs, text) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text != null) n.textContent = text;
    svg.append(n); return n;
  };
  add('line', { x1: padL, x2: W, y1: y(goal), y2: y(goal), stroke: '#9aa3b2', 'stroke-dasharray': '4 4' });
  add('text', { x: 0, y: y(goal) + 4, 'font-size': 10, fill: '#8a93a2' }, goal);
  weeks.forEach((w, i) => {
    const h = (H - padT - padB) * (w.n / max);
    add('rect', { x: padL + i * bw + 6, y: y(w.n), width: bw - 12, height: h, rx: 4, fill: '#4f46e5' });
    add('text', { x: padL + i * bw + bw / 2, y: H - 8, 'font-size': 10, 'text-anchor': 'middle', fill: '#5b6472' }, w.label);
    if (w.n) add('text', { x: padL + i * bw + bw / 2, y: y(w.n) - 3, 'font-size': 10, 'text-anchor': 'middle', fill: '#1f2430' }, w.n);
  });
  const box = $('#chart'); clear(box); box.append(svg);
}

/* ---------- watch list (Greenhouse / Lever) ---------- */
const TOKEN_RE = /^[a-zA-Z0-9_-]{1,80}$/;
let boardJobs = {};   // watched id -> [{id,title,location,url}] (memory only)

function parseInput(raw, hint) {
  const s = raw.trim();
  let provider = hint === 'greenhouse' || hint === 'lever' ? hint : '';
  let token = '', region = 'global';
  if (/^https?:\/\//i.test(s)) {
    let u; try { u = new URL(s); } catch { return { error: 'That link is not valid' }; }
    const host = u.hostname.toLowerCase();
    const first = u.pathname.split('/').filter(Boolean)[0] || '';
    if (host === 'greenhouse.io' || host.endsWith('.greenhouse.io')) {
      provider = 'greenhouse';
      token = u.searchParams.get('for') || (first === 'embed' ? '' : first);
    } else if (host === 'jobs.lever.co' || host === 'jobs.eu.lever.co') {
      provider = 'lever'; token = first; region = host === 'jobs.eu.lever.co' ? 'eu' : 'global';
    } else return { error: 'Only Greenhouse and Lever careers links are supported' };
  } else token = s;
  if (!provider) return { error: 'Choose Greenhouse or Lever for a plain board name' };
  if (!TOKEN_RE.test(token)) return { error: 'Could not find a board name in that input' };
  return { provider, token, region };
}

async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (res.status === 404) { const e = new Error('Board not found'); e.notFound = true; throw e; }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchBoard(w) {
  if (w.provider === 'greenhouse') {
    const b = await getJson(`https://boards-api.greenhouse.io/v1/boards/${w.token}/jobs`);
    return { region: 'global', jobs: (b.jobs || []).map((j) => ({
      id: String(j.id), title: String(j.title || 'Untitled'),
      location: (j.location && j.location.name) || '', url: safeUrl(j.absolute_url) || '' })) };
  }
  const tryRegion = async (region) => {
    const host = region === 'eu' ? 'api.eu.lever.co' : 'api.lever.co';
    const b = await getJson(`https://${host}/v0/postings/${w.token}?mode=json`);
    return { region, jobs: (Array.isArray(b) ? b : []).map((j) => ({
      id: String(j.id), title: String(j.text || 'Untitled'),
      location: (j.categories && j.categories.location) || '',
      url: safeUrl(j.hostedUrl || j.applyUrl) || '' })) };
  };
  try { return await tryRegion(w.region || 'global'); }
  catch (e) { if (e.notFound && (w.region || 'global') === 'global') return tryRegion('eu'); throw e; }
}

async function refreshWatched(w) {
  try {
    const { jobs, region } = await fetchBoard(w);
    const baseline = !w.checkedAt;
    const now = Date.now();
    w.seen = w.seen || {};
    for (const j of jobs) if (!(j.id in w.seen)) w.seen[j.id] = baseline ? 0 : now;
    w.region = region; w.checkedAt = now; w.error = '';
    boardJobs[w.id] = jobs;
    save();
    return true;
  } catch (e) {
    w.error = e.message || 'Failed'; save();
    return false;
  }
}

$('#watchForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  const msg = $('#watchMsg'); msg.className = 'msg'; msg.textContent = '';
  const p = parseInput(f.input, f.provider);
  if (p.error) { msg.textContent = p.error; return; }
  if (db.watched.some((w) => w.provider === p.provider && w.token === p.token)) {
    msg.textContent = 'You already watch this board'; return;
  }
  if (db.watched.length >= 50) { msg.textContent = 'Limit is 50 watched companies'; return; }
  const w = { id: uid(), provider: p.provider, token: p.token, region: p.region,
    name: (f.name || '').trim() || p.token.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    seen: {}, checkedAt: 0, error: '' };
  msg.textContent = 'Loading board...';
  if (await refreshWatched(w)) {
    db.watched.push(w); save();
    e.target.reset(); msg.className = 'msg ok'; msg.textContent = `Watching ${w.name}`;
    renderWatch();
  } else {
    msg.textContent = `Could not load that board: ${w.error}. If this is a browser CORS block, a small proxy is needed.`;
  }
});

$('#refreshAll').addEventListener('click', async (e) => {
  e.target.disabled = true;
  for (const w of db.watched) await refreshWatched(w);
  e.target.disabled = false;
  renderWatch();
});
$('#watchFilter').addEventListener('input', () => renderWatch());
$('#onlyNew').addEventListener('change', () => renderWatch());

function renderWatch() {
  const list = $('#watchedList'); clear(list);
  if (!db.watched.length) list.append(el('li', { class: 'muted' }, 'Paste a company careers link above to start.'));
  db.watched.forEach((w) => list.append(el('li', {},
    el('div', {}, el('strong', {}, w.name), ' ', el('span', { class: 'muted' }, w.provider),
      el('div', { class: 'muted' }, w.error ? `Error: ${w.error}`
        : w.checkedAt ? `checked ${new Date(w.checkedAt).toLocaleString()}` : 'not checked yet')),
    el('div', { class: 'actions' },
      el('button', { onclick: async () => { await refreshWatched(w); renderWatch(); } }, 'Refresh'),
      el('button', { class: 'danger', onclick: () => {
        if (confirm(`Stop watching ${w.name}?`)) {
          db.watched = db.watched.filter((x) => x !== w); delete boardJobs[w.id]; save(); renderWatch();
        }
      } }, 'Remove')))));

  const q = $('#watchFilter').value.toLowerCase();
  const onlyNew = $('#onlyNew').checked;
  const now = Date.now();
  const out = $('#watchJobs'); clear(out);
  let shown = 0;
  for (const w of db.watched) {
    for (const j of boardJobs[w.id] || []) {
      const ts = (w.seen || {})[j.id] || 0;
      const isNew = ts > 0 && now - ts < UA_DAYS_NEW * 86400000;
      if (onlyNew && !isNew) continue;
      if (q && !`${j.title} ${j.location}`.toLowerCase().includes(q)) continue;
      const key = `${w.provider}:${j.id}`;
      const saved = db.jobs.some((x) => x.sourceKey === key);
      shown++;
      out.append(el('li', {},
        el('div', {}, el('strong', {}, j.title), isNew && el('span', { class: 'badge' }, 'New'),
          el('div', { class: 'muted' }, [w.name, j.location].filter(Boolean).join(' · '))),
        el('div', { class: 'actions' },
          j.url && el('a', { href: j.url, target: '_blank', rel: 'noopener noreferrer' }, 'Apply'),
          el('button', { disabled: saved, onclick: () => {
            addJob({ title: j.title, company: w.name, location: j.location, url: j.url, sourceKey: key });
            renderWatch();
          } }, saved ? 'Saved' : 'Save'))));
    }
  }
  if (!shown && db.watched.length) {
    out.append(el('li', { class: 'muted' }, 'No jobs to show. Click Refresh all to load boards.'));
  }
}

/* ---------- export / import ---------- */
$('#exportBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `jobtracker-${today()}.json` });
  document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(a.href);
});

$('#importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (!Array.isArray(d.jobs)) throw new Error('Not a JobTracker export');
    if (!confirm(`Replace current data with ${d.jobs.length} jobs from this file?`)) return;
    localStorage.setItem(KEY, JSON.stringify(d));
    db = load();
    render();
  } catch (err) { alert(`Import failed: ${err.message}`); }
});

showTab('tracker');
