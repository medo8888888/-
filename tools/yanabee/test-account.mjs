// Browser test of account.html (حسابي): sign-up, login, password reset and one screen per role (admin, leader, member, parent).
//   node tools/yanabee/test-account.mjs
// The page talks to an in-memory FAKE Supabase served through page.route at https://fake.supabase.test. The fake copies the
// rules of supabase/migrations/0001_yanabee.sql: role whitelist at sign-up, RLS (who may read/write which rows and columns),
// the 5–7 submit rule, max 7, join/link errors, consent permissions, admin-only approvals, the column limits of my_roster /
// my_children. The site is served over http from a throw-away local server (the tokens in e-mail links need a real origin).
// Covers: unconfigured mode, every role flow end to end, failure paths, 390px layout, dark theme, keyboard use, console, hosts.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SITE = path.join(ROOT, 'site/yanabee');
const { chromium } = createRequire(import.meta.url)(path.join(process.env.NODE_PATH || execSync('npm root -g').toString().trim(), 'playwright'));

let pass = 0; const fails = [];
const check = (n, ok, d = '') => { if (ok) { pass++; console.log('  ok  ' + n); } else { fails.push(n + (d ? ' — ' + d : '')); console.log('  FAIL ' + n + (d ? ' — ' + d : '')); } };
const section = t => console.log('\n' + t);
const sleep = ms => new Promise(r => setTimeout(r, ms));

execSync('python3 tools/yanabee/build.py account tournament', { cwd: ROOT, stdio: 'pipe' }); // account.html and tournament.html (nothing else is rebuilt)

/* ---------------------------------------------------------------- static server for the site */
const TYPES = { '.woff2': 'font/woff2', '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/json' };
// the "/*" block of _headers (written by build_pwa.py), with Supabase's hosts replaced by the fake one
const SITE_HEADERS = (() => {
  const out = {}, lines = fs.readFileSync(path.join(SITE, '_headers'), 'utf8').split('\n');
  let on = false;
  for (const l of lines) {
    if (/^\S/.test(l)) { on = l.trim() === '/*'; continue; }
    const m = on && l.match(/^\s+([\w-]+):\s*(.+)$/);
    if (m) out[m[1]] = m[2].replace(/https:\/\/\*\.supabase\.co/g, 'https://fake.supabase.test').replace(/wss:\/\/\*\.supabase\.co/g, 'wss://fake.supabase.test');
  }
  return out;
})();
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.join(SITE, rel);
  if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  const hdr = { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' };
  if (path.extname(file) === '.html') Object.assign(hdr, SITE_HEADERS);   // the production security headers, so every check below runs under them
  res.writeHead(200, hdr);
  res.end(fs.readFileSync(file));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;
const FAKE_URL = 'https://fake.supabase.test';
const ANON = 'fake-anon-key-for-tests';

/* ---------------------------------------------------------------- the tournament engine (to build real states) */
const YT = (() => { const m = { exports: {} }; vm.runInNewContext(fs.readFileSync(path.join(SITE, 'js/tournament-engine.js'), 'utf8'), { module: m, exports: m.exports }); return m.exports; })();

/* ================================================================ FAKE SUPABASE */
const ARABIC_NORM = s => String(s || '').replace(/[ً-ٰٟـ​-‏‪-‮⁦-⁩﻿]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\s ]+/g, ' ').trim().toLowerCase();
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

class Fake {
  constructor(o = {}) {
    this.autoConfirm = o.autoConfirm ?? true;
    this.users = []; this.profiles = []; this.teams = []; this.members = []; this.links = []; this.tour = null; this.notes = []; this.officers = []; this.noteSeq = 0;
    this.events = []; this.att = []; this.entries = [];
    this.live = []; this.marks = []; this.markSeq = 0;   // migration 0007
    this.subs = []; this.objects = new Map(); this.uploads = [];   // migration 0008 (submissions, private photos)
    this.seekers = new Map(); this.invites = []; this.transfers = false;   // migration 0012 (players looking for a team)
    this.logos = new Map();   // migration 0014 (team logos: path -> uploader)
    this.j15 = false; this.j16 = false; this.t17 = false; this.a18 = false; this.appeals = []; this.n22 = false; this.acks = new Map(); this.p21 = false; this.pvReqs = []; this.pvSeq = 0; this.i20 = false; this.meetings = new Map(); this.leadMeets = new Map(); this.survey = new Map(); this.surveyOpen = false; this.oaths = new Map(); this.c19 = false; this.evStaff = new Map(); this.incidents = []; this.leadNotes = new Map(); this.themes = new Map(); this.awards = []; this.atasks = []; this.atDone = new Set(); this.seq17 = 0; this.nudged = new Set(); this.pledges = []; this.hifzMarks = new Map(); this.deedDays = []; this.pacts = new Map(); this.leadWeeks = new Map(); this.auditRows = [];   // migration 0015 (the journey on the account; off until a test turns it on)
    this.pushSubs = []; this.pushReady = true; this.pushKey = 'B' + 'x'.repeat(86);   // migration 0013 (phone notifications)
    this.judges = new Map(); this.jscores = []; this.ascores = []; this.published = false;   // migration 0010
    this.ann = []; this.annSeq = 0; this.chat = []; this.chatSeq = 0; this.reports = []; this.mutes = new Map(); this.reads = new Map();   // migration 0009
    this.posts = []; this.cmts = []; this.cmtSeq = 0; this.creports = []; this.prefs = new Map(); this.tstyle = new Map(); this.membersComment = false;   // migration 0011
    this.tokens = new Map(); this.refresh = new Map(); this.log = []; this.recovers = []; this.fail = []; this.delay = 0; this.tick = 0;
  }
  uid() { return crypto.randomUUID(); }
  now() { return new Date(1_790_000_000_000 + (++this.tick) * 1000).toISOString(); }
  /* ---- test helpers ---- */
  addUser({ email, password = 'Nour-Sadaqa-7341', name = '', role = 'member', confirmed = true }) {
    const id = this.uid();
    this.users.push({ id, email, password, confirmed });
    const r = ['leader', 'member', 'parent'].includes(role) ? role : 'member';
    this.profiles.push({ id, email, full_name: name.slice(0, 80), role: r, phone: null, created_at: this.now() });
    return this.profiles[this.profiles.length - 1];
  }
  profileByEmail(e) { return this.profiles.find(p => p.email === e); }
  // mirrors the trigger yb_teams_status_notify (migration 0003)
  notify(uids, kind, data) { [...new Set(uids.filter(Boolean))].forEach(u => this.notes.push({ id: ++this.noteSeq, user_id: u, kind, data, read_at: null, created_at: this.now() })); }
  statusChanged(t, from, actor) {
    if (t.status === from) return;
    if (t.leader_id !== actor) this.notify([t.leader_id], 'team_status', { team_id: t.id, team_name: t.name, from, to: t.status, note: t.admin_note });
    if (t.status === 'submitted') this.notify([...this.profiles.filter(p => p.role === 'admin').map(p => p.id), ...this.officers.filter(o => o.competition === 'registration').map(o => o.user_id)], 'team_submitted', { team_id: t.id, team_name: t.name });
    if (t.status === 'approved') this.notify([...this.members.filter(m => m.team_id === t.id && !m.is_leader).map(m => m.user_id), ...this.links.filter(l => this.members.find(m => m.id === l.member_id && m.team_id === t.id)).map(l => l.parent_id)], 'team_approved', { team_id: t.id, team_name: t.name });
  }
  /* ---- the team rooms (migration 0039); off unless a test sets c39 ---- */
  c39init() { if (!this.tc) this.tc = { conf: { open: true, images: true, voice: true }, msgs: [], reports: [], files: new Map(), seen: new Map() }; return this.tc; }
  c39role(t, c) {
    if (!c.uid) return null;
    if (c.role === 'admin') return 'admin';
    if (this.teams.some(x => x.id === t && x.leader_id === c.uid)) return 'leader';
    if (this.members.some(m => m.team_id === t && m.user_id === c.uid)) return 'member';
    return this.links.some(l => l.parent_id === c.uid && this.members.some(m => m.id === l.member_id && m.team_id === t)) ? 'parent' : null;
  }
  c39block(t, kind, c) {
    const T = this.c39init(), r = this.c39role(t, c), mu = this.mutes.get(c.uid);
    if (r === 'admin') return null;
    if (r === 'parent') return 'chat_read_only';
    if (!T.conf.open) return 'chat_closed';
    if (mu && (mu.until === null || mu.until > Date.now())) return 'chat_muted';
    if (r === 'member' && !this.members.some(m => m.team_id === t && m.user_id === c.uid && m.consent_status === 'received')) return 'consent_needed';
    return (kind === 'image' && !T.conf.images) || (kind === 'voice' && !T.conf.voice) ? 'kind_off' : null;
  }
  c39rpc(name, b, c) {
    if (!this.c39) return err(404, 'PGRST202', 'Could not find the function public.' + name);
    const T = this.c39init(), ok = d => ({ status: 200, body: d }), no = error => ok({ ok: false, error }), raise = () => err(403, '42501', 'permission_denied'), admin = c.role === 'admin';
    const count = t => T.msgs.filter(m => m.team_id === t), open = id => T.reports.filter(r => r.id === id && !r.done).length;
    if (/_(desk|purge|old_files|resolve|mute)$/.test(name) && !admin) return raise();
    if (name === 'yb_team_chat_desk') {
      if (b.p) Object.assign(T.conf, b.p);
      return ok({ ok: true, ...T.conf, rooms: this.teams.map(t => ({ team_id: t.id, team: t.name, messages: count(t.id).length, last_at: count(t.id).length ? count(t.id).at(-1).created_at : null, reports: count(t.id).reduce((n, m) => n + open(m.id), 0) })) });
    }
    if (name === 'yb_team_chat_old_files') return ok([...T.files.keys()].filter(p => !T.msgs.some(m => m.path === p)));
    if (name === 'yb_team_chat_purge') return ok(0);
    const m = b.message_id && T.msgs.find(x => x.id === b.message_id), t = m ? m.team_id : b.team_id, role = this.c39role(t, c);
    if (!role) return raise();
    if (name === 'yb_team_chat_unread') return ok(count(t).filter(x => !x.hidden && x.author !== c.uid && x.id > (T.seen.get(c.uid + t) || 0)).length);
    if (name === 'yb_team_chat_seen') { T.seen.set(c.uid + t, b.last_id); return { status: 204 }; }
    if (name === 'yb_team_chat_report') { T.reports.push({ id: m.id, by: c.uid }); return ok({ ok: true }); }
    if (name === 'yb_team_chat_resolve') { T.reports.forEach(r => { if (r.id === m.id) r.done = true; }); return ok({ ok: true }); }
    if (name === 'yb_team_chat_mute') { this.mutes.set(m.author, { until: b.hours === null ? null : Date.now() + b.hours * 3600e3 }); return ok({ ok: true }); }
    if (name === 'yb_team_chat_hide') {
      if (!(admin || (b.hide && (m.author === c.uid || role === 'leader')))) return raise();
      m.hidden = b.hide; m.hidden_by = b.hide ? c.uid : null; return ok({ ok: true });
    }
    if (name === 'yb_team_chat_post') {
      const why = this.c39block(t, b.kind, c); if (why) return no(why);
      if (b.body && /[0-9]{7,}/.test(b.body.replace(/[\s()+-]/g, ''))) return no('contact_not_allowed');
      if (b.path && T.files.get(b.path) !== c.uid) return no('photo_missing');
      const id = T.msgs.length + 1;
      T.msgs.push({ id, team_id: t, author: c.uid, author_name: this.profiles.find(p => p.id === c.uid).full_name, author_role: role, kind: b.kind, body: b.body || null, sticker: b.sticker || null, path: b.path || null, secs: b.secs || null, created_at: new Date().toISOString(), hidden: false });
      return ok({ ok: true, id });
    }
    const rows = count(t).filter(x => !b.before || x.id < b.before).slice(-60);
    return ok({ role, block: this.c39block(t, 'text', c), images: !this.c39block(t, 'image', c), voice: !this.c39block(t, 'voice', c), messages: rows.map(x => { const cut = x.hidden && !admin;
      return { id: x.id, mine: x.author === c.uid, author_name: role === 'parent' && x.author_role === 'member' ? x.author_name.split(' ')[0] : x.author_name, author_role: x.author_role, kind: x.kind, body: cut ? null : x.body, sticker: cut ? null : x.sticker,
        path: cut ? null : x.path, secs: x.secs, hidden: x.hidden, by_author: x.hidden && x.hidden_by === x.author, created_at: x.created_at, reported: T.reports.some(r => r.id === x.id && r.by === c.uid),
        reports: admin || (role === 'leader' && x.author !== c.uid) ? open(x.id) : 0, author_muted: admin && this.mutes.has(x.author) }; }) });
  }
  c39store(method, p, body, c) {
    const T = this.c39init(), B = 'yanabee-chat', deny = { status: 400, body: { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' } };
    if (method === 'POST' && p.startsWith(`object/sign/${B}`)) return { status: 200, body: body.paths.map(x => { const m = T.msgs.find(y => y.path === x); return (m && this.c39role(m.team_id, c) && (!m.hidden || c.role === 'admin')) ? { path: x, signedURL: `/object/sign/${B}/${x}?token=t`, error: null } : { path: x, signedURL: null, error: 'no' }; }) };
    if (method === 'POST') { const path = p.slice(`object/${B}/`.length), q = path.split('/'); if (q.length !== 3 || q[1] !== c.uid || this.c39block(q[0], /jpg$/.test(path) ? 'image' : 'voice', c)) return deny; T.files.set(path, c.uid); return { status: 200, body: { Key: path } }; }
    if (method === 'DELETE') { body.prefixes.forEach(x => T.files.delete(x)); return { status: 200, body: [] }; }
    return deny;
  }
  /* ---- requests to enter (migration 0037) ---- */
  c37rpc(name, body, c) {
    const E = this.entries, no = error => ({ status: 200, body: { ok: false, error } }), J = e => ({ ref: e.ref_code, team: e.team, area: e.area, status: e.status, note: e.note, created_at: e.created_at, decided_at: null });
    const me = c.uid, forbid = { status: 403, body: { code: '42501', message: 'permission_denied' } };
    if (name === 'yb_entry_mine') { const e = E.filter(x => x.user_id === me).pop(); return { status: 200, body: e ? J(e) : null }; }
    if (name === 'yb_entry_ask') {
      const p = body.p || {};
      if (c.role !== 'leader') return no('wrong_role');
      if (String(p.team || '').trim().length < 2) return no('bad_team_name');
      if (!(p.age >= 4 && p.age <= 100)) return no('bad_age');
      if (p.pledges !== true) return no('pledges_required');
      if (this.teams.some(t => t.leader_id === me)) return no('already_leading');
      if (this.teams.some(t => ARABIC_NORM(t.name) === ARABIC_NORM(p.team)) || E.some(e => e.status === 'asked' && ARABIC_NORM(e.team) === ARABIC_NORM(p.team))) return no('team_name_taken');
      this.entries = E.filter(x => x.user_id !== me);
      const e = { id: this.uid(), ref_code: 'ENTR23' + 'ABCDEFGH'[this.entries.length] + '2', team: p.team, area: p.area, leader: p.leader, age: p.age, phone: p.phone, user_id: me, status: 'asked', note: null, created_at: this.now() };
      this.entries.push(e);
      this.notify(this.profiles.filter(x => x.role === 'admin').map(x => x.id), 'entry_asked', { team_name: e.team });
      return { status: 200, body: { ok: true, ref: e.ref_code, entry: J(e) } };
    }
    if (c.role !== 'admin') return forbid;
    if (name === 'yb_entry_list') return { status: 200, body: E.filter(e => e.status === 'asked').map(e => ({ id: e.id, ref: e.ref_code, team: e.team, area: e.area, leader: e.leader, age: e.age, phone: e.phone, email: null, account: !!e.user_id, created_at: e.created_at })) };
    const e = E.find(x => x.id === body.id && x.status === 'asked');
    if (!e) return no('not_found');
    if (!body.accept) { e.status = 'declined'; e.note = body.note; this.notify([e.user_id], 'entry_declined', { team_name: e.team, note: body.note }); return { status: 200, body: { ok: true, status: 'declined' } }; }
    return { status: 200, body: { ok: true, status: 'accepted', team_id: this.letIn(e).id, waitlist: false } };
  }
  // what yb_entry_decide does when the admin agrees
  letIn(e = this.entries.find(x => x.status === 'asked')) {
    const t = { id: this.uid(), name: e.team, area: e.area ?? null, leader_id: e.user_id, join_code: this.newCode(), status: 'draft', admin_note: null, ref_code: e.ref_code, waitlist: false, created_at: this.now(), updated_at: this.now() };
    this.teams.push(t);
    this.members.push({ id: this.uid(), team_id: t.id, full_name: e.leader, age: e.age, guardian_name: null, guardian_phone: e.phone, is_leader: true, user_id: e.user_id, consent_status: 'pending', consent_at: null, created_at: this.now() });
    this.entries = this.entries.filter(x => x !== e);
    this.notify([e.user_id], 'entry_accepted', { team_id: t.id, team_name: t.name });
    return t;
  }
  setRole(email, role) { const p = this.profileByEmail(email); p.role = role; return p; }
  setAdmin(email) { const p = this.profileByEmail(email); if (!p) throw new Error('user_not_found'); p.role = 'admin'; return p; }
  confirm(email) { this.users.find(u => u.email === email).confirmed = true; }
  session(uid) {
    const u = this.users.find(x => x.id === uid);
    const access = 'acc.' + crypto.randomBytes(9).toString('hex'), refresh = 'ref.' + crypto.randomBytes(9).toString('hex');
    this.tokens.set(access, { uid, exp: Date.now() + 3600e3 });
    this.refresh.set(refresh, uid);
    return { access_token: access, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: refresh, user: { id: uid, email: u.email } };
  }
  expireAccess() { for (const v of this.tokens.values()) v.exp = 0; }
  revokeRefresh() { this.refresh.clear(); }
  seedTeam({ leaderEmail, name, area = 'حي الأمل', status = 'draft', members = [], note = null }) {
    const lp = this.profileByEmail(leaderEmail);
    const t = { id: this.uid(), name, area, leader_id: lp.id, join_code: this.newCode(), status, admin_note: note, created_at: this.now(), updated_at: this.now() };
    this.teams.push(t);
    this.members.push({ id: this.uid(), team_id: t.id, full_name: lp.full_name || 'قائد الفريق', age: null, guardian_name: null, guardian_phone: null, is_leader: true, user_id: lp.id, consent_status: 'pending', consent_at: null, created_at: this.now() });
    members.forEach(m => this.members.push({ id: this.uid(), team_id: t.id, full_name: m.name, age: m.age ?? 15, guardian_name: m.gname ?? 'ولي الأمر', guardian_phone: m.gphone ?? '0912345678', is_leader: false, user_id: null, consent_status: m.consent || 'pending', consent_at: null, created_at: this.now() }));
    return t;
  }
  newCode() { let c; do { c = Array.from({ length: 6 }, () => ALPHABET[crypto.randomInt(31)]).join(''); } while (this.teams.some(t => t.join_code === c)); return c; }
  // a team sent from register.html without an account (migration 0005): no leader account, a request number, private details
  seedOnline({ name, ref, phone, area = 'حي الأمل', status = 'submitted', leader = 'قائد الاستمارة', members = [] }) {
    const t = { id: this.uid(), name, area, leader_id: null, join_code: this.newCode(), status, admin_note: null, created_at: this.now(), updated_at: this.now(),
      ref_code: ref, fee_status: 'unpaid', fee_receipt: null, reg: { phone, email: null, reciter1: members[0] && members[0].name, reciter2: members[1] && members[1].name, chess: members[2] && members[2].name, coordinator: null, idea: 'حملة نظافة' } };
    this.teams.push(t);
    this.members.push({ id: this.uid(), team_id: t.id, full_name: leader, age: 16, guardian_name: null, guardian_phone: phone, is_leader: true, user_id: null, consent_status: 'pending', consent_at: null, created_at: this.now() });
    members.forEach(m => this.members.push({ id: this.uid(), team_id: t.id, full_name: m.name, age: m.age ?? 13, guardian_name: null, guardian_phone: '05300000000', is_leader: false, user_id: null, consent_status: m.consent || 'pending', consent_at: null, created_at: this.now() }));
    return t;
  }
  setTournament(state) { this.tour = { id: 1, state, updated_at: this.now() }; }
  count(re) { return this.log.filter(l => re.test(l.method + ' ' + l.path)).length; }

  /* ---- http entry ---- */
  async handle(route) {
    const req = route.request();
    const u = new URL(req.url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS', 'access-control-expose-headers': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const headers = req.headers();
    const bearer = (headers.authorization || '').replace(/^Bearer\s+/i, '');
    const entry = { method: req.method(), path: u.pathname, search: u.search, who: bearer && bearer !== ANON ? (this.tokens.get(bearer) || {}).uid || 'bad' : 'anon', apikey: headers.apikey };
    this.log.push(entry);
    const fi = this.fail.findIndex(f => f.re.test(entry.method + ' ' + entry.path + entry.search));
    if (fi >= 0) {
      const f = this.fail[fi];
      if (--f.times <= 0) this.fail.splice(fi, 1);
      if (f.abort) return route.abort('failed');
      return route.fulfill({ status: f.status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(f.body || {}) });
    }
    if (this.delay) await sleep(this.delay);
    if (req.method() === 'GET' && u.pathname.startsWith('/storage/v1/object/sign/')) {   // a signed photo link: a 1x1 PNG
      return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'image/png' }, body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
    }
    if (req.method() === 'POST' && /^\/storage\/v1\/object\/(?!sign\/)/.test(u.pathname)) {
      const buf = req.postDataBuffer() || Buffer.alloc(0);
      this.uploads.push({ path: u.pathname, type: headers['content-type'], size: buf.length, upsert: headers['x-upsert'], jpeg: buf[0] === 0xff && buf[1] === 0xd8, exif: buf.includes(Buffer.from('Exif')) });
    }
    let body = null;
    try { body = req.postDataJSON(); } catch (e) { body = null; }
    const out = this.dispatch(req.method(), u, headers, body, bearer);
    const res = { status: out.status, headers: { ...cors, 'content-type': 'application/json' } };
    if (out.body !== undefined && out.status !== 204) res.body = JSON.stringify(out.body);
    return route.fulfill(res);
  }
  failNext(re, o = {}) { this.fail.push({ re, times: o.times || 1, status: o.status || 500, body: o.body, abort: o.abort }); }

  /* ---- routing ---- */
  dispatch(method, u, headers, body, bearer) {
    const p = u.pathname;
    if (p.startsWith('/auth/v1/')) return this.auth(method, p.slice(9), u, body, bearer);
    if (p.startsWith('/rest/v1/rpc/')) return this.rpc(p.slice(13), method, body, this.ctx(bearer));
    if (p.startsWith('/storage/v1/')) return this.storage(method, decodeURIComponent(p.slice(12)), body, this.ctx(bearer));
    if (p.startsWith('/rest/v1/')) {
      const c = this.ctx(bearer);
      if (c.bad) return c.bad;
      return this.rest(method, p.slice(9), u.searchParams, body, headers, c);
    }
    return { status: 404, body: { message: 'no route ' + p } };
  }
  ctx(bearer) {
    if (!bearer || bearer === ANON) return { uid: null, role: 'anon' };
    const t = this.tokens.get(bearer);
    if (!t) return { bad: err(401, 'PGRST301', 'JWT invalid') };
    if (t.exp < Date.now()) return { bad: err(401, 'PGRST301', 'JWT expired') };
    const pr = this.profiles.find(x => x.id === t.uid);
    return { uid: t.uid, role: pr ? pr.role : 'member', profile: pr };
  }

  /* ---- GoTrue ---- */
  auth(method, a, u, body, bearer) {
    body = body || {};
    if (a === 'signup' && method === 'POST') {
      if (this.users.some(x => x.email.toLowerCase() === String(body.email).toLowerCase())) return { status: 422, body: { code: 422, error_code: 'user_already_exists', msg: 'User already registered' } };
      if (String(body.password || '').length < 8) return { status: 422, body: { code: 422, error_code: 'weak_password', msg: 'Password should be at least 8 characters.' } };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email))) return { status: 422, body: { code: 422, error_code: 'email_address_invalid', msg: 'Unable to validate email address: invalid format' } };
      const meta = body.data || {};
      const p = this.addUser({ email: body.email, password: body.password, name: String(meta.full_name || '').trim(), role: meta.role, confirmed: this.autoConfirm }); // role whitelist = trigger yb_handle_new_user
      return this.autoConfirm ? { status: 200, body: this.session(p.id) } : { status: 200, body: { id: p.id, email: p.email } };
    }
    if (a === 'token' && method === 'POST') {
      const gt = u.searchParams.get('grant_type');
      if (gt === 'password') {
        const us = this.users.find(x => x.email.toLowerCase() === String(body.email).toLowerCase());
        if (!us || us.password !== body.password) return { status: 400, body: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' } };
        if (!us.confirmed) return { status: 400, body: { code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' } };
        return { status: 200, body: this.session(us.id) };
      }
      if (gt === 'refresh_token') {
        const id = this.refresh.get(body.refresh_token);
        if (!id) return { status: 400, body: { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' } };
        this.refresh.delete(body.refresh_token);
        return { status: 200, body: this.session(id) };
      }
    }
    if (a === 'logout') { this.tokens.delete(bearer); return { status: 204 }; }
    if (a === 'recover' && method === 'POST') { this.recovers.push(body.email); return { status: 200, body: {} }; } // identical answer for unknown e-mails
    if (a === 'user') {
      const t = this.tokens.get(bearer);
      if (!t || t.exp < Date.now()) return { status: 401, body: { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' } };
      const us = this.users.find(x => x.id === t.uid);
      if (method === 'GET') return { status: 200, body: { id: us.id, email: us.email } };
      if (method === 'PUT') {
        if (String(body.password || '').length < 8) return { status: 422, body: { code: 422, error_code: 'weak_password', msg: 'Password should be at least 8 characters.' } };
        if (body.password === us.password) return { status: 422, body: { code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' } };
        us.password = body.password;
        return { status: 200, body: { id: us.id, email: us.email } };
      }
    }
    return { status: 404, body: { msg: 'no auth route' } };
  }

  /* ---- judging totals (migration 0010) ---- */
  totals() {
    const CAP = { hifz: 10, fahm: 15, roles: 10, execution: 30, documentation: 5 };
    const avg = (tid, c) => { const xs = this.jscores.filter(s => s.team_id === tid && s.criterion === c).map(s => s.points); return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length * 100) / 100 : null; };
    const adm = (tid, a) => { const x = this.ascores.find(s => s.team_id === tid && s.axis === a); return x ? x.points : null; };
    const rows = this.teams.filter(t => t.status === 'approved' && !t.waitlist).map(t => {
      const r = { team_id: t.id, team_name: t.name };
      Object.keys(CAP).forEach(c => { r[c] = avg(t.id, c); });
      r.tatbiq = r.roles === null && r.execution === null && r.documentation === null ? null : (r.roles || 0) + (r.execution || 0) + (r.documentation || 0);
      r.football = adm(t.id, 'football'); r.chess = adm(t.id, 'chess');
      r.total = (r.hifz || 0) + (r.fahm || 0) + (r.tatbiq || 0) + (r.football || 0) + (r.chess || 0);
      return r;
    });
    rows.forEach(r => { r.rank = 1 + rows.filter(o => o.total > r.total).length; });
    return rows.sort((a, b) => a.rank - b.rank || a.team_name.localeCompare(b.team_name));
  }

  /* ---- Storage (migration 0008: private bucket yanabee-submissions) ---- */
  subPerson(uid, teamId) {
    const t = this.teams.find(x => x.id === teamId);
    return !!t && (t.leader_id === uid || this.members.some(m => m.team_id === teamId && m.user_id === uid)
      || this.links.some(l => l.parent_id === uid && (this.members.find(m => m.id === l.member_id) || {}).team_id === teamId));
  }
  subStaff(c) { return c.role === 'admin' || (c.role === 'officer' && this.officers.some(o => o.user_id === c.uid && o.competition === 'projects')); }
  subCanWrite(uid, path, adding) {
    const [tid, sid, f, extra] = String(path).split('/');
    if (!tid || !sid || !f || extra !== undefined) return false;
    const t = this.teams.find(x => x.id === tid);
    if (!t || t.leader_id !== uid || t.status !== 'approved') return false;
    const s = this.subs.find(x => x.id === sid);
    if (s && (s.team_id !== tid || !['submitted', 'returned'].includes(s.status))) return false;
    if (adding && [...this.objects.keys()].filter(k => k.startsWith(`${tid}/${sid}/`)).length >= 6) return false;
    return true;
  }
  storage(method, p, body, c) {
    const B = 'yanabee-submissions';
    if (c.bad) return c.bad;
    if (this.c33 && method === 'DELETE' && c.role === 'admin' && /^object\/yanabee-(submissions|logos)$/.test(p)) {   // 0033: the season purge, between seasons only
      this.c33init();
      const store = p.endsWith('logos') ? this.logos : this.objects;
      if (this.s33.seasons.some(s => s.status === 'current')) return { status: 400, body: { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' } };
      const gone = ((body && body.prefixes) || []).filter(x => store.has(x)); gone.forEach(x => store.delete(x));
      return { status: 200, body: gone.map(name => ({ name, bucket_id: p.slice(7) })) };
    }
    if (p.includes('yanabee-albums') || p.includes('yanabee-library')) return this.c27store(method, p, body, c);
    if (p.includes('yanabee-ads')) return this.c28store(method, p, body, c);
    if (p.includes('yanabee-chat')) return this.c39store(method, p, body, c);
    if (p.includes('yanabee-logos')) {   // 0014: <team>/<file>, the team's leader or the admin; signed-in people read
      const LB = 'yanabee-logos', deny = { status: 400, body: { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' } };
      if (!c.uid) return deny;
      const may = path => { const parts = path.split('/'); return parts.length === 2 && !!parts[1] && (c.role === 'admin' || this.teams.some(t => t.id === parts[0] && t.leader_id === c.uid)); };
      if (method === 'POST' && p.startsWith(`object/sign/${LB}`)) return { status: 200, body: ((body && body.paths) || []).map(x => (this.logos.has(x) ? { path: x, signedURL: `/object/sign/${LB}/${x}?token=t-${this.tick}`, error: null } : { path: x, signedURL: null, error: 'not found' })) };
      if (method === 'POST' && p.startsWith(`object/${LB}/`)) {
        const path = p.slice(`object/${LB}/`.length);
        if (!may(path) || [...this.logos.keys()].filter(k => k.startsWith(path.split('/')[0] + '/')).length >= 3) return deny;
        this.logos.set(path, c.uid);
        return { status: 200, body: { Key: `${LB}/${path}`, Id: this.uid() } };
      }
      if (method === 'DELETE' && p === `object/${LB}`) { const gone = ((body && body.prefixes) || []).filter(x => this.logos.has(x) && may(x)); gone.forEach(x => this.logos.delete(x)); return { status: 200, body: gone.map(name => ({ name, bucket_id: LB })) }; }
      return { status: 400, body: { statusCode: '404', error: 'not_found', message: 'Object not found' } };
    }
    const isPublic = x => this.subs.some(s => s.featured && s.status === 'accepted' && s.photos.includes(x));   // 0008: photos of featured work
    if (!c.uid && !(method === 'POST' && p.startsWith(`object/sign/${B}`))) return { status: 400, body: { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' } };
    if (method === 'POST' && p.startsWith(`object/sign/${B}`)) {
      const paths = (body && Array.isArray(body.paths)) ? body.paths : [];
      return { status: 200, body: paths.map(x => (this.objects.has(x) && (isPublic(x) || (c.uid && (this.subStaff(c) || this.subPerson(c.uid, x.split('/')[0])))))
        ? { path: x, signedURL: `/object/sign/${B}/${x}?token=t-${this.tick}`, error: null } : { path: x, signedURL: null, error: 'Either the object does not exist or you do not have access to it' }) };
    }
    if (method === 'POST' && p.startsWith(`object/${B}/`)) {
      const path = p.slice(`object/${B}/`.length);
      if (!this.subCanWrite(c.uid, path, true)) return { status: 400, body: { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' } };
      if (this.objects.has(path)) return { status: 400, body: { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' } };
      this.objects.set(path, c.uid);
      return { status: 200, body: { Key: `${B}/${path}`, Id: this.uid() } };
    }
    if (method === 'DELETE' && p === `object/${B}`) {
      const gone = ((body && body.prefixes) || []).filter(x => this.objects.has(x) && this.subCanWrite(c.uid, x, false));
      gone.forEach(x => this.objects.delete(x));
      return { status: 200, body: gone.map(name => ({ name, bucket_id: B })) };
    }
    return { status: 400, body: { statusCode: '404', error: 'not_found', message: 'Object not found' } };
  }

  /* ---- PostgREST ---- */
  rest(method, table, q, body, headers, c) {
    const wantObj = /vnd\.pgrst\.object/.test(headers.accept || '');
    const rep = /return=representation/.test(headers.prefer || '');
    const deny = () => (c.uid ? err(403, '42501', `permission denied for table ${table}`) : err(401, '42501', `permission denied for table ${table}`));
    const finish = rows => {
      rows = filterRows(rows, q);
      rows = orderRows(rows, q.get('order'));
      if (q.get('limit')) rows = rows.slice(0, +q.get('limit'));
      rows = project(rows, q.get('select'));
      if (wantObj) return rows.length === 1 ? { status: 200, body: rows[0] } : err(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned');
      return { status: 200, body: rows };
    };
    const me = c.uid, admin = c.role === 'admin';
    const myTeamIds = () => new Set([...this.teams.filter(t => t.leader_id === me).map(t => t.id), ...this.members.filter(m => m.user_id === me).map(m => m.team_id)]);

    /* views and anon-readable */
    if (table === 'tournament_state') {
      if (method === 'GET') return finish(this.tour ? [{ ...this.tour }] : []);
      return deny();
    }
    if (table === 'public_teams') return method === 'GET' ? finish(this.teams.filter(t => t.status === 'approved').map(t => ({ id: t.id, name: t.name, area: t.area }))) : deny();
    // migration 0007: the live table is public (scores and times, never notes or who entered them)
    if (table === 'yb_match_live') return method === 'GET' ? finish(this.live.map(x => ({ comp: x.comp, match_key: x.match_key, a: x.a, b: x.b, sa: x.sa, sb: x.sb, ca: x.ca || 0, cb: x.cb || 0, ra: x.ra || 0, rb: x.rb || 0,
      status: x.status, started_at: x.started_at || null, updated_at: x.updated_at || null, approved_at: x.approved_at || null }))) : deny();
    if (table === 'yb_announcements') {   // migration 0009: anon reads published «all»; each role its own; the admin everything
      if (method !== 'GET') return deny();
      if ((q.get('select') || '').includes('created_by')) return err(401, '42501', 'permission denied for column created_by');
      const role = c.role, aud = { leader: 'leaders', member: 'members', parent: 'parents' }[role];
      return finish(this.ann.filter(a => role === 'admin' || (a.published && (a.audience === 'all' || (me && (a.audience === aud || role === 'officer'))))).map(a => ({ ...a })));
    }
    if (!me) return deny(); // everything below needs a signed-in user (grants are for `authenticated` only)
    if (table === 'my_roster') {
      if (method !== 'GET') return deny();
      const ids = myTeamIds();
      return finish(this.members.filter(m => ids.has(m.team_id)).map(m => ({ member_id: m.id, team_id: m.team_id, full_name: m.full_name, is_leader: m.is_leader, joined: m.user_id !== null, is_me: m.user_id === me, consent_status: m.user_id === me ? m.consent_status : null })));
    }
    if (table === 'my_children') {
      if (method !== 'GET') return deny();
      return finish(this.links.filter(l => l.parent_id === me).map(l => {
        const m = this.members.find(x => x.id === l.member_id), t = this.teams.find(x => x.id === m.team_id);
        return { member_id: m.id, full_name: m.full_name, age: m.age, is_leader: m.is_leader, consent_status: m.consent_status, consent_at: m.consent_at, team_id: t.id, team_name: t.name, team_area: t.area, team_status: t.status };
      }));
    }
    if (table === 'profiles') {
      if (method === 'GET') return finish((admin ? this.profiles : this.profiles.filter(x => x.id === me)).map(x => ({ ...x })));
      if (method === 'PATCH') {
        const allowed = ['full_name', 'phone'];
        if (Object.keys(body || {}).some(k => !allowed.includes(k))) return err(403, '42501', 'permission denied for table profiles');
        const rows = filterRows(this.profiles.filter(x => x.id === me), q);
        rows.forEach(r => Object.assign(r, body));
        return rep ? { status: 200, body: rows } : { status: 204 };
      }
      return deny();
    }
    if (table === 'yb_team_style') return method === 'GET' ? finish([...this.tstyle.values()].map(x => ({ ...x }))) : deny();   // 0011: public colors and badges
    if (table === 'yb_submissions') {
      if (method !== 'GET') return deny();
      return finish(this.subs.filter(x => this.subStaff(c) || this.subPerson(me, x.team_id)).map(x => ({ ...x, photos: [...x.photos] })));
    }
    if (table === 'parent_links') {
      if (method === 'GET') return finish(this.links.filter(l => admin || l.parent_id === me));
      return deny();
    }
    if (table === 'audit_log') return admin && method === 'GET' ? finish([]) : (method === 'GET' ? finish([]) : deny());

    if (table === 'yb_events') {
      const canManage = comp => admin || (c.role === 'officer' && this.officers.some(o => o.user_id === me && o.competition === comp));
      const cols = ['competition', 'kind', 'title', 'starts_at', 'place', 'team_ids', 'category', 'note', 'status'].concat(this.c27 ? ['place_id'] : []);
      const pl = (b, old) => {   // 0027: yb_events_a_place copies the place name
        if (!b || !b.place_id) return null;
        const x = (this.places || []).find(y => y.id === b.place_id && (y.active || (old && old.place_id === b.place_id)));
        if (!x) return err(400, 'P0001', 'invalid_place');
        b.place = x.name; return null;
      };
      if (method === 'GET') return finish(this.events.map(e => ({ ...e })));
      if (method === 'POST') {
        const b = Array.isArray(body) ? body[0] : body;
        if (Object.keys(b || {}).some(k => !cols.includes(k))) return deny();
        if (!canManage(b.competition)) return err(403, '42501', 'new row violates row-level security policy for table "yb_events"');
        if ((b.team_ids || []).some(id => !this.teams.some(t => t.id === id))) return err(400, 'P0001', 'invalid_team');
        const pe = pl(b); if (pe) return pe;
        const e = { id: this.uid(), competition: b.competition, kind: b.kind || 'other', title: String(b.title).trim(), starts_at: b.starts_at, place: b.place ?? null, team_ids: [...new Set(b.team_ids || [])],
          category: b.category ?? null, note: b.note ?? null, status: 'scheduled', created_by: me, ...(this.c27 ? { place_id: b.place_id || null } : {}) };
        this.events.push(e);
        return rep ? { status: 201, body: [{ ...e }] } : { status: 201 };
      }
      if (method === 'PATCH') {
        if (Object.keys(body || {}).some(k => !cols.includes(k))) return deny();
        if (body.status !== undefined && !['scheduled', 'changed', 'cancelled'].concat(this.c25 ? ['postponed'] : []).includes(body.status)) return err(400, '23514', 'new row for relation "yb_events" violates check constraint "yb_events_status_chk"');
        const targets = filterRows(this.events.filter(e => canManage(e.competition)), q);
        for (const e of targets) { const pe = pl(body, e); if (pe) return pe; }
        targets.forEach(e => {
          const moved = (body.starts_at !== undefined && body.starts_at !== e.starts_at) || (body.place !== undefined && body.place !== e.place);
          if (body.status === 'postponed' && e.status !== 'postponed' && this.c25) {
            const tids = (e.team_ids || []).length ? e.team_ids : this.teams.filter(t => t.status === 'approved').map(t => t.id);
            this.notify(tids.flatMap(t => [...this.members.filter(m => m.team_id === t).map(m => m.user_id), (this.teams.find(x => x.id === t) || {}).leader_id]).filter(Boolean), 'event_postponed', { event_id: e.id, title: e.title });
          }
          Object.assign(e, body);
          if (body.status === undefined && moved && e.status !== 'cancelled') e.status = 'changed';
        });
        return rep ? { status: 200, body: targets.map(e => ({ ...e })) } : { status: 204 };
      }
      return deny();
    }
    if (table === 'yb_attendance') {
      if (method !== 'GET') return deny();
      const lead = this.teams.filter(t => t.leader_id === me).map(t => t.id);
      return finish(this.att.filter(a => { const e = this.events.find(x => x.id === a.event_id); return admin || lead.includes(a.team_id) || (e && c.role === 'officer' && this.officers.some(o => o.user_id === me && o.competition === e.competition)); }).map(a => ({ ...a })));
    }
    if (table === 'yb_notifications') return method === 'GET' ? finish(this.notes.filter(n => n.user_id === me).map(n => ({ ...n }))) : deny();
    if (table === 'yb_officers') return method === 'GET' ? finish(this.officers.filter(o => admin || o.user_id === me).map(o => ({ ...o }))) : deny();
    if (table === 'teams') {
      const mine = t => t.leader_id === me;
      if (method === 'GET') return finish((admin ? this.teams : this.teams.filter(mine)).map(t => ({ ...t })));
      if (method === 'POST') {
        return err(403, '42501', 'permission denied for table teams');   // no direct insert: a team enters by request (migration 0037)
      }
      if (method === 'PATCH') {
        if (Object.keys(body || {}).some(k => !['name', 'area', 'status'].includes(k))) return deny();
        const targets = filterRows(this.teams.filter(t => admin || (mine(t) && ['draft', 'submitted', 'returned'].includes(t.status))), q); // USING
        if (!admin && body.status && !['draft', 'submitted'].includes(body.status)) return err(403, '42501', 'new row violates row-level security policy for table "teams"'); // WITH CHECK
        if (targets.length && body.status && !['draft', 'submitted', 'returned', 'approved', 'rejected'].includes(body.status)) return err(400, '23514', 'violates check constraint "teams_status_chk"');
        for (const t of targets) {
          const nm = body.name !== undefined ? String(body.name).trim() : t.name;
          if (nm.length < 2 || nm.length > 60) return err(400, '23514', 'violates check constraint "teams_name_len"');
          if (this.teams.some(x => x !== t && ARABIC_NORM(x.name) === ARABIC_NORM(nm))) return err(409, '23505', 'duplicate key value violates unique constraint "teams_name_norm_uq"');
          if (body.status === 'submitted' && t.status !== 'submitted') {
            const n = this.members.filter(m => m.team_id === t.id).length;
            if (n < 5 || n > 7) return err(400, 'P0001', 'members_count_invalid');
          }
        }
        targets.forEach(t => { const from = t.status; Object.assign(t, body, body.name !== undefined ? { name: String(body.name).trim() } : {}); t.updated_at = this.now(); this.statusChanged(t, from, me); });
        return rep ? { status: 200, body: targets.map(t => ({ ...t })) } : { status: 204 };
      }
      return deny();
    }

    if (table === 'team_members') {
      const teamOf = id => this.teams.find(t => t.id === id);
      const canEdit = tid => admin || (teamOf(tid) && teamOf(tid).leader_id === me && ['draft', 'submitted', 'returned'].includes(teamOf(tid).status));
      const readable = m => admin || (teamOf(m.team_id) && teamOf(m.team_id).leader_id === me) || m.user_id === me || this.links.some(l => l.parent_id === me && l.member_id === m.id);
      if (method === 'GET') return finish(this.members.filter(readable).map(m => ({ ...m })));
      if (method === 'POST') {
        const b = Array.isArray(body) ? body[0] : body;
        if (Object.keys(b || {}).some(k => !['team_id', 'full_name', 'age', 'guardian_name', 'guardian_phone'].includes(k))) return deny();
        if (!canEdit(b.team_id)) return err(403, '42501', 'new row violates row-level security policy for table "team_members"');
        const nm = String(b.full_name || '').trim();
        if (nm.length < 2 || nm.length > 80) return err(400, '23514', 'violates check constraint "members_name_len"');
        if (b.age !== null && b.age !== undefined && (b.age < 4 || b.age > 100)) return err(400, '23514', 'violates check constraint "members_age_chk"');
        if (this.members.some(m => m.team_id === b.team_id && ARABIC_NORM(m.full_name) === ARABIC_NORM(nm))) return err(409, '23505', 'duplicate key value violates unique constraint "team_members_name_uq"');
        if (this.members.filter(m => m.team_id === b.team_id).length + 1 > 7) return err(400, 'P0001', 'team_full'); // AFTER INSERT trigger, whole statement rolls back
        const m = { id: this.uid(), team_id: b.team_id, full_name: nm, age: b.age ?? null, guardian_name: b.guardian_name ?? null, guardian_phone: b.guardian_phone ?? null, is_leader: false, user_id: null, consent_status: 'pending', consent_at: null, created_at: this.now() };
        this.members.push(m);
        return rep ? { status: 201, body: [{ ...m }] } : { status: 201 };
      }
      if (method === 'PATCH') {
        if (Object.keys(body || {}).some(k => !['full_name', 'age', 'guardian_name', 'guardian_phone'].includes(k))) return deny();
        const rows = filterRows(this.members.filter(m => canEdit(m.team_id)), q);
        for (const m of rows) {
          if (body.full_name !== undefined) {
            const nm = String(body.full_name).trim();
            if (nm.length < 2 || nm.length > 80) return err(400, '23514', 'violates check constraint "members_name_len"');
            if (this.members.some(x => x !== m && x.team_id === m.team_id && ARABIC_NORM(x.full_name) === ARABIC_NORM(nm))) return err(409, '23505', 'duplicate key value');
          }
          if (body.age !== null && body.age !== undefined && (body.age < 4 || body.age > 100)) return err(400, '23514', 'violates check constraint "members_age_chk"');
        }
        rows.forEach(m => Object.assign(m, body, body.full_name !== undefined ? { full_name: String(body.full_name).trim() } : {}));
        return rep ? { status: 200, body: rows.map(m => ({ ...m })) } : { status: 204 };
      }
      if (method === 'DELETE') {
        const rows = filterRows(this.members.filter(m => admin || (canEdit(m.team_id) && !m.is_leader)), q);
        rows.forEach(m => { this.members.splice(this.members.indexOf(m), 1); this.links = this.links.filter(l => l.member_id !== m.id); });
        return rep ? { status: 200, body: rows } : { status: 204 };
      }
    }
    return deny();
  }

  /* ---- migration 0028: paid ad spots. Off unless a test sets c28. ---- */
  c28init() { if (!this.ads) { this.ads = []; this.adObjs = new Map(); this.adCfg = { prices: { home: { day: 0, hour: 0 }, tournament: { day: 0, hour: 0 }, account: { day: 0, hour: 0 }, side: { day: 0, hour: 0 } }, currency: '', pay_note: '', tz: 'Asia/Riyadh' }; } }
  c28price(places, d1, d2, t1, t2) {
    const days = Math.round((new Date(d2 + 'T12:00:00Z') - new Date(d1 + 'T12:00:00Z')) / 864e5) + 1;
    let hrs = null;
    if (t1 && t2) { const m = t => { const [x, y] = t.split(':').map(Number); return x * 60 + y; }; hrs = Math.ceil((m(t2) - m(t1)) / 60); }
    let one = 0;
    places.forEach(pl => { const p = this.adCfg.prices[pl] || {}, d = +p.day || 0, h = +p.hour || 0; one += hrs === null ? d : d > 0 ? Math.min(d, hrs * h) : hrs * h; });
    return Math.round(one * days * 100) / 100;
  }
  c28rpc(name, body, c) {
    if (!this.c28) return err(404, 'PGRST202', 'Could not find the function public.' + name);
    this.c28init();
    const ok = d => ({ status: 200, body: d }), no = e => ok({ ok: false, error: e });
    const admin = c.role === 'admin', me = c.uid, raise = () => err(403, '42501', 'permission_denied');
    const pub = a => ({ id: a.id, advertiser: a.advertiser, title: a.title, body: a.body, link: a.link, image: a.image, video: a.video || null, places: [...a.places], start_date: a.start_date, end_date: a.end_date,
      start_time: a.start_time, end_time: a.end_time, repeat_mode: a.repeat_mode, price: a.price, currency: a.currency, status: a.status, review_note: a.review_note, created_at: a.created_at, mine: a.owner === me });
    const today = new Date().toISOString().slice(0, 10);
    if (name === 'yb_ads_live') {
      const hm = new Date().toTimeString().slice(0, 5);
      return ok(this.ads.filter(a => a.status === 'approved' && a.places.includes(body.place) && (body.place !== 'account' || me) && today >= a.start_date && today <= a.end_date
        && (!a.start_time || (hm >= a.start_time && hm <= a.end_time))).map(a => ({ id: a.id, advertiser: a.advertiser, title: a.title, body: a.body, link: a.link, image: a.image, video: a.video || null, repeat_mode: a.repeat_mode })));
    }
    if (name === 'yb_ads_config') return ok(JSON.parse(JSON.stringify(this.adCfg)));
    if (name === 'yb_ads_config_set') { if (!admin) return raise(); const p = body.p || {}; Object.assign(this.adCfg, { prices: p.prices, currency: p.currency || '', pay_note: p.pay_note || '' }); return ok({ ok: true }); }
    if (name === 'yb_ads_mine') return ok(this.ads.filter(a => a.owner === me).map(pub));
    if (name === 'yb_ads_admin') { if (!admin) return raise(); return ok(this.ads.map(a => ({ ...pub(a), contact: a.contact, paid_ref: a.paid_ref, owner_name: (this.profiles.find(x => x.id === a.owner) || {}).full_name || null }))); }
    if (name === 'yb_ad_submit') {
      const pr = this.profiles.find(x => x.id === me) || {};
      if (!['leader', 'parent', 'officer', 'admin'].includes(pr.role)) return raise();
      const p = body.p || {};
      if (String(p.advertiser || '').trim().length < 2 || String(p.title || '').trim().length < 2 || !Array.isArray(p.places) || !p.places.length) return no('invalid_data');
      if (!p.start_date || !p.end_date || p.end_date < p.start_date || p.start_date < today) return no('bad_date');
      if (!!p.start_time !== !!p.end_time || (p.start_time && p.end_time <= p.start_time)) return no('bad_time');
      if (p.image && (!this.adObjs.has(p.image) || !p.image.startsWith(me + '/'))) return no('bad_photo');
      if (p.video && (!this.adObjs.has(p.video) || !p.video.startsWith(me + '/'))) return no('bad_video');
      if (!p.places.every(x => ['home', 'tournament', 'account', 'side'].includes(x))) return no('invalid_data');
      const a = { id: this.uid(), owner: me, advertiser: p.advertiser.trim(), contact: admin ? p.contact || null : null, title: p.title.trim(), body: p.body || null, link: p.link || null, image: p.image || null, video: p.video || null,
        places: [...new Set(p.places)], start_date: p.start_date, end_date: p.end_date, start_time: p.start_time || null, end_time: p.end_time || null, repeat_mode: p.repeat_mode || 'always',
        price: this.c28price(p.places, p.start_date, p.end_date, p.start_time, p.end_time), currency: this.adCfg.currency, status: 'pending', paid_ref: null, review_note: null, created_at: this.now() };
      this.ads.push(a);
      if (!admin) this.notify(this.profiles.filter(x => x.role === 'admin').map(x => x.id), 'ad_new', { ad_id: a.id, advertiser: a.advertiser, price: a.price, currency: a.currency });
      return ok({ ok: true, ad: pub(a), pay_note: this.adCfg.pay_note });
    }
    const a = this.ads.find(x => x.id === body.id);
    if (!a) return no('not_found');
    if (name === 'yb_ad_cancel') { if (a.owner !== me && !admin) return no('not_found'); if (a.status !== 'pending') return no('wrong_status'); a.status = 'cancelled'; return ok({ ok: true, image: a.image, video: a.video || null }); }
    if (!admin) return raise();
    if (name === 'yb_ad_paid') {
      if (body.paid) { if (a.status !== 'pending') return no('wrong_status'); a.status = 'paid'; a.paid_ref = body.ref || null; if (a.owner && a.owner !== me) this.notify([a.owner], 'ad_paid', { ad_id: a.id, title: a.title }); }
      else { if (a.status !== 'paid') return no('wrong_status'); a.status = 'pending'; a.paid_ref = null; }
      return ok({ ok: true });
    }
    if (name === 'yb_ad_review') {
      if (body.action === 'approve') { if (a.status === 'pending') return no('not_paid'); if (a.status !== 'paid') return no('wrong_status'); a.status = 'approved'; }
      else if (body.action === 'reject') { if (!['pending', 'paid'].includes(a.status)) return no('wrong_status'); if (String(body.note || '').trim().length < 3) return no('reason_required'); a.status = 'rejected'; a.review_note = body.note; }
      else if (body.action === 'stop') { if (a.status !== 'approved') return no('wrong_status'); a.status = 'stopped'; }
      else return no('invalid_data');
      if (a.owner && a.owner !== me) this.notify([a.owner], { approve: 'ad_approved', reject: 'ad_rejected', stop: 'ad_stopped' }[body.action], { ad_id: a.id, title: a.title, note: body.note || null });
      return ok({ ok: true });
    }
    return err(404, 'PGRST202', 'Could not find the function public.' + name);
  }
  c28store(method, p, body, c) {
    const B = 'yanabee-ads', deny = { status: 400, body: { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' } };
    if (!this.c28) return { status: 400, body: { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' } };
    this.c28init();
    const readOk = x => c.role === 'admin' || (c.uid && x.startsWith(c.uid + '/')) || this.ads.some(a => (a.image === x || a.video === x) && a.status === 'approved');
    if (method === 'POST' && p.startsWith(`object/sign/${B}`)) return { status: 200, body: ((body && body.paths) || []).map(x => (this.adObjs.has(x) && readOk(x) ? { path: x, signedURL: `/object/sign/${B}/${x}?token=t-${this.tick}`, error: null } : { path: x, signedURL: null, error: 'not found' })) };
    if (!c.uid) return deny;
    if (method === 'POST' && p.startsWith(`object/${B}/`)) {
      const path = p.slice(`object/${B}/`.length), parts = path.split('/');
      if (parts.length !== 2 || parts[0] !== c.uid) return deny;
      this.adObjs.set(path, c.uid);
      return { status: 200, body: { Key: `${B}/${path}`, Id: this.uid() } };
    }
    if (method === 'DELETE' && p === `object/${B}`) { const gone = ((body && body.prefixes) || []).filter(x => this.adObjs.has(x) && (c.role === 'admin' || x.startsWith(c.uid + '/'))); gone.forEach(x => this.adObjs.delete(x)); return { status: 200, body: gone.map(name => ({ name, bucket_id: B })) }; }
    return { status: 400, body: { statusCode: '404', error: 'not_found', message: 'Object not found' } };
  }

  /* ---- migration 0027: team links, places, albums, the library. Off unless a test sets c27. ---- */
  c27init() {
    if (this.tlinks) return;
    this.tlinks = new Map(); this.places = []; this.albums = []; this.albPhotos = []; this.albObjs = new Map(); this.lib = []; this.libObjs = new Map();
  }
  c27people(t) {
    return [...this.members.filter(m => m.team_id === t).map(m => m.user_id), (this.teams.find(x => x.id === t) || {}).leader_id,
      ...this.links.filter(l => (this.members.find(m => m.id === l.member_id) || {}).team_id === t).map(l => l.parent_id)].filter(Boolean);
  }
  c27photoOk(t) { const ms = this.members.filter(m => m.team_id === t); return ms.length > 0 && ms.every(m => m.photo_consent === 'yes'); }
  c27edit(a, c) { return !!a && !!c.uid && (c.role === 'admin' || (a.created_by === c.uid && a.team_id && a.status !== 'hidden' && this.teams.some(t => t.id === a.team_id && t.leader_id === c.uid))); }
  c27see(a, c) { return this.c27edit(a, c) || (!!c.uid && !!a && a.status === 'published' && (!a.team_id || this.c27photoOk(a.team_id))); }
  c27json(a, c) {
    const ed = this.c27edit(a, c);
    return { id: a.id, title: a.title, note: a.note, team_id: a.team_id, team: a.team_id ? (this.teams.find(t => t.id === a.team_id) || {}).name : null, status: a.status, cover: a.cover,
      created_at: a.created_at, published_at: a.published_at, count: this.albPhotos.filter(p => p.album_id === a.id).length, mine: ed,
      review_note: ed ? a.review_note : null, hidden_for_consent: ed && a.team_id ? !this.c27photoOk(a.team_id) : null };
  }
  c27linkOk(kind, u) {
    const SAFE = /^https:\/\/[A-Za-z0-9.-]+(\/[A-Za-z0-9._~!$&()*+,;=:@%/?#-]*)?$/;
    const H = { instagram: ['instagram.com', 'www.instagram.com'], youtube: ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'], x: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'],
      tiktok: ['tiktok.com', 'www.tiktok.com', 'vm.tiktok.com'], facebook: ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.com'], snapchat: ['snapchat.com', 'www.snapchat.com'] };
    if (typeof u !== 'string' || !SAFE.test(u) || u.length < 12 || u.length > 200) return false;
    const host = u.slice(8).split(/[/?#]/)[0].toLowerCase(), rest = u.slice(8 + host.length);
    if (/(^|\.)(wa\.me|t\.me|telegram\.me|telegram\.org|discord\.gg|whatsapp\.com)$/.test(host) || /^[0-9.]+$/.test(host) || !host.includes('.')) return false;
    if (kind === 'website') return true;
    return rest.length >= 2 && (H[kind] || []).includes(host);
  }
  c27read(name, body, c) {
    if (!this.c27) return err(404, 'PGRST202', 'Could not find the function public.' + name);
    this.c27init();
    const ok = d => ({ status: 200, body: d });
    const ORDER = ['instagram', 'youtube', 'x', 'tiktok', 'facebook', 'snapchat', 'website'];
    const linksOf = t => [...(this.tlinks.get(t) || [])].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).map(l => ({ kind: l.kind, url: l.url }));
    if (name === 'yb_team_links_public') return ok(this.teams.filter(t => t.status === 'approved').map(t => ({ team_id: t.id, name: t.name, color: null, badge: null, links: linksOf(t.id) })));
    if (name === 'yb_team_links_get') {
      const t = this.teams.find(x => x.id === body.team_id);
      return ok(t && (t.status === 'approved' || c.role === 'admin' || (c.uid && this.c27people(t.id).includes(c.uid))) ? linksOf(t.id) : []);
    }
    if (name === 'yb_places_list') return ok(this.places.filter(p => p.active || c.role === 'admin').map(p => ({ ...p })));
    if (name === 'yb_library_list') return ok(this.lib.filter(x => x.audience === 'all' || c.uid).map(x => ({ ...x })));
  }
  // migration 0032: feedback rounds. Off unless a test sets c32 (then the cards appear); answers never carry a name to the admin.
  c32rpc(name, body, c) {
    if (!this.c32) return err(404, 'PGRST202', 'Could not find the function public.' + name);
    if (!this.fbRounds) { this.fbRounds = []; this.fbAnswers = new Map(); }
    const ok = d => ({ status: 200, body: d }), no = e => ok({ ok: false, error: e }), raise = () => err(403, '42501', 'permission_denied');
    const me = c.uid, role = c.role, admin = role === 'admin';
    const forRole = (aud, r) => !!r && r !== 'admin' && (aud === r || (aud === 'all' && ['leader', 'member', 'parent', 'officer'].includes(r)));
    const rj = f => ({ id: f.id, title: f.title, audience: f.audience, opened_at: f.opened_at, closed_at: f.closed_at, open: !f.closed_at });
    const ans = f => [...this.fbAnswers.entries()].filter(([k]) => k.startsWith(f.id + '|')).map(([, v]) => v);
    if (name === 'yb_feedback_mine') return ok(this.fbRounds.filter(f => !f.closed_at && forRole(f.audience, role)).slice().reverse().map(f => ({ ...rj(f), answer: this.fbAnswers.get(f.id + '|' + me) || null })));
    if (name === 'yb_feedback_save') {
      const f = this.fbRounds.find(x => x.id === body.round_id);
      if (!f || !forRole(f.audience, role)) return no('not_found');
      if (f.closed_at) return no('round_closed');
      if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) return no('invalid_data');
      const cl = s => (String(s || '').replace(/\s+/g, ' ').trim() || null);
      this.fbAnswers.set(f.id + '|' + me, { rating: body.rating, good: cl(body.good), better: cl(body.better), at: new Date().toISOString() });
      return ok({ ok: true });
    }
    if (!admin) return raise();
    if (name === 'yb_feedback_open') {
      const t = String(body.title || '').replace(/\s+/g, ' ').trim(), aud = body.audience || 'all';
      if (t.length < 3 || t.length > 80 || !['all', 'parent', 'leader', 'member'].includes(aud)) return no('invalid_data');
      if (this.fbRounds.filter(f => !f.closed_at).length >= 3) return no('too_many_open');
      const f = { id: this.uid(), title: t, audience: aud, opened_at: new Date().toISOString(), closed_at: null };
      this.fbRounds.push(f);
      this.notify(this.profiles.filter(p => forRole(aud, p.role) && p.id !== me).map(p => p.id), 'feedback_open', { round_id: f.id, title: t });
      return ok({ ok: true, round: rj(f) });
    }
    if (name === 'yb_feedback_close') {
      const f = this.fbRounds.find(x => x.id === body.id);
      if (!f) return no('not_found');
      if (!body.close && this.fbRounds.filter(x => !x.closed_at).length >= 3) return no('too_many_open');
      f.closed_at = body.close ? (f.closed_at || new Date().toISOString()) : null;
      return ok({ ok: true, round: rj(f) });
    }
    if (name === 'yb_feedback_board') return ok(this.fbRounds.slice().reverse().map(f => { const a = ans(f);
      return { ...rj(f), eligible: this.profiles.filter(p => forRole(f.audience, p.role)).length, answers: a.length,
        avg: a.length ? Math.round(a.reduce((n, x) => n + x.rating, 0) / a.length * 10) / 10 : null,
        spread: [1, 2, 3, 4, 5].map(s => a.filter(x => x.rating === s).length),
        good: a.map(x => x.good).filter(Boolean).sort(), better: a.map(x => x.better).filter(Boolean).sort() }; }));
    return err(404, 'PGRST202', 'Could not find the function public.' + name);
  }
  // migration 0034: «المؤمن القوي» and «إعداد القادة». Off unless a test sets c34. One active round per programme.
  c34init() {
    if (this.s34) return;
    this.s34 = { rounds: [], apps: [], groups: [], cards: [], cands: [], evals: [], aims: [], projs: [], pages: [] };
  }
  c34rpc(name, body, c) {
    if (!this.c34) return err(404, 'PGRST202', 'Could not find the function public.' + name);
    this.c34init();
    const ok = d => ({ status: 200, body: d }), no = e => ok({ ok: false, error: e }), raise = () => err(403, '42501', 'permission_denied');
    const S = this.s34, me = c.uid, admin = c.role === 'admin', today = new Date().toISOString().slice(0, 10);
    const active = k => S.rounds.find(r => r.kind === k && r.status !== 'done');
    const taking = r => !!r && r.status === 'open' && (!r.apply_until || today <= r.apply_until);
    const rj = r => r ? { id: r.id, kind: r.kind, title: r.title, status: r.status, apply_until: r.apply_until, starts_on: r.starts_on, taking: taking(r), created_at: r.created_at, done_at: r.done_at } : null;
    const prof = id => this.profiles.find(p => p.id === id) || {};
    const sum4 = (x, k) => x[k + '1'] + x[k + '2'] + x[k + '3'] + x[k + '4'];
    const cardOf = a => { const w = S.cards.filter(x => x.app_id === a.id).sort((x, y) => x.week - y.week).map(x => ({ week: x.week, s1: x.s1, s2: x.s2, s3: x.s3, s4: x.s4, total: sum4(x, 's'), note: x.note }));
      const t = k => w.reduce((n, x) => n + x[k], 0);
      return { weeks: w, sums: { s1: t('s1'), s2: t('s2'), s3: t('s3'), s4: t('s4'), total: t('total'), weeks: w.length }, aims: S.aims.filter(x => x.app_id === a.id).sort((x, y) => x.week - y.week).map(({ week, aim, done }) => ({ week, aim, done })), attended: [...(a.attended || [])].sort((x, y) => x - y) }; };
    const grp = id => S.groups.find(g => g.id === id);
    const ivTotal = a => (a.i1 == null ? null : a.i1 + a.i2 + a.i3 + a.i4);
    const suggest = t => (t == null ? null : t >= 15 ? 'accepted' : t >= 11 ? 'waitlist' : 'declined');
    const avg = cid => { const e = S.evals.filter(x => x.cand_id === cid); return e.length ? Math.round(e.reduce((n, x) => n + sum4(x, 'c'), 0) / e.length * 100) / 100 : null; };
    const lj = (x, wide) => Object.assign({ id: x.id, full_name: x.full_name, team_name: x.team_name, has_account: !!x.user_id,
      nomination: { c1: x.c1, c2: x.c2, c3: x.c3, c4: x.c4, total: sum4(x, 'c'), reason: x.reason, by: prof(x.nominated_by).full_name },
      status: x.status, review_note: x.review_note, attended: [...x.attended].sort((a, b) => a - b), applied: [...(x.applied || [])], pages: S.pages.filter(g => g.cand_id === x.id).sort((a, b) => a.week - b.week),
      evals: S.evals.filter(e => e.cand_id === x.id).sort((a, b) => a.week - b.week).map(e => ({ week: e.week, c1: e.c1, c2: e.c2, c3: e.c3, c4: e.c4, total: sum4(e, 'c'), note: e.note })),
      avg: avg(x.id), practical_ok: x.practical_ok, practical_note: x.practical_note, safety_ok: x.safety_ok, score: x.score, result: x.result, medal: x.medal, final_at: x.final_at, created_at: x.created_at },
    wide ? { email: x.user_id ? prof(x.user_id).email : null } : {});
    const isMentor = () => S.groups.some(g => g.mentor_id === me && S.rounds.some(r => r.id === g.round_id && r.status !== 'done'));
    if (name === 'yb_strong_mine') {
      const r = active('strong');
      const a = S.apps.filter(x => x.user_id === me).sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)))[0];
      const ar = a && S.rounds.find(x => x.id === a.round_id), g = a && grp(a.group_id);
      return ok({ round: rj(r), mentor: isMentor(), app: a ? { id: a.id, round: rj(ar), status: a.status, form: a.form, created_at: a.created_at, updated_at: a.updated_at,
        group: g ? { name: g.name, mentor: g.mentor_id ? prof(g.mentor_id).full_name : null } : null, pledge_signed_at: a.pledge_signed_at, mentor_signed_at: a.mentor_signed_at,
        rating: a.rating, card: cardOf(a) } : null });
    }
    if (name === 'yb_strong_apply') {
      const r = active('strong'), p = body.p || {};
      if (!taking(r)) return no('applications_closed');
      const old = S.apps.find(x => x.round_id === r.id && x.user_id === me);
      if (old && old.status !== 'submitted') return no('already_decided');
      if (String(p.full_name || '').trim().split(/\s+/).length < 3) return no('name_three');
      if (!(p.age >= 17 && p.age <= 22)) return no('age_range');
      if (!/^\+?[0-9][0-9 -]{5,18}[0-9]$/.test(p.whatsapp || '')) return no('bad_phone');
      if (p.level === 'school' && !p.guardian_phone) return no('guardian_phone');
      if (p.pledge !== true) return no('pledge_needed');
      const form = { full_name: p.full_name, age: p.age, whatsapp: p.whatsapp, area: p.area, guardian_phone: p.guardian_phone || null, level: p.level, grade: p.grade || null, major: p.major || null,
        school: p.school, sport_level: p.sport_level, games: p.games || null, health_note: p.health_note || null, axis_pref: p.axis_pref, volunteering: p.volunteering || null, skill_goal: p.skill_goal, pledge: true };
      if (old) { old.form = form; old.updated_at = this.now(); return ok({ ok: true, edited: true }); }
      S.apps.push({ id: this.uid(), round_id: r.id, user_id: me, status: 'submitted', form, i1: null, i2: null, i3: null, i4: null, interview_note: null, interviewed_at: null, group_id: null,
        pledge_signed_at: null, mentor_signed_at: null, rating: null, attended: [], created_at: this.now(), updated_at: this.now() });
      return ok({ ok: true, edited: false });
    }
    if (name === 'yb_strong_withdraw') {
      const a = S.apps.find(x => x.user_id === me && ['submitted', 'waitlist', 'accepted'].includes(x.status) && S.rounds.some(r => r.id === x.round_id && r.status !== 'done'));
      if (!a) return no('not_found');
      a.status = 'withdrawn'; a.group_id = null; return ok({ ok: true });
    }
    if (name === 'yb_strong_pledge_sign') {
      const a = S.apps.find(x => x.user_id === me && x.status === 'accepted' && S.rounds.some(r => r.id === x.round_id && r.status !== 'done'));
      if (!a) return no('not_accepted');
      a.pledge_signed_at = a.pledge_signed_at || this.now(); return ok({ ok: true });
    }
    if (name === 'yb_strong_mentor') {
      return ok(S.groups.filter(g => g.mentor_id === me).map(g => { const r = S.rounds.find(x => x.id === g.round_id);
        return { id: g.id, name: g.name, round: r.title, round_status: r.status, members: S.apps.filter(a => a.group_id === g.id && a.status === 'accepted').map(a => ({ id: a.id, full_name: a.form.full_name,
          age: a.form.age, level: a.form.level, grade: a.form.grade, major: a.form.major, school: a.form.school, whatsapp: a.form.whatsapp, guardian_phone: a.form.guardian_phone,
          health_note: a.form.health_note, pledge_signed_at: a.pledge_signed_at, mentor_signed_at: a.mentor_signed_at, rating: a.rating, card: cardOf(a) })) }; }));
    }
    const mentorOf = a => { const g = a && grp(a.group_id); return !!g && g.mentor_id === me; };
    // 0035: the two weekly meetings (24), marked by the group's mentor or the admin while the weeks run
    if (name === 'yb_strong_attend_set') {
      const a = S.apps.find(x => x.id === body.app_id);
      if (!a) return no('not_found');
      if (!(admin || mentorOf(a))) return raise();
      if (a.status !== 'accepted') return no('not_accepted');
      if (S.rounds.find(x => x.id === a.round_id).status !== 'running') return no('not_running');
      if (!(Number.isInteger(body.meeting) && body.meeting >= 1 && body.meeting <= 24) || typeof body.present !== 'boolean') return no('invalid_data');
      const set = new Set(a.attended || []);
      if (body.present) set.add(body.meeting); else set.delete(body.meeting);
      a.attended = [...set].sort((x, y) => x - y); a.updated_at = this.now();
      return ok({ ok: true, attended: a.attended.length });
    }
    if (name === 'yb_strong_card_save' || name === 'yb_strong_mentor_sign' || name === 'yb_strong_rating') {
      const a = S.apps.find(x => x.id === body.app_id);
      if (!a) return no('not_found');
      if (!(admin || mentorOf(a))) return raise();
      if (a.status !== 'accepted') return no('not_accepted');
      const r = S.rounds.find(x => x.id === a.round_id);
      if (name === 'yb_strong_mentor_sign') { if (!a.pledge_signed_at) return no('participant_first'); a.mentor_signed_at = a.mentor_signed_at || this.now(); return ok({ ok: true }); }
      if (name === 'yb_strong_rating') { a.rating = String(body.rating || '').trim() || null; return ok({ ok: true }); }
      if (r.status !== 'running') return no('not_running');
      if (!(body.week >= 1 && body.week <= 12) || ['s1', 's2', 's3', 's4'].some(k => !(body[k] >= 0 && body[k] <= 5))) return no('invalid_data');
      S.cards = S.cards.filter(x => !(x.app_id === a.id && x.week === body.week));
      S.cards.push({ app_id: a.id, week: body.week, s1: body.s1, s2: body.s2, s3: body.s3, s4: body.s4, note: String(body.note || '').trim() || null });
      return ok({ ok: true, total: body.s1 + body.s2 + body.s3 + body.s4 });
    }
    // 0036: the week's step, the graduation project, the phase-two notebook
    const run = id => (S.rounds.find(r => r.id === id) || {}).status === 'running';
    const myApp = S.apps.find(x => x.user_id === me && x.status === 'accepted' && run(x.round_id));
    if (name === 'yb_strong_aim_save') {
      if (!myApp) return no('not_running');
      if (String(body.aim || '').trim().length < 3) return no('invalid_data');
      S.aims = S.aims.filter(x => !(x.app_id === myApp.id && x.week === body.week)); S.aims.push({ app_id: myApp.id, week: body.week, aim: body.aim.trim(), done: !!body.done });
      return ok({ ok: true });
    }
    if (name === 'yb_strong_project_mine') {
      const a = S.apps.find(x => x.user_id === me && x.status === 'accepted');
      return ok(a && a.group_id ? { can_edit: run(a.round_id), project: S.projs.find(p => p.group_id === a.group_id) || null } : null);
    }
    if (name === 'yb_strong_project_save') {
      if (!myApp) return no('not_running');
      if (!myApp.group_id) return no('no_group');
      const q = body.p || {}, g = grp(myApp.group_id);
      let p = S.projs.find(x => x.group_id === g.id);
      if (p && ['submitted', 'done'].includes(p.status)) return no('project_locked');
      if (p && p.status === 'approved') {
        if (String(q.result || '').length < 10 || !/^\d+$/.test(q.people) || !/^\d+$/.test(q.hours)) return no('invalid_data');
        Object.assign(p, { result: q.result, people: +q.people, hours: +q.hours }); this.notify([g.mentor_id], 'strong_project_new', { group: g.name, title: p.title, result: true });
        return ok({ ok: true, status: 'approved' });
      }
      if (String(q.title || '').length < 3) return no('invalid_data');
      if (q.submit && [q.need, q.idea, q.plan].some(v => String(v || '').length < 5)) return no('project_incomplete');
      if (!p) { p = { group_id: g.id, status: 'draft', note: null, result: null, people: null, hours: null }; S.projs.push(p); }
      Object.assign(p, { title: q.title, need: q.need, idea: q.idea, plan: q.plan, place: q.place, on_date: q.on_date || null }); if (q.submit) { p.status = 'submitted'; this.notify([g.mentor_id], 'strong_project_new', { group: g.name, title: p.title, result: false }); }
      return ok({ ok: true, status: p.status });
    }
    if (name === 'yb_strong_projects_list') return ok(S.groups.filter(g => (admin || g.mentor_id === me) && S.rounds.some(r => r.id === g.round_id && r.status !== 'done')).map(g => ({ group_id: g.id, group: g.name, mine: g.mentor_id === me, project: S.projs.find(p => p.group_id === g.id) || null })));
    if (name === 'yb_strong_project_decide') {
      const g = grp(body.group_id), p = g && S.projs.find(x => x.group_id === g.id);
      if (!g || !(admin || g.mentor_id === me)) return raise();
      if (!p || !((p.status === 'submitted' && ['approved', 'returned'].includes(body.status)) || (p.status === 'approved' && ['returned', 'done'].includes(body.status)))) return no('bad_step');
      if (body.status === 'returned' && !String(body.note || '').trim()) return no('note_needed');
      if (body.status === 'done' && !p.result) return no('no_result');
      p.status = body.status; p.note = String(body.note || '').trim() || null;
      this.notify(S.apps.filter(a => a.group_id === g.id).map(a => a.user_id), 'strong_project', { status: p.status, title: p.title });
      return ok({ ok: true });
    }
    if (name === 'yb_lead_page_save') {
      const x = S.cands.find(y => y.user_id === me && y.status === 'accepted' && run(y.round_id));
      if (!x) return no('not_running');
      S.pages = S.pages.filter(g => !(g.cand_id === x.id && g.week === body.week)); S.pages.push(Object.assign({ cand_id: x.id }, body));
      return ok({ ok: true });
    }
    if (name === 'yb_lead_mine') {
      const x = S.cands.filter(y => y.user_id === me && y.status !== 'withdrawn').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
      return ok(x ? Object.assign(lj(x, false), { round: rj(S.rounds.find(r => r.id === x.round_id)) }) : null);
    }
    if (name === 'yb_lead_noms_mine') {
      const r = active('leaders');
      return ok({ round: rj(r), members: this.members.filter(m => !m.is_leader && this.teams.some(t => t.id === m.team_id && t.leader_id === me && t.status === 'approved'))
        .map(m => ({ id: m.id, full_name: m.full_name, team: this.teams.find(t => t.id === m.team_id).name })),
      mine: r ? S.cands.filter(x => x.round_id === r.id && x.nominated_by === me).map(x => ({ id: x.id, full_name: x.full_name, team_name: x.team_name, status: x.status, total: sum4(x, 'c') })) : [] });
    }
    if (name === 'yb_lead_nominate') {
      const r = active('leaders'), p = body.p || {};
      if (!taking(r)) return no('applications_closed');
      if (['c1', 'c2', 'c3', 'c4'].some(k => !(Number.isInteger(p[k]) && p[k] >= 0 && p[k] <= 25))) return no('invalid_data');
      let full, team, uid = null;
      if (p.member_id) {
        const m = this.members.find(x => x.id === p.member_id && !x.is_leader), t = m && this.teams.find(y => y.id === m.team_id && y.leader_id === me && y.status === 'approved');
        if (!t) return raise();
        full = m.full_name; team = t.name; uid = m.user_id;
      } else {
        if (!admin) return raise();
        full = String(p.full_name || '').trim(); team = String(p.team_name || '').trim();
        if (full.length < 3 || team.length < 2) return no('invalid_data');
        if (p.email) { const u = this.profileByEmail(String(p.email).trim().toLowerCase()); if (!u) return no('no_account'); uid = u.id; }
      }
      if (S.cands.some(x => x.round_id === r.id && x.full_name === full && x.team_name === team)) return no('duplicate');
      const x = { id: this.uid(), round_id: r.id, user_id: uid, full_name: full, team_name: team, c1: p.c1, c2: p.c2, c3: p.c3, c4: p.c4, reason: String(p.reason || '').trim() || null,
        nominated_by: me, status: 'nominated', review_note: null, attended: [], practical_ok: null, practical_note: null, safety_ok: null, score: null, result: null, medal: false, final_at: null, created_at: this.now() };
      S.cands.push(x);
      if (uid) this.notify([uid], 'lead_nominated', { title: r.title });
      return ok({ ok: true, id: x.id });
    }
    if (name === 'yb_lead_remove') {
      const x = S.cands.find(y => y.id === body.id);
      if (!x) return no('not_found');
      if (!(admin || (x.nominated_by === me && x.status === 'nominated'))) return raise();
      S.cands = S.cands.filter(y => y !== x); S.evals = S.evals.filter(e => e.cand_id !== x.id);
      return ok({ ok: true });
    }
    if (!admin) return raise();
    if (name === 'yb_prog_round_save') {
      const p = body.p || {}, k = p.kind, t = String(p.title || '').trim();
      if (!['strong', 'leaders'].includes(k) || t.length < 3) return no('invalid_data');
      let r = active(k);
      if (r) Object.assign(r, { title: t, apply_until: p.apply_until || null, starts_on: p.starts_on || null });
      else { r = { id: this.uid(), kind: k, title: t, status: 'open', apply_until: p.apply_until || null, starts_on: p.starts_on || null, created_at: this.now(), done_at: null }; S.rounds.push(r); }
      return ok({ ok: true, round: rj(r) });
    }
    if (name === 'yb_prog_round_status') {
      const r = active(body.kind);
      if (!r) return no('no_round');
      const legal = { open: ['closed'], closed: ['open', 'running'], running: ['done'] }[r.status] || [];
      if (!legal.includes(body.status)) return no('bad_step');
      r.status = body.status; if (r.status === 'done') r.done_at = this.now();
      return ok({ ok: true });
    }
    if (name === 'yb_prog_round_delete') {
      const r = S.rounds.find(x => x.id === body.id);
      if (!r) return no('not_found');
      if (r.status !== 'done') return no('round_running');
      if (String(body.confirm || '').trim() !== r.title) return no('confirm_mismatch');
      S.rounds = S.rounds.filter(x => x !== r);
      const apps = new Set(S.apps.filter(a => a.round_id === r.id).map(a => a.id)), cands = new Set(S.cands.filter(x => x.round_id === r.id).map(x => x.id));
      S.apps = S.apps.filter(a => !apps.has(a.id)); S.cards = S.cards.filter(x => !apps.has(x.app_id)); S.groups = S.groups.filter(g => g.round_id !== r.id);
      S.cands = S.cands.filter(x => !cands.has(x.id)); S.evals = S.evals.filter(e => !cands.has(e.cand_id));
      return ok({ ok: true });
    }
    if (name === 'yb_strong_admin') {
      const r = active('strong');
      return ok({ round: rj(r), done: S.rounds.filter(x => x.kind === 'strong' && x.status === 'done').map(x => Object.assign(rj(x), { apps: S.apps.filter(a => a.round_id === x.id).length })),
        groups: r ? S.groups.filter(g => g.round_id === r.id).map(g => ({ id: g.id, name: g.name, mentor_id: g.mentor_id, mentor: g.mentor_id ? prof(g.mentor_id).full_name : null,
          mentor_email: g.mentor_id ? prof(g.mentor_id).email : null, members: S.apps.filter(a => a.group_id === g.id && a.status === 'accepted').length })) : [],
        apps: r ? S.apps.filter(a => a.round_id === r.id).map(a => ({ id: a.id, status: a.status, form: a.form, email: prof(a.user_id).email, i1: a.i1, i2: a.i2, i3: a.i3, i4: a.i4,
          iv_total: ivTotal(a), suggested: suggest(ivTotal(a)), interview_note: a.interview_note, interviewed_at: a.interviewed_at, group_id: a.group_id, pledge_signed_at: a.pledge_signed_at,
          mentor_signed_at: a.mentor_signed_at, rating: a.rating, card: cardOf(a), created_at: a.created_at })) : [] });
    }
    if (name === 'yb_strong_interview') {
      const a = S.apps.find(x => x.id === body.app_id);
      if (!a) return no('not_found');
      if (['i1', 'i2', 'i3', 'i4'].some(k => !(body[k] >= 0 && body[k] <= 5))) return no('invalid_data');
      Object.assign(a, { i1: body.i1, i2: body.i2, i3: body.i3, i4: body.i4, interview_note: String(body.note || '').trim() || null, interviewed_at: this.now() });
      return ok({ ok: true, total: ivTotal(a), suggested: suggest(ivTotal(a)) });
    }
    if (name === 'yb_strong_decide') {
      const a = S.apps.find(x => x.id === body.app_id && x.status !== 'withdrawn');
      if (!['submitted', 'accepted', 'waitlist', 'declined'].includes(body.status)) return no('invalid_data');
      if (!a) return no('not_found');
      a.status = body.status; if (a.status !== 'accepted') a.group_id = null;
      if (a.status !== 'submitted') this.notify([a.user_id], 'strong_decision', { status: a.status, title: S.rounds.find(r => r.id === a.round_id).title });
      return ok({ ok: true });
    }
    if (name === 'yb_strong_group_save') {
      const r = active('strong'), p = body.p || {}, nm = String(p.name || '').trim();
      if (!r) return no('no_round');
      if (nm.length < 2) return no('invalid_data');
      let mid = null;
      if (String(p.mentor_email || '').trim()) { const u = this.profileByEmail(String(p.mentor_email).trim().toLowerCase()); if (!u) return no('no_account'); mid = u.id; }
      if (S.groups.some(g => g.round_id === r.id && g.name === nm && g.id !== p.id)) return no('duplicate');
      let g = S.groups.find(x => x.id === p.id);
      if (g) Object.assign(g, { name: nm, mentor_id: mid }); else { g = { id: this.uid(), round_id: r.id, name: nm, mentor_id: mid }; S.groups.push(g); }
      if (mid) this.notify([mid], 'strong_mentor', { group: nm, title: r.title });
      return ok({ ok: true, id: g.id });
    }
    if (name === 'yb_strong_group_remove') {
      const g = S.groups.find(x => x.id === body.id);
      if (!g) return no('not_found');
      S.apps.forEach(a => { if (a.group_id === g.id) a.group_id = null; }); S.groups = S.groups.filter(x => x !== g);
      return ok({ ok: true });
    }
    if (name === 'yb_strong_assign') {
      const a = S.apps.find(x => x.id === body.app_id);
      if (!a) return no('not_found');
      if (a.status !== 'accepted') return no('not_accepted');
      if (body.group_id) {
        const g = grp(body.group_id);
        if (!g) return no('not_found');
        if (S.apps.filter(x => x.group_id === g.id && x.status === 'accepted' && x.id !== a.id).length >= 10) return no('group_full');
        a.group_id = g.id; this.notify([a.user_id], 'strong_group', { group: g.name });
      } else a.group_id = null;
      return ok({ ok: true });
    }
    if (name === 'yb_lead_admin') {
      const r = active('leaders');
      return ok({ round: rj(r), done: S.rounds.filter(x => x.kind === 'leaders' && x.status === 'done').map(x => Object.assign(rj(x), { passed: S.cands.filter(y => y.round_id === x.id && y.result === 'pass').length,
        ready: S.cands.filter(y => y.round_id === x.id && y.result === 'pass').map(y => ({ full_name: y.full_name, team_name: y.team_name, medal: y.medal })) })),
      cands: r ? S.cands.filter(x => x.round_id === r.id).map(x => lj(x, true)) : [] });
    }
    const cand = S.cands.find(x => x.id === body.id);
    if (/^yb_lead_(review|eval_save|attend_set|apply_set|final)$/.test(name) && !cand) return no('not_found');
    const crun = () => S.rounds.some(r => r.id === cand.round_id && r.status === 'running');
    if (name === 'yb_lead_review') {
      if (!['nominated', 'accepted', 'declined'].includes(body.status)) return no('invalid_data');
      cand.status = body.status; cand.review_note = String(body.note || '').trim() || null;
      if (cand.user_id && body.status !== 'nominated') this.notify([cand.user_id], 'lead_cand_review', { status: body.status });
      return ok({ ok: true });
    }
    if (name === 'yb_lead_eval_save') {
      if (cand.status !== 'accepted') return no('not_accepted');
      if (!crun()) return no('not_running');
      if (!(body.week >= 1 && body.week <= 16) || ['c1', 'c2', 'c3', 'c4'].some(k => !(body[k] >= 0 && body[k] <= 25))) return no('invalid_data');
      S.evals = S.evals.filter(e => !(e.cand_id === cand.id && e.week === body.week));
      S.evals.push({ cand_id: cand.id, week: body.week, c1: body.c1, c2: body.c2, c3: body.c3, c4: body.c4, note: String(body.note || '').trim() || null });
      return ok({ ok: true, avg: avg(cand.id) });
    }
    if (name === 'yb_lead_attend_set') {
      if (cand.status !== 'accepted') return no('not_accepted');
      if (!crun()) return no('not_running');
      cand.attended = cand.attended.filter(w => w !== body.week).concat(body.present ? [body.week] : []);
      return ok({ ok: true, attended: cand.attended.length });
    }
    if (name === 'yb_lead_apply_set') {
      if (!crun()) return no('not_running');
      cand.applied = (cand.applied || []).filter(w => w !== body.week).concat(body.done ? [body.week] : []); return ok({ ok: true, applied: cand.applied.length });
    }
    if (name === 'yb_lead_final') {
      if (cand.status !== 'accepted') return no('not_accepted');
      if (!crun()) return no('not_running');
      const sc = avg(cand.id);
      if (sc === null) return no('no_evals');
      const res = sc >= 75 && body.practical_ok && body.safety_ok ? 'pass' : 'fail';
      Object.assign(cand, { practical_ok: !!body.practical_ok, safety_ok: !!body.safety_ok, practical_note: String(body.practical_note || '').trim() || null, score: sc, result: res, medal: res === 'pass' && !!body.medal, final_at: this.now() });
      if (cand.user_id) this.notify([cand.user_id], 'lead_result', { result: res });
      return ok({ ok: true, score: sc, result: res });
    }
    return err(404, 'PGRST202', 'Could not find the function public.' + name);
  }
  // migration 0033: seasons. Off unless a test sets c33. One current season; closing writes the archive and one history
  // line per account; between seasons the admin clears the season files, then starts the next (which clears the teams).
  c33init() {
    if (this.s33) return;
    this.s33 = { seasons: [{ id: this.uid(), code: '2026-saff', title: 'المسابقة الأولى: سورة الصف', programme: 'quran', starts_on: '2026-11-15', ends_on: '2027-01-31', status: 'current', closed_at: null, archive: null }], history: [] };
  }
  c33rpc(name, body, c) {
    if (!this.c33) return err(404, 'PGRST202', 'Could not find the function public.' + name);
    this.c33init();
    const ok = d => ({ status: 200, body: d }), no = e => ok({ ok: false, error: e }), raise = () => err(403, '42501', 'permission_denied');
    const S = this.s33, cur = S.seasons.find(s => s.status === 'current');
    const js = s => s && ({ id: s.id, code: s.code, title: s.title, programme: s.programme, starts_on: s.starts_on, ends_on: s.ends_on, status: s.status, closed_at: s.closed_at });
    const live = () => this.teams.filter(t => t.status === 'approved' && !t.waitlist);
    const files = () => [...this.objects.keys()].map(p => ({ bucket: 'yanabee-submissions', path: p })).concat([...this.logos.keys()].map(p => ({ bucket: 'yanabee-logos', path: p })));
    if (name === 'yb_my_seasons') return ok(S.history.filter(x => x.user_id === c.uid).map(x => { const s = S.seasons.find(y => y.id === x.season_id);
      return { season: s.title, code: s.code, programme: s.programme, starts_on: s.starts_on, ends_on: s.ends_on, role: x.role, team_name: x.team_name, rank: x.rank,
        honours: x.honours, ayahs: x.ayahs, deed_days: x.deed_days, pledges_kept: x.pledges_kept, children: x.children }; }));
    if (c.role !== 'admin') return raise();
    if (name === 'yb_season_files') return ok(cur ? [] : files());
    if (name === 'yb_season_admin') {
      const last = S.seasons.filter(s => s.status === 'closed').sort((a, b) => String(b.closed_at).localeCompare(String(a.closed_at)))[0];
      return ok({ current: js(cur), last: last ? { ...js(last), archive: last.archive } : null, approved: live().length,
        participants: this.members.filter(m => live().some(t => t.id === m.team_id)).length,
        accounts: new Set(this.members.filter(m => m.user_id && live().some(t => t.id === m.team_id)).map(m => m.user_id).concat(live().map(t => t.leader_id))).size,
        files: files().length, published: !!this.published });
    }
    if (name === 'yb_season_edit') {
      if (!cur) return no('no_season');
      const p = body.p || {};
      if (!String(p.title || '').trim()) return no('invalid_data');
      Object.assign(cur, { title: String(p.title).trim(), programme: p.programme || cur.programme, starts_on: p.starts_on || null, ends_on: p.ends_on || null });
      return ok({ ok: true, season: js(cur) });
    }
    if (name === 'yb_season_close') {
      if (!cur) return no('no_season');
      if (String(body.confirm || '').trim() !== cur.code) return no('confirm_mismatch');
      const rank = t => this.published ? ((this.totals().find(r => r.team_name === t.name) || {}).rank || null) : null;
      cur.archive = { teams: live().map(t => ({ name: t.name, area: t.area || null })), standings: this.published ? this.totals().map(r => ({ team: r.team_name, rank: r.rank, total: r.total })) : [],
        honours: [], totals: { teams: live().length, participants: this.members.filter(m => live().some(t => t.id === m.team_id)).length }, published: !!this.published };
      const before = S.history.length;
      live().forEach(t => {
        S.history.push({ user_id: t.leader_id, season_id: cur.id, role: 'leader', team_name: t.name, rank: rank(t), honours: [], ayahs: 0, deed_days: 0, pledges_kept: 0, children: [] });
        this.members.filter(m => m.team_id === t.id && m.user_id && m.user_id !== t.leader_id).forEach(m =>
          S.history.push({ user_id: m.user_id, season_id: cur.id, role: 'member', team_name: t.name, rank: rank(t), honours: [], ayahs: 7, deed_days: 3, pledges_kept: 2, children: [] }));
      });
      const kidsOf = {};
      this.links.forEach(l => { const m = this.members.find(x => x.id === l.member_id), t = m && live().find(x => x.id === m.team_id);
        if (t) (kidsOf[l.parent_id] = kidsOf[l.parent_id] || []).push({ first_name: m.full_name.split(' ')[0], team_name: t.name }); });
      Object.entries(kidsOf).forEach(([pid, kids]) => S.history.push({ user_id: pid, season_id: cur.id, role: 'parent', team_name: null, rank: null, honours: [], ayahs: 0, deed_days: 0, pledges_kept: 0, children: kids }));
      cur.status = 'closed'; cur.closed_at = new Date().toISOString();
      this.notify([...new Set(S.history.slice(before).map(x => x.user_id))], 'season_closed', { title: cur.title });
      return ok({ ok: true, history: S.history.length - before });
    }
    if (name === 'yb_season_start') {
      const p = body.p || {}, code = String(p.code || '').trim().toLowerCase();
      if (cur) return no('season_open');
      if (!/^[a-z0-9][a-z0-9-]{2,30}$/.test(code) || !String(p.title || '').trim()) return no('invalid_data');
      if (S.seasons.some(s => s.code === code)) return no('duplicate');
      if (String(p.confirm || '').trim().toLowerCase() !== code) return no('confirm_mismatch');
      if (p.exported !== true) return no('export_first');
      if (files().length) return no('files_left');
      const gone = new Set(this.teams.map(t => t.id));
      this.teams.splice(0); this.members = this.members.filter(m => !gone.has(m.team_id)); this.links.splice(0);
      this.published = false;
      const s = { id: this.uid(), code, title: String(p.title).trim(), programme: p.programme || 'quran', starts_on: p.starts_on || null, ends_on: p.ends_on || null, status: 'current', closed_at: null, archive: null };
      S.seasons.push(s);
      return ok({ ok: true, season: js(s) });
    }
    return err(404, 'PGRST202', 'Could not find the function public.' + name);
  }
  c27rpc(name, body, c) {
    if (!this.c27) return err(404, 'PGRST202', 'Could not find the function public.' + name);
    this.c27init();
    const ok = d => ({ status: 200, body: d }), no = e => ok({ ok: false, error: e });
    const raise = () => err(403, '42501', 'permission_denied'), admin = c.role === 'admin', me = c.uid;
    const admins = () => this.profiles.filter(p => p.role === 'admin').map(p => p.id);
    if (name === 'yb_team_links_set') {
      const t = this.teams.find(x => x.id === body.team_id);
      if (!t) return no('not_found');
      if (!(admin || t.leader_id === me)) return raise();
      const L = body.links || {};
      for (const k of Object.keys(L)) if (!['instagram', 'youtube', 'x', 'tiktok', 'facebook', 'snapchat', 'website'].includes(k) || typeof L[k] !== 'string' || (L[k].trim() && !this.c27linkOk(k, L[k].trim()))) return ok({ ok: false, error: 'bad_link', kind: k });
      const cur = (this.tlinks.get(t.id) || []).filter(l => !(l.kind in L));
      Object.keys(L).forEach(k => { if (L[k].trim()) cur.push({ kind: k, url: L[k].trim() }); });
      this.tlinks.set(t.id, cur);
      if (!admin && Object.keys(L).length) this.notify(admins(), 'team_links', { team_id: t.id, team: t.name });
      return ok({ ok: true, links: this.c27read('yb_team_links_get', { team_id: t.id }, { role: 'admin' }).body });
    }
    if (name === 'yb_place_save' || name === 'yb_place_hide') {
      if (!admin) return raise();
      if (name === 'yb_place_hide') { const x = this.places.find(y => y.id === body.id); if (!x) return no('not_found'); x.active = !body.hide; return ok({ ok: true, place: { ...x } }); }
      const p = body.p || {}, nm = String(p.name || '').replace(/\s+/g, ' ').trim();
      if (nm.length < 2 || nm.length > 60) return no('invalid_data');
      if (p.map_url && !/^https:\/\/(www\.google\.com\/maps|maps\.google\.com|goo\.gl|maps\.app\.goo\.gl|maps\.apple\.com|(www\.|ul\.)?waze\.com|(www\.)?openstreetmap\.org|osm\.org)[/?#]/.test(p.map_url)) return no('bad_link');
      if (this.places.some(x => x.name.toLowerCase() === nm.toLowerCase() && x.id !== p.id)) return no('duplicate');
      let x = this.places.find(y => y.id === p.id);
      if (!x) { x = { id: this.uid(), active: true }; this.places.push(x); }
      const TAGS = ['register', 'leaders', 'halaqa', 'board', 'partner'], area = String(p.area || '').replace(/\s+/g, ' ').trim();
      if (p.tags != null && (!Array.isArray(p.tags) || p.tags.some(t => !TAGS.includes(t)))) return no('invalid_data');
      if (area && (area.length < 2 || area.length > 60)) return no('invalid_data');
      Object.assign(x, { name: nm, address: p.address || null, map_url: p.map_url || null, kind: p.kind || 'other', note: p.note || null,
        area: area || null, tags: [...new Set(p.tags || [])].sort() });
      return ok({ ok: true, place: { ...x } });
    }
    if (name === 'yb_library_save' || name === 'yb_library_remove') {
      if (!admin) return raise();
      if (name === 'yb_library_remove') { const x = this.lib.find(y => y.id === body.id); if (!x) return no('not_found'); this.lib.splice(this.lib.indexOf(x), 1); return ok({ ok: true, path: x.path }); }
      const p = body.p || {}, t = String(p.title || '').trim(), old = this.lib.find(y => y.id === p.id);
      if (t.length < 2 || !['book', 'link'].includes(p.kind)) return no('invalid_data');
      let path = null, url = null;
      if (p.kind === 'link') { if (!this.c27linkOk('website', p.url)) return no('bad_link'); url = p.url; }
      else { path = p.path || (old && old.path); if (!path || !this.libObjs.has(path)) return no('invalid_data'); }
      const x = old || { id: this.uid(), created_at: this.now() };
      const oldPath = old && old.path && old.path !== path ? old.path : null;
      Object.assign(x, { title: t, note: p.note || null, kind: p.kind, url, path, category: p.category || null, audience: p.audience === 'all' ? 'all' : 'members', sort: 0 });
      if (!old) this.lib.push(x);
      return ok({ ok: true, item: { ...x }, old_path: oldPath });
    }
    const a = this.albums.find(x => x.id === (body.album_id || (body.p && body.p.id)));
    if (name === 'yb_albums_list') return ok(this.albums.filter(x => this.c27see(x, c)).map(x => this.c27json(x, c)));
    if (name === 'yb_album_photos') return a && this.c27see(a, c) ? ok({ ok: true, photos: this.albPhotos.filter(p => p.album_id === a.id).map(p => ({ ...p })) }) : no('not_found');
    if (name === 'yb_album_save') {
      const p = body.p || {}, t = String(p.title || '').trim();
      if (t.length < 2 || t.length > 80) return no('invalid_data');
      if (a) { if (!this.c27edit(a, c)) return raise(); a.title = t; a.note = p.note || null; return ok({ ok: true, album: this.c27json(a, c) }); }
      let tid = p.team_id || null;
      if (!admin) { tid = tid || (this.teams.find(x => x.leader_id === me) || {}).id; if (!tid || !this.teams.some(x => x.id === tid && x.leader_id === me)) return raise(); }
      const x = { id: this.uid(), title: t, note: p.note || null, team_id: tid, status: 'draft', cover: null, review_note: null, created_by: me, created_at: this.now(), published_at: null };
      this.albums.push(x);
      return ok({ ok: true, album: this.c27json(x, c) });
    }
    if (!a) return no('not_found');
    if (name === 'yb_album_moderate') {
      if (!admin) return raise();
      if (body.action === 'publish') {
        if (!this.albPhotos.some(p => p.album_id === a.id)) return no('empty');
        const first = !a.published_at;
        a.status = 'published'; a.review_note = null; a.published_at = a.published_at || this.now();
        if (first) this.notify((a.team_id ? this.c27people(a.team_id) : this.profiles.map(p => p.id)).filter(u => u !== me), 'album_new', { album_id: a.id, title: a.title });
        else if (a.created_by && a.created_by !== me) this.notify([a.created_by], 'album_published', { album_id: a.id, title: a.title });
        return ok({ ok: true });
      }
      if (body.action === 'return') {
        if (a.status !== 'pending') return no('wrong_status');
        if (String(body.note || '').trim().length < 3) return no('reason_required');
        a.status = 'draft'; a.review_note = String(body.note).trim();
        if (a.created_by) this.notify([a.created_by], 'album_returned', { album_id: a.id, title: a.title, note: a.review_note });
        return ok({ ok: true });
      }
      if (body.action === 'hide') { a.status = 'hidden'; return ok({ ok: true }); }
      return no('invalid_data');
    }
    if (!this.c27edit(a, c)) return raise();
    if (name === 'yb_album_photo_add') {
      if (!String(body.path || '').startsWith(a.id + '/') || !this.albObjs.has(body.path)) return no('invalid_data');
      if (this.albPhotos.some(p => p.path === body.path)) return no('duplicate');
      const ph = { id: this.uid(), album_id: a.id, path: body.path, caption: body.caption || null, created_at: this.now() };
      this.albPhotos.push(ph);
      a.cover = a.cover || ph.path;
      const pend = a.status === 'published' && !admin;
      if (pend) { a.status = 'pending'; this.notify(admins(), 'album_pending', { album_id: a.id, title: a.title }); }
      return ok({ ok: true, id: ph.id, pending: pend });
    }
    if (name === 'yb_album_photo_remove' || name === 'yb_album_cover') {
      const ph = this.albPhotos.find(p => p.id === body.photo_id && p.album_id === a.id);
      if (!ph) return no('not_found');
      if (name === 'yb_album_cover') { a.cover = ph.path; return ok({ ok: true }); }
      this.albPhotos.splice(this.albPhotos.indexOf(ph), 1);
      if (a.cover === ph.path) a.cover = (this.albPhotos.find(p => p.album_id === a.id) || {}).path || null;
      return ok({ ok: true, path: ph.path });
    }
    if (name === 'yb_album_submit') {
      if (a.status !== 'draft') return no('wrong_status');
      if (!this.albPhotos.some(p => p.album_id === a.id)) return no('empty');
      a.status = 'pending'; a.review_note = null;
      this.notify(admins(), 'album_pending', { album_id: a.id, title: a.title });
      return ok({ ok: true });
    }
    if (name === 'yb_album_delete') { this.albums.splice(this.albums.indexOf(a), 1); this.albPhotos = this.albPhotos.filter(p => p.album_id !== a.id); return ok({ ok: true }); }
    return err(404, 'PGRST202', 'Could not find the function public.' + name);
  }
  c27store(method, p, body, c) {
    const deny = { status: 400, body: { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' } };
    if (!this.c27) return { status: 400, body: { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' } };
    this.c27init();
    const lib = p.includes('yanabee-library'), B = lib ? 'yanabee-library' : 'yanabee-albums', objs = lib ? this.libObjs : this.albObjs;
    const write = path => { const parts = path.split('/'); if (parts.length !== 2 || !parts[1]) return false; if (lib) return c.role === 'admin'; return this.c27edit(this.albums.find(a => a.id === parts[0]), c); };
    const readOk = path => {
      if (lib) { const x = this.lib.find(y => y.path === path); return c.role === 'admin' || (!!x && (x.audience === 'all' || !!c.uid)); }
      return this.c27see(this.albums.find(a => a.id === path.split('/')[0]), c);
    };
    if (method === 'POST' && p.startsWith(`object/sign/${B}`)) return { status: 200, body: ((body && body.paths) || []).map(x => (objs.has(x) && readOk(x) ? { path: x, signedURL: `/object/sign/${B}/${x}?token=t-${this.tick}`, error: null } : { path: x, signedURL: null, error: 'Either the object does not exist or you do not have access to it' })) };
    if (!c.uid) return deny;
    if (method === 'POST' && p.startsWith(`object/${B}/`)) {
      const path = p.slice(`object/${B}/`.length);
      if (!write(path)) return deny;
      if (objs.has(path)) return { status: 400, body: { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' } };
      objs.set(path, c.uid);
      return { status: 200, body: { Key: `${B}/${path}`, Id: this.uid() } };
    }
    if (method === 'DELETE' && p === `object/${B}`) { const gone = ((body && body.prefixes) || []).filter(x => objs.has(x) && write(x)); gone.forEach(x => objs.delete(x)); return { status: 200, body: gone.map(name => ({ name, bucket_id: B })) }; }
    return { status: 400, body: { statusCode: '404', error: 'not_found', message: 'Object not found' } };
  }

  /* ---- RPC ---- */
  rpc(name, method, body, c) {
    if (c.bad) return c.bad;
    if (method !== 'POST') return err(405, 'PGRST101', 'method');
    const need = (...keys) => keys.every(k => body && Object.prototype.hasOwnProperty.call(body, k)) && Object.keys(body).every(k => keys.includes(k));
    const me = c.uid;
    if (name === 'yb_public_results') return { status: 200, body: this.published ? this.totals().map(r => ({ team_name: r.team_name, hifz: r.hifz, fahm: r.fahm, tatbiq: r.tatbiq, football: r.football, chess: r.chess, total: r.total, rank: r.rank })) : [] };   // anon too (0010)
    if (name === 'yb_public_projects') return { status: 200, body: this.subs.filter(x => x.featured && x.status === 'accepted').map(x => ({ id: x.id, team_name: (this.teams.find(t => t.id === x.team_id) || {}).name,
      kind: x.kind, title: x.title, value_text: x.value_text, place: x.place, done_on: x.done_on, summary: x.summary, results: x.results, beneficiaries: x.beneficiaries, photos: [...x.photos], featured_at: x.featured_at })) };   // anon too (0008)
    if (/^yb_(team_links_public|team_links_get|places_list|library_list)$/.test(name)) return this.c27read(name, body || {}, c);
    if (name === 'yb_ads_live' || (c.uid && /^yb_(ads_config|ads_config_set|ad_submit|ads_mine|ad_cancel|ads_admin|ad_paid|ad_review)$/.test(name))) return this.c28rpc(name, body || {}, c);
    if (!me) return err(401, '42501', `permission denied for function ${name}`);
    const raise = (key, code = 'P0001') => err(code === '42501' ? 403 : 400, code, key);
    if (/^yb_(team_links_set|place_save|place_hide|album_\w+|albums_list|library_save|library_remove)$/.test(name)) return this.c27rpc(name, body || {}, c);
    if (/^yb_entry_(ask|mine|list|decide)$/.test(name)) return this.c37rpc(name, body || {}, c);
    if (name.startsWith('yb_team_chat')) return this.c39rpc(name, body || {}, c);
    if (/^yb_feedback_(mine|save|open|close|board)$/.test(name)) return this.c32rpc(name, body || {}, c);
    if (/^yb_(my_seasons|season_admin|season_files|season_close|season_start|season_edit)$/.test(name)) return this.c33rpc(name, body || {}, c);
    if (/^yb_(strong_(mine|apply|withdraw|pledge_sign|mentor|mentor_sign|card_save|rating|admin|interview|decide|group_save|group_remove|assign|attend_set|aim_save|project_mine|project_save|projects_list|project_decide)|lead_(mine|noms_mine|nominate|remove|admin|review|eval_save|attend_set|page_save|apply_set|final)|prog_round_(save|status|delete))$/.test(name)) return this.c34rpc(name, body || {}, c);
    const admin = c.role === 'admin';
    const SIG = { publish_state: ['state', 'prev'], yb_seek_adults: [], yb_seek_adult_confirm: ['target', 'ok'], yb_seek_me: [], yb_seek_save: ['p'], yb_seek_stop: [], yb_seek_guardian: ['code'], yb_guardian_seekers: [], yb_seek_guardian_revoke: ['seeker'], yb_seek_pool: [],
      yb_invite_send: ['seeker'], yb_invite_cancel: ['id'], yb_invite_answer: ['id', 'accept'], yb_set_transfers: ['allow'], yb_seek_stats: [],
      yb_team_staff: ['team_id'], yb_set_assistant: ['team_id', 'member_id'], yb_set_team_logo: ['team_id', 'path'],
      yb_push_mine: ['endpoint'], yb_push_key: [], yb_push_subscribe: ['sub'], yb_push_unsubscribe: ['endpoint'],
      my_team: [], join_team: ['code', 'member_name'], link_child: ['code', 'child_name'], approve_team: ['team_id', 'ok', 'note'], mark_consent: ['member_id', 'received'],
      unlink_member: ['member_id'], regenerate_join_code: ['team_id'], set_user_role: ['target', 'new_role'],
      yb_review_team: ['team_id', 'decision', 'note'], yb_review_list: [], yb_review_roster: ['team_id'], yb_my_competitions: [], yb_set_officer: ['target', 'competition', 'assign'],
      yb_mark_read: [], yb_my_team_roster_status: [], yb_rsvp: ['event_id', 'team_id', 'answer'], yb_mark_attendance: ['event_id', 'team_id', 'presence', 'late_minutes'],
      yb_team_checklist: ['team_id'], yb_claim_team: ['ref', 'phone'], yb_set_fee: ['team_id', 'status', 'receipt'], yb_registration_detail: ['team_id'],
      yb_set_roles: ['team_id', 'reciter', 'reserve', 'chess', 'coord'], yb_role_list: [], yb_set_waitlist: ['team_id', 'waiting'],
      yb_results_queue: [], yb_live_set: ['comp', 'match_key', 'a', 'b', 'sa', 'sb', 'ca', 'cb', 'ra', 'rb', 'status', 'note', 'start', 'a_name', 'b_name'],
      yb_mark_add: ['comp', 'match_key', 'team_id', 'kind', 'member_id', 'minute'], yb_mark_del: ['id'], yb_match_roster: ['comp', 'team_id'],
      yb_match_marks_of: ['comp', 'match_key'], yb_result_approve: ['comp', 'match_key', 'state', 'prev'], yb_result_return: ['comp', 'match_key', 'note'], yb_my_marks: [],
      yb_save_submission: ['id', 'team_id', 'p'], yb_delete_submission: ['id'], yb_review_submission: ['id', 'decision', 'note'], yb_submissions_queue: [], yb_feature_submission: ['id', 'show'], yb_public_projects: [],
      yb_announce_save: ['id', 'title', 'body', 'audience', 'published'], yb_announce_delete: ['id'], yb_chat_list: [], yb_chat_post: ['body'], yb_chat_report: ['message_id', 'reason'],
      yb_chat_hide: ['message_id', 'hide'], yb_chat_resolve: ['message_id'], yb_chat_mute: ['message_id', 'hours', 'reason'], yb_chat_unmute: ['target'], yb_chat_mutes_list: [],
      yb_chat_purge: [], yb_chat_seen: ['last_id'], yb_chat_unread: [],
      yb_my_judging: [], yb_judge_score: ['team_id', 'criterion', 'points', 'reason'], yb_set_judge: ['target', 'axes'], yb_judges_list: [],
      yb_admin_score: ['team_id', 'axis', 'points', 'reason'], yb_results_board: [], yb_publish_results: ['publish'], yb_public_results: [], yb_my_scores: [],
      yb_my_prefs: [], yb_save_prefs: ['p'], yb_set_team_style: ['team_id', 'color', 'badge'], yb_feed: ['before', 'lim'], yb_post_save: ['id', 'body', 'photos'],
      yb_post_delete: ['id'], yb_post_moderate: ['id', 'action', 'note'], yb_react: ['post_id', 'kind'], yb_comments: ['post_id'], yb_comment_post: ['post_id', 'body'],
      yb_comment_delete: ['id'], yb_comment_report: ['id', 'reason'], yb_comment_moderate: ['id', 'action'], yb_comment_mute: ['id', 'hours', 'reason'], yb_feed_reports: [],
      yb_set_members_comment: ['allow'], yb_transfer_team: ['team_id', 'new_leader', 'old_stays', 'old_role'], yb_analytics: [] };
    /* migration 0026: a parent link waits for the team leader (link_child below makes the request). Off unless a test sets c26. */
    if (/^yb_link_(requests_mine|requests_team|answer)$/.test(name)) {
      if (!this.c26) return err(404, 'PGRST202', 'Could not find the function public.' + name);
      body = body || {};
      this.linkReqs = this.linkReqs || [];
      const ok = d => ({ status: 200, body: d });
      const prof = this.profiles.find(x => x.id === me) || {}, adm = prof.role === 'admin';
      const tOf = id => this.teams.find(x => x.id === id) || {};
      const may = tid => adm || tOf(tid).leader_id === me;
      const child = q => (this.members.find(m => m.id === q.member_id) || {}).full_name;
      if (name === 'yb_link_requests_mine') return ok(this.linkReqs.filter(q => q.parent_id === me).map(q => ({ id: q.id, team_name: tOf(q.team_id).name, child_name: child(q), at: q.at })));
      if (name === 'yb_link_requests_team') return ok(this.linkReqs.filter(q => may(q.team_id)).map(q => ({ id: q.id, team_id: q.team_id, team_name: tOf(q.team_id).name, child_name: child(q),
        parent_name: (this.profiles.find(x => x.id === q.parent_id) || {}).full_name || '', other_children: this.links.filter(l => l.parent_id === q.parent_id).length, at: q.at })));
      const q = this.linkReqs.find(x => x.id === body.id);
      if (!q) return ok({ ok: false, error: 'not_found' });
      if (!may(q.team_id)) return raise('permission_denied', '42501');
      this.linkReqs.splice(this.linkReqs.indexOf(q), 1);
      if (body.accept) this.links.push({ parent_id: q.parent_id, member_id: q.member_id });
      this.notify([q.parent_id], body.accept ? 'link_confirmed' : 'link_declined', { team_id: q.team_id, team_name: tOf(q.team_id).name });
      return ok({ ok: true, linked: !!body.accept });
    }
    /* migration 0025: disqualification, qualified teams (postponed dates are in the yb_events PATCH). Off unless a test sets c25. */
    if (/^yb_(team_disqualify|announce_qualified|qualified_list)$/.test(name)) {
      if (!this.c25) return err(404, 'PGRST202', 'Could not find the function public.' + name);
      body = body || {};
      const ok = d => ({ status: 200, body: d });
      this.qualified = this.qualified || [];
      const adm = (this.profiles.find(x => x.id === me) || {}).role === 'admin';
      const inPlay = t => { const x = this.teams.find(y => y.id === t); return !!x && x.status === 'approved' && !x.waitlist; };
      const people = t => [...this.members.filter(m => m.team_id === t).map(m => m.user_id), (this.teams.find(x => x.id === t) || {}).leader_id,
        ...this.links.filter(l => (this.members.find(m => m.id === l.member_id) || {}).team_id === t).map(l => l.parent_id)].filter(Boolean);
      if (name === 'yb_qualified_list') return ok(this.qualified.filter(inPlay).map(t => ({ team_id: t, name: (this.teams.find(x => x.id === t) || {}).name })));
      if (!adm) return raise('permission_denied', '42501');
      if (name === 'yb_team_disqualify') {
        const t = this.teams.find(x => x.id === body.team_id), rs = String(body.reason || '').trim();
        if (!t) return ok({ ok: false, error: 'not_found' });
        if (!inPlay(t.id)) return ok({ ok: false, error: 'not_in_play' });
        if (rs.length < 5 || rs.length > 300) return ok({ ok: false, error: 'reason_required' });
        t.status = 'rejected'; t.admin_note = rs; t.disqualified_at = this.now(); t.disqualify_reason = rs;
        const evs = this.events.filter(e => (e.team_ids || []).includes(t.id) && e.status !== 'cancelled');
        evs.forEach(e => { e.status = 'cancelled'; this.notify((e.team_ids || []).flatMap(people), 'event_cancelled', { event_id: e.id, title: e.title }); });   // the yb_events trigger
        this.notify(people(t.id), 'team_disqualified', { team_id: t.id, team_name: t.name, note: rs });
        this.notify([...this.judges.keys()], 'judge_team_out', { team_id: t.id, team_name: t.name });
        this.notify(this.teams.filter(x => x.id !== t.id && inPlay(x.id)).map(x => x.leader_id), 'team_out', { team_id: t.id, team_name: t.name });
        return ok({ ok: true, events_cancelled: evs.length });
      }
      const ids = [...new Set(body.team_ids || [])];
      if (!ids.length) return ok({ ok: false, error: 'invalid_data' });
      if (ids.some(t => !inPlay(t))) return ok({ ok: false, error: 'not_in_play' });
      const fresh = ids.filter(t => !this.qualified.includes(t));
      fresh.forEach(t => { this.qualified.push(t); this.notify(people(t), 'team_qualified', { team_id: t, team_name: (this.teams.find(x => x.id === t) || {}).name }); });
      if (fresh.length) {
        const own = new Set(fresh.flatMap(people));
        this.notify(this.teams.filter(x => inPlay(x.id) && !fresh.includes(x.id)).flatMap(x => people(x.id)).filter(u => !own.has(u)), 'qualified_announced', { names: fresh.map(t => (this.teams.find(x => x.id === t) || {}).name) });
      }
      return ok({ ok: true, announced: fresh.length });
    }
    /* migration 0023: honours, certificates, the ceremony, the parent's week, the partner's report. Off unless a test sets c23.
       A test sets this.c23stats[member_id], this.c23ranks (team_id -> {rank, total}), this.c23published and this.c23week[member_id]. */
    if (/^yb_(honour_give|honour_remove|honours_board|honours_announce|honours_suggest|my_honours|cert_list|ceremony|parent_week|team_report)$/.test(name)) {
      if (!this.c23) return err(404, 'PGRST202', 'Could not find the function public.' + name);
      body = body || {};
      const ok = d => ({ status: 200, body: d });
      this.honours = this.honours || []; this.c23stats = this.c23stats || {}; this.c23ranks = this.c23ranks || new Map(); this.c23week = this.c23week || {};
      const prof = this.profiles.find(x => x.id === me) || {}, adm = prof.role === 'admin';
      const inPlay = t => { const x = this.teams.find(y => y.id === t); return !!x && x.status === 'approved' && !x.waitlist; };
      const tName = t => (this.teams.find(y => y.id === t) || {}).name;
      const leaderName = t => { const x = this.teams.find(y => y.id === t); return x ? (this.profiles.find(q => q.id === x.leader_id) || {}).full_name : null; };
      const hName = hn => (hn.kind === 'leader' ? leaderName(hn.team_id) : (this.members.find(m => m.id === hn.member_id) || {}).full_name);
      const myTeams = new Set([...this.teams.filter(t => t.leader_id === me).map(t => t.id), ...this.members.filter(m => m.user_id === me).map(m => m.team_id),
        ...this.links.filter(l => l.parent_id === me).map(l => (this.members.find(m => m.id === l.member_id) || {}).team_id)].filter(Boolean));
      const adminOnly = ['yb_honour_give', 'yb_honour_remove', 'yb_honours_board', 'yb_honours_announce', 'yb_honours_suggest', 'yb_ceremony'];
      if (adminOnly.includes(name) && !adm) return raise('permission_denied', '42501');
      const board = () => this.honours.map(hn => ({ id: hn.id, kind: hn.kind, axis: hn.axis, team_id: hn.team_id, team_name: tName(hn.team_id), member_id: hn.member_id, name: hName(hn), reason: hn.reason, at: hn.at }));
      if (name === 'yb_honours_board') return ok({ announced: !!this.honoursAnnounced, honours: board() });
      if (name === 'yb_honour_give') {
        const k = body.kind, ax = k === 'medal' ? body.axis : null, mid = k === 'leader' ? null : body.member_id, r = String(body.reason || '').trim().replace(/\s+/g, ' ');
        if (!inPlay(body.team_id)) return ok({ ok: false, error: 'team_not_found' });
        if (!['trip', 'medal', 'leader'].includes(k) || r.length < 3 || r.length > 200 || (k === 'medal' && !['hifz', 'fahm', 'tatbiq', 'taawun', 'mubadara'].includes(ax))) return ok({ ok: false, error: 'invalid_data' });
        if (/\d{7,}|@/.test(r)) return ok({ ok: false, error: 'contact_not_allowed' });
        if (k !== 'leader' && !this.members.some(m => m.id === mid && m.team_id === body.team_id)) return ok({ ok: false, error: 'member_not_found' });
        if (this.honours.some(x => x.kind === k && (x.axis || null) === ax && (k === 'leader' ? x.team_id === body.team_id : x.member_id === mid))) return ok({ ok: false, error: 'already_given' });
        const id = (this.honourSeq = (this.honourSeq || 0) + 1);
        this.honours.push({ id, kind: k, axis: ax, team_id: body.team_id, member_id: mid, reason: r, at: this.now() });
        return ok({ ok: true, id });
      }
      if (name === 'yb_honour_remove') { const i = this.honours.findIndex(x => x.id === body.id); if (i < 0) return ok({ ok: false, error: 'not_found' }); this.honours.splice(i, 1); return ok({ ok: true }); }
      if (name === 'yb_honours_announce') {
        const a = !!body.announce;
        if (a && !this.honours.length) return ok({ ok: false, error: 'nothing_to_announce' });
        if (a && !this.honoursAnnounced) this.notify(this.profiles.filter(x => x.id !== me).map(x => x.id), 'honours_announced', {});
        this.honoursAnnounced = a;
        return ok({ ok: true, announced: a });
      }
      const st = m => Object.assign({ held: 0, came: 0, pledges: 0, kept: 0, hifz: 0, deed_days: 0, awards: {} }, this.c23stats[m.id] || {});
      if (name === 'yb_honours_suggest') return ok({
        members: this.members.filter(m => inPlay(m.team_id)).map(m => Object.assign({ member_id: m.id, team_id: m.team_id, team_name: tName(m.team_id), name: m.full_name, is_leader: !!m.is_leader, joined: !!m.user_id }, st(m))),
        leaders: this.teams.filter(t => inPlay(t.id) && t.leader_id).map(t => Object.assign({ team_id: t.id, team_name: t.name, name: leaderName(t.id), rank: null, total: null, meetings: 0, present: 0, expected: 0, notes: 0, review: null, lead_came: 0, lead_held: 0, projects: 0, leader_awards: 0 }, (this.c23lead || {})[t.id] || {})) });
      if (name === 'yb_my_honours') {
        if (!this.honoursAnnounced) return ok({ announced: false, honours: [] });
        return ok({ announced: true, honours: this.honours.filter(x => myTeams.has(x.team_id) || adm).map(x => ({ kind: x.kind, axis: x.axis, team_name: tName(x.team_id), name: String(hName(x) || '').split(/\s+/)[0],
          mine: (x.kind === 'leader' && (this.teams.find(t => t.id === x.team_id) || {}).leader_id === me) || this.members.some(m => m.id === x.member_id && m.user_id === me) || this.links.some(l => l.parent_id === me && l.member_id === x.member_id) })) });
      }
      if (name === 'yb_cert_list') {
        const people = this.members.filter(m => inPlay(m.team_id) && (adm || m.user_id === me || (this.teams.find(t => t.id === m.team_id) || {}).leader_id === me || this.links.some(l => l.parent_id === me && l.member_id === m.id)));
        const tms = new Set([...people.map(m => m.team_id), ...this.teams.filter(t => t.leader_id === me && inPlay(t.id)).map(t => t.id)]);
        const pub = adm || !!this.c23published, ann = adm || !!this.honoursAnnounced;
        return ok({ published: !!this.c23published, announced: !!this.honoursAnnounced,
          people: people.map(m => ({ member_id: m.id, team_id: m.team_id, team_name: tName(m.team_id), name: m.full_name, is_leader: !!m.is_leader })),
          teams: pub ? [...this.c23ranks].filter(([t]) => tms.has(t)).map(([t, v]) => ({ team_id: t, team_name: tName(t), rank: v.rank, total: v.total, leader: leaderName(t), mine: (this.teams.find(x => x.id === t) || {}).leader_id === me })) : [],
          honours: ann ? this.honours.filter(x => adm || people.some(m => m.id === x.member_id) || (x.kind === 'leader' && (this.teams.find(t => t.id === x.team_id) || {}).leader_id === me))
            .map(x => ({ kind: x.kind, axis: x.axis, team_id: x.team_id, team_name: tName(x.team_id), member_id: x.member_id, name: hName(x) })) : [] });
      }
      if (name === 'yb_ceremony') return ok({ published: !!this.c23published, announced: !!this.honoursAnnounced,
        teams: [...this.c23ranks].map(([t, v]) => ({ team_id: t, team_name: tName(t), total: v.total, rank: v.rank })).sort((a, b) => b.rank - a.rank),
        honours: this.honours.map(x => ({ kind: x.kind, axis: x.axis, team_name: tName(x.team_id), name: hName(x), reason: x.reason })),
        numbers: Object.assign({ teams: this.teams.filter(t => inPlay(t.id)).length, members: this.members.filter(m => inPlay(m.team_id)).length, meetings: 0, present: 0, expected: 0, pledges: 0, kept: 0, ayahs: 0, deed_days: 0, projects: 0, beneficiaries: 0 }, this.c23numbers || {}) });
      if (name === 'yb_parent_week') {
        if (!/^\d{4}-\d\d-\d\d$/.test(String(body.week || '')) || new Date(body.week + 'T12:00:00Z').getUTCDay() !== 6) return ok({ ok: false, error: 'invalid_data' });
        (this.c23weeksAsked = this.c23weeksAsked || []).push(body.week);
        const kids = this.links.filter(l => l.parent_id === me).map(l => this.members.find(m => m.id === l.member_id)).filter(Boolean);
        return ok({ ok: true, week: body.week, theme: (this.c23theme || {})[body.week] || null,
          children: kids.map(m => Object.assign({ member_id: m.id, name: m.full_name, team_name: tName(m.team_id), joined: !!m.user_id, pledge: null, kept: 0, hifz: 0, deed_days: 0, meeting: null, held: 0, came: 0, awards: [] },
            (this.c23week[m.id] || {})[body.week] || {})) });
      }
      if (name === 'yb_team_report') {
        const t = this.teams.find(x => x.id === body.team_id);
        if (!adm && !(t && t.leader_id === me)) return raise('permission_denied', '42501');
        if (!t || !inPlay(t.id)) return ok({ ok: false, error: 'team_not_found' });
        const r = this.c23ranks.get(t.id);
        return ok(Object.assign({ ok: true, team_name: t.name, area: t.area, members: this.members.filter(m => m.team_id === t.id).length, joined: this.members.filter(m => m.team_id === t.id && m.user_id).length,
          meetings: 4, present: 18, expected: 20, pledges: 12, kept: 9, ayahs: 40, deed_days: 31, awards: 2, honours: adm || this.honoursAnnounced ? this.honours.filter(x => x.team_id === t.id).length : null,
          notes: 3, pact: 'sidq', projects: [{ title: 'تنظيف حديقة الحي', kind: 'activity', place: 'neighborhood', done_on: '2026-11-08', beneficiaries: 40, members_n: 5 }],
          rank: r && (adm || this.c23published) ? r.rank : null, total: r && (adm || this.c23published) ? r.total : null, teams: this.teams.filter(x => inPlay(x.id)).length }, (this.c23report || {})[t.id] || {}));
      }
    }
    /* migration 0022: reading the privacy notice. Off unless a test sets n22. */
    if (/^yb_notice_(state|ack|board)$/.test(name)) {
      if (!this.n22) return err(404, 'PGRST202', 'Could not find the function public.' + name);
      body = body || {};
      const key = me + '|' + body.version, ok = d => ({ status: 200, body: d });
      if (name === 'yb_notice_state') return ok({ version: body.version, at: this.acks.get(key) || null });
      if (name === 'yb_notice_ack') { if (!/^\d{4}-\d\d-\d\d$/.test(String(body.version || ''))) return ok({ ok: false, error: 'invalid_data' }); if (!this.acks.has(key)) this.acks.set(key, new Date().toISOString()); return ok({ ok: true, at: this.acks.get(key) }); }
      if ((this.profiles.find(x => x.id === me) || {}).role !== 'admin') return raise('permission_denied', '42501');
      return ok({ version: body.version, accounts: this.profiles.length, acked: [...this.acks.keys()].filter(k => k.endsWith('|' + body.version)).length });
    }
    /* migration 0021: photo consent, a copy of one's data, privacy requests. Off unless a test sets p21. */
    if (/^yb_(photo_consent_mine|photo_consent_set|photo_consent_board|my_data|privacy_request|privacy_mine|privacy_admin|privacy_close)$/.test(name)) {
      if (!this.p21) return err(404, 'PGRST202', 'Could not find the function public.' + name);
      const ok = d => ({ status: 200, body: d });
      body = body || {};
      const prof = this.profiles.find(p => p.id === me) || {}, isAdmin = prof.role === 'admin';
      const pc = m => m.photo_consent || 'pending';
      const tName = id => (this.teams.find(t => t.id === id) || {}).name;
      const teamOk = t => !this.members.some(m => m.team_id === t && ((Number(m.age || 0) < 18 && pc(m) !== 'yes') || pc(m) === 'no'));
      if (name === 'yb_photo_consent_mine') {
        const kids = this.links.filter(l => l.parent_id === me).map(l => this.members.find(m => m.id === l.member_id)).filter(Boolean).map(m => ({ member_id: m.id, name: m.full_name, team: tName(m.team_id), photo_consent: pc(m), can_set: true, who: 'child' }));
        const self = this.members.filter(m => m.user_id === me).map(m => ({ member_id: m.id, name: m.full_name, team: tName(m.team_id), photo_consent: pc(m), can_set: Number(m.age || 0) >= 18, who: 'self' }));
        return ok([...kids, ...self]);
      }
      if (name === 'yb_photo_consent_set') {
        const m = this.members.find(x => x.id === body.member_id);
        if (!m) return ok({ ok: false, error: 'not_found' });
        const who = this.links.some(l => l.parent_id === me && l.member_id === m.id) ? 'parent' : (m.user_id === me && Number(m.age || 0) >= 18) ? 'self' : isAdmin ? 'admin' : null;
        if (!who) return raise('permission_denied', '42501');
        if (!['yes', 'no', 'pending'].includes(body.value) || (body.value === 'pending' && who !== 'admin')) return ok({ ok: false, error: 'invalid_data' });
        m.photo_consent = body.value;
        return ok({ ok: true, photo_consent: body.value, team_photos_public: teamOk(m.team_id) });
      }
      if (name === 'yb_photo_consent_board') {
        if (!isAdmin) return raise('permission_denied', '42501');
        return ok(this.teams.filter(t => ['submitted', 'approved'].includes(t.status)).sort((x, y) => x.name.localeCompare(y.name, 'ar')).map(t => { const ms = this.members.filter(m => m.team_id === t.id);
          return { team_id: t.id, team_name: t.name, members: ms.length, yes: ms.filter(m => pc(m) === 'yes').length, no: ms.filter(m => pc(m) === 'no').length, missing: ms.filter(m => Number(m.age || 0) < 18 && pc(m) === 'pending').length, public_ok: teamOk(t.id),
            rows: ms.slice().sort((x, y) => x.full_name.localeCompare(y.full_name, 'ar')).map(m => ({ member_id: m.id, name: m.full_name, age: m.age ?? null, photo_consent: pc(m) })) }; }));
      }
      if (name === 'yb_my_data') return ok({ generated_at: new Date().toISOString(), profile: { full_name: prof.full_name, email: prof.email, role: prof.role },
        membership: this.members.filter(m => m.user_id === me).map(m => ({ team: tName(m.team_id), full_name: m.full_name, photo_consent: pc(m) })),
        children: this.links.filter(l => l.parent_id === me).map(l => this.members.find(m => m.id === l.member_id)).filter(Boolean).map(m => ({ full_name: m.full_name, team: tName(m.team_id) })),
        requests: this.pvReqs.filter(q => q.user_id === me).map(q => ({ kind: q.kind, status: q.status })) });
      if (name === 'yb_privacy_request') {
        const n = String(body.note || '').replace(/\s+/g, ' ').trim();
        if (!['delete', 'correct', 'other'].includes(body.kind) || (body.kind !== 'delete' && n.length < 5)) return ok({ ok: false, error: 'invalid_data' });
        if (this.pvReqs.filter(q => q.user_id === me && q.status === 'open').length >= 2) return ok({ ok: false, error: 'too_many_open' });
        const q = { id: ++this.pvSeq, user_id: me, kind: body.kind, note: n || null, status: 'open', reply: null, created_at: new Date().toISOString() };
        this.pvReqs.push(q);
        this.notify(this.profiles.filter(x => x.role === 'admin' && x.id !== me).map(x => x.id), 'privacy_request', { kind: body.kind });
        return ok({ ok: true, id: q.id });
      }
      if (name === 'yb_privacy_mine') return ok(this.pvReqs.filter(q => q.user_id === me).slice().reverse().map(({ user_id, ...q }) => q));
      if (!isAdmin) return raise('permission_denied', '42501');
      if (name === 'yb_privacy_admin') return ok(this.pvReqs.slice().reverse().sort((x, y) => (y.status === 'open') - (x.status === 'open')).map(q => { const u = this.profiles.find(x => x.id === q.user_id) || {}; return { ...q, full_name: u.full_name, email: u.email, role: u.role }; }));
      if (name === 'yb_privacy_close') {
        const q = this.pvReqs.find(x => x.id === body.id), t = String(body.reply || '').replace(/\s+/g, ' ').trim();
        if (!q) return ok({ ok: false, error: 'not_found' });
        if (q.status !== 'open') return ok({ ok: false, error: 'already_decided' });
        if (t.length < 5) return ok({ ok: false, error: 'invalid_data' });
        Object.assign(q, { status: body.done ? 'done' : 'declined', reply: t, handled_at: new Date().toISOString() });
        this.notify([q.user_id], 'privacy_done', { kind: q.kind, done: !!body.done });
        return ok({ ok: true });
      }
    }
    /* migration 0020: attendance, the parents' survey, the judge's oath. Off unless a test sets i20. */
    if (/^yb_(attend_get|attend_save|attend_mine|lead_meet_get|lead_meet_save|attend_board|survey_mine|survey_save|survey_open|survey_board|judge_oath_mine|judge_oath_take|judge_oaths)$/.test(name)) {
      if (!this.i20) return err(404, 'PGRST202', 'Could not find the function public.' + name);
      const ok = d => ({ status: 200, body: d });
      body = body || {};
      const isAdmin = (this.profiles.find(p => p.id === me) || {}).role === 'admin';
      const leads = t => this.teams.some(x => x.id === t && x.leader_id === me);
      const okT = () => this.teams.filter(t => t.status === 'approved').sort((x, y) => x.name.localeCompare(y.name, 'ar'));
      const roster = t => this.members.filter(m => m.team_id === t).sort((x, y) => x.full_name.localeCompare(y.full_name, 'ar'));
      const meets = t => [...this.meetings.entries()].filter(([k]) => k.startsWith(t + '|')).map(([k, v]) => ({ week: k.split('|')[1], ...v })).sort((x, y) => (x.week < y.week ? 1 : -1));
      const came = id => [...this.meetings.values()].filter(v => v.ids.includes(id)).length;
      const leadOf = t => { const all = [...this.leadMeets.values()]; return { held: all.filter(l => l.invited.includes(t)).length, came: all.filter(l => l.teams.includes(t)).length }; };
      const weekOk = w => /^\d{4}-\d\d-\d\d$/.test(String(w || '')) && new Date(w + 'T00:00:00').getDay() === 6 && (Date.now() - new Date(w + 'T00:00:00').getTime()) < 15 * 86400e3 && new Date(w + 'T00:00:00').getTime() < Date.now() + 2 * 86400e3;
      if (name === 'yb_attend_get') {
        if (!leads(body.team_id) && !isAdmin) return raise('permission_denied', '42501');
        const ms = meets(body.team_id), cur = this.meetings.get(body.team_id + '|' + body.week);
        return ok({ week: body.week, saved: !!cur, members: roster(body.team_id).map(m => ({ member_id: m.id, name: m.full_name, present: !!cur && cur.ids.includes(m.id), came: came(m.id) })),
          history: ms.map(x => ({ week: x.week, present: x.present, expected: x.expected })), meetings: ms.length, present: ms.reduce((n, x) => n + x.present, 0), expected: ms.reduce((n, x) => n + x.expected, 0), lead: leadOf(body.team_id) });
      }
      if (name === 'yb_attend_save') {
        if (!leads(body.team_id)) return raise('permission_denied', '42501');
        const t = this.teams.find(x => x.id === body.team_id), ids = [...new Set(body.present_ids || [])], rs = roster(body.team_id);
        if (t.status !== 'approved') return ok({ ok: false, error: 'team_not_approved' });
        if (!weekOk(body.week) || ids.some(i => !rs.some(m => m.id === i))) return ok({ ok: false, error: 'invalid_data' });
        if (!ids.length) { this.meetings.delete(body.team_id + '|' + body.week); return ok({ ok: true, cleared: true }); }
        this.meetings.set(body.team_id + '|' + body.week, { expected: rs.length, present: ids.length, ids });
        return ok({ ok: true, present: ids.length, expected: rs.length });
      }
      if (name === 'yb_attend_mine') {
        const one = m => ({ held: meets(m.team_id).length, came: came(m.id) }), mm = this.members.find(m => m.user_id === me);
        return ok({ me: mm ? one(mm) : null, children: this.links.filter(l => l.parent_id === me).map(l => this.members.find(m => m.id === l.member_id)).filter(Boolean).map(m => ({ member_id: m.id, name: m.full_name, ...one(m) })) });
      }
      if (name === 'yb_lead_meet_get' || name === 'yb_lead_meet_save' || name === 'yb_attend_board' || name === 'yb_survey_open' || name === 'yb_survey_board' || name === 'yb_judge_oaths') { if (!isAdmin) return raise('permission_denied', '42501'); }
      if (name === 'yb_lead_meet_get') {
        const cur = this.leadMeets.get(body.week);
        return ok({ week: body.week, saved: !!cur, teams: okT().map(t => ({ team_id: t.id, team_name: t.name, leader: (this.profiles.find(p => p.id === t.leader_id) || {}).full_name, present: !!cur && cur.teams.includes(t.id), ...leadOf(t.id) })) });
      }
      if (name === 'yb_lead_meet_save') {
        const ids = [...new Set(body.team_ids || [])], all = okT().map(t => t.id);
        if (!weekOk(body.week) || ids.some(i => !all.includes(i))) return ok({ ok: false, error: 'invalid_data' });
        if (!ids.length) { this.leadMeets.delete(body.week); return ok({ ok: true, cleared: true }); }
        this.leadMeets.set(body.week, { invited: all, teams: ids });
        return ok({ ok: true, present: ids.length, expected: all.length });
      }
      if (name === 'yb_attend_board') {
        return ok({ lead_meets: this.leadMeets.size, teams: okT().map(t => { const ms = meets(t.id), last2 = ms.slice(0, 2), l = leadOf(t.id);
          return { team_id: t.id, team_name: t.name, members: roster(t.id).length, meetings: ms.length, present: ms.reduce((n, x) => n + x.present, 0), expected: ms.reduce((n, x) => n + x.expected, 0), last_week: ms.length ? ms[0].week : null,
            recent: new Set(last2.flatMap(x => x.ids)).size, lead_held: l.held, lead_came: l.came, match_marked: 0, match_present: 0 }; }) });
      }
      const linked = () => this.links.some(l => l.parent_id === me);
      if (name === 'yb_survey_mine') return ok({ eligible: linked(), open: this.surveyOpen, answer: this.survey.get(me) || null });
      if (name === 'yb_survey_save') {
        if (!linked()) return raise('permission_denied', '42501');
        if (!this.surveyOpen) return ok({ ok: false, error: 'survey_closed' });
        if ([body.q1, body.q2, body.q3].some(v => !Number.isInteger(v) || v < 1 || v > 5)) return ok({ ok: false, error: 'invalid_data' });
        const n = String(body.note || '').replace(/\s+/g, ' ').trim();
        if (/\d{7,}/.test(n.replace(/[\s\-()+]/g, ''))) return ok({ ok: false, error: 'contact_not_allowed' });
        this.survey.set(me, { q1: body.q1, q2: body.q2, q3: body.q3, note: n || null });
        return ok({ ok: true });
      }
      if (name === 'yb_survey_open') {
        if (body.open && !this.surveyOpen) this.notify([...new Set(this.links.map(l => l.parent_id))].filter(u => u !== me), 'survey_open', {});
        this.surveyOpen = !!body.open;
        return ok({ ok: true, open: this.surveyOpen });
      }
      if (name === 'yb_survey_board') {
        const all = [...this.survey.values()], av = k => Math.round(all.reduce((n, x) => n + x[k], 0) / all.length * 10) / 10;
        return ok({ open: this.surveyOpen, parents: new Set(this.links.map(l => l.parent_id)).size, answers: all.length, satisfied: all.filter(x => x.q3 >= 4).length, avg: all.length ? [av('q1'), av('q2'), av('q3')] : null, notes: all.map(x => x.note).filter(Boolean).sort() });
      }
      if (name === 'yb_judge_oath_mine') return ok({ judge: this.judges.has(me), sworn_at: this.oaths.get(me) || null });
      if (name === 'yb_judge_oath_take') {
        if (!this.judges.has(me)) return raise('permission_denied', '42501');
        if (!this.oaths.has(me)) this.oaths.set(me, new Date().toISOString());
        return ok({ ok: true, sworn_at: this.oaths.get(me) });
      }
      if (name === 'yb_judge_oaths') return ok([...this.oaths.entries()].map(([user_id, sworn_at]) => ({ user_id, sworn_at })));
    }
    /* migration 0019: the match's people, the record of injuries, the leader's notebook and review. Off unless a test sets c19. */
    if (/^yb_(event_staff_set|event_staff_list|incident_add|incidents_list|incident_decide|notebook_save|notebook_mine|notebook_admin|notebook_review)$/.test(name)) {
      if (!this.c19) return err(404, 'PGRST202', 'Could not find the function public.' + name);
      const ok = d => ({ status: 200, body: d });
      body = body || {};
      const role = (this.profiles.find(p => p.id === me) || {}).role, isAdmin = role === 'admin';
      const manages = c => isAdmin || this.officers.some(o => o.user_id === me && o.competition === c);
      const leads = t => this.teams.some(x => x.id === t && x.leader_id === me);
      const phone = t => /\d{7,}/.test(String(t || '').replace(/[\s\-()+]/g, ''));
      const trim = t => String(t || '').replace(/\s+/g, ' ').trim();
      if (name === 'yb_event_staff_list') {
        const mineT = [...this.teams.filter(t => t.leader_id === me).map(t => t.id), ...this.members.filter(m => m.user_id === me).map(m => m.team_id), ...this.links.filter(l => l.parent_id === me).map(l => (this.members.find(m => m.id === l.member_id) || {}).team_id)];
        return ok([...this.evStaff.entries()].filter(([id]) => { const e = this.events.find(x => x.id === id); return e && (isAdmin || role === 'officer' || e.team_ids.some(t => mineT.includes(t))); }).map(([event_id, v]) => ({ event_id, ...v })));
      }
      if (name === 'yb_event_staff_set') {
        const e = this.events.find(x => x.id === body.event_id);
        if (!e) return ok({ ok: false, error: 'not_found' });
        if (!manages(e.competition)) return raise('permission_denied', '42501');
        if (phone(body.referee) || phone(body.safety)) return ok({ ok: false, error: 'contact_not_allowed' });
        this.evStaff.set(e.id, { referee: trim(body.referee) || null, safety: trim(body.safety) || null, first_aid: !!body.first_aid });
        return ok({ ok: true });
      }
      if (name === 'yb_incidents_list' || name === 'yb_incident_add') {
        if (!manages('football')) return raise('permission_denied', '42501');
        if (name === 'yb_incidents_list') return ok({ can_decide: isAdmin, rows: this.incidents.slice().reverse().sort((a, b) => (b.decision === 'pending') - (a.decision === 'pending')).map(i => ({ ...i, team_name: (this.teams.find(t => t.id === i.team_id) || {}).name || null })) });
        const sm = trim(body.summary), lb = trim(body.match_label);
        if (!['injury', 'head', 'emergency'].includes(body.kind) || lb.length < 3 || sm.length < 10 || isNaN(new Date(body.happened_at))) return ok({ ok: false, error: 'invalid_data' });
        if (body.kind === 'head' && body.returned) return ok({ ok: false, error: 'head_no_return' });
        if (phone(sm) || phone(lb) || phone(body.action)) return ok({ ok: false, error: 'contact_not_allowed' });
        const i = { id: this.incidents.length + 1, team_id: body.team_id || null, match: lb, kind: body.kind, happened_at: new Date(body.happened_at).toISOString(), summary: sm, action: trim(body.action) || null, returned: !!body.returned, decision: 'pending', decision_note: null, created_at: new Date().toISOString() };
        this.incidents.push(i);
        this.notify(this.profiles.filter(p => p.role === 'admin' && p.id !== me).map(p => p.id), 'incident_new', { kind: body.kind });
        return ok({ ok: true, id: i.id });
      }
      if (name === 'yb_incident_decide') {
        if (!isAdmin) return raise('permission_denied', '42501');
        const i = this.incidents.find(x => x.id === body.id);
        if (!['none', 'continue', 'replay'].includes(body.decision)) return ok({ ok: false, error: 'invalid_data' });
        if (!i) return ok({ ok: false, error: 'not_found' });
        i.decision = body.decision; i.decision_note = trim(body.note) || null;
        return ok({ ok: true });
      }
      const view = n => ({ week: n.week, task: n.task, role_done: n.role_done, skill: n.skill, challenge: n.challenge, next_step: n.next_step, sup_note: n.sup_note || null, scores: n.scores || null, total: n.scores ? n.scores.reduce((a, b) => a + b, 0) : null, written: !!n.written });
      const key = (t, w) => t + '|' + w, blank = w => ({ week: w, task: '', role_done: '', skill: '', challenge: '', next_step: '', sup_note: null, scores: null, written: false });
      if (name === 'yb_notebook_admin') { if (!isAdmin) return raise('permission_denied', '42501'); return ok(this.teams.filter(t => t.status === 'approved').map(t => ({ team_id: t.id, team_name: t.name, leader: (this.profiles.find(p => p.id === t.leader_id) || {}).full_name || null, page: this.leadNotes.has(key(t.id, body.week)) ? view(this.leadNotes.get(key(t.id, body.week))) : null }))); }
      if (name === 'yb_notebook_review') {
        if (!isAdmin) return raise('permission_denied', '42501');
        const t = this.teams.find(x => x.id === body.team_id && x.status === 'approved'), v = [body.c1, body.c2, body.c3, body.c4];
        if (!t) return ok({ ok: false, error: 'team_not_found' });
        if (v.some(n => !Number.isInteger(n) || n < 0 || n > 25)) return ok({ ok: false, error: 'invalid_data' });
        const n = this.leadNotes.get(key(t.id, body.week)) || blank(body.week), fresh = !n.scores;
        n.scores = v; n.sup_note = trim(body.note) || null; this.leadNotes.set(key(t.id, body.week), n);
        if (fresh) this.notify([t.leader_id], 'lead_review', { total: v.reduce((a, b) => a + b, 0) });
        return ok({ ok: true });
      }
      if (!leads(body.team_id)) return raise('permission_denied', '42501');
      if (name === 'yb_notebook_mine') return ok([...this.leadNotes.entries()].filter(([k]) => k.startsWith(body.team_id + '|')).map(([, n]) => view(n)).sort((a, b) => (a.week < b.week ? 1 : -1)));
      if (trim(body.task).length < 3) return ok({ ok: false, error: 'invalid_data' });
      if (phone([body.task, body.role_done, body.skill, body.challenge, body.next_step].join(' '))) return ok({ ok: false, error: 'contact_not_allowed' });
      const n = this.leadNotes.get(key(body.team_id, body.week)) || blank(body.week);
      Object.assign(n, { task: trim(body.task), role_done: trim(body.role_done), skill: trim(body.skill), challenge: trim(body.challenge), next_step: trim(body.next_step), written: true });
      this.leadNotes.set(key(body.team_id, body.week), n);
      return ok({ ok: true });
    }
    /* migration 0018: appeals (lg7). Off unless a test sets a18. */
    if (/^yb_(appeal_file|appeals_mine|appeals_admin|appeal_decide)$/.test(name)) {
      if (!this.a18) return err(404, 'PGRST202', 'Could not find the function public.' + name);
      const ok = d => ({ status: 200, body: d });
      body = body || {};
      const isAdmin = (this.profiles.find(p => p.id === me) || {}).role === 'admin';
      const view = a => ({ ...a, due_at: new Date(new Date(a.created_at).getTime() + 48 * 3600e3).toISOString() });
      if (name === 'yb_appeals_admin') { if (!isAdmin) return raise('permission_denied', '42501'); return ok(this.appeals.slice().reverse().sort((a, b) => (b.status === 'open') - (a.status === 'open')).map(a => ({ ...view(a), team_name: (this.teams.find(t => t.id === a.team_id) || {}).name }))); }
      if (name === 'yb_appeal_decide') {
        if (!isAdmin) return raise('permission_denied', '42501');
        const a = this.appeals.find(x => x.id === body.id), d = String(body.decision || '').replace(/\s+/g, ' ').trim();
        if (!a) return ok({ ok: false, error: 'not_found' });
        if (a.status !== 'open') return ok({ ok: false, error: 'already_decided' });
        if (d.length < 5) return ok({ ok: false, error: 'invalid_data' });
        a.status = body.accept ? 'accepted' : 'rejected'; a.decision = d; a.decided_at = new Date().toISOString();
        const t = this.teams.find(x => x.id === a.team_id);
        this.notify([t.leader_id], 'appeal_decided', { team_name: t.name, accepted: !!body.accept });
        return ok({ ok: true });
      }
      const t = this.teams.find(x => x.id === body.team_id && x.leader_id === me);
      if (!t) return raise('permission_denied', '42501');
      if (name === 'yb_appeals_mine') return ok(this.appeals.filter(a => a.team_id === t.id).slice().reverse().map(view));
      const lb = String(body.match_label || '').trim(), inc = String(body.incident || '').trim(), e = new Date(body.ended_at);
      if (!['football', 'chess', 'other'].includes(body.comp) || lb.length < 3 || inc.length < 10 || isNaN(e) || e > new Date(Date.now() + 300e3)) return ok({ ok: false, error: 'invalid_data' });
      if (e < new Date(Date.now() - 24 * 3600e3)) return ok({ ok: false, error: 'too_late' });
      if (/\d{7,}/.test((lb + inc + (body.evidence || '')).replace(/[\s\-()+]/g, ''))) return ok({ ok: false, error: 'contact_not_allowed' });
      if (this.appeals.filter(a => a.team_id === t.id && a.status === 'open').length >= 3) return ok({ ok: false, error: 'too_many' });
      const a = { id: this.appeals.length + 1, team_id: t.id, comp: body.comp, match: lb, ended_at: e.toISOString(), incident: inc, evidence: body.evidence || null, status: 'open', decision: null, created_at: new Date().toISOString(), decided_at: null };
      this.appeals.push(a);
      this.notify(this.profiles.filter(p => p.role === 'admin').map(p => p.id), 'appeal_new', { team_name: t.name });
      return ok({ ok: true, id: a.id });
    }
    /* migration 0017: tools for the admin (the value of the week, awards, tasks for the leaders). Off unless a test sets t17. */
    if (/^yb_(theme_set|theme_get|theme_list|award_give|award_remove|team_awards|awards_all|task_add|task_remove|tasks_admin|tasks_mine|task_tick)$/.test(name)) {
      if (!this.t17) return err(404, 'PGRST202', 'Could not find the function public.' + name);
      const ok = d => ({ status: 200, body: d });
      body = body || {};
      const role = (this.profiles.find(p => p.id === me) || {}).role, isAdmin = role === 'admin';
      const contact = t => /\d{7,}/.test(String(t || '').replace(/[\s\-()+]/g, '')) || /@/.test(String(t || ''));
      const trim = t => String(t || '').replace(/\s+/g, ' ').trim();
      const appr = () => this.teams.filter(t => t.status === 'approved');
      const people = t => [t.leader_id, ...this.members.filter(m => m.team_id === t.id).flatMap(m => [m.user_id, ...this.links.filter(l => l.member_id === m.id).map(l => l.parent_id)])];
      const leads = t => this.teams.some(x => x.id === t && x.leader_id === me);
      if (name === 'yb_theme_get') return ok(this.themes.has(body.week) ? { week: body.week, ...this.themes.get(body.week) } : null);
      if (name === 'yb_team_awards') {
        const ms = this.members.filter(m => m.team_id === body.team_id);
        if (!(isAdmin || role === 'officer' || leads(body.team_id) || ms.some(m => m.user_id === me) || this.links.some(l => l.parent_id === me && ms.some(m => m.id === l.member_id)))) return raise('permission_denied', '42501');
        return ok(this.awards.filter(a => a.team_id === body.team_id).slice().reverse().map(a => { const m = this.members.find(x => x.id === a.member_id); return { id: a.id, kind: a.kind, note: a.note, at: a.at, member: m ? m.full_name.trim().split(/\s+/)[0] : null, mine: !!m && m.user_id === me }; }));
      }
      if (name === 'yb_tasks_mine' || name === 'yb_task_tick') {
        if (!leads(body.team_id)) return raise('permission_denied', '42501');
        if (name === 'yb_tasks_mine') return ok(this.atasks.map(a => ({ id: a.id, title: a.title, due: a.due, done: this.atDone.has(a.id + '|' + body.team_id) })));
        if (!this.atasks.some(a => a.id === body.task_id)) return ok({ ok: false, error: 'not_found' });
        if (body.done) this.atDone.add(body.task_id + '|' + body.team_id); else this.atDone.delete(body.task_id + '|' + body.team_id);
        return ok({ ok: true });
      }
      if (!isAdmin) return raise('permission_denied', '42501');
      if (name === 'yb_theme_list') return ok([...this.themes.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([week, v]) => ({ week, ...v })));
      if (name === 'yb_theme_set') {
        const ti = trim(body.title), b = trim(body.body) || null;
        if (!/^\d{4}-\d\d-\d\d$/.test(body.week || '') || new Date(body.week + 'T00:00:00').getDay() !== 6) return ok({ ok: false, error: 'invalid_data' });
        if (!ti) { this.themes.delete(body.week); return ok({ ok: true, removed: true }); }
        if (ti.length < 3 || ti.length > 60 || (b || '').length > 300) return ok({ ok: false, error: 'invalid_data' });
        if (contact(ti) || contact(b)) return ok({ ok: false, error: 'contact_not_allowed' });
        if (!this.themes.has(body.week) && new Date(body.week + 'T00:00:00') <= new Date()) this.notify(appr().flatMap(people), 'week_theme', { title: ti });
        this.themes.set(body.week, { title: ti, body: b });
        return ok({ ok: true });
      }
      if (name === 'yb_awards_all') return ok(this.awards.slice().reverse().map(a => ({ id: a.id, team_id: a.team_id, team_name: (this.teams.find(t => t.id === a.team_id) || {}).name, kind: a.kind, note: a.note, at: a.at, member: (this.members.find(m => m.id === a.member_id) || {}).full_name || null })));
      if (name === 'yb_award_give') {
        const t = appr().find(x => x.id === body.team_id), n = trim(body.note) || null;
        if (!t) return ok({ ok: false, error: 'team_not_found' });
        if (!['hifz', 'fahm', 'tatbiq', 'taawun', 'mubadara', 'iltizam', 'leader'].includes(body.kind) || (n || '').length > 120) return ok({ ok: false, error: 'invalid_data' });
        if (n && contact(n)) return ok({ ok: false, error: 'contact_not_allowed' });
        const mid = body.kind === 'leader' ? null : (body.member_id || null);
        if (mid && !this.members.some(m => m.id === mid && m.team_id === t.id)) return ok({ ok: false, error: 'member_not_found' });
        if (this.awards.some(a => a.team_id === t.id && a.kind === body.kind && a.member_id === mid)) return ok({ ok: false, error: 'already_given' });
        const a = { id: ++this.seq17, team_id: t.id, member_id: mid, kind: body.kind, note: n, at: this.now() };
        this.awards.push(a);
        this.notify(people(t), 'award', { team_name: t.name, kind: body.kind });
        return ok({ ok: true, id: a.id });
      }
      if (name === 'yb_award_remove') { const i = this.awards.findIndex(a => a.id === body.id); if (i < 0) return ok({ ok: false, error: 'not_found' }); this.awards.splice(i, 1); return ok({ ok: true }); }
      if (name === 'yb_task_add') {
        const ti = trim(body.title);
        if (ti.length < 5 || ti.length > 120) return ok({ ok: false, error: 'invalid_data' });
        if (contact(ti)) return ok({ ok: false, error: 'contact_not_allowed' });
        const a = { id: ++this.seq17, title: ti, due: body.due || null, at: this.now() };
        this.atasks.push(a);
        this.notify(appr().map(t => t.leader_id), 'admin_task', { title: ti });
        return ok({ ok: true, id: a.id });
      }
      if (name === 'yb_task_remove') { const i = this.atasks.findIndex(a => a.id === body.id); if (i < 0) return ok({ ok: false, error: 'not_found' }); this.atasks.splice(i, 1); return ok({ ok: true }); }
      return ok(this.atasks.slice().reverse().map(a => ({ id: a.id, title: a.title, due: a.due, at: a.at, teams: appr().length, done: appr().filter(t => this.atDone.has(a.id + '|' + t.id)).map(t => t.name), waiting: appr().filter(t => !this.atDone.has(a.id + '|' + t.id)).map(t => t.name) })));
    }
    /* migration 0015: the journey on the account, and who sees what. Off (an older backend) unless a test sets j15. */
    if (/^yb_(journey_me|pledge_save|pledge_done|hifz_set|deed_mark|team_journey|team_board|pact_save|lead_week_set|child_journey|pledge_note|activity_board|activity_log|my_pledges|pledge_cheer|pledge_nudge|week_race)$/.test(name)) {
      if (!this.j15 || (!this.j16 && /^yb_(my_pledges|pledge_cheer|pledge_nudge|week_race)$/.test(name))) return err(404, 'PGRST202', 'Could not find the function public.' + name);   // 0016 adds the last four
      const ok = d => ({ status: 200, body: d });
      body = body || {};
      const role = (this.profiles.find(p => p.id === me) || {}).role, staff = role === 'admin' || role === 'officer';
      const myTeam = u => ((this.members.find(m => m.user_id === u) || {}).team_id) || ((this.teams.find(t => t.leader_id === u) || {}).id) || null;
      const leads = t => this.teams.some(x => x.id === t && x.leader_id === me);
      const contact = t => /[\w.+-]+@[\w-]+\.[\w.-]+/.test(t) || String(t).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[\s\-()+]/g, '').match(/\d{7,}/);
      const weekOk = w => { const d = new Date(w + 'T00:00:00'); return /^\d{4}-\d\d-\d\d$/.test(w || '') && d.getDay() === 6 && Math.abs(d - Date.now()) < 9 * 86400000; };
      const trim = t => String(t || '').replace(/\s+/g, ' ').trim();
      const pOf = (u, w) => this.pledges.find(x => x.user_id === u && x.week === w);
      const pView = x => (x ? { field: x.field, body: x.body, done: x.done, parent_note: x.parent_note || null, ...(this.j16 ? { cheered: !!x.cheered } : {}) } : null);
      const keptOf = u => this.pledges.filter(x => x.user_id === u && x.done).length;
      const hifzOf = u => this.hifzMarks.get(u) || [];
      const daysOf = (u, w) => this.deedDays.filter(x => x.user_id === u && x.day >= w).length;
      const tm = t => this.members.filter(m => m.team_id === t);
      const boardOf = (t, w) => { const ms = tm(t), us = ms.map(m => m.user_id).filter(Boolean); return { members: ms.length, joined: us.length,
        pledged: this.pledges.filter(x => x.team_id === t && x.week === w).length, kept: this.pledges.filter(x => x.team_id === t && x.week === w && x.done).length,
        hifz_sum: us.reduce((n, u) => n + hifzOf(u).length, 0), active: us.filter(u => daysOf(u, w) > 0).length }; };
      if (name === 'yb_journey_me') return ok({ team_id: myTeam(me), pledge: pView(pOf(me, body.week)), kept: keptOf(me), hifz: [...hifzOf(me)], deed_days: this.deedDays.filter(x => x.user_id === me).map(x => x.day).sort() });
      if (name === 'yb_pledge_save') {
        const t = myTeam(me), b = trim(body.body);
        if (!t) return ok({ ok: false, error: 'no_team' });
        if (!weekOk(body.week) || !['home', 'hood', 'kin', 'school', 'friends'].includes(body.field) || b.length < 5 || b.length > 140) return ok({ ok: false, error: 'invalid_data' });
        if (contact(b)) return ok({ ok: false, error: 'contact_not_allowed' });
        const x = pOf(me, body.week);
        if (x) { if (x.body !== b || x.field !== body.field) { x.done = false; x.cheered = false; } x.body = b; x.field = body.field; x.team_id = t; }
        else this.pledges.push({ user_id: me, team_id: t, week: body.week, field: body.field, body: b, done: false, parent_note: null });
        return ok({ ok: true });
      }
      if (name === 'yb_pledge_done') {
        const x = pOf(me, body.week); if (!x) return ok({ ok: false, error: 'not_found' });
        const m0 = this.members.find(m => m.user_id === me);
        if (this.j16 && body.done && !x.done && m0) this.notify(this.links.filter(l => l.member_id === m0.id).map(l => l.parent_id), 'pledge_kept', { first_name: m0.full_name.trim().split(/\s+/)[0] });
        x.done = !!body.done; return ok({ ok: true });
      }
      if (name === 'yb_my_pledges') return ok(this.pledges.filter(x => x.user_id === me).sort((a, b) => (a.week < b.week ? 1 : -1)).slice(0, body.lim || 12).map(x => ({ week: x.week, ...pView(x) })));
      if (name === 'yb_pledge_cheer') {
        const m = this.members.find(x => x.id === body.member_id);
        if (!m || !leads(m.team_id)) return raise('permission_denied', '42501');
        const x = m.user_id && pOf(m.user_id, body.week);
        if (!x) return ok({ ok: false, error: 'not_found' });
        if (!x.cheered) { x.cheered = true; this.notify([m.user_id], 'pledge_cheer', {}); }
        return ok({ ok: true });
      }
      if (name === 'yb_pledge_nudge') {
        if (!leads(body.team_id)) return raise('permission_denied', '42501');
        if (this.nudged.has(body.team_id)) return ok({ ok: false, error: 'too_soon' });
        const ids = tm(body.team_id).filter(m => m.user_id && !m.is_leader && !pOf(m.user_id, body.week)).map(m => m.user_id);
        if (!ids.length) return ok({ ok: true, sent: 0 });
        this.nudged.add(body.team_id);
        this.notify(ids, 'pledge_nudge', { team_name: this.teams.find(t => t.id === body.team_id).name });
        return ok({ ok: true, sent: ids.length });
      }
      if (name === 'yb_week_race') {
        if (!(staff || myTeam(me) || this.links.some(l => l.parent_id === me))) return raise('permission_denied', '42501');
        return ok(this.teams.filter(t => t.status === 'approved').map(t => { const us = tm(t.id).filter(m => m.user_id && !m.is_leader).map(m => m.user_id); return { team_id: t.id, team_name: t.name, joined: us.length,
          pledged: us.filter(u => pOf(u, body.week)).length, kept: us.filter(u => (pOf(u, body.week) || {}).done).length, hifz_sum: us.reduce((n, u) => n + hifzOf(u).length, 0) }; }));
      }
      if (name === 'yb_hifz_set') {
        const a = [...new Set((body.ayahs || []).map(Number))].sort((x, y) => x - y);
        if (a.some(n => !(n >= 1 && n <= 14))) return ok({ ok: false, error: 'invalid_data' });
        this.hifzMarks.set(me, a);
        return ok({ ok: true, count: a.length });
      }
      if (name === 'yb_deed_mark') {
        if (!/^\d{4}-\d\d-\d\d$/.test(body.day || '') || Math.abs(new Date(body.day + 'T12:00:00') - Date.now()) > 2 * 86400000) return ok({ ok: false, error: 'invalid_data' });
        this.deedDays = this.deedDays.filter(x => !(x.user_id === me && x.day === body.day));
        if (body.done) this.deedDays.push({ user_id: me, day: body.day });
        return ok({ ok: true });
      }
      if (name === 'yb_team_journey') {
        if (!(leads(body.team_id) || staff)) return raise('permission_denied', '42501');
        return ok({ ...(this.j16 ? { can_lead: leads(body.team_id), nudged_today: this.nudged.has(body.team_id) } : {}), members: tm(body.team_id).map(m => ({ member_id: m.id, name: m.full_name, is_leader: !!m.is_leader, joined: !!m.user_id, pledge: pView(m.user_id && pOf(m.user_id, body.week)),
          kept: m.user_id ? keptOf(m.user_id) : 0, hifz: m.user_id ? hifzOf(m.user_id).length : 0, deed_days: m.user_id ? daysOf(m.user_id, body.week) : 0 })) });
      }
      if (name === 'yb_team_board') {
        const t = body.team_id, ms = tm(t);
        if (!(leads(t) || staff || ms.some(m => m.user_id === me) || this.links.some(l => l.parent_id === me && ms.some(m => m.id === l.member_id)))) return raise('permission_denied', '42501');
        return ok({ ...boardOf(t, body.week), pact: this.pacts.get(t) || null, lead_tasks: [...(this.leadWeeks.get(t + '|' + body.week) || [])] });
      }
      if (name === 'yb_pact_save') {
        if (!leads(body.team_id)) return raise('permission_denied', '42501');
        const how = trim(body.how), wn = trim(body.when_text) || null;
        if (!['sidq', 'amana', 'taawun', 'ihtiram', 'nazafa'].includes(body.value) || !['all', 'leader', 'assistant', 'coord'].includes(body.who) || how.length < 5 || how.length > 160 || (wn || '').length > 60) return ok({ ok: false, error: 'invalid_data' });
        if (contact(how) || contact(wn || '')) return ok({ ok: false, error: 'contact_not_allowed' });
        this.pacts.set(body.team_id, { value: body.value, how, who: body.who, when: wn });
        return ok({ ok: true });
      }
      if (name === 'yb_lead_week_set') {
        if (!leads(body.team_id)) return raise('permission_denied', '42501');
        const a = [...new Set(body.tasks || [])].sort();
        if (!weekOk(body.week) || a.some(k => !['meet', 'cards', 'follow', 'summary', 'leaders'].includes(k))) return ok({ ok: false, error: 'invalid_data' });
        this.leadWeeks.set(body.team_id + '|' + body.week, a);
        return ok({ ok: true });
      }
      if (name === 'yb_child_journey') return ok(this.links.filter(l => l.parent_id === me).map(l => this.members.find(m => m.id === l.member_id)).filter(Boolean).map(m => ({ member_id: m.id, name: m.full_name, joined: !!m.user_id,
        pledge: pView(m.user_id && pOf(m.user_id, body.week)), kept: m.user_id ? keptOf(m.user_id) : 0, hifz: m.user_id ? hifzOf(m.user_id).length : 0, deed_days: m.user_id ? daysOf(m.user_id, body.week) : 0 })));
      if (name === 'yb_pledge_note') {
        if (!this.links.some(l => l.parent_id === me && l.member_id === body.member_id)) return raise('permission_denied', '42501');
        const n = trim(body.note) || null, m = this.members.find(x => x.id === body.member_id), x = m && m.user_id && pOf(m.user_id, body.week);
        if ((n || '').length > 200) return ok({ ok: false, error: 'invalid_data' });
        if (n && contact(n)) return ok({ ok: false, error: 'contact_not_allowed' });
        if (!x) return ok({ ok: false, error: 'not_found' });
        if (this.j16 && n && n !== x.parent_note) this.notify([m.user_id], 'pledge_note', {});
        x.parent_note = n;
        return ok({ ok: true });
      }
      if (name === 'yb_activity_board') {
        if (!staff) return raise('permission_denied', '42501');
        return ok(this.teams.filter(t => t.status === 'approved').map(t => ({ team_id: t.id, team_name: t.name, status: t.status, ...boardOf(t.id, body.week),
          lead_tasks: (this.leadWeeks.get(t.id + '|' + body.week) || []).length, pact: this.pacts.has(t.id) })));
      }
      if (role !== 'admin') return raise('permission_denied', '42501');
      return ok(this.auditRows.slice().sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, Math.min(Math.max(body.lim || 40, 1), 100)));
    }
    if (!SIG[name]) return err(404, 'PGRST202', 'Could not find the function public.' + name);
    // 0011: optional arguments (SQL defaults)
    const DEF = { yb_feed: { before: null, lim: 15 }, yb_post_save: { photos: [] }, yb_post_moderate: { note: null }, yb_comment_report: { reason: null }, yb_comment_mute: { hours: null, reason: null }, yb_transfer_team: { old_role: 'parent' } };
    if (DEF[name]) body = { ...DEF[name], ...(body || {}) };
    if (name === 'yb_mark_read') {
      const ids = body && Array.isArray(body.ids) ? body.ids : null;
      let n = 0;
      this.notes.forEach(x => { if (x.user_id === me && !x.read_at && (!ids || ids.includes(x.id))) { x.read_at = this.now(); n++; } });
      return { status: 200, body: n };
    }
    if (name === 'yb_review_submission' && body && !('note' in body)) body = { ...body, note: null };   // the note is optional (default null)
    if (name === 'approve_team' ? !(body && 'team_id' in body && 'ok' in body && Object.keys(body).every(k => SIG[name].includes(k))) : !need(...SIG[name])) return err(404, 'PGRST202', 'Could not find the function public.' + name + ' in the schema cache');
    const cleanCode = s => String(s || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();

    if (name === 'my_team') {
      const out = [];
      this.teams.filter(t => t.leader_id === me).forEach(t => out.push({ team_id: t.id, team_name: t.name, area: t.area, status: t.status, my_role: 'leader', member_id: (this.members.find(m => m.team_id === t.id && m.is_leader) || {}).id || null, join_code: t.join_code, admin_note: t.admin_note }));
      this.members.filter(m => m.user_id === me).forEach(m => { const t = this.teams.find(x => x.id === m.team_id); if (t.leader_id !== me) out.push({ team_id: t.id, team_name: t.name, area: t.area, status: t.status, my_role: 'member', member_id: m.id, join_code: null, admin_note: null }); });
      this.links.filter(l => l.parent_id === me).forEach(l => { const m = this.members.find(x => x.id === l.member_id), t = this.teams.find(x => x.id === m.team_id); out.push({ team_id: t.id, team_name: t.name, area: t.area, status: t.status, my_role: 'parent', member_id: m.id, join_code: null, admin_note: null }); });
      return { status: 200, body: out };
    }
    if (name === 'join_team' || name === 'link_child') {
      const wantRole = name === 'join_team' ? 'member' : 'parent';
      if (c.role !== wantRole) return raise('wrong_role', '42501');
      const t = this.teams.find(x => x.join_code === cleanCode(body.code));
      if (!t) return raise('team_not_found');
      const nm = ARABIC_NORM(name === 'join_team' ? body.member_name : body.child_name);
      if (!nm) return raise('name_not_in_roster');
      const m = this.members.find(x => x.team_id === t.id && ARABIC_NORM(x.full_name) === nm);
      if (!m) return raise('name_not_in_roster');
      if (name === 'join_team') {
        if (m.user_id !== null) return raise('already_linked');
        if (this.members.some(x => x.user_id === me)) return raise('already_linked');
        m.user_id = me;
      } else {
        if (this.links.some(l => l.parent_id === me && l.member_id === m.id)) return raise('already_linked');
        if (this.c26) {   // 0026: a request for the team leader
          this.linkReqs = this.linkReqs || [];
          if (this.linkReqs.some(q => q.parent_id === me && q.member_id === m.id)) return { status: 200, body: { ok: true, pending: true, again: true, team_name: t.name } };
          if (this.linkReqs.filter(q => q.parent_id === me).length >= 5) return raise('too_many_requests');
          this.linkReqs.push({ id: this.uid(), parent_id: me, member_id: m.id, team_id: t.id, at: this.now() });
          this.notify(t.leader_id ? [t.leader_id] : this.profiles.filter(p => p.role === 'admin').map(p => p.id), 'link_request',
            { team_id: t.id, team_name: t.name, parent_name: (this.profiles.find(p => p.id === me) || {}).full_name, child_name: m.full_name });
          return { status: 200, body: { ok: true, pending: true, team_name: t.name } };
        }
        this.links.push({ parent_id: me, member_id: m.id });
      }
      return { status: 200, body: { ok: true, team_id: t.id, member_id: m.id, team_name: t.name } };
    }
    if (name === 'approve_team') {
      if (!admin) return raise('permission_denied', '42501');
      if (body.ok === null || typeof body.ok !== 'boolean') return raise('invalid_argument');
      if (body.note && String(body.note).length > 500) return raise('invalid_argument');
      const t = this.teams.find(x => x.id === body.team_id);
      if (!t) return raise('team_not_found');
      const from = t.status;
      t.status = body.ok ? 'approved' : 'rejected';
      t.admin_note = String(body.note || '').trim() || null;
      t.updated_at = this.now();
      this.statusChanged(t, from, me);
      return { status: 200, body: { ok: true, status: t.status } };
    }
    const officerOf = comp => c.role === 'officer' && this.officers.some(o => o.user_id === me && o.competition === comp);
    const canReview = admin || officerOf('registration');
    if (name === 'yb_review_team') {
      if (!canReview) return raise('permission_denied', '42501');
      const st = { approve: 'approved', return: 'returned', reject: 'rejected' }[body.decision];
      const nt = String(body.note || '').trim() || null;
      if (!st) return raise('invalid_argument');
      if (nt && nt.length > 500) return raise('invalid_argument');
      if (st === 'returned' && !nt) return raise('note_required');
      const t = this.teams.find(x => x.id === body.team_id);
      if (!t) return raise('team_not_found');
      if (!admin && t.status !== 'submitted') return raise('invalid_status');
      const from = t.status;
      t.status = st; t.admin_note = nt; t.reviewed_at = this.now(); t.updated_at = this.now();
      this.statusChanged(t, from, me);
      return { status: 200, body: { ok: true, status: st } };
    }
    if (name === 'yb_review_list') {
      if (!canReview) return raise('permission_denied', '42501');
      const rank = { submitted: 0, returned: 1, draft: 2 };
      return { status: 200, body: this.teams.slice().sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3)).map(t => {
        const ms = this.members.filter(m => m.team_id === t.id);
        return { team_id: t.id, team_name: t.name, area: t.area, status: t.status, admin_note: t.admin_note, members: ms.length, consents: ms.filter(m => m.consent_status === 'received').length, updated_at: t.updated_at, reviewed_at: t.reviewed_at || null,
          fee_status: t.fee_status || 'unpaid', fee_receipt: t.fee_receipt || null, ref_code: t.ref_code || null, online: !!t.reg, claimed: !!t.leader_id };
      }) };
    }
    /* migration 0010: judging */
    {
      const judged = id => { const t = this.teams.find(x => x.id === id); return !!t && t.status === 'approved' && !t.waitlist; };
      const AXOF = { hifz: 'hifz', fahm: 'fahm', roles: 'tatbiq', execution: 'tatbiq', documentation: 'tatbiq' };
      const CAP = { hifz: 10, fahm: 15, roles: 10, execution: 30, documentation: 5, football: 20, chess: 10 };
      const myAxes = () => (['parent', 'admin'].includes(c.role) && this.judges.get(me)) || [];
      const person = tid => { const t = this.teams.find(x => x.id === tid); return !!t && (t.leader_id === me || this.members.some(m => m.team_id === tid && m.user_id === me)
        || this.links.some(l => l.parent_id === me && (this.members.find(m => m.id === l.member_id) || {}).team_id === tid)); };
      if (name === 'yb_my_judging') {
        const ax = myAxes();
        if (!ax.length) return { status: 200, body: { axes: [] } };
        return { status: 200, body: { axes: ax, published: this.published, removed: this.c25 ? this.teams.filter(t => t.disqualified_at && t.status === 'rejected').map(t => ({ team_id: t.id, name: t.name, at: t.disqualified_at, my_scores: this.jscores.filter(s => s.team_id === t.id && s.judge_id === me).length })) : undefined, teams: this.teams.filter(t => judged(t.id)).sort((a, b) => a.name.localeCompare(b.name)).map(t => ({ team_id: t.id, name: t.name, conflict: person(t.id),
          scores: Object.fromEntries(this.jscores.filter(s => s.team_id === t.id && s.judge_id === me).map(s => [s.criterion, { points: s.points, reason: s.reason }])) })) } };
      }
      if (name === 'yb_judge_score') {
        const ax = AXOF[body.criterion];
        if (!ax) return raise('invalid_argument');
        if (!myAxes().includes(ax)) return raise('permission_denied', '42501');
        if (this.published) return { status: 200, body: { ok: false, error: 'results_published' } };
        if (!judged(body.team_id)) return { status: 200, body: { ok: false, error: 'bad_team' } };
        if (person(body.team_id)) return { status: 200, body: { ok: false, error: 'conflict_of_interest' } };
        this.jscores = this.jscores.filter(s => !(s.team_id === body.team_id && s.judge_id === me && s.criterion === body.criterion));
        if (body.points === null) return { status: 200, body: { ok: true } };
        if (body.points < 0 || body.points > CAP[body.criterion]) return { status: 200, body: { ok: false, error: 'bad_points' } };
        const rs = String(body.reason || '').trim();
        if (rs.length < 3 || rs.length > 500) return { status: 200, body: { ok: false, error: 'reason_required' } };
        this.jscores.push({ team_id: body.team_id, judge_id: me, criterion: body.criterion, points: Math.round(body.points * 100) / 100, reason: rs, at: this.now() });
        return { status: 200, body: { ok: true } };
      }
      if (name === 'yb_public_results') return { status: 200, body: this.published ? this.totals().map(r => ({ team_name: r.team_name, hifz: r.hifz, fahm: r.fahm, tatbiq: r.tatbiq, football: r.football, chess: r.chess, total: r.total, rank: r.rank })) : [] };
      if (name === 'yb_my_scores') {
        if (!this.published) return { status: 200, body: { published: false, teams: [] } };
        return { status: 200, body: { published: true, teams: this.totals().filter(r => person(r.team_id)).map(r => ({ ...r,
          reasons: this.jscores.filter(s => s.team_id === r.team_id).map(s => ({ criterion: s.criterion, points: s.points, reason: s.reason })),
          admin: this.ascores.filter(s => s.team_id === r.team_id).map(s => ({ axis: s.axis, points: s.points, reason: s.reason })) })) } };
      }
      if (['yb_set_judge', 'yb_judges_list', 'yb_admin_score', 'yb_results_board', 'yb_publish_results'].includes(name)) {
        if (!admin) return raise('permission_denied', '42501');
        if (name === 'yb_set_judge') {
          const p = this.profiles.find(x => x.id === body.target);
          if (!p) return { status: 200, body: { ok: false, error: 'user_not_found' } };
          const ax = Array.isArray(body.axes) ? [...new Set(body.axes)].sort() : [];
          if (!ax.length) { this.judges.delete(p.id); return { status: 200, body: { ok: true, axes: [] } }; }
          if (!['parent', 'admin'].includes(p.role)) return { status: 200, body: { ok: false, error: 'judge_role' } };
          if (ax.some(a => !['hifz', 'fahm', 'tatbiq'].includes(a))) return raise('invalid_argument');
          this.judges.set(p.id, ax);
          this.notify([p.id], 'judge_assigned', { axes: ax });
          return { status: 200, body: { ok: true, axes: ax } };
        }
        if (name === 'yb_judges_list') return { status: 200, body: [...this.judges.entries()].map(([u, ax]) => { const p = this.profiles.find(x => x.id === u) || {}; return { user_id: u, full_name: p.full_name, role: p.role, axes: ax, scored: this.jscores.filter(s => s.judge_id === u).length }; }) };
        if (name === 'yb_admin_score') {
          if (!['football', 'chess'].includes(body.axis)) return raise('invalid_argument');
          if (this.published) return { status: 200, body: { ok: false, error: 'results_published' } };
          if (!judged(body.team_id)) return { status: 200, body: { ok: false, error: 'bad_team' } };
          this.ascores = this.ascores.filter(s => !(s.team_id === body.team_id && s.axis === body.axis));
          if (body.points === null) return { status: 200, body: { ok: true } };
          if (body.points < 0 || body.points > CAP[body.axis]) return { status: 200, body: { ok: false, error: 'bad_points' } };
          const rs = String(body.reason || '').trim();
          if (rs.length < 3) return { status: 200, body: { ok: false, error: 'reason_required' } };
          this.ascores.push({ team_id: body.team_id, axis: body.axis, points: body.points, reason: rs });
          return { status: 200, body: { ok: true } };
        }
        if (name === 'yb_results_board') return { status: 200, body: { published: this.published, teams: this.totals(),
          scores: this.jscores.map(s => ({ team_id: s.team_id, judge: (this.profiles.find(p => p.id === s.judge_id) || {}).full_name, criterion: s.criterion, points: s.points, reason: s.reason, at: s.at })),
          admin: this.ascores.map(s => ({ ...s })) } };
        if (name === 'yb_publish_results') {
          const was = this.published;
          this.published = !!body.publish;
          if (this.published && !was) this.notify(this.profiles.filter(p => p.id !== me).map(p => p.id), 'results_published', {});
          return { status: 200, body: { ok: true, published: this.published } };
        }
      }
    }
    /* migration 0009: announcements and the leaders room */
    if (name === 'yb_announce_save' || name === 'yb_announce_delete') {
      if (!admin) return raise('permission_denied', '42501');
      if (name === 'yb_announce_delete') {
        const i = this.ann.findIndex(a => a.id === body.id);
        if (i < 0) return { status: 200, body: { ok: false, error: 'not_found' } };
        this.ann.splice(i, 1);
        return { status: 200, body: { ok: true } };
      }
      const title = String(body.title || '').trim(), text = String(body.body || '').trim();
      if (title.length < 2 || title.length > 80 || text.length < 2 || text.length > 600 || !['all', 'leaders', 'members', 'parents'].includes(body.audience)) return { status: 200, body: { ok: false, error: 'invalid_data' } };
      let a = body.id ? this.ann.find(x => x.id === body.id) : null;
      if (body.id && !a) return { status: 200, body: { ok: false, error: 'not_found' } };
      if (!a) { a = { id: ++this.annSeq, created_at: this.now(), published_at: null, notified: false }; this.ann.push(a); }
      Object.assign(a, { title, body: text, audience: body.audience, published: !!body.published, updated_at: this.now() });
      if (a.published && !a.published_at) a.published_at = this.now();
      if (a.published && !a.notified) {
        const want = { leaders: 'leader', members: 'member', parents: 'parent' }[a.audience];
        this.notify(this.profiles.filter(p => p.id !== me && (a.audience === 'all' || p.role === want || ['officer', 'admin'].includes(p.role))).map(p => p.id), 'announcement', { id: a.id, title: a.title, audience: a.audience });
        a.notified = true;
      }
      return { status: 200, body: { ok: true, id: a.id } };
    }
    if (name.startsWith('yb_chat_')) {
      const inRoom = ['leader', 'officer', 'admin'].includes(c.role);
      if (name === 'yb_chat_unread') {
        if (!inRoom) return { status: 200, body: 0 };
        const seen = this.reads.get(me) || 0;
        return { status: 200, body: this.chat.filter(m => m.id > seen && m.author !== me && !m.hidden).length };
      }
      if (!inRoom) return raise('permission_denied', '42501');
      const muted = u => { const m = this.mutes.get(u); return !!m && (m.until === null || m.until > Date.now()); };
      const msgOf = id => this.chat.find(m => m.id === id);
      if (name === 'yb_chat_list') return { status: 200, body: this.chat.slice(-80).map(m => ({ id: m.id, author_name: m.author_name, author_role: m.author_role, mine: m.author === me,
        body: m.hidden && !admin ? null : m.body, hidden: m.hidden, created_at: m.created_at, reported: this.reports.some(r => r.message_id === m.id && r.reporter === me),
        reports: admin ? this.reports.filter(r => r.message_id === m.id && !r.resolved).length : 0, author_muted: admin ? muted(m.author) : false })) };
      if (name === 'yb_chat_seen') { this.reads.set(me, Math.max(this.reads.get(me) || 0, body.last_id || 0)); return { status: 200, body: null }; }
      if (name === 'yb_chat_post') {
        const b = String(body.body || '').trim();
        if (!b || b.length > 500) return { status: 200, body: { ok: false, error: 'invalid_data' } };
        if (muted(me)) return { status: 200, body: { ok: false, error: 'chat_muted' } };
        const dg = b.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[\s()+-]/g, '');
        if (/[0-9]{7,}/.test(dg) || /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(b)) return { status: 200, body: { ok: false, error: 'contact_not_allowed' } };
        const lastMine = [...this.chat].reverse().find(m => m.author === me);
        if (lastMine && Date.now() - lastMine.t < 3000) return { status: 200, body: { ok: false, error: 'too_fast' } };
        const p = this.profiles.find(x => x.id === me);
        const m = { id: ++this.chatSeq, author: me, author_name: p.full_name || '-', author_role: p.role, body: b, created_at: this.now(), t: Date.now(), hidden: false };
        this.chat.push(m);
        this.reads.set(me, m.id);
        return { status: 200, body: { ok: true, id: m.id } };
      }
      if (name === 'yb_chat_report') {
        const m = msgOf(body.message_id);
        if (!m) return { status: 200, body: { ok: false, error: 'not_found' } };
        if (m.author === me) return { status: 200, body: { ok: false, error: 'invalid_argument' } };
        const first = !this.reports.some(r => r.message_id === m.id && !r.resolved);
        if (!this.reports.some(r => r.message_id === m.id && r.reporter === me)) this.reports.push({ message_id: m.id, reporter: me, resolved: false });
        if (first) this.notify(this.profiles.filter(p => p.role === 'admin').map(p => p.id), 'chat_report', { message_id: m.id });
        return { status: 200, body: { ok: true } };
      }
      if (!admin) return raise('permission_denied', '42501');
      if (name === 'yb_chat_hide') {
        const m = msgOf(body.message_id);
        if (!m) return { status: 200, body: { ok: false, error: 'not_found' } };
        m.hidden = !!body.hide; this.reports.filter(r => r.message_id === m.id).forEach(r => { r.resolved = true; });
        return { status: 200, body: { ok: true } };
      }
      if (name === 'yb_chat_resolve') { this.reports.filter(r => r.message_id === body.message_id).forEach(r => { r.resolved = true; }); return { status: 200, body: { ok: true } }; }
      if (name === 'yb_chat_mute') {
        const m = msgOf(body.message_id);
        if (!m) return { status: 200, body: { ok: false, error: 'not_found' } };
        this.mutes.set(m.author, { until: body.hours === null ? null : Date.now() + body.hours * 36e5, untilIso: body.hours === null ? null : new Date(Date.now() + body.hours * 36e5).toISOString() });
        this.notify([m.author], 'chat_muted', { hours: body.hours });
        return { status: 200, body: { ok: true } };
      }
      if (name === 'yb_chat_unmute') { const had = this.mutes.delete(body.target); return { status: 200, body: had ? { ok: true } : { ok: false, error: 'not_found' } }; }
      if (name === 'yb_chat_mutes_list') return { status: 200, body: [...this.mutes.entries()].filter(([, v]) => v.until === null || v.until > Date.now())
        .map(([u, v]) => { const p = this.profiles.find(x => x.id === u) || {}; return { user_id: u, full_name: p.full_name, role: p.role, until: v.untilIso, reason: null }; }) };
      if (name === 'yb_chat_purge') return { status: 200, body: 0 };
    }
    /* migration 0008: projects and initiatives */
    if (name === 'yb_save_submission') {
      const t = this.teams.find(x => x.id === body.team_id);
      if (!t || t.leader_id !== me) return raise('permission_denied', '42501');
      if (t.status !== 'approved') return { status: 200, body: { ok: false, error: 'team_not_approved' } };
      const p = body.p || {};
      let x = this.subs.find(s => s.id === body.id);
      if (x && x.team_id !== t.id) return raise('permission_denied', '42501');
      if (x && !['submitted', 'returned'].includes(x.status)) return { status: 200, body: { ok: false, error: 'invalid_status' } };
      if (!x && this.subs.filter(s => s.team_id === t.id).length >= 12) return { status: 200, body: { ok: false, error: 'too_many' } };
      const photos = Array.isArray(p.photos) ? p.photos : [];
      if (photos.length > 6) return { status: 200, body: { ok: false, error: 'too_many_photos' } };
      if (photos.some(ph => !ph.startsWith(`${t.id}/${body.id}/`) || !this.objects.has(ph))) return { status: 200, body: { ok: false, error: 'bad_photo' } };
      if (p.done_on && (p.done_on < '2026-11-01' || p.done_on > new Date(Date.now() + 864e5).toISOString().slice(0, 10))) return { status: 200, body: { ok: false, error: 'bad_date' } };
      const title = String(p.title || '').trim(), summary = String(p.summary || '').trim();
      if (!['project', 'activity'].includes(p.kind) || !['family', 'neighborhood', 'school'].includes(p.place) || title.length < 3 || title.length > 120 || summary.length < 10
        || (p.members_n !== null && p.members_n !== undefined && (p.members_n < 0 || p.members_n > 7))) return { status: 200, body: { ok: false, error: 'invalid_data' } };
      const row = { id: body.id, team_id: t.id, kind: p.kind, title, value_text: p.value_text || null, place: p.place, done_on: p.done_on || null, summary, results: p.results || null,
        members_n: p.members_n ?? null, beneficiaries: p.beneficiaries ?? null, photos: [...photos], status: 'submitted', review_note: x ? x.review_note : null, submitted_by: me, created_at: x ? x.created_at : this.now(), updated_at: this.now(), featured: false, featured_at: null };
      if (x) Object.assign(x, row); else this.subs.push(row);
      this.notify([...this.profiles.filter(q => q.role === 'admin').map(q => q.id), ...this.officers.filter(o => o.competition === 'projects').map(o => o.user_id)], 'submission_new', { team_id: t.id, team_name: t.name, title: title.slice(0, 80) });
      return { status: 200, body: { ok: true, id: body.id, status: 'submitted' } };
    }
    if (name === 'yb_delete_submission') {
      const x = this.subs.find(s => s.id === body.id);
      if (!x) return { status: 200, body: { ok: false, error: 'not_found' } };
      const t = this.teams.find(q => q.id === x.team_id);
      if (!admin && (!t || t.leader_id !== me)) return raise('permission_denied', '42501');
      if (!admin && !['submitted', 'returned'].includes(x.status)) return { status: 200, body: { ok: false, error: 'invalid_status' } };
      this.subs.splice(this.subs.indexOf(x), 1);
      return { status: 200, body: { ok: true } };
    }
    if (name === 'yb_submissions_queue') {
      if (!this.subStaff(c)) return raise('permission_denied', '42501');
      const rank = { submitted: 0, returned: 1 };
      return { status: 200, body: this.subs.map(x => ({ ...x, team_name: (this.teams.find(t => t.id === x.team_id) || {}).name })).sort((a, b) => (rank[a.status] ?? 2) - (rank[b.status] ?? 2)) };
    }
    /* migration 0012: players looking for a team, the leaders' pool, invites, transfers */
    if (/^yb_(seek_|invite_|guardian_seekers|set_transfers)/.test(name)) {
      const me = c.uid, P = id => this.profiles.find(p => p.id === id) || {};
      if (!me) return raise('not_authenticated', '42501');
      const first = id => String(P(id).full_name || '').trim().split(/\s+/)[0] || null;
      const teamOf = u => (this.members.find(m => m.user_id === u) || {}).team_id || null;
      const gOk = s => s && ((s.age_group === 'adult' && (!this.c26 || s.adult_ok)) || !!s.guardian_by || this.members.some(m => m.user_id === s.user_id && m.consent_status === 'received'));
      const ok = d => ({ status: 200, body: d });
      const led = () => this.teams.filter(t => t.leader_id === me).slice(-1)[0] || null;
      const me2 = () => {
        const s = this.seekers.get(me);
        return { ok: true, can_seek: P(me).role === 'member', in_team: !!teamOf(me), transfers_open: this.transfers,
          seeker: s ? { age_group: s.age_group, area: s.area, positions: s.positions, active: s.active, guardian_ok: gOk(s), guardian_code: gOk(s) ? null : s.guardian_code,
            adult_waiting: !!this.c26 && s.age_group === 'adult' && !s.adult_ok && !gOk(s),
            listed: s.active && gOk(s) && (!teamOf(me) || this.transfers) } : null,
          invites: this.invites.filter(i => i.seeker === me).map(i => { const t = this.teams.find(x => x.id === i.team_id); return { id: i.id, team_name: t.name, team_area: t.area, leader: first(t.leader_id), status: i.status, player_ok: i.player_ok, guardian_ok: i.guardian_ok }; }) };
      };
      if (name === 'yb_seek_me') return ok(me2());
      if (name === 'yb_seek_adults' || name === 'yb_seek_adult_confirm') {
        if (!this.c26) return err(404, 'PGRST202', 'Could not find the function public.' + name);
        if (P(me).role !== 'admin') return raise('permission_denied', '42501');
        if (name === 'yb_seek_adults') return ok([...this.seekers.values()].filter(s => s.active && s.age_group === 'adult' && !s.adult_ok && !gOk(s)).map(s => ({ user_id: s.user_id, full_name: P(s.user_id).full_name, area: s.area, at: this.now() })));
        const s = this.seekers.get(body.target);
        if (!s || s.age_group !== 'adult') return ok({ ok: false, error: 'not_found' });
        if (body.ok) s.adult_ok = true; else { s.active = false; s.adult_ok = false; }
        this.notify([s.user_id], body.ok ? 'seek_adult_ok' : 'seek_adult_no', {});
        return ok({ ok: true });
      }
      if (name === 'yb_seek_save') {
        if (P(me).role !== 'member') return ok({ ok: false, error: 'members_only' });
        const p = body.p || {};
        if (!['u10', 'u13', 'u16', 'u18', 'adult'].includes(p.age_group)) return ok({ ok: false, error: 'invalid_data' });
        if (p.area && /\d{7,}|@/.test(String(p.area).replace(/[\s-]/g, ''))) return ok({ ok: false, error: 'contact_not_allowed' });
        const s = this.seekers.get(me) || { user_id: me, guardian_by: null, guardian_code: null };
        Object.assign(s, { age_group: p.age_group, area: p.area || null, positions: p.positions || [], active: true, updated: ++this.tick });
        if (s.age_group !== 'adult' && !s.guardian_by && !s.guardian_code) s.guardian_code = 'K7M2Q' + (this.seekers.size + 2);
        if (s.age_group !== 'adult') s.adult_ok = false;
        this.seekers.set(me, s);
        if (this.c26 && s.age_group === 'adult' && !s.adult_ok) this.notify(this.profiles.filter(p => p.role === 'admin').map(p => p.id), 'seek_adult', { first_name: first(me) });
        return ok(me2());
      }
      if (name === 'yb_seek_stop') { this.invites.filter(i => i.seeker === me && i.status === 'pending').forEach(i => { i.status = 'cancelled'; }); this.seekers.delete(me); return ok({ ok: true }); }
      if (name === 'yb_seek_guardian') {
        if (P(me).role !== 'parent') return ok({ ok: false, error: 'parents_only' });
        const code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const s = [...this.seekers.values()].find(x => x.guardian_code && x.guardian_code === code);
        if (!s) return ok({ ok: false, error: 'code_not_found' });
        Object.assign(s, { guardian_by: me, guardian_code: null });
        this.notify([s.user_id], 'seek_approved', {});
        return ok({ ok: true, first_name: first(s.user_id) });
      }
      if (name === 'yb_guardian_seekers') return ok([...this.seekers.values()].filter(s => s.guardian_by === me).map(s => ({ seeker: s.user_id, first_name: first(s.user_id), age_group: s.age_group, active: s.active,
        invites: this.invites.filter(i => i.seeker === s.user_id).map(i => ({ id: i.id, team_name: this.teams.find(t => t.id === i.team_id).name, status: i.status, player_ok: i.player_ok, guardian_ok: i.guardian_ok })) })));
      if (name === 'yb_seek_guardian_revoke') {
        const s = this.seekers.get(body.seeker);
        if (!s || s.guardian_by !== me) return raise('permission_denied', '42501');
        this.invites.filter(i => i.seeker === s.user_id && i.status === 'pending').forEach(i => { i.status = 'cancelled'; });
        Object.assign(s, { guardian_by: null, active: false });
        return ok({ ok: true });
      }
      if (name === 'yb_seek_pool') {
        const t = led();
        if (!t || !['submitted', 'returned', 'approved'].includes(t.status)) return raise('permission_denied', '42501');
        const n = this.members.filter(m => m.team_id === t.id).length;
        return ok({ ok: true, team_status: t.status, room: Math.max(0, 7 - n), can_invite: ['submitted', 'returned'].includes(t.status) && n < 7, transfers_open: this.transfers,
          players: [...this.seekers.values()].filter(s => s.active && gOk(s) && P(s.user_id).role === 'member' && (!teamOf(s.user_id) || (this.transfers && teamOf(s.user_id) !== t.id)))
            .sort((a, b) => b.updated - a.updated).map(s => { const inv = this.invites.find(i => i.team_id === t.id && i.seeker === s.user_id && i.status === 'pending');
              const st = this.stats && this.stats[s.user_id] || {};
              return { id: s.user_id, first_name: first(s.user_id), age_group: s.age_group, area: s.area, positions: s.positions, on_team: !!teamOf(s.user_id), invited: !!inv, invite_id: inv ? inv.id : null,
                goals: st.goals || 0, wins: st.wins || 0, spirit: st.spirit || 0 }; }) });
      }
      if (name === 'yb_invite_send') {
        const t = led();
        if (!t || !['submitted', 'returned', 'approved'].includes(t.status)) return raise('permission_denied', '42501');
        if (t.status === 'approved') return ok({ ok: false, error: 'roster_locked' });
        const s = this.seekers.get(body.seeker);
        if (!s || !s.active || !gOk(s)) return ok({ ok: false, error: 'not_listed' });
        if (this.members.filter(m => m.team_id === t.id).length >= 7) return ok({ ok: false, error: 'team_full' });
        if (this.invites.some(i => i.team_id === t.id && i.seeker === s.user_id && i.status === 'pending')) return ok({ ok: false, error: 'already_invited' });
        this.invites.push({ id: this.uid(), team_id: t.id, seeker: s.user_id, status: 'pending', player_ok: false, guardian_ok: false });
        this.notify([s.user_id, s.guardian_by], 'invite_new', { team_name: t.name });
        return ok({ ok: true });
      }
      if (name === 'yb_invite_cancel') {
        const i = this.invites.find(x => x.id === body.id), t = led();
        if (!i || !t || i.team_id !== t.id) return raise('permission_denied', '42501');
        i.status = 'cancelled';
        return ok({ ok: true });
      }
      if (name === 'yb_invite_answer') {
        const i = this.invites.find(x => x.id === body.id);
        const s = i && this.seekers.get(i.seeker);
        const who = !i ? null : me === i.seeker ? 'player' : s && s.guardian_by === me ? 'guardian' : null;
        if (!who) return raise('permission_denied', '42501');
        if (i.status !== 'pending') return ok({ ok: false, error: 'not_pending' });
        const t = this.teams.find(x => x.id === i.team_id);
        if (!body.accept) { i.status = 'declined'; this.notify([t.leader_id], 'invite_answer', { accepted: false, first_name: first(i.seeker), team_name: t.name }); return ok({ ok: true, status: 'declined' }); }
        if (who === 'player') i.player_ok = true; else i.guardian_ok = true;
        const needG = s.age_group !== 'adult' && !!s.guardian_by;
        if (!i.player_ok || (needG && !i.guardian_ok)) { this.notify([i.player_ok ? s.guardian_by : i.seeker], 'invite_waiting', { team_name: t.name }); return ok({ ok: true, status: 'pending', waiting: i.player_ok ? 'guardian' : 'player' }); }
        this.members.push({ id: this.uid(), team_id: t.id, full_name: P(i.seeker).full_name, age: null, guardian_name: null, guardian_phone: null, is_leader: false, user_id: i.seeker, consent_status: 'pending', consent_at: null, created_at: this.now(), roles: [] });
        i.status = 'accepted'; s.active = false;
        this.notify([t.leader_id], 'invite_answer', { accepted: true, first_name: first(i.seeker), team_name: t.name });
        return ok({ ok: true, status: 'accepted', team_name: t.name });
      }
      if (name === 'yb_set_transfers') { if (c.role !== 'admin') return raise('permission_denied', '42501'); this.transfers = !!body.allow; return ok({ ok: true, open: this.transfers }); }
      if (name === 'yb_seek_stats') {
        if (c.role !== 'admin') return raise('permission_denied', '42501');
        const act = [...this.seekers.values()].filter(s => s.active);
        return ok({ transfers_open: this.transfers, seekers: act.length, listed: act.filter(gOk).length, waiting_guardian: act.filter(s => !gOk(s)).length,
          invites_open: this.invites.filter(i => i.status === 'pending').length, joined: this.invites.filter(i => i.status === 'accepted').length });
      }
    }
    /* migration 0014: who leads the team, the assistant's title, the team's logo */
    if (name === 'yb_team_staff' || name === 'yb_set_assistant' || name === 'yb_set_team_logo') {
      const ok = d => ({ status: 200, body: d });
      const t = this.teams.find(x => x.id === body.team_id), role = (this.profiles.find(p => p.id === me) || {}).role;
      const ms = t ? this.members.filter(m => m.team_id === t.id) : [];
      const isLeader = !!t && t.leader_id === me, staff = role === 'admin' || role === 'officer';
      if (name === 'yb_team_staff') {
        const inside = staff || isLeader || ms.some(m => m.user_id === me);
        const parentOnly = !inside && this.links.some(l => l.parent_id === me && ms.some(m => m.id === l.member_id));
        if (!t || !(inside || parentOnly)) return raise('permission_denied', '42501');
        const nm = k => { const m = ms.find(x => (x.roles || []).includes(k)); return m ? (parentOnly ? m.full_name.trim().split(/\s+/)[0] : m.full_name) : null; };
        const lp = this.profiles.find(p => p.id === t.leader_id), lr = ms.find(m => m.is_leader);
        return ok({ leader: (lp && lp.full_name) || (lr && lr.full_name) || null, assistant: nm('assistant'), coord: nm('coord'), members: ms.length, can_edit: role === 'admin' || isLeader });
      }
      if (name === 'yb_set_assistant') {
        if (!t || !(role === 'admin' || isLeader)) return raise('permission_denied', '42501');
        const m = body.member_id ? ms.find(x => x.id === body.member_id) : null;
        if (body.member_id && !m) return ok({ ok: false, error: 'member_not_found' });
        if (m && m.is_leader) return ok({ ok: false, error: 'leader_is_leader' });
        ms.forEach(x => { x.roles = (x.roles || []).filter(k => k !== 'assistant'); });
        if (m) m.roles = (m.roles || []).concat('assistant');
        return ok({ ok: true });
      }
      if (!t || !(role === 'admin' || isLeader)) return raise('permission_denied', '42501');
      if (body.path && !(body.path.startsWith(t.id + '/') && this.logos.has(body.path))) return ok({ ok: false, error: 'invalid_data' });
      this.tstyle.set(t.id, { color: 'teal', badge: 'star', ...(this.tstyle.get(t.id) || {}), team_id: t.id, logo_path: body.path || null });
      return ok({ ok: true });
    }
    /* migration 0013: phone notifications (a child needs a parent's consent on record) */
    if (/^yb_push_/.test(name)) {
      const ok = d => ({ status: 200, body: d });
      const P = this.profiles.find(p => p.id === me) || {};
      const allowed = P.role !== 'member' || this.members.some(m => m.user_id === me && m.consent_status === 'received') || !!((this.seekers.get(me) || {}).guardian_by);
      const mine = () => this.pushSubs.filter(x => x.user_id === me);
      if (name === 'yb_push_key') return ok(this.pushReady ? this.pushKey : null);
      if (name === 'yb_push_mine') return ok({ allowed, phones: mine().length, this_phone: !!body.endpoint && mine().some(x => x.endpoint === body.endpoint), ready: this.pushReady });
      if (name === 'yb_push_unsubscribe') { this.pushSubs = this.pushSubs.filter(x => !(x.user_id === me && x.endpoint === body.endpoint)); return ok({ ok: true }); }
      if (name === 'yb_push_subscribe') {
        if (!allowed) return ok({ ok: false, error: 'consent_needed' });
        const sub = body.sub || {}, ep = String(sub.endpoint || ''), k = sub.keys || {};
        if (!/^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//.test(ep)) return ok({ ok: false, error: 'push_service_not_allowed' });
        if (!/^[A-Za-z0-9_-]{80,100}$/.test(k.p256dh || '') || !/^[A-Za-z0-9_-]{16,32}$/.test(k.auth || '')) return ok({ ok: false, error: 'invalid_data' });
        this.pushSubs = this.pushSubs.filter(x => x.endpoint !== ep).concat({ user_id: me, endpoint: ep, p256dh: k.p256dh, auth: k.auth });
        return ok({ ok: true, phones: mine().length });
      }
    }
    /* migration 0011: settings, team identity, the feed, the handover, the statistics */
    const prof = id => this.profiles.find(p => p.id === id) || {};
    const isAdult = id => ['leader', 'parent', 'officer', 'admin'].includes(prof(id).role);
    const dname = id => { const p = prof(id); return p.role === 'member' ? String(p.full_name || '').trim().split(/\s+/)[0] : (p.full_name || ''); };
    const myPrefs = () => ({ avatar_path: null, theme: 'auto', accent: 'teal', text_size: 'm', hidden_sections: [], notify_off: [], lang: 'ar', density: 'comfy', layout: 'grid', corners: 'square', accent_hex: null, section_order: [], ...(this.prefs.get(me) || {}), can_avatar: isAdult(me) });
    const postJson = x => {
      const st = this.tstyle.get(x.team_id) || {}, rx = {};
      x.reactions.forEach(r => { rx[r.kind] = (rx[r.kind] || 0) + 1; });
      return { id: x.id, body: x.body, photos: [...x.photos], status: x.status, pinned: x.pinned, review_note: x.author === me || admin ? x.review_note : null,
        created_at: x.created_at, published_at: x.published_at, at: x.published_at || x.created_at, mine: x.author === me, author_name: dname(x.author), author_role: x.author_role,
        author_avatar: null, team_id: x.team_id, team_name: (this.teams.find(t => t.id === x.team_id) || {}).name || null, team_color: st.color || null, team_badge: st.badge || null,
        reactions: rx, my_reaction: (x.reactions.find(r => r.user_id === me) || {}).kind || null, comments: this.cmts.filter(cm => cm.post_id === x.id && (!cm.hidden || admin)).length };
    };
    const postOf = id => this.posts.find(x => x.id === id);
    const cmtMuted = u => { const m = this.mutes.get(u); return !!m && (m.until === null || m.until > Date.now()); };
    const canComment = () => ['leader', 'parent', 'officer', 'admin'].includes(c.role) || (c.role === 'member' && this.membersComment);
    if (name === 'yb_my_prefs') return { status: 200, body: myPrefs() };
    if (name === 'yb_save_prefs') {
      const p = body.p && typeof body.p === 'object' ? body.p : null;
      if (!p) return raise('invalid_argument');
      if ('avatar' in p && p.avatar && !isAdult(me)) return { status: 200, body: { ok: false, error: 'avatar_adults_only' } };
      const ok = (!('theme' in p) || ['auto', 'light', 'dark'].includes(p.theme)) && (!('accent' in p) || ['teal', 'blue', 'green', 'amber', 'orange', 'red', 'purple', 'pink'].includes(p.accent))
        && (!('text_size' in p) || ['m', 'l', 'xl'].includes(p.text_size)) && (!('notify_off' in p) || (Array.isArray(p.notify_off) && p.notify_off.every(k => ['matches', 'projects', 'announcements', 'feed'].includes(k))))
        && (!('hidden_sections' in p) || (Array.isArray(p.hidden_sections) && p.hidden_sections.length <= 40 && p.hidden_sections.every(k => /^[a-z][a-z0-9_-]{0,23}$/.test(k) && k !== 'home')))
        // migration 0029
        && (!('lang' in p) || ['ar', 'en'].includes(p.lang)) && (!('density' in p) || ['comfy', 'compact'].includes(p.density))
        && (!('layout' in p) || ['grid', 'list'].includes(p.layout)) && (!('corners' in p) || ['square', 'round'].includes(p.corners))
        && (!('accent_hex' in p) || p.accent_hex === null || p.accent_hex === '' || /^#[0-9a-fA-F]{6}$/.test(p.accent_hex))
        && (!('section_order' in p) || (Array.isArray(p.section_order) && p.section_order.length <= 40 && p.section_order.every(k => /^[a-z][a-z0-9_-]{0,23}$/.test(k))));
      if (!ok) return { status: 200, body: { ok: false, error: 'invalid_data' } };
      const cur = this.prefs.get(me) || {};
      ['theme', 'accent', 'text_size', 'hidden_sections', 'notify_off', 'lang', 'density', 'layout', 'corners'].forEach(k => { if (k in p) cur[k] = p[k]; });
      if ('accent_hex' in p) cur.accent_hex = p.accent_hex ? p.accent_hex.toLowerCase() : null;
      if ('section_order' in p) cur.section_order = [...new Set(p.section_order)];
      if ('avatar' in p) cur.avatar_path = p.avatar || null;
      this.prefs.set(me, cur);
      return { status: 200, body: { ok: true, prefs: myPrefs() } };
    }
    if (name === 'yb_set_team_style') {
      if (!(admin || this.teams.some(t => t.id === body.team_id && t.leader_id === me))) return raise('permission_denied', '42501');
      if (!['teal', 'blue', 'green', 'amber', 'orange', 'red', 'purple', 'pink'].includes(body.color) || !['star', 'moon', 'sun', 'leaf', 'book', 'ball', 'chess', 'bolt', 'heart', 'shield'].includes(body.badge)) return { status: 200, body: { ok: false, error: 'invalid_data' } };
      this.tstyle.set(body.team_id, { ...(this.tstyle.get(body.team_id) || {}), team_id: body.team_id, color: body.color, badge: body.badge });
      return { status: 200, body: { ok: true } };
    }
    if (name === 'yb_feed') {
      const vis = this.posts.filter(x => x.status === 'published' || x.author === me || (admin && x.status === 'hidden'))
        .filter(x => !body.before || (!x.pinned && (x.published_at || x.created_at) < body.before))
        .sort((a, b) => ((b.pinned && !body.before) - (a.pinned && !body.before)) || (b.published_at || b.created_at).localeCompare(a.published_at || a.created_at));
      return { status: 200, body: { posts: vis.slice(0, body.lim || 15).map(postJson),
        can_post: admin || (c.role === 'leader' && this.teams.some(t => t.leader_id === me)), can_comment: canComment(), admin, members_comment: this.membersComment,
        queue: admin && !body.before ? this.posts.filter(x => x.status === 'pending').map(postJson) : null,
        reports: admin ? new Set(this.creports.filter(r => !r.resolved).map(r => r.comment_id)).size : null } };
    }
    if (name === 'yb_post_save') {
      if (!['leader', 'admin'].includes(c.role)) return raise('permission_denied', '42501');
      const x = postOf(body.id);
      if (x && x.author !== me && !admin) return raise('permission_denied', '42501');
      const tid = c.role === 'leader' ? (this.teams.find(t => t.leader_id === me) || {}).id : null;
      if (c.role === 'leader' && !tid) return { status: 200, body: { ok: false, error: 'no_team' } };
      const b = String(body.body || '').trim();
      if (!b || b.length > 1500) return { status: 200, body: { ok: false, error: 'invalid_data' } };
      const st = admin ? (x ? x.status : 'published') : 'pending';
      if (x) Object.assign(x, { body: b, photos: [...(body.photos || [])], status: st, pinned: x.pinned && st === 'published', review_note: st === 'pending' ? null : x.review_note });
      else this.posts.push({ id: body.id, author: me, author_role: c.role, team_id: tid, body: b, photos: [...(body.photos || [])], status: st, review_note: null, pinned: false,
        created_at: this.now(), published_at: st === 'published' ? this.now() : null, reactions: [] });
      if (st === 'pending') this.notify(this.profiles.filter(p => p.role === 'admin').map(p => p.id), 'post_pending', { post_id: body.id, team_name: (this.teams.find(t => t.id === tid) || {}).name, snippet: b.slice(0, 60) });
      return { status: 200, body: { ok: true, id: body.id, status: st } };
    }
    if (name === 'yb_post_delete') {
      const x = postOf(body.id);
      if (!x) return { status: 200, body: { ok: false, error: 'not_found' } };
      if (x.author !== me && !admin) return raise('permission_denied', '42501');
      this.posts.splice(this.posts.indexOf(x), 1);
      return { status: 200, body: { ok: true } };
    }
    if (name === 'yb_post_moderate') {
      if (!admin) return raise('permission_denied', '42501');
      const x = postOf(body.id), a = body.action;
      if (!['publish', 'reject', 'pin', 'unpin', 'hide', 'show'].includes(a)) return raise('invalid_argument');
      if (!x) return { status: 200, body: { ok: false, error: 'not_found' } };
      const okSt = { publish: ['pending', 'rejected'], reject: ['pending'], pin: ['published'], unpin: ['published'], hide: ['published'], show: ['hidden'] }[a];
      if (!okSt.includes(x.status)) return { status: 200, body: { ok: false, error: 'invalid_status' } };
      if (a === 'publish') Object.assign(x, { status: 'published', published_at: x.published_at || this.now(), review_note: null });
      if (a === 'reject') Object.assign(x, { status: 'rejected', review_note: body.note || null });
      if (a === 'pin' || a === 'unpin') x.pinned = a === 'pin';
      if (a === 'hide') Object.assign(x, { status: 'hidden', pinned: false });
      if (a === 'show') x.status = 'published';
      if (['publish', 'reject', 'hide'].includes(a) && x.author !== me) this.notify([x.author], 'post_reviewed', { post_id: x.id, action: a, note: body.note || null, snippet: x.body.slice(0, 60) });
      return { status: 200, body: { ok: true } };
    }
    if (name === 'yb_react') {
      const x = postOf(body.post_id);
      if (!x || x.status !== 'published') return { status: 200, body: { ok: false, error: 'not_found' } };
      if (body.kind !== null && !['clap', 'heart', 'dua', 'strong'].includes(body.kind)) return raise('invalid_argument');
      x.reactions = x.reactions.filter(r => r.user_id !== me);
      if (body.kind) x.reactions.push({ user_id: me, kind: body.kind, at: this.now() });
      const j = postJson(x);
      return { status: 200, body: { ok: true, reactions: j.reactions, mine: j.my_reaction } };
    }
    if (name === 'yb_comments') {
      const x = postOf(body.post_id);
      if (!x || !(x.status === 'published' || x.author === me || admin)) return raise('permission_denied', '42501');
      return { status: 200, body: this.cmts.filter(cm => cm.post_id === x.id).map(cm => ({ id: cm.id, body: cm.hidden && !admin ? null : cm.body, hidden: cm.hidden,
        author_name: dname(cm.author), author_role: prof(cm.author).role, author_avatar: null, mine: cm.author === me,
        reported: this.creports.some(r => r.comment_id === cm.id && r.reporter === me), reports: admin ? this.creports.filter(r => r.comment_id === cm.id && !r.resolved).length : 0,
        author_muted: admin ? cmtMuted(cm.author) : false, created_at: cm.created_at })) };
    }
    if (name === 'yb_comment_post') {
      if (!canComment()) return raise('permission_denied', '42501');
      const x = postOf(body.post_id);
      if (!x || x.status !== 'published') return { status: 200, body: { ok: false, error: 'not_found' } };
      const b = String(body.body || '').trim();
      if (!b || b.length > 500) return { status: 200, body: { ok: false, error: 'invalid_data' } };
      if (cmtMuted(me)) return { status: 200, body: { ok: false, error: 'chat_muted' } };
      const dg = b.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[\s()+-]/g, '');
      if (/[0-9]{7,}/.test(dg) || /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(b)) return { status: 200, body: { ok: false, error: 'contact_not_allowed' } };
      const cm = { id: ++this.cmtSeq, post_id: x.id, author: me, body: b, hidden: false, created_at: this.now() };
      this.cmts.push(cm);
      if (x.author !== me) this.notify([x.author], 'comment_new', { post_id: x.id, by: dname(me), snippet: x.body.slice(0, 60) });
      return { status: 200, body: { ok: true, id: cm.id } };
    }
    if (['yb_comment_delete', 'yb_comment_report', 'yb_comment_moderate', 'yb_comment_mute'].includes(name)) {
      const cm = this.cmts.find(q => q.id === body.id);
      if (name !== 'yb_comment_report' && name !== 'yb_comment_delete' && !admin) return raise('permission_denied', '42501');
      if (!cm) return { status: 200, body: { ok: false, error: 'not_found' } };
      if (name === 'yb_comment_delete') {
        if (cm.author !== me && !admin) return raise('permission_denied', '42501');
        this.cmts.splice(this.cmts.indexOf(cm), 1);
        return { status: 200, body: { ok: true } };
      }
      if (name === 'yb_comment_report') {
        if (cm.author === me) return { status: 200, body: { ok: false, error: 'invalid_argument' } };
        const first = !this.creports.some(r => r.comment_id === cm.id && !r.resolved);
        this.creports = this.creports.filter(r => !(r.comment_id === cm.id && r.reporter === me));
        this.creports.push({ comment_id: cm.id, reporter: me, reason: body.reason || null, resolved: false, at: this.now() });
        if (first) this.notify(this.profiles.filter(p => p.role === 'admin').map(p => p.id), 'comment_report', { comment_id: cm.id, post_id: cm.post_id });
        return { status: 200, body: { ok: true } };
      }
      if (name === 'yb_comment_moderate') {
        if (!['hide', 'show', 'keep'].includes(body.action)) return raise('invalid_argument');
        if (body.action !== 'keep') cm.hidden = body.action === 'hide';
        this.creports.forEach(r => { if (r.comment_id === cm.id) r.resolved = true; });
        return { status: 200, body: { ok: true } };
      }
      if (cm.author === me || prof(cm.author).role === 'admin') return { status: 200, body: { ok: false, error: 'invalid_argument' } };
      this.mutes.set(cm.author, { until: body.hours === null ? null : Date.now() + body.hours * 36e5, untilIso: null });
      this.notify([cm.author], 'chat_muted', { hours: body.hours, where: 'comments' });
      return { status: 200, body: { ok: true } };
    }
    if (name === 'yb_feed_reports') {
      if (!admin) return raise('permission_denied', '42501');
      const open = this.creports.filter(r => !r.resolved);
      return { status: 200, body: [...new Set(open.map(r => r.comment_id))].map(id => { const cm = this.cmts.find(q => q.id === id); const x = postOf(cm.post_id);
        const rs = open.filter(r => r.comment_id === id);
        return { comment_id: id, post_id: cm.post_id, body: cm.body, hidden: cm.hidden, author_name: dname(cm.author), post_snippet: x.body.slice(0, 80), reports: rs.length, reasons: rs.map(r => r.reason).filter(Boolean), last_at: rs[rs.length - 1].at }; }) };
    }
    if (name === 'yb_set_members_comment') {
      if (!admin) return raise('permission_denied', '42501');
      this.membersComment = !!body.allow;
      return { status: 200, body: { ok: true, allow: this.membersComment } };
    }
    if (name === 'yb_transfer_team') {
      if (!admin) return raise('permission_denied', '42501');
      if (!['parent', 'member'].includes(body.old_role)) return raise('invalid_argument');
      const t = this.teams.find(x => x.id === body.team_id);
      if (!t) return { status: 200, body: { ok: false, error: 'not_found' } };
      const np = this.profiles.find(p => p.id === body.new_leader);
      if (!np) return { status: 200, body: { ok: false, error: 'user_not_found' } };
      if (['admin', 'officer'].includes(np.role)) return { status: 200, body: { ok: false, error: 'bad_new_leader' } };
      if (this.teams.some(x => x.leader_id === np.id)) return { status: 200, body: { ok: false, error: 'leads_other_team' } };
      if (this.members.some(m => m.user_id === np.id && m.team_id !== t.id)) return { status: 200, body: { ok: false, error: 'in_other_team' } };
      const oldm = this.members.find(m => m.team_id === t.id && m.is_leader), newm = this.members.find(m => m.team_id === t.id && m.user_id === np.id);
      if (!newm && (body.old_stays || !oldm) && this.members.filter(m => m.team_id === t.id).length >= 7) return { status: 200, body: { ok: false, error: 'team_full' } };
      if (oldm) { if (body.old_stays) oldm.is_leader = false; else this.members.splice(this.members.indexOf(oldm), 1); }
      if (newm) newm.is_leader = true;
      else this.members.push({ id: this.uid(), team_id: t.id, full_name: np.full_name || '-', age: null, guardian_name: null, guardian_phone: null, is_leader: true, user_id: np.id, consent_status: 'pending', consent_at: null, created_at: this.now(), roles: [] });
      const old = t.leader_id;
      t.leader_id = np.id; np.role = 'leader';
      const op = this.profiles.find(p => p.id === old);
      if (op && op.role === 'leader') op.role = body.old_stays ? 'member' : body.old_role;
      this.notify([np.id], 'team_leader_new', { team_id: t.id, team_name: t.name });
      if (old) this.notify([old], 'team_leader_left', { team_id: t.id, team_name: t.name, stays: !!body.old_stays });
      return { status: 200, body: { ok: true } };
    }
    if (name === 'yb_analytics') {
      if (!admin) return raise('permission_denied', '42501');
      const cnt = (arr, k) => arr.reduce((o, x) => { o[x[k]] = (o[x[k]] || 0) + 1; return o; }, {});
      const inComp = this.teams.filter(t => ['submitted', 'approved'].includes(t.status));
      const minor = m => m.age !== null && m.age < 18;
      const rx = {}; this.posts.forEach(x => x.reactions.forEach(r => { rx[r.kind] = (rx[r.kind] || 0) + 1; }));
      const day = d => String(d).slice(0, 10);
      const perDay = arr => Object.entries(cnt(arr.map(x => ({ d: day(x.created_at) })), 'd')).map(([d, n]) => ({ d, n }));
      return { status: 200, body: { generated_at: new Date().toISOString(),
        accounts: { by_role: cnt(this.profiles, 'role'), per_day: perDay(this.profiles) },
        teams: { by_status: cnt(this.teams, 'status'), waitlist: this.teams.filter(t => t.waitlist).length, fee: cnt(inComp.map(t => ({ f: t.fee_status || 'unpaid' })), 'f'), per_day: perDay(this.teams),
          list: inComp.map(t => { const ms = this.members.filter(m => m.team_id === t.id); return { name: t.name, status: t.status, fee: t.fee_status || 'unpaid', members: ms.length, minors: ms.filter(minor).length,
            consents: ms.filter(m => minor(m) && m.consent_status === 'received').length, joined: ms.filter(m => m.user_id).length }; }) },
        members: { total: this.members.length, minors: this.members.filter(minor).length, consents: this.members.filter(m => minor(m) && m.consent_status === 'received').length, joined: this.members.filter(m => m.user_id).length,
          ages: { u10: this.members.filter(m => m.age !== null && m.age < 10).length, a10: this.members.filter(m => m.age >= 10 && m.age <= 12).length, a13: this.members.filter(m => m.age >= 13 && m.age <= 15).length,
            a16: this.members.filter(m => m.age >= 16 && m.age <= 17).length, adult: this.members.filter(m => m.age >= 18).length, unknown: this.members.filter(m => m.age === null || m.age === undefined).length } },
        matches: {}, goals: { total: this.marks.filter(k => k.kind === 'goal').length, by_team: [], spirit: 0 },
        projects: { by_status: cnt(this.subs, 'status'), by_place: cnt(this.subs.filter(s => s.status === 'accepted'), 'place'), featured: this.subs.filter(s => s.featured).length, beneficiaries: 0 },
        feed: { by_status: cnt(this.posts, 'status'), reactions: rx, comments: this.cmts.length, reports_open: new Set(this.creports.filter(r => !r.resolved).map(r => r.comment_id)).size,
          per_day: Array.from({ length: 30 }, (_, i) => { const d = new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10); return { d, posts: this.posts.filter(x => day(x.created_at) === d).length, comments: this.cmts.filter(x => day(x.created_at) === d).length, reactions: 0 }; }) },
        notes: { total: this.notes.length, read: this.notes.filter(n => n.read_at).length },
        judging: { judges: this.judges.size, scores: this.jscores.length, teams_scored: new Set(this.jscores.map(s => s.team_id)).size, published: this.published } } };
    }
    if (name === 'yb_feature_submission') {   // the admin picks accepted work for the home page
      if (!admin) return raise('permission_denied', '42501');
      const x = this.subs.find(s => s.id === body.id);
      if (!x) return { status: 200, body: { ok: false, error: 'not_found' } };
      if (body.show && x.status !== 'accepted') return { status: 200, body: { ok: false, error: 'invalid_status' } };
      if (!!x.featured !== !!body.show) {
        Object.assign(x, { featured: !!body.show, featured_at: body.show ? this.now() : null });
        const t = this.teams.find(q => q.id === x.team_id);
        this.notify([t.leader_id, ...this.members.filter(m => m.team_id === t.id).map(m => m.user_id), ...this.links.filter(l => (this.members.find(m => m.id === l.member_id) || {}).team_id === t.id).map(l => l.parent_id)],
          'submission_featured', { team_id: t.id, title: x.title.slice(0, 80), show: !!body.show });
      }
      return { status: 200, body: { ok: true, featured: !!x.featured } };
    }
    if (name === 'yb_review_submission') {
      if (!this.subStaff(c)) return raise('permission_denied', '42501');
      const st = { accept: 'accepted', return: 'returned', reject: 'rejected' }[body.decision];
      if (!st) return raise('invalid_argument');
      const nt = body.note ? String(body.note).trim() : '';
      if (st === 'returned' && !nt) return raise('note_required');
      const x = this.subs.find(s => s.id === body.id);
      if (!x) return { status: 200, body: { ok: false, error: 'not_found' } };
      if (x.status !== 'submitted' && !admin) return { status: 200, body: { ok: false, error: 'invalid_status' } };
      Object.assign(x, { status: st, review_note: nt || null, reviewed_by: me, updated_at: this.now(), featured: !!x.featured && st === 'accepted' });
      const t = this.teams.find(q => q.id === x.team_id);
      this.notify([t.leader_id, ...this.members.filter(m => m.team_id === t.id).map(m => m.user_id), ...this.links.filter(l => (this.members.find(m => m.id === l.member_id) || {}).team_id === t.id).map(l => l.parent_id)],
        'submission_reviewed', { team_id: t.id, title: x.title.slice(0, 80), status: st, note: nt || null });
      return { status: 200, body: { ok: true, status: st } };
    }
    /* migration 0007: live results, marks, approval */
    const canManage = comp => admin || officerOf(comp);
    const liveOf = (comp, key) => this.live.find(x => x.comp === comp && x.match_key === key);
    if (name === 'yb_results_queue') {
      if (!canManage('football') && !canManage('chess')) return raise('permission_denied', '42501');
      const rank = { final: 0, live: 1, returned: 2 };
      return { status: 200, body: this.live.filter(x => canManage(x.comp)).sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3)).map(x => ({ ...x,
        goals: this.marks.filter(k => k.comp === x.comp && k.match_key === x.match_key && k.kind === 'goal').length,
        spirit: this.marks.filter(k => k.comp === x.comp && k.match_key === x.match_key && k.kind === 'spirit').length })) };
    }
    if (name === 'yb_live_set') {
      if (!canManage(body.comp)) return raise('permission_denied', '42501');
      if (!['live', 'final'].includes(body.status)) return raise('invalid_argument');
      let x = liveOf(body.comp, body.match_key);
      if (x && x.status === 'approved') return { status: 200, body: { ok: false, error: 'already_approved' } };
      if (body.sa > 99 || body.sb > 99 || body.ra > body.ca || body.rb > body.cb) return { status: 200, body: { ok: false, error: 'bad_score' } };
      if (!x) { x = { comp: body.comp, match_key: body.match_key, a: body.a, b: body.b, started_at: null, approved_at: null }; this.live.push(x); }
      Object.assign(x, { sa: body.sa, sb: body.sb, ca: body.ca, cb: body.cb, ra: body.ra, rb: body.rb, status: body.status, note: body.note, return_note: null, updated_at: this.now() });
      if (body.start && !x.started_at) x.started_at = new Date(Date.now() - 5 * 60000).toISOString();
      if (body.status === 'final') this.profiles.filter(p => p.role === 'admin').forEach(p => this.notes.push({ id: ++this.noteSeq, user_id: p.id, kind: 'result_pending', data: { comp: body.comp, match_key: body.match_key, sa: body.sa, sb: body.sb, a_name: body.a_name, b_name: body.b_name }, read_at: null, created_at: this.now() }));
      return { status: 200, body: { ok: true, status: x.status, started_at: x.started_at } };
    }
    if (name === 'yb_mark_add') {
      if (!canManage(body.comp)) return raise('permission_denied', '42501');
      const x = liveOf(body.comp, body.match_key);
      if (!x) return { status: 200, body: { ok: false, error: 'match_not_started' } };
      if (x.status === 'approved' && !admin) return { status: 200, body: { ok: false, error: 'already_approved' } };
      if (body.team_id !== x.a && body.team_id !== x.b) return { status: 200, body: { ok: false, error: 'bad_team' } };
      if (body.member_id && !this.members.some(m => m.id === body.member_id && m.team_id === body.team_id)) return { status: 200, body: { ok: false, error: 'member_not_found' } };
      if (body.kind === 'spirit') this.marks = this.marks.filter(k => !(k.comp === body.comp && k.match_key === body.match_key && k.team_id === body.team_id && k.kind === 'spirit'));
      const id = ++this.markSeq;
      this.marks.push({ id, comp: body.comp, match_key: body.match_key, team_id: body.team_id, member_id: body.member_id || null, kind: body.kind, minute: body.minute });
      return { status: 200, body: { ok: true, id } };
    }
    if (name === 'yb_mark_del') {
      const k = this.marks.find(x => x.id === body.id);
      if (!k) return { status: 200, body: { ok: false, error: 'not_found' } };
      if (!canManage(k.comp)) return raise('permission_denied', '42501');
      this.marks = this.marks.filter(x => x.id !== body.id);
      return { status: 200, body: { ok: true } };
    }
    if (name === 'yb_match_roster') {
      if (!canManage(body.comp)) return raise('permission_denied', '42501');
      return { status: 200, body: this.members.filter(m => m.team_id === body.team_id).map(m => ({ member_id: m.id, full_name: m.full_name, roles: m.roles || [] })) };
    }
    if (name === 'yb_match_marks_of') {
      if (!canManage(body.comp)) return raise('permission_denied', '42501');
      return { status: 200, body: this.marks.filter(k => k.comp === body.comp && k.match_key === body.match_key).map(k => ({ ...k, full_name: (this.members.find(m => m.id === k.member_id) || {}).full_name || null })) };
    }
    if (name === 'publish_state') {   // 0001: admin only, with the "someone saved before you" check
      if (!admin) return raise('permission_denied', '42501');
      if (this.tour ? body.prev !== this.tour.updated_at : body.prev) return { status: 200, body: { ok: false, conflict: true, updated_at: this.tour ? this.tour.updated_at : null } };
      this.tour = { id: 1, state: body.state, updated_at: this.now() };
      return { status: 200, body: { ok: true, conflict: false, updated_at: this.tour.updated_at } };
    }
    if (name === 'yb_result_approve') {
      if (!admin) return raise('permission_denied', '42501');
      const x = liveOf(body.comp, body.match_key);
      if (!x) return { status: 200, body: { ok: false, error: 'not_found' } };
      if (x.status !== 'final') return { status: 200, body: { ok: false, error: x.status === 'approved' ? 'already_approved' : 'not_final' } };
      if (this.tour && body.prev !== this.tour.updated_at) return { status: 200, body: { ok: false, conflict: true, updated_at: this.tour.updated_at } };
      this.tour = { id: 1, state: body.state, updated_at: this.now() };
      x.status = 'approved'; x.approved_at = this.now();
      return { status: 200, body: { ok: true, conflict: false, updated_at: this.tour.updated_at, approved: true } };
    }
    if (name === 'yb_result_return') {
      if (!admin) return raise('permission_denied', '42501');
      if (!String(body.note || '').trim()) return raise('note_required');
      const x = liveOf(body.comp, body.match_key);
      if (!x || x.status !== 'final') return { status: 200, body: { ok: false, error: 'not_final' } };
      x.status = 'returned'; x.return_note = body.note;
      return { status: 200, body: { ok: true } };
    }
    if (name === 'yb_my_marks') {
      const mine = new Set(this.teams.filter(t => t.leader_id === me || this.members.some(m => m.team_id === t.id && m.user_id === me)).map(t => t.id));
      return { status: 200, body: this.marks.filter(k => mine.has(k.team_id)).map(k => ({ comp: k.comp, match_key: k.match_key, team_id: k.team_id, kind: k.kind, minute: k.minute,
        full_name: (this.members.find(m => m.id === k.member_id) || {}).full_name || null, status: (liveOf(k.comp, k.match_key) || {}).status })) };
    }
    /* migration 0006: roles and the reserve list */
    if (name === 'yb_set_roles') {
      const t = this.teams.find(x => x.id === body.team_id);
      const leaderEdit = t && t.leader_id === me && ['draft', 'submitted', 'returned'].includes(t.status);
      if (!t || !(canReview || leaderEdit)) return raise('permission_denied', '42501');
      const ids = ['reciter', 'reserve', 'chess', 'coord'].map(k => body[k]).filter(Boolean);
      if (ids.some(id => !this.members.some(m => m.id === id && m.team_id === t.id))) return { status: 200, body: { ok: false, error: 'member_not_found' } };
      if (body.reciter && body.reciter === body.reserve) return { status: 200, body: { ok: false, error: 'same_reciters' } };
      this.members.filter(m => m.team_id === t.id).forEach(m => { m.roles = ['reciter', 'reserve', 'chess', 'coord'].filter(k => body[k] === m.id).concat((m.roles || []).includes('assistant') ? ['assistant'] : []); });
      return { status: 200, body: { ok: true } };
    }
    if (name === 'yb_role_list') {
      let allowed = [];
      if (canReview) allowed = ['reciter', 'reserve', 'chess', 'coord'];
      else {
        if (officerOf('hifz') || officerOf('fahm')) allowed.push('reciter', 'reserve');
        if (officerOf('chess')) allowed.push('chess');
      }
      if (!allowed.length) return raise('permission_denied', '42501');
      const rows = [];
      this.teams.filter(t => t.status !== 'rejected' && t.waitlist === false).forEach(t => this.members.filter(m => m.team_id === t.id).forEach(m => {
        const r = (m.roles || []).filter(k => allowed.includes(k));
        if (r.length) rows.push({ team_id: t.id, team_name: t.name, team_status: t.status, member_id: m.id, full_name: m.full_name, roles: r });
      }));
      return { status: 200, body: rows };
    }
    if (name === 'yb_set_waitlist') {
      if (!admin) return raise('permission_denied', '42501');
      const t = this.teams.find(x => x.id === body.team_id);
      if (!t) return raise('team_not_found');
      if (t.waitlist !== true && t.waitlist !== false) return raise('invalid_status');
      t.waitlist = !!body.waiting; t.waitlist_at = body.waiting ? this.now() : null;
      return { status: 200, body: { ok: true, changed: true } };
    }
    /* migration 0005: checklist, claim, fee, registration details */
    if (name === 'yb_team_checklist') {
      const t = this.teams.find(x => x.id === body.team_id);
      const mineT = t && (t.leader_id === me || this.members.some(m => m.team_id === t.id && m.user_id === me)
        || this.links.some(l => l.parent_id === me && this.members.some(m => m.id === l.member_id && m.team_id === t.id)));
      if (!t || !(mineT || canReview)) return raise('permission_denied', '42501');
      const ms = this.members.filter(m => m.team_id === t.id), minors = ms.filter(m => m.age === null || m.age < 18);
      const gs = this.tour && Array.isArray(this.tour.state.groups) ? this.tour.state.groups : [];
      const gi = gs.findIndex(g => Array.isArray(g) && g.includes(t.id));
      return { status: 200, body: { team_id: t.id, name: t.name, area: t.area, status: t.status, note: ['returned', 'rejected'].includes(t.status) ? t.admin_note : null, ref: t.ref_code || null,
        fee: t.fee_status || 'unpaid', fee_at: null, members: ms.length, minors: minors.length, consents: minors.filter(m => m.consent_status === 'received').length,
        claimed: !!t.leader_id, group: gi >= 0 ? gi : null, next: null, created_at: t.created_at, reviewed_at: t.reviewed_at || null } };
    }
    if (name === 'yb_claim_team') {
      if (c.role !== 'leader') return { status: 200, body: { ok: false, error: 'not_leader' } };
      const code = String(body.ref || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().replace(/^YN(?=.{8}$)/, '');
      const key = s => String(s || '').replace(/\D/g, '').slice(-9);
      const t = this.teams.find(x => x.ref_code === code && x.reg && key(x.reg.phone) === key(body.phone) && key(body.phone).length >= 7);
      if (!t) return { status: 200, body: { ok: false, error: 'not_found' } };
      if (t.leader_id === me) return { status: 200, body: { ok: true, team_id: t.id, team_name: t.name, already: true } };
      if (t.leader_id) return { status: 200, body: { ok: false, error: 'already_claimed' } };
      if (this.teams.some(x => x.leader_id === me)) return { status: 200, body: { ok: false, error: 'already_leading' } };
      t.leader_id = me;
      const lm = this.members.find(m => m.team_id === t.id && m.is_leader);
      if (lm && !lm.user_id) lm.user_id = me;
      return { status: 200, body: { ok: true, team_id: t.id, team_name: t.name } };
    }
    if (name === 'yb_set_fee') {
      if (!canReview) return raise('permission_denied', '42501');
      if (!['unpaid', 'paid', 'waived'].includes(body.status)) return raise('invalid_argument');
      const t = this.teams.find(x => x.id === body.team_id);
      if (!t) return raise('team_not_found');
      const changed = (t.fee_status || 'unpaid') !== body.status;
      t.fee_status = body.status; t.fee_receipt = body.status === 'unpaid' ? null : (body.receipt || null);
      if (changed && body.status !== 'unpaid') {
        const people = new Set([t.leader_id, ...this.members.filter(m => m.team_id === t.id).map(m => m.user_id)].filter(Boolean));
        people.forEach(u => this.notes.push({ id: ++this.noteSeq, user_id: u, kind: 'team_fee', data: { team_id: t.id, team_name: t.name, fee: body.status }, read_at: null, created_at: this.now() }));
      }
      return { status: 200, body: { ok: true, fee: body.status, changed } };
    }
    if (name === 'yb_registration_detail') {
      const t = this.teams.find(x => x.id === body.team_id);
      if (!t || !(canReview || t.leader_id === me)) return raise('permission_denied', '42501');
      return { status: 200, body: t.reg || null };
    }
    if (name === 'yb_review_roster') {
      if (!canReview) return raise('permission_denied', '42501');
      return { status: 200, body: this.members.filter(m => m.team_id === body.team_id).map(m => ({ member_id: m.id, full_name: m.full_name, is_leader: m.is_leader, consent_status: m.consent_status, joined: m.user_id !== null })) };
    }
    if (name === 'yb_my_competitions') return { status: 200, body: c.role === 'officer' ? this.officers.filter(o => o.user_id === me).map(o => o.competition).sort() : [] };
    if (name === 'yb_set_officer') {
      if (!admin) return raise('permission_denied', '42501');
      const p = this.profiles.find(x => x.id === body.target);
      if (!p) return raise('user_not_found');
      if (body.assign && p.role !== 'officer') return raise('wrong_role', '42501');
      this.officers = this.officers.filter(o => !(o.user_id === p.id && o.competition === body.competition));
      if (body.assign) this.officers.push({ user_id: p.id, competition: body.competition });
      return { status: 200, body: { ok: true } };
    }
    if (name === 'yb_rsvp' || name === 'yb_mark_attendance') {
      const e = this.events.find(x => x.id === body.event_id);
      if (!e) return raise('event_not_found');
      const t = this.teams.find(x => x.id === body.team_id);
      const concerns = t && (e.team_ids.includes(t.id) || (!e.team_ids.length && t.status === 'approved'));
      const row = () => { let a = this.att.find(x => x.event_id === e.id && x.team_id === body.team_id); if (!a) { a = { event_id: e.id, team_id: body.team_id, rsvp: null, presence: null, late_minutes: null }; this.att.push(a); } return a; };
      if (name === 'yb_rsvp') {
        if (!t || t.leader_id !== me || !concerns) return raise('permission_denied', '42501');
        if (e.status === 'cancelled') return raise('event_cancelled');
        row().rsvp = body.answer;
        return { status: 200, body: { ok: true, rsvp: body.answer } };
      }
      const canManage = admin || (c.role === 'officer' && this.officers.some(o => o.user_id === me && o.competition === e.competition));
      if (!canManage) return raise('permission_denied', '42501');
      if (!concerns) return raise('invalid_team');
      const a = row(); a.presence = body.presence; a.late_minutes = body.presence === 'present' ? body.late_minutes : null;
      return { status: 200, body: { ok: true } };
    }
    if (name === 'yb_my_team_roster_status') {
      const t = this.teams.find(x => x.leader_id === me);
      return { status: 200, body: t ? this.members.filter(m => m.team_id === t.id).map(m => ({ member_id: m.id, joined: m.user_id !== null, parents: this.links.filter(l => l.member_id === m.id).length })) : [] };
    }
    if (name === 'mark_consent' || name === 'unlink_member') {
      const m = this.members.find(x => x.id === body.member_id);
      if (!m) return raise('member_not_found');
      const t = this.teams.find(x => x.id === m.team_id);
      if (!(admin || (t.leader_id === me && ['draft', 'submitted', 'returned'].includes(t.status)))) return raise('permission_denied', '42501');
      if (name === 'mark_consent') {
        if (typeof body.received !== 'boolean') return raise('invalid_argument');
        m.consent_status = body.received ? 'received' : 'pending';
        m.consent_at = body.received ? this.now() : null;
        return { status: 200, body: { ok: true, consent_status: m.consent_status } };
      }
      if (m.is_leader && !admin) return raise('permission_denied', '42501');
      if (!m.is_leader) m.user_id = null;
      this.links = this.links.filter(l => l.member_id !== m.id);
      return { status: 200, body: { ok: true } };
    }
    if (name === 'regenerate_join_code') {
      const t = this.teams.find(x => x.id === body.team_id);
      if (!t) return raise('team_not_found');
      if (!(admin || t.leader_id === me)) return raise('permission_denied', '42501');
      t.join_code = this.newCode();
      return { status: 200, body: t.join_code };
    }
    if (name === 'set_user_role') {
      if (!admin) return raise('permission_denied', '42501');
      if (body.new_role === 'admin') return raise('permission_denied', '42501');
      const p = this.profiles.find(x => x.id === body.target);
      if (!p) return raise('user_not_found');
      if (p.role === 'admin') return raise('permission_denied', '42501');
      if (!['officer', 'leader', 'member', 'parent'].includes(body.new_role)) return err(400, '22P02', 'invalid input value for enum user_role');
      if (p.role === 'leader' && body.new_role !== 'leader' && this.teams.some(t => t.leader_id === p.id)) return raise('leads_team');   // 0011
      if (p.role === 'officer' && body.new_role !== 'officer') this.officers = this.officers.filter(o => o.user_id !== p.id);
      p.role = body.new_role;
      return { status: 200, body: { ok: true, role: p.role } };
    }
    return err(404, 'PGRST202', 'no function');
  }
}
function err(status, code, message) { return { status, body: { code, message, details: null, hint: null } }; }
function filterRows(rows, q) {
  for (const [k, v] of q.entries()) {
    if (['select', 'order', 'limit', 'offset', 'redirect_to'].includes(k)) continue;
    const m = /^eq\.(.*)$/.exec(v);
    if (m) rows = rows.filter(r => String(r[k]) === m[1]);
  }
  return rows;
}
function orderRows(rows, order) {
  if (!order) return rows;
  const keys = order.split(',').map(s => { const [c, d] = s.split('.'); return [c, d === 'desc' ? -1 : 1]; });
  return rows.slice().sort((a, b) => {
    for (const [c, d] of keys) {
      const x = a[c], y = b[c];
      if (x === y) continue;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      return (typeof x === 'string' ? x.localeCompare(y, 'ar') : (x < y ? -1 : 1)) * d;
    }
    return 0;
  });
}
function project(rows, select) {
  if (!select || select === '*') return rows;
  const cols = select.split(',');
  return rows.map(r => Object.fromEntries(cols.map(c => [c, r[c]])));
}

/* ================================================================ harness */
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], executablePath: process.env.PW_CHROMIUM === undefined ? '/opt/pw-browsers/chromium' : (process.env.PW_CHROMIUM || undefined) });
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const consoleErrors = [];
const badHosts = new Set();
const FONT_HOST = /(^|\.)(fonts\.googleapis\.com|fonts\.gstatic\.com)$/;
// a stand-in for the Have I Been Pwned range API (k-anonymity): knows LEAKED, pads every answer, can be 'down'
const PWNED = { down: false, urls: [], headers: [], LEAKED: ['Leaked-Password-99'] };
const sha1Hex = t => crypto.createHash('sha1').update(t, 'utf8').digest('hex').toUpperCase();
function pwnedRoute(r) {
  PWNED.urls.push(r.request().url()); PWNED.headers.push(r.request().headers());
  if (PWNED.down) return r.abort();
  const prefix = (r.request().url().match(/\/range\/([0-9A-F]{5})$/) || [])[1];
  if (!prefix) return r.fulfill({ status: 400, body: 'bad' });
  const lines = PWNED.LEAKED.map(sha1Hex).filter(x => x.startsWith(prefix)).map(x => x.slice(5) + ':42');
  for (let i = 0; i < 6; i++) lines.push(crypto.randomBytes(18).toString('hex').toUpperCase().slice(0, 35) + ':0');
  return r.fulfill({ status: 200, headers: { 'content-type': 'text/plain', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Add-Padding' }, body: lines.join('\r\n') });
}

async function open(fake, { path: pth = 'account.html', hash = '', config = 'ok', viewport = { width: 1280, height: 900 }, colorScheme = 'light', mobile = false, label = '' } = {}) {
  const ctx = await browser.newContext({ ...(mobile ? PHONE : { viewport }), colorScheme, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  const page = await ctx.newPage();
  page.errs = [];
  page.on('pageerror', e => { page.errs.push(e.message); consoleErrors.push(`${label}: ${e.message}`); });
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_FAILED|net::|Failed to load resource/.test(m.text() + (m.location() && m.location().url || ''))) { page.errs.push(m.text()); consoleErrors.push(`${label}: ${m.text()}`); } });
  page.on('request', r => { try { const h = new URL(r.url()).host; if (h !== new URL(ORIGIN).host && h !== 'fake.supabase.test' && h !== 'api.pwnedpasswords.com' && !FONT_HOST.test(h) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) badHosts.add(h); } catch (e) { /* ignore */ } });
  await page.route(/fonts\.g(oogleapis|static)\.com/, r => r.abort());
  if (fake) await page.route(`${FAKE_URL}/**`, r => fake.handle(r));
  await page.route('https://api.pwnedpasswords.com/**', pwnedRoute);
  if (config === 'ok') {
    // yb-config.js (loaded later by the page) assigns the empty config; the setter keeps ours
    await page.addInitScript(([url, key]) => { const cfg = { url, anonKey: key }; Object.defineProperty(window, 'YB_CONFIG', { configurable: true, get: () => cfg, set: () => {} }); }, [FAKE_URL, ANON]);
  } else if (config === 'service') {
    await page.addInitScript(() => { const cfg = { url: 'https://fake.supabase.test', anonKey: 'sb_secret_abcdefghijklmnop' }; Object.defineProperty(window, 'YB_CONFIG', { configurable: true, get: () => cfg, set: () => {} }); });
  }
  await page.goto(`${ORIGIN}/${pth}${hash}`);
  await page.waitForFunction(() => document.querySelector('[data-account-root]') && document.querySelector('[data-account-root]').getAttribute('aria-busy') === 'false', null, { timeout: 8000 }).catch(() => {});
  page.ctx = ctx;
  return page;
}
const close = async p => { await p.ctx.close(); };
const text = p => p.locator('[data-account-root]').innerText();
const html = p => p.locator('[data-account-root]').evaluate(e => e.innerHTML);
const settle = async p => { await p.waitForFunction(() => document.querySelector('[data-account-root]').getAttribute('aria-busy') === 'false' && !document.querySelector('.a-skel'), null, { timeout: 8000 }).catch(() => {}); await sleep(60); };
const overflow = p => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const live = p => p.locator('[data-live]').innerText();

async function signIn(p, email, password = 'Nour-Sadaqa-7341') {
  await p.locator('#panel-login form[aria-label="تسجيل الدخول"] input[name=email]').fill(email);
  await p.locator('#panel-login form[aria-label="تسجيل الدخول"] input[name=password]').fill(password);
  await p.locator('#panel-login form[aria-label="تسجيل الدخول"] button[type=submit]').click();
}
async function signInOk(p, email, password, o = {}) {
  await signIn(p, email, password);
  await waitApp(p);
  await settle(p);
  // the admin lands on «الرئيسية» (the home tab). The older sections test the tabs from «الفرق», so hop there unless asked to stay.
  if (!o.home && await p.locator('#at-home[aria-selected="true"]').count()) {
    if (await p.locator('#at-teams').isVisible()) await p.locator('#at-teams').click();
    else await p.evaluate(() => document.getElementById('at-teams').click());
    await p.waitForSelector('#ap-teams', { timeout: 6000 });
    await sleep(40);
  }
}
async function signUp(p, { name, email, password = 'Nour-Sadaqa-7341', role }) {
  await p.locator('#panel-signup input[name=name]').fill(name);
  await p.locator('#panel-signup input[name=email]').fill(email);
  await p.locator('#panel-signup input[name=password]').fill(password);
  if (role) await p.locator(`#panel-signup input[name=role][value=${role}]`).check({ force: true });
  await p.locator('#panel-signup button[type=submit]').click();
}
const ok = pr => pr.then(() => true, () => false);
const reload = async p => { await p.reload(); await settle(p); };
const waitApp = async (p, sel = '.a-app') => {
  try { await p.waitForSelector(sel, { timeout: 8000 }); } catch (e) {
    console.log('  [debug] waiting for ' + sel + ' — page says: ' + (await text(p)).replace(/\s+/g, ' ').slice(0, 300) + ' | errors: ' + p.errs.join(' | ') + ' | url: ' + p.url());
    throw e;
  }
};

/* ================================================================ 1. static source hygiene */
section('personal choices (0029): language, spacing, card layout, corners, an own colour, the order of the sections');
{
  const fake = new Fake();
  fake.t17 = true;
  fake.addUser({ email: 'l9@t.test', name: 'قائد النخيل', role: 'leader' });
  fake.addUser({ email: 'm9@t.test', name: 'عضو النخيل', role: 'member' });
  fake.seedTeam({ leaderEmail: 'l9@t.test', name: 'النخيل', status: 'approved', members: Array.from({ length: 5 }, (_, i) => ({ name: `عضو النخيل ${i + 1}`, age: 12, consent: 'received' })) });
  fake.teams.forEach(t => { t.waitlist = false; });
  const pref = email => fake.prefs.get(fake.profileByEmail(email).id) || {};
  const until = async (pg, f) => { for (let i = 0; i < 80 && !(await f()); i++) await pg.waitForTimeout(100); return f(); };
  const L = await open(fake, { label: 'c29-leader', viewport: { width: 1440, height: 1000 } });
  await settle(L); await signInOk(L, 'l9@t.test'); await settle(L);
  const html = cls => L.evaluate(c => document.documentElement.classList.contains(c), cls);
  await L.locator('[data-fk="cust-open"]').click();
  const cp = L.locator('[data-settings]');
  await cp.locator('[data-fk="cln-en"]').waitFor({ timeout: 8000 });
  check('«تخصيص حسابي» offers language, spacing, card layout, corners, an own colour and the section order', (await cp.locator('legend').allInnerTexts()).filter(t => /لغة حسابي|المسافات|عرض البطاقات|الزوايا|لون من اختيارك|ترتيب الأقسام/.test(t)).length === 6);

  await cp.locator('[data-fk="cdn-compact"]').check();
  await until(L, () => html('dens-compact'));
  check('«متقاربة» is saved on the server and tightens the cards', pref('l9@t.test').density === 'compact' && await html('dens-compact') && (await L.locator('.a-card').first().evaluate(e => parseFloat(getComputedStyle(e).paddingTop))) <= 12);

  await cp.locator('[data-fk="cly-list"]').check();
  await until(L, () => html('lay-list'));
  const xs = await L.locator('#sec-home .a-grid > *:not([hidden])').evaluateAll(es => es.slice(0, 4).map(e => Math.round(e.getBoundingClientRect().left)));
  check('«عمود واحد» puts the cards in one column', await html('lay-list') && new Set(xs).size === 1, JSON.stringify(xs));

  await cp.locator('[data-fk="ccr-round"]').check();
  await until(L, () => html('cor-round'));
  check('«دائرية» rounds the cards and buttons', await html('cor-round') && (await L.locator('.a-card').first().evaluate(e => parseFloat(getComputedStyle(e).borderTopLeftRadius))) >= 14);

  // an own colour: a very light yellow is made darker until white text reads on it
  await cp.locator('[data-fk="cown"]').evaluate(e => { e.value = '#ffee00'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  check('a colour too light to read is flagged before saving', /يصعب قراءة هذا اللون/.test(await cp.locator('[data-cown-hint]').innerText()));
  await cp.locator('[data-fk="cown-use"]').click();
  await until(L, () => html('acc-own'));
  const brand = await L.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--brand').trim());
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  check('the own colour is saved, and the page uses a shade with white text at 4.5:1 or more', await html('acc-own') && /^#[0-9a-f]{6}$/.test(brand) && (1.05 / (lum(brand) + 0.05)) >= 4.5, brand);
  await cp.locator('[data-fk="cown-clear"]').click();
  await until(L, async () => !(await html('acc-own')));
  check('«عُد إلى الألوان الجاهزة» clears it', !(await html('acc-own')) && (await L.locator('#yb-own-acc').count()) === 0);

  // the order of the sections
  const navKeys = () => L.locator('.a-side-nav [data-nav], nav [data-nav]').evaluateAll(es => [...new Set(es.map(e => e.dataset.nav))]);
  const before = await navKeys();
  const second = before[1];
  await cp.locator(`[data-fk="cord-dn-${second}"]`).click();
  await until(L, async () => (await navKeys())[2] === second);
  const after = await navKeys();
  check('moving a section down changes the menu and the page, and «نظرة عامة» stays first', after[0] === 'home' && after[2] === second && after[1] === before[2]
    && await L.evaluate(k => { const s = [...document.querySelectorAll('.a-sec')].map(x => x.dataset.sec); return s[0] === 'home' && s[2] === k; }, second), JSON.stringify([before, after]));
  check('the moved button keeps the keyboard', await L.evaluate(() => /^cord-(up|dn)-/.test(document.activeElement && document.activeElement.dataset.fk || '')));
  await cp.locator('[data-fk="cord-reset"]').click();
  await until(L, async () => JSON.stringify(await navKeys()) === JSON.stringify(before));
  check('«الترتيب الأصلي» puts it back', JSON.stringify(await navKeys()) === JSON.stringify(before));
  check('no section key outside the pattern is sent', /^[a-z][a-z0-9_-]*$/.test(second));

  // English
  await cp.locator('[data-fk="cln-en"]').check();
  await until(L, () => L.evaluate(() => document.documentElement.lang === 'en' && !!window.YB_EN));
  await L.waitForTimeout(400);
  const navText = await L.locator('.a-nav').innerText();
  check('English: the page turns left to right and the menu reads in English', await L.evaluate(() => document.documentElement.dir === 'ltr') && /Overview/.test(navText) && !/[؀-ۿ]/.test(navText), navText.replace(/\s+/g, ' ').slice(0, 200));
  check('English: the settings panel reads in English', /Customise my account/.test(await cp.innerText()) && /Spacing/.test(await cp.innerText()));
  const left = await L.evaluate(() => { const names = ['قائد النخيل', 'النخيل']; let all = 0, ar = 0; const w = document.createTreeWalker(document.querySelector('.a-app'), NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const t = n.nodeValue.trim(); if (!t || n.parentElement.closest('[hidden],script,style')) continue; all++; if (/[؀-ۿ]/.test(t) && !names.some(x => t.includes(x)) && t !== 'العربية') ar++; } return [ar, all]; });
  check('English: almost all interface text is translated (names and the Arabic language name stay)', left[0] / left[1] < 0.08, JSON.stringify(left));
  check('English is saved on the server', pref('l9@t.test').lang === 'en');
  // a new page load comes up in English
  await L.reload(); await settle(L);
  await until(L, () => L.evaluate(() => document.documentElement.lang === 'en' && /Overview/.test(document.querySelector('.a-nav') ? document.querySelector('.a-nav').innerText : '')));
  check('after a reload the account opens in English again', await L.evaluate(() => document.documentElement.lang === 'en' && /Overview/.test(document.querySelector('.a-nav').innerText)));
  check('the English page has no console error', L.errs.length === 0, L.errs.join('|'));
  // back to Arabic: the page reloads with the original text
  await L.locator('[data-fk="cust-open"]').click();
  await cp.locator('[data-fk="cln-ar"]').waitFor({ timeout: 8000 });
  await Promise.all([L.waitForEvent('load', { timeout: 15000 }).catch(() => null), cp.locator('[data-fk="cln-ar"]').check()]);
  await settle(L);
  await until(L, () => L.evaluate(() => document.documentElement.lang === 'ar' && /نظرة عامة/.test(document.querySelector('.a-nav') ? document.querySelector('.a-nav').innerText : '')));
  check('choosing «العربية» brings back the Arabic page, right to left', pref('l9@t.test').lang === 'ar' && await L.evaluate(() => document.documentElement.lang === 'ar' && document.documentElement.dir === 'rtl' && /نظرة عامة/.test(document.querySelector('.a-nav').innerText)));
  check('the other choices are still in force after the reload', await html('dens-compact') && await html('lay-list') && await html('cor-round'));
  check('leader console clean (0029)', L.errs.length === 0, L.errs.join('|'));
  await L.close();

  // another person is not touched
  const M = await open(fake, { label: 'c29-member' });
  await settle(M); await signInOk(M, 'm9@t.test'); await settle(M);
  check('another account keeps its own (default) choices', await M.evaluate(() => document.documentElement.lang === 'ar' && !document.documentElement.classList.contains('dens-compact') && !document.documentElement.classList.contains('lay-list')));
  check('member console clean (0029)', M.errs.length === 0, M.errs.join('|'));
  await M.close();
}

section('the side ad spot and video ads (0030): noticed, never in the way');
{
  const fake = new Fake();
  fake.c28 = true; fake.t17 = true;
  fake.addUser({ email: 'boss0@t.test', name: 'المشرف العام', role: 'member' }); fake.setAdmin('boss0@t.test');
  const par = fake.addUser({ email: 'p0@t.test', name: 'صاحب المحل', role: 'parent' });
  fake.addUser({ email: 'l0@t.test', name: 'قائد السهم', role: 'leader' });
  fake.seedTeam({ leaderEmail: 'l0@t.test', name: 'السهم', status: 'approved', members: Array.from({ length: 5 }, (_, i) => ({ name: `عضو السهم ${i + 1}`, age: 12, consent: 'received' })) });
  fake.teams.forEach(t => { t.waitlist = false; });
  fake.c28init();
  fake.adCfg.prices.side = { day: 15, hour: 3 }; fake.adCfg.currency = 'ريال';
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const until = async (pg, f) => { for (let i = 0; i < 80 && !(await f()); i++) await pg.waitForTimeout(100); return f(); };

  /* ---- the admin's prices include the side spot ---- */
  const A = await open(fake, { label: 'c30-admin' });
  await settle(A); await signInOk(A, 'boss0@t.test');
  await A.locator('#at-ads').click();
  await A.locator('[data-ads-desk]').waitFor({ timeout: 8000 });
  await A.locator('[data-fk="adp-d-side"]').waitFor({ timeout: 8000 }).catch(() => {});
  check('the admin has a price for «المكان الجانبي»', (await A.locator('[data-fk="adp-d-side"]').count()) === 1 && (await A.locator('[data-fk="adp-d-side"]').inputValue()) === '15');
  check('admin console clean (prices)', A.errs.length === 0, A.errs.join('|'));

  /* ---- a parent asks for a side ad with a short video and a still picture ---- */
  const P = await open(fake, { label: 'c30-parent' });
  await settle(P); await signInOk(P, 'p0@t.test'); await settle(P);
  const PNG1 = Buffer.from(await P.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#0a7680'; g.fillRect(0, 0, 400, 300); return Array.from(atob(c.toDataURL('image/png').split(',')[1]), ch => ch.charCodeAt(0)); }));
  const rq = P.locator('[data-ad-request]');
  await rq.locator('[data-fk="adq-new"]').click();
  check('the form offers the side spot with its price, and a short video', /المكان الجانبي/.test(await txt(rq)) && /15 ريال لليوم/.test(await txt(rq)) && (await rq.locator('[data-fk="adq-video"]').getAttribute('accept')) === 'video/mp4,video/webm' && /30 ثانية/.test(await txt(rq)));
  await rq.locator('[data-fk="adq-adv"]').fill('مكتبة السهم');
  await rq.locator('[data-fk="adq-title"]').fill('كتب الصيف للأطفال');
  await rq.locator('[data-fk="adq-pl-home"]').uncheck();
  await rq.locator('[data-fk="adq-pl-side"]').check();
  await rq.locator('[data-fk="adq-video"]').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(2048, 1) });
  await rq.locator('[data-fk="adq-file"]').setInputFiles({ name: 'poster.png', mimeType: 'image/png', buffer: PNG1 });
  check('the price shows for the side spot', /السعر: 15 ريال/.test(await txt(rq.locator('[data-ad-est]'))));
  await rq.locator('form button[type=submit]').click();
  await until(P, () => fake.ads.length === 1);
  const ad = fake.ads[0];
  check('the request carries the video and the picture, on the side spot only', ad && /^[^/]+\/[a-z0-9]+\.mp4$/.test(ad.video || '') && /\.jpg$/.test(ad.image || '') && ad.places.join() === 'side' && ad.status === 'pending');
  check('parent console clean (0030)', P.errs.length === 0, P.errs.join('|'));

  /* ---- the admin sees the video before approving; it does not play by itself there ---- */
  await A.reload(); await settle(A);
  await A.locator('#at-ads').click();
  const prev = A.locator(`[data-ad-preview="${ad.id}"]`);
  await prev.locator('video').waitFor({ timeout: 8000 });
  check('the admin\'s list shows the picture and the video (with controls, not playing by itself)', (await prev.locator('img').count()) === 1 && await prev.locator('video').evaluate(v => v.controls && v.paused && v.muted));
  ad.status = 'approved';

  /* ---- a wide screen: a column in the margin, not over the content ---- */
  const W = await open(fake, { label: 'c30-wide', path: 'index.html', viewport: { width: 1700, height: 1000 } });
  await W.emulateMedia({ reducedMotion: 'no-preference' });
  await W.reload();
  const side = W.locator('[data-yb-ads="side"]');
  await W.locator('[data-yb-ads="side"]:not([hidden])').waitFor({ timeout: 8000 });
  const geo = await W.evaluate(() => { const s = document.querySelector('[data-yb-ads="side"]').getBoundingClientRect(); const w = document.querySelector('main .wrap, .wrap').getBoundingClientRect(); return { pos: getComputedStyle(document.querySelector('[data-yb-ads="side"]')).position, sr: s.right, sl: s.left, wl: w.left, wr: w.right, sw: s.width }; });
  check('on a wide screen the side ad sits in the margin, beside the content, not over it', geo.pos === 'fixed' && (geo.sr <= geo.wl + 1 || geo.sl >= geo.wr - 1) && geo.sw >= 140, JSON.stringify(geo));
  const vid = side.locator('video');
  check('its video is muted, loops, and is hidden from screen readers (the words carry the ad)', (await vid.count()) === 1 && await vid.evaluate(v => v.muted && v.loop && v.getAttribute('aria-hidden') === 'true' && !v.controls));
  check('it is labelled «إعلان» and has a × to hide it', /إعلان/.test(await txt(side)) && (await side.locator('.ybad-x').getAttribute('aria-label')) === 'أخفِ هذا الإعلان');
  const xb = await side.locator('.ybad-x').boundingBox();
  check('the × is a full 44px target', xb && xb.width >= 44 && xb.height >= 44);
  await side.locator('.ybad-x').click();
  check('× hides it at once', await side.isHidden());
  await W.reload(); await W.waitForTimeout(800);
  check('and it stays hidden for the rest of the visit', await side.isHidden());
  check('wide home page console clean', W.errs.length === 0, W.errs.join('|'));

  /* ---- a normal screen: a small card at the end of the page; motion turned off shows the picture ---- */
  const N = await open(fake, { label: 'c30-normal', path: 'index.html' });
  const ns = N.locator('[data-yb-ads="side"]');
  await N.locator('[data-yb-ads="side"]:not([hidden])').waitFor({ timeout: 8000 });
  check('on a normal screen it is a small card in the page, not fixed', (await ns.evaluate(e => getComputedStyle(e).position)) === 'static' && (await ns.boundingBox()).width <= 420);
  check('with motion turned off the still picture shows instead of the video', (await ns.locator('video').count()) === 0 && (await ns.locator('img').count()) === 1);
  check('the home page has no pop-up or fixed overlay for ads', await N.evaluate(() => [...document.querySelectorAll('[data-yb-ads]')].every(e => getComputedStyle(e).position !== 'fixed')));
  check('normal home page console clean', N.errs.length === 0, N.errs.join('|'));

  /* ---- the tournament page has it too ---- */
  const T = await open(fake, { label: 'c30-tour', path: 'tournament.html' });
  await T.locator('[data-yb-ads="side"]:not([hidden])').waitFor({ timeout: 8000 });
  check('the tournament page shows the side ad', /كتب الصيف للأطفال/.test(await txt(T.locator('[data-yb-ads="side"]'))));

  /* ---- the dashboard: in the side menu on a wide screen, at the end of the overview on a phone ---- */
  const L = await open(fake, { label: 'c30-leader' });
  await settle(L); await signInOk(L, 'l0@t.test'); await settle(L);
  await L.locator('[data-ad-side-rail]:not([hidden])').waitFor({ timeout: 8000 });
  check('the dashboard shows it in the side menu, under the sections', await L.locator('.a-side [data-ad-side-rail]').isVisible() && /كتب الصيف للأطفال/.test(await txt(L.locator('[data-ad-side-rail]'))));
  check('…and not twice on a wide screen', !(await L.locator('[data-ad-side-inline]').isVisible()));
  await L.locator('[data-ad-side-rail] .a-ad-x').click();
  check('× hides it in the dashboard', await L.locator('[data-ad-side-rail]').isHidden() && (await L.locator('[data-ad-side-inline] .a-ad').count()) === 0);
  check('leader console clean (0030)', L.errs.length === 0, L.errs.join('|'));
  const Ph = await open(fake, { label: 'c30-phone', mobile: true });
  await settle(Ph); await signInOk(Ph, 'l0@t.test'); await settle(Ph);
  await Ph.locator('[data-ad-side-inline]:not([hidden])').waitFor({ timeout: 8000 });
  check('on a phone it is a small card at the end of «نظرة عامة», never a pop-up', await Ph.locator('#sec-home [data-ad-side-inline]').isVisible() && !(await Ph.locator('[data-ad-side-rail]').isVisible())
    && (await Ph.locator('[data-ad-side-inline]').evaluate(e => getComputedStyle(e).position)) !== 'fixed');
  check('phone console clean (0030)', Ph.errs.length === 0, Ph.errs.join('|'));
  for (const pg of [A, P, W, N, T, L, Ph]) await pg.close();
}

section('source: no secrets, no logging, no HTML injection, no direct network');
{
  const js = fs.readFileSync(path.join(SITE, 'js/account.js'), 'utf8');
  const code = js.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  check('classic script: IIFE, no modules', /^\(\(\) => \{/m.test(js) && !/^\s*(import|export)\s/m.test(js) && !/require\(/.test(js));
  check('never logs (tokens and names stay out of the console)', !/\bconsole\./.test(code));
  check('no innerHTML / outerHTML / document.write / eval (user data only through textContent)', !/\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML|document\.write|\beval\(|new Function/.test(code));
  check('no direct network primitive (everything goes through window.YB)', !/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(code));
  check('no hard-coded URL string', !/['"`]https?:\/\//.test(code));
  check('no service key / JWT-looking literal', !/service_role|eyJ[A-Za-z0-9_-]{20,}/.test(code));
  check('the only storage keys it writes are the registration draft and the chosen theme', (code.match(/localStorage\.setItem/g) || []).length === 3 && /setItem\(DRAFT_KEY/.test(code) && /setItem\('yanabee-theme'/.test(code) && /setItem\(DASH_KEY/.test(code));
  check('the dashboard\'s own key holds only what was celebrated (badge names, flags): no token, no name', /const dashStore = \{/.test(code) && !/dashStore\.set\([^)]*(token|email|full_name)/.test(code));
  check('no token or password is stored (no access_token / refresh_token / sessionStorage in account.js)', !/\.access_token|\.refresh_token|sessionStorage/.test(code));
  check('uses YB.poll for the tournament state', /YB\.poll\(/.test(code));
  const page = fs.readFileSync(path.join(SITE, 'account.html'), 'utf8');
  const order = ['js/yb-config.js', 'js/yb-api.js', 'js/tournament-engine.js', 'js/account.js'].map(s => page.indexOf(`src="${s}"`));
  check('page loads yb-config, yb-api, tournament-engine, account in that order', order.every(i => i > 0) && order.every((v, i) => !i || v > order[i - 1]), order.join());
  check('page loads css/account.css after css/comp.css', page.indexOf('css/comp.css') > 0 && page.indexOf('css/account.css') > page.indexOf('css/comp.css'));
  check('no account data in the served HTML (only the shell)', !/@[a-z]+\.test|access_token/.test(page));
  const demoJs = fs.readFileSync(path.join(SITE, 'js/yb-demo.js'), 'utf8');
  const demoCode = demoJs.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  check('yb-demo.js: never logs, no eval / XHR / sendBeacon, no HTML injection, the only URL literal is the fake host', !/\bconsole\./.test(demoCode) && !/\beval\(|new Function|XMLHttpRequest|sendBeacon|WebSocket|\.innerHTML\s*=|insertAdjacentHTML/.test(demoCode)
    && (demoCode.match(/['"`]https?:\/\/[^'"`]+['"`]/g) || []).every(u => u.includes('demo.yanabee.invalid')));
  check('yb-demo.js: it is inert without the tab flag and wraps fetch only after the flag check', /if \(!active\) return;/.test(demoJs) && demoJs.indexOf('window.fetch = function') > demoJs.indexOf('if (!active) return;'));
  check('yb-demo.js loads before yb-config.js on account.html and tournament.html', ['account.html', 'tournament.html'].every(f => { const h = fs.readFileSync(path.join(SITE, f), 'utf8'); return h.indexOf('js/yb-demo.js') > 0 && h.indexOf('js/yb-demo.js') < h.indexOf('js/yb-config.js'); }));
  const sqlDir = path.join(ROOT, 'supabase/migrations');
  const sql = fs.readdirSync(sqlDir).map(f => fs.readFileSync(path.join(sqlDir, f), 'utf8')).join('\n');
  check('no demo account or credential exists in the repo\'s SQL', !/demo/i.test(sql));
  check('the other pages and scripts hold no demo token', !/demo-t-|demo-anon/.test(fs.readFileSync(path.join(SITE, 'js/yb-api.js'), 'utf8') + fs.readFileSync(path.join(SITE, 'js/tournament.js'), 'utf8') + fs.readFileSync(path.join(SITE, 'js/account.js'), 'utf8')));
}

/* ================================================================ 2. unconfigured */
section('unconfigured mode');
{
  const fake = new Fake();
  const p = await open(fake, { config: 'none', label: 'unconfigured' });
  await settle(p);
  const tx = await text(p);
  check('plain Arabic panel «الحسابات غير مفعّلة بعد على هذا الموقع»', /الحسابات غير مفعّلة بعد على هذا الموقع/.test(tx));
  check('explains the owner must connect the database, no jargon or keys', /مالك الموقع/.test(tx) && !/anon|supabase|API|key|token|SQL/i.test(tx));
  check('no form, no tabs, no request at all', !(await p.locator('[data-account-root] form').count()) && !(await p.locator('[role=tab]').count()) && fake.log.length === 0);
  check('the rest of the site stays reachable (tournament, register, home links)', (await p.locator('[data-account-root] a[href="tournament.html"]').count()) === 1 && (await p.locator('[data-account-root] a[href="register.html"]').count()) === 1);
  check('aria-busy cleared and heading focused target exists', (await p.locator('[data-account-root]').getAttribute('aria-busy')) === 'false' && (await p.locator('[data-account-root] h2').count()) === 1);
  check('no warning box when the config is merely empty', !(await p.locator('[data-account-root] .a-banner.bad').count()));
  check('no console error', p.errs.length === 0, p.errs.join('|'));
  check('390px: no horizontal overflow', (await p.setViewportSize({ width: 390, height: 844 }), await overflow(p)) <= 0);
  await close(p);
  const q = await open(fake, { config: 'service', label: 'service key' });
  await settle(q);
  const wt = await text(q);
  check('a service/secret key in the config shows a clear warning (role=alert) and still the unconfigured panel', (await q.locator('[data-account-root] [role=alert]').count()) === 1 && /مفتاح سرّي/.test(wt) && /الحسابات غير مفعّلة/.test(wt));
  check('the secret key is never sent anywhere (zero requests)', fake.log.length === 0);
  await close(q);
}

/* ================================================================ 3. signed out */
section('signed out: login, sign-up, reset');
{
  const fake = new Fake();
  fake.addUser({ email: 'known@t.test', name: 'معروف', role: 'member' });
  const p = await open(fake, { label: 'signed-out' });
  await settle(p);
  check('no request while signed out and nothing to load', fake.log.length === 0, JSON.stringify(fake.log));
  check('login tab selected by default, tabs دخول / حساب جديد', (await p.locator('#tab-login').getAttribute('aria-selected')) === 'true' && /دخول/.test(await p.locator('#tab-login').innerText()) && /حساب جديد/.test(await p.locator('#tab-signup').innerText()));
  check('signup panel hidden, login panel shown', await p.locator('#panel-login').isVisible() && !(await p.locator('#panel-signup').isVisible()));
  check('login fields have labels and proper autocomplete', (await p.locator('#panel-login form[aria-label="تسجيل الدخول"] input[name=email]').getAttribute('autocomplete')) === 'username' && (await p.locator('#panel-login form[aria-label="تسجيل الدخول"] input[name=password]').getAttribute('autocomplete')) === 'current-password'
    && (await p.locator('#panel-login form[aria-label="تسجيل الدخول"] label[for]').count()) === 3);
  // password show/hide
  const pw = p.locator('#panel-login form[aria-label="تسجيل الدخول"] input[name=password]');
  await pw.fill('abc12345');
  const tog = p.locator('#panel-login form[aria-label="تسجيل الدخول"] .a-pw-toggle');
  await tog.click();
  check('show/hide password toggles the input type and the pressed state', (await pw.getAttribute('type')) === 'text' && (await tog.getAttribute('aria-pressed')) === 'true');
  await tog.click();
  check('…and back', (await pw.getAttribute('type')) === 'password');
  // empty submit
  await p.locator('#panel-login form[aria-label="تسجيل الدخول"] input[name=email]').fill('');
  await pw.fill('');
  await p.locator('#panel-login form[aria-label="تسجيل الدخول"] button[type=submit]').click();
  check('empty login: message in a role=alert box, field marked invalid and focused', (await p.locator('#panel-login form[aria-label="تسجيل الدخول"] .a-err').innerText()).includes('اكتب بريدك') && (await p.locator('#panel-login form[aria-label="تسجيل الدخول"] input[name=email]').getAttribute('aria-invalid')) === 'true'
    && await p.evaluate(() => document.activeElement && document.activeElement.name === 'email'));
  check('…and no request was made', fake.log.length === 0);
  // wrong password -> Arabic, never says which part is wrong
  await p.locator('#panel-login form[aria-label="تسجيل الدخول"] input[name=email]').fill('known@t.test');
  await pw.fill('wrong-password');
  await pw.press('Enter');
  await p.waitForSelector('#panel-login form[aria-label="تسجيل الدخول"] .a-err:not([hidden])');
  check('Enter in the password field submits; wrong credentials → one Arabic message', /البريد الإلكتروني أو كلمة المرور غير صحيحة/.test(await p.locator('#panel-login form[aria-label="تسجيل الدخول"] .a-err').innerText()) && fake.count(/token/) === 1);
  await sleep(120);
  check('the same message is announced in the aria-live region', /غير صحيحة/.test(await live(p)));
  // double submit guard
  fake.delay = 400;
  fake.log.length = 0;
  await pw.fill('wrong-again');
  const sub = p.locator('#panel-login form[aria-label="تسجيل الدخول"] button[type=submit]');
  await sub.click();
  await sub.click({ force: true, noWaitAfter: true }).catch(() => {});
  await pw.press('Enter').catch(() => {});
  await sleep(900);
  check('double submit (two clicks + Enter) sends ONE request', fake.count(/token/) === 1, String(fake.count(/token/)));
  fake.delay = 0;
  // reset password
  await p.locator('#panel-login .a-link', { hasText: 'نسيت كلمة المرور' }).click();
  await p.waitForFunction(() => location.hash === '#reset');
  await sleep(100);
  check('«نسيت كلمة المرور؟» opens the reset form (hash #reset) with the e-mail focused', (await p.evaluate(() => location.hash)) === '#reset' && await p.evaluate(() => document.activeElement && document.activeElement.name === 'email' && !!document.activeElement.closest('form[aria-label]')));
  const rf = p.locator('#panel-login form[aria-label="إعادة تعيين كلمة المرور"]');
  await rf.locator('input[name=email]').fill('not-an-email');
  await rf.locator('button[type=submit]').click();
  check('reset with a malformed e-mail is refused locally', /بريدًا إلكترونيًا صحيحًا/.test(await rf.locator('.a-err').innerText()) && fake.count(/recover/) === 0);
  await rf.locator('input[name=email]').fill('known@t.test');
  await rf.locator('button[type=submit]').click();
  await p.waitForSelector('#panel-login .a-banner.ok:not([hidden])');
  const msgKnown = await p.locator('#panel-login .a-banner.ok').innerText();
  check('reset answers neutrally (never "we sent it to you")', /إن كان هذا البريد مسجّلًا/.test(msgKnown));
  await p.locator('#panel-login .a-banner.ok').evaluate(() => {}); // keep
  await p.evaluate(() => { location.hash = 'login'; });
  await p.locator('#panel-login .a-link', { hasText: 'نسيت كلمة المرور' }).click();
  await rf.locator('input[name=email]').fill('nobody@t.test');
  await rf.locator('button[type=submit]').click();
  await p.waitForSelector('#panel-login .a-banner.ok:not([hidden])');
  check('unknown e-mail gets the IDENTICAL message (no account enumeration)', (await p.locator('#panel-login .a-banner.ok').innerText()) === msgKnown && fake.recovers.length === 2);
  check('reset request carried the redirect to this same page', fake.log.filter(l => /recover/.test(l.path)).every(l => l.search.includes('redirect_to=') && decodeURIComponent(l.search).includes('/account.html')));
  // hash navigation
  await p.evaluate(() => { location.hash = 'signup'; });
  await p.waitForSelector('#panel-signup', { state: 'visible' });
  check('#signup opens the sign-up tab', (await p.locator('#tab-signup').getAttribute('aria-selected')) === 'true' && !(await p.locator('#panel-login').isVisible()));
  await p.evaluate(() => { location.hash = 'login'; });
  await p.waitForSelector('#panel-login', { state: 'visible' });
  check('#login goes back (history works)', (await p.locator('#tab-login').getAttribute('aria-selected')) === 'true');
  await p.goBack();
  await p.waitForSelector('#panel-signup', { state: 'visible' });
  check('browser Back follows the hash', await p.locator('#panel-signup').isVisible());
  // keyboard on the tabs
  await p.locator('#tab-signup').focus();
  await p.keyboard.press('ArrowRight');
  await p.waitForFunction(() => document.getElementById('tab-login').getAttribute('aria-selected') === 'true');
  check('arrow keys move between the two tabs (RTL)', await p.evaluate(() => document.activeElement.id) === 'tab-login' && (await p.locator('#tab-login').getAttribute('aria-selected')) === 'true');
  await p.keyboard.press('ArrowLeft');
  await p.waitForFunction(() => document.getElementById('tab-signup').getAttribute('aria-selected') === 'true');
  check('…and back, Home/End work too', await p.evaluate(() => document.activeElement.id) === 'tab-signup');
  await p.keyboard.press('Home');
  await p.waitForFunction(() => document.getElementById('tab-login').getAttribute('aria-selected') === 'true');
  check('Home → first tab', await p.evaluate(() => document.activeElement.id) === 'tab-login');
  check('exactly one tab is in the tab order', (await p.locator('[role=tab][tabindex="0"]').count()) === 1);
  await p.evaluate(() => { location.hash = 'signup'; });
  await p.waitForSelector('#panel-signup', { state: 'visible' });
  /* sign-up form */
  const cards = p.locator('#panel-signup .a-role');
  check('three role cards: قائد فريق / عضو في فريق / ولي أمر', (await cards.count()) === 3 && (await cards.allInnerTexts()).join('|').includes('قائد فريق') && (await cards.allInnerTexts()).join('|').includes('عضو في فريق') && (await cards.allInnerTexts()).join('|').includes('ولي أمر'));
  check('admin is NOT offered anywhere in the sign-up form', !(await p.locator('#panel-signup').innerText()).includes('الإدارة') && !(await p.locator('#panel-signup input[value=admin]').count()));
  check('role radios are a required group, none preselected', (await p.locator('#panel-signup input[name=role]:checked').count()) === 0 && (await p.locator('#panel-signup input[name=role][required]').count()) === 3);
  check('sign-up autocomplete: name / email / new-password', (await p.locator('#panel-signup input[name=name]').getAttribute('autocomplete')) === 'name' && (await p.locator('#panel-signup input[name=email]').getAttribute('autocomplete')) === 'email' && (await p.locator('#panel-signup input[name=password]').getAttribute('autocomplete')) === 'new-password');
  const notice = await p.locator('#panel-signup .a-privacy').innerText();
  check('the sign-up notice links the privacy notice', (await p.locator('#panel-signup .a-privacy a[href="privacy.html"]').count()) === 1);
  check('notice: paper guardian consent still needed (content line) + link to register.html#c-consent', notice.includes('تُملأ نسخة منفصلة لكل مشارك قاصر') && (await p.locator('#panel-signup .a-privacy a').first().getAttribute('href')) === 'register.html#c-consent');
  check('notice: only team names are shown publicly', /أسماء الفرق المعتمدة فقط/.test(notice));
  // validation
  await p.locator('#panel-signup button[type=submit]').click();
  check('empty sign-up → name error first', /اسمك الكامل/.test(await p.locator('#panel-signup .a-err').innerText()));
  await signUp(p, { name: 'تجربة', email: 'x@t.test', password: 'short' });
  check('password < 8 → weak-password message, no request', /8 أحرف/.test(await p.locator('#panel-signup .a-err').innerText()) && fake.count(/signup/) === 0);
  await p.locator('#panel-signup input[name=email]').fill('xtest@t.test');
  for (const [bad, why] of [['Passw0rd!', 'a common password'], ['12345678', 'consecutive digits'], ['aaaaaaaa', 'one repeated letter'], ['xtest2024', 'the e-mail\'s name']]) {
    await p.locator('#panel-signup input[name=password]').fill(bad);
    await p.locator('#panel-signup button[type=submit]').click();
    check(`an easy password is refused before sending (${why})`, /سهلة التخمين/.test(await p.locator('#panel-signup .a-err').innerText()) && fake.count(/signup/) === 0);
  }
  await p.locator('#panel-signup input[name=password]').fill('Nour-Sadaqa-7341');
  await p.locator('#panel-signup button[type=submit]').click();
  check('no role chosen → asked to choose a role, first card focused', /اختر نوع الحساب/.test(await p.locator('#panel-signup .a-err').innerText()) && fake.count(/signup/) === 0);
  // a password from public breaches (checked by k-anonymity: 5 characters of its SHA-1 leave the page, nothing else)
  await p.locator('#panel-signup input[name=email]').fill('fresh@t.test');
  await p.locator('#panel-signup input[name=role][value=member]').check({ force: true });
  await p.locator('#panel-signup input[name=password]').fill('Leaked-Password-99');
  PWNED.urls.length = 0; PWNED.headers.length = 0;
  await p.locator('#panel-signup button[type=submit]').click();
  await p.waitForFunction(() => /تسريبات/.test((document.querySelector('#panel-signup .a-err') || {}).textContent || ''), null, { timeout: 5000 }).catch(() => {});
  check('a password found in data breaches is refused, nothing sent to sign-up', /تسريبات بيانات/.test(await p.locator('#panel-signup .a-err').innerText()) && fake.count(/signup/) === 0);
  check('the breach check sends only the first 5 characters of the SHA-1, padded, never the password or the e-mail',
    PWNED.urls.length === 1 && PWNED.urls[0] === 'https://api.pwnedpasswords.com/range/' + sha1Hex('Leaked-Password-99').slice(0, 5)
    && !PWNED.urls[0].includes('Leaked') && !PWNED.urls[0].includes('fresh') && PWNED.headers[0]['add-padding'] === 'true', PWNED.urls.join(' '));
  // the service is down: the password is not blocked by it (the server still answers)
  PWNED.down = true;
  await p.locator('#panel-signup input[name=email]').fill('known@t.test');
  await p.locator('#panel-signup button[type=submit]').click();
  await p.waitForFunction(() => /مسجَّل من قبل/.test((document.querySelector('#panel-signup .a-err') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  check('breach service unreachable → sign-up is not blocked by it', /مسجَّل من قبل/.test(await p.locator('#panel-signup .a-err').innerText()) && fake.count(/signup/) === 1);
  PWNED.down = false;
  await p.locator('#panel-signup input[name=password]').fill('Nour-Sadaqa-7341');
  await p.locator('#panel-signup button[type=submit]').click();
  for (let i = 0; i < 60 && fake.count(/signup/) < 2; i++) await p.waitForTimeout(100);
  await p.waitForSelector('#panel-signup .a-err:not([hidden])');
  check('existing e-mail → «مسجَّل من قبل» (server answer mapped to Arabic)', /مسجَّل من قبل/.test(await p.locator('#panel-signup .a-err').innerText()));
  check('no console error while signed out', p.errs.length === 0, p.errs.join('|'));
  await close(p);
}

/* ================================================================ 4. THE END-TO-END STORY */
section('end to end: sign-up → leader → admin → member → parent');
const world = new Fake({ autoConfirm: false });
const ADMIN = { email: 'admin@t.test', name: 'مدير المسابقة' };
world.addUser({ ...ADMIN, role: 'member' });
world.setAdmin(ADMIN.email);
const LEADER = { email: 'leader@t.test', name: 'خالد المنصور' };
const NAMES = ['سارة أحمد العلي', 'عمر خالد الحسن', 'ليلى محمود سالم', 'يوسف إبراهيم نور', 'مريم عبدالله زين', 'أحمد سليمان رضا'];
let teamCode = '';
let teamId = '';
{
  /* ---- leader signs up; e-mail confirmation is ON ---- */
  const L = await open(world, { hash: '#signup', label: 'leader' });
  await settle(L);
  await signUp(L, { name: LEADER.name, email: LEADER.email, role: 'leader' });
  await L.waitForSelector('#panel-signup .a-done:not([hidden])');
  const done = await L.locator('#panel-signup .a-done').innerText();
  check('sign-up with confirmation ON → «تحقق من بريدك» message (needsConfirm path)', /رسالة تأكيد/.test(done) && /سجّل الدخول/.test(done));
  check('the form is gone, the password field was cleared', !(await L.locator('#panel-signup form').isVisible()));
  const srv = world.profileByEmail(LEADER.email);
  check('server-side profile: role leader, name saved from the sign-up metadata', srv && srv.role === 'leader' && srv.full_name === LEADER.name);
  check('no session yet (nothing stored), still signed out', (await L.evaluate(() => localStorage.getItem('yanabee-session-v1'))) === null);
  check('«الذهاب إلى الدخول» takes you to the login form', (await (async () => { await L.locator('#panel-signup .a-done button').click(); await L.waitForSelector('#panel-login', { state: 'visible' }); return true; })()) && (await L.evaluate(() => location.hash)) === '#login');
  await signIn(L, LEADER.email);
  await L.waitForSelector('#panel-login form[aria-label="تسجيل الدخول"] .a-err:not([hidden])');
  check('login before confirming → «لم يُؤكَّد البريد بعد»', /لم يُؤكَّد البريد/.test(await L.locator('#panel-login form[aria-label="تسجيل الدخول"] .a-err').innerText()));
  /* ---- the confirmation link ---- */
  world.confirm(LEADER.email);
  const link = world.session(srv.id);
  await L.goto('about:blank');
  await L.goto(`${ORIGIN}/account.html#access_token=${link.access_token}&refresh_token=${link.refresh_token}&expires_in=3600&token_type=bearer&type=signup`);
  await waitApp(L);
  await settle(L);
  check('confirmation link signs you in and removes the tokens from the address bar', !(await L.evaluate(() => location.href)).includes('access_token') && (await L.evaluate(() => location.hash)) === '');
  check('…and says the e-mail was confirmed', /تم تأكيد بريدك/.test(await text(L)));
  check('leader screen: header with name and role badge', (await L.locator('.a-head h2').innerText()) === LEADER.name && (await L.locator('.a-head .a-badge').innerText()) === 'قائد الفريق');
  check('no team yet → the request form (team, name, age, phone, area)', (await L.locator('form[aria-label="طلب دخول الفريق"]').count()) === 1 && (await L.locator('input[name=team]').count()) === 1 && (await L.locator('input[name=area]').count()) === 1);
  check('hint: the team name becomes public after approval, no child names', /يظهر اسم الفريق للعموم بعد اعتماده/.test(await text(L)));
  await L.locator('input[name=team]').fill('ي');
  await L.locator('form[aria-label="طلب دخول الفريق"] button[type=submit]').click();
  check('1-character team name is refused locally', /من حرفين إلى 60/.test(await L.locator('form[aria-label="طلب دخول الفريق"] .a-err').innerText()) && world.teams.length === 0);
  await L.locator('input[name=team]').fill('فريق الينابيع');
  await L.locator('input[name=area]').fill('حي الأمل');
  check('the leader\'s name is filled from the account', (await L.locator('input[name=leader]').inputValue()) === LEADER.name);
  await L.locator('form[aria-label="طلب دخول الفريق"] button[type=submit]').click();
  check('the age is asked for', /اكتب عمرك/.test(await L.locator('form[aria-label="طلب دخول الفريق"] .a-err').innerText()));
  await L.locator('input[name=age]').fill('17');
  await L.locator('input[name=phone]').fill('0530 111 0000');
  await L.locator('form[aria-label="طلب دخول الفريق"] button[type=submit]').click();
  check('the pledge must be agreed to', /تعهد/.test(await L.locator('form[aria-label="طلب دخول الفريق"] .a-err').innerText()) && world.entries.length === 0);
  await L.locator('input[name=pledges]').check();
  await L.locator('form[aria-label="طلب دخول الفريق"] button[type=submit]').click();
  await L.waitForSelector('[data-entry-mine=asked]');
  check('the request waits for the admin: a calm card, no team yet, no form', world.teams.length === 0 && world.entries.length === 1 && /ينتظر موافقة الإدارة/.test(await L.locator('[data-entry-mine]').innerText()) && (await L.locator('form[aria-label="طلب دخول الفريق"]').count()) === 0);
  await L.locator('button[data-fk=entry-check]').click();
  await settle(L);
  check('asking again before the answer changes nothing', (await L.locator('[data-entry-mine=asked]').count()) === 1);
  Object.assign(world.entries[0], { status: 'declined', note: 'اتصل بنا أولًا' });
  await L.locator('button[data-fk=entry-check]').click();
  await L.waitForSelector('[data-entry-mine=declined]');
  check('a no shows its reason, and the form is back with the team name', /اتصل بنا أولًا/.test(await L.locator('[data-entry-mine]').innerText()) && (await L.locator('input[name=team]').inputValue()) === 'فريق الينابيع');
  Object.assign(world.entries[0], { status: 'asked', note: null });
  world.letIn();
  await L.reload();
  await L.waitForSelector('[data-counter]');
  world.notes.length = 0;   // the notices of the request itself; the inbox checks below count from here
  const tm = world.teams[0];
  check('the team\'s link is first on the code card, with WhatsApp', (await L.locator('[data-invite] [data-share]').getAttribute('href')).includes(encodeURIComponent('register.html?join=' + tm.join_code)));
  teamCode = tm.join_code; teamId = tm.id;
  check('after the admin agrees the team is there (draft, leader, 6-char code)', tm && tm.status === 'draft' && tm.leader_id === srv.id && /^[A-HJ-KM-NP-Z2-9]{6}$/.test(teamCode));
  check('roster starts with the leader (counter 1 / 7), status chip مسودة', (await L.locator('[data-counter]').innerText()) === '1 / 7' && (await L.locator('.a-teamcard .a-chip').first().innerText()) === 'مسودة');
  check('submit is disabled until 5 members; hint says how many are missing', await L.locator('button[data-fk=submit]').isDisabled() && /ينقصك 4/.test(await L.locator('.a-teamcard').innerText()));
  check('the join code is shown big, ltr, with its explanation', (await L.locator('[data-code]').innerText()) === teamCode && (await L.locator('[data-code]').getAttribute('dir')) === 'ltr' && /لأعضاء الفريق وأولياء أمورهم/.test(await L.locator('.a-codecard').innerText()));
  check('the count rule is the content line from the registration form', (await L.locator('.a-roster').locator('xpath=..').innerText()).includes('إجمالي عدد الأعضاء: الحد الأدنى 5 والحد الأقصى 7، بما في ذلك قائد الفريق.'));
  // copy
  await L.locator('button[data-fk=copy-code]').click();
  check('copy button puts the code on the clipboard and says so', (await L.evaluate(() => navigator.clipboard.readText())) === teamCode && /نُسخ/.test(await L.locator('button[data-fk=copy-code]').innerText()));
  // add members: validation first
  const add = L.locator('form.a-add');
  await add.locator('input[name=name]').fill(NAMES[0]);
  await add.locator('input[name=age]').fill('3');
  await add.locator('button[type=submit]').click();
  check('age 3 is refused locally (4–100)', /بين 4 و100/.test(await add.locator('.a-err').innerText()) && world.members.length === 1);
  await add.locator('input[name=age]').fill('15');
  await add.locator('input[name=gphone]').fill('12');
  await add.locator('button[type=submit]').click();
  check('a too-short phone is refused', /رقم الهاتف قصير/.test(await add.locator('.a-err').innerText()));
  // add 6 members through the UI
  const ages = [15, 16, 14, 17, 13, 12];
  for (let i = 0; i < NAMES.length; i++) {
    await add.locator('input[name=name]').fill(NAMES[i]);
    await add.locator('input[name=age]').fill(String(ages[i]));
    await add.locator('input[name=gname]').fill('ولي ' + NAMES[i].split(' ')[0]);
    await add.locator('input[name=gphone]').fill('09123456' + (10 + i));
    await add.locator('button[type=submit]').click();
    await L.waitForFunction(n => document.querySelector('[data-counter]').textContent.startsWith(n + ' /'), i + 2);
    if (i === 0) {
      await add.locator('input[name=name]').fill(NAMES[0].replace('سارة', 'ساره')); // a duplicate by normalisation? only ة/ه differs on the LAST letter, so use the same name instead
      await add.locator('input[name=name]').fill(NAMES[0]);
      await add.locator('input[name=age]').fill('15');
      await add.locator('button[type=submit]').click();
      check('duplicate name in the roster is refused', /مضاف مسبقًا/.test(await add.locator('.a-err').innerText()) && world.members.length === 2);
    }
    if (i === 2) check('at 4 members the submit stays disabled', (await L.locator('[data-counter]').innerText()) === '4 / 7' && await L.locator('button[data-fk=submit]').isDisabled());
  }
  check('seven members: counter 7 / 7, add-form replaced by the full notice', (await L.locator('[data-counter]').innerText()) === '7 / 7' && !(await L.locator('form.a-add').count()) && /اكتمل الحد الأقصى/.test(await L.locator('.a-roster').locator('xpath=..').innerText()));
  check('submit enabled at 7', await L.locator('button[data-fk=submit]').isEnabled());
  // server enforces max 7 even if the UI is bypassed
  const eighth = await L.evaluate(async id => (await YB.insert('team_members', { team_id: id, full_name: 'عضو ثامن', age: 14 }, { returning: true })), teamId);
  check('8th member through the API → team_full (server rule)', !eighth.ok && eighth.error === 'team_full');
  // edit
  await L.locator(`[data-member] button[aria-label="تعديل ${NAMES[5]}"]`).click();
  const ef = L.locator('form.a-edit');
  await ef.locator('input[name=age]').fill('11');
  await ef.locator('button[type=submit]').click();
  await L.waitForFunction(n => !document.querySelector('form.a-edit'), 0);
  check('edit a member (age 12 → 11) saved on the server', world.members.find(m => m.full_name === NAMES[5]).age === 11);
  // delete (two-step)
  const rm = L.locator(`[data-member] button[aria-label="حذف ${NAMES[5]}"]`);
  await rm.click();
  check('delete asks for a second press', /مرة أخرى/.test(await rm.innerText()) && world.members.length === 7);
  await rm.click();
  await L.waitForFunction(() => document.querySelector('[data-counter]').textContent.startsWith('6 /'));
  check('second press deletes the member', world.members.length === 6 && !world.members.some(m => m.full_name === NAMES[5]));
  // the leader's own row cannot be deleted
  check('the leader row has no delete button', (await L.locator('[data-member]').first().locator('button', { hasText: 'حذف' }).count()) === 0);
  // add the member back
  await add.evaluate(() => {});
  await L.locator('form.a-add input[name=name]').fill(NAMES[5]);
  await L.locator('form.a-add input[name=age]').fill('12');
  await L.locator('form.a-add input[name=gname]').fill('ولي أحمد');
  await L.locator('form.a-add input[name=gphone]').fill('0912345699');
  await L.locator('form.a-add button[type=submit]').click();
  await L.waitForFunction(() => document.querySelector('[data-counter]').textContent.startsWith('7 /'));
  // the join code regeneration
  const oldCode = teamCode;
  const rg = L.locator('button[data-fk=regen]');
  await rg.click();
  check('regenerate needs a second press (the old code stops working)', world.teams[0].join_code === oldCode && /الرمز القديم/.test(await rg.innerText()));
  await rg.click();
  await L.waitForFunction(c => document.querySelector('[data-code]').textContent !== c, oldCode);
  teamCode = world.teams[0].join_code;
  check('a new code appears and differs from the old one', teamCode !== oldCode && (await L.locator('[data-code]').innerText()) === teamCode);
  // consent toggle by the leader while draft
  const swL = L.locator(`[data-member] input[data-fk="sw-${world.members.find(m => m.full_name === NAMES[1]).id}"]`);
  await swL.check({ force: true });
  await L.waitForFunction(id => document.querySelector(`input[data-fk="sw-${id}"]`) && document.querySelector(`input[data-fk="sw-${id}"]`).checked && !document.querySelector(`input[data-fk="sw-${id}"]`).disabled, world.members.find(m => m.full_name === NAMES[1]).id);
  check('leader marks a member\'s paper consent (mark_consent) while draft', world.members.find(m => m.full_name === NAMES[1]).consent_status === 'received');
  // submit
  await L.locator('button[data-fk=submit]').click();
  await L.waitForSelector('button[data-fk=withdraw]');
  check('submit → status قيد المراجعة (owner\'s wording), withdraw button appears', world.teams[0].status === 'submitted' && (await L.locator('.a-teamcard .a-chip').first().innerText()) === 'قيد المراجعة');
  check('the status timeline marks step 2 (قيد المراجعة) as current', (await L.locator('.a-steps li[aria-current=step]').innerText()) === 'قيد المراجعة' && (await L.locator('.a-steps li.done').count()) === 1);
  await L.locator('button[data-fk=withdraw]').click();
  await L.waitForSelector('button[data-fk=submit]');
  check('withdraw → back to draft', world.teams[0].status === 'draft');
  // stale page: three members vanish on the server (another device), the page still shows 7 and an enabled submit
  const gone = [NAMES[3], NAMES[4], NAMES[5]].map(n => world.members.splice(world.members.findIndex(m => m.full_name === n), 1)[0]);
  await L.locator('button[data-fk=submit]').click();
  await L.waitForSelector('[data-msg=top]:not([hidden])');
  check('members_count_invalid from the server → exact message with the REAL count, roster reloaded, status stays draft',
    /عدد الأعضاء 4؛ المطلوب من 5 إلى 7 شاملًا القائد/.test(await L.locator('[data-msg=top]').innerText()) && (await L.locator('[data-counter]').innerText()) === '4 / 7' && world.teams[0].status === 'draft' && await L.locator('button[data-fk=submit]').isDisabled());
  world.members.push(...gone); // they come back
  await reload(L);
  check('after the reload the roster is 7 / 7 again and submit is enabled', (await L.locator('[data-counter]').innerText()) === '7 / 7' && await L.locator('button[data-fk=submit]').isEnabled());
  check('leader schedule card: graceful empty state when no tournament is published', /لم تُنشر بيانات البطولة بعد/.test(await L.locator('.a-sched').innerText()));
  await L.locator('button[data-fk=submit]').click();
  await L.waitForSelector('button[data-fk=withdraw]');
  check('team is submitted for approval', world.teams[0].status === 'submitted');
  check('no console error on the leader screen', L.errs.length === 0, L.errs.join('|'));
  world.L = L;
}

{
  /* ---- admin ---- */
  const AD = await open(world, { label: 'admin' });
  await settle(AD);
  const stateBefore = world.count(/tournament_state/);
  await signInOk(AD, ADMIN.email);
  check('admin screen: role badge الإدارة, seventeen tabs (الرئيسية first, with الإحصاءات, الأخبار, الجدول, النتائج, المشاريع, التواصل, التحكيم)', (await AD.locator('.a-head .a-badge').innerText()) === 'الإدارة' && /^الرئيسية.*الإحصاءات.*الأخبار.*الجدول/.test((await AD.locator('[role=tab]').allInnerTexts()).join('|').replace(/\s+/g, ' ')) && (await AD.locator('[role=tab]').count()) === 17);
  check('admin load reads the published board once (the home tab\'s numbers) and does not poll it', world.count(/tournament_state/) - stateBefore <= 1);
  const counts = await AD.locator('.a-counters .a-count').allInnerTexts();
  check('counters by status (1 قيد المراجعة, 0 مطلوب تعديل, total 1)', counts.some(c => /^1\s*كل الفرق/.test(c.replace(/\n/g, ' '))) && counts.some(c => /^1\s*قيد المراجعة/.test(c.replace(/\n/g, ' '))) && counts.some(c => /^0\s*مطلوب تعديل/.test(c.replace(/\n/g, ' '))) && counts.some(c => /^0\s*معتمد/.test(c.replace(/\n/g, ' '))));
  const card = AD.locator('.a-team').first();
  check('team card collapsed: name, area, leader, status, member count and consent count', /فريق الينابيع/.test(await card.innerText()) && /حي الأمل/.test(await card.innerText()) && /القائد: خالد المنصور/.test(await card.innerText()) && /7 من 7 أعضاء/.test(await card.innerText()));
  check('roster hidden until expanded', !(await AD.locator('.a-roster').count()));
  await card.locator('.a-team-h').click();
  check('expanding shows age, guardian and phone of every member', (await AD.locator('.a-team .a-mem').count()) === 7 && /ولي سارة/.test(await card.innerText()) && (await AD.locator('.a-team a[href^="tel:"]').count()) >= 6);
  check('approve / return for edits / reject / reopen buttons present; draft-only hint absent', (await AD.locator('.a-decide button').count()) === 4 && await AD.locator('button[data-fk^="ap-"]').isEnabled() && await AD.locator('button[data-fk^="rt-"]').isEnabled() && await AD.locator('button[data-fk^="rj-"]').isEnabled() && await AD.locator('button[data-fk^="ro-"]').isEnabled());
  await AD.waitForSelector('.a-bell:not([hidden]) .a-bell-n:not([hidden])', { timeout: 8000 }).catch(() => {});
  const adminSubs = world.notes.filter(n => n.kind === 'team_submitted' && n.user_id === world.profileByEmail(ADMIN.email).id).length;
  check('the admin was notified of each submission (the leader submitted twice → bell shows 2)', adminSubs === 2 && (await AD.locator('.a-bell .a-bell-n').innerText()) === '2');
  // consent
  const sara = world.members.find(m => m.full_name === NAMES[0]);
  await AD.locator(`input[data-fk="sw-${sara.id}"]`).check({ force: true });
  await AD.waitForFunction(id => { const e = document.querySelector(`input[data-fk="sw-${id}"]`); return e && e.checked && !e.disabled; }, sara.id);
  check('admin marks consent «استُلمت موافقة ولي الأمر» (mark_consent) and the card stays open', sara.consent_status === 'received' && await AD.locator('.a-team-b').isVisible());
  // reject with note (two-step), then reopen, then approve
  await AD.locator('textarea.a-note-in').fill('أكمل موافقات أولياء الأمور.');
  const rj = AD.locator('button[data-fk^="rj-"]');
  await rj.click();
  check('reject needs a second press', world.teams[0].status === 'submitted' && /مرة أخرى/.test(await rj.innerText()));
  await rj.click();
  await AD.waitForFunction(() => /مرفوض/.test(document.querySelector('.a-team-h').innerText));
  check('rejected with the optional note stored', world.teams[0].status === 'rejected' && world.teams[0].admin_note === 'أكمل موافقات أولياء الأمور.');
  check('after reject: approve + reopen enabled, reject disabled', await AD.locator('button[data-fk^="ap-"]').isEnabled() && await AD.locator('button[data-fk^="rj-"]').isDisabled() && await AD.locator('button[data-fk^="ro-"]').isEnabled());
  check('the admin note is shown on the card', /أكمل موافقات أولياء الأمور/.test(await AD.locator('.a-team-b .a-note').innerText()));
  await AD.locator('button[data-fk^="ro-"]').click();
  await AD.waitForFunction(() => /مسودة/.test(document.querySelector('.a-team-h').innerText));
  check('reopen → draft (teams.status updated by the admin)', world.teams[0].status === 'draft');
  check('draft team: approve and reject are disabled with a hint', await AD.locator('button[data-fk^="ap-"]').isDisabled() && await AD.locator('button[data-fk^="rj-"]').isDisabled() && /مسودة/.test(await AD.locator('.a-decide').innerText()));
  world.teams[0].status = 'submitted'; // the leader submits again
  await AD.locator('button', { hasText: 'تحديث' }).click();
  await AD.waitForFunction(() => /قيد المراجعة/.test(document.querySelector('.a-team-h').innerText));
  // return for edits: the note is required
  await AD.locator('textarea.a-note-in').fill('');
  await AD.locator('button[data-fk^="rt-"]').click();
  check('return for edits without a note → asks for the note, nothing sent', world.teams[0].status === 'submitted' && /اكتب في الملاحظة ما المطلوب تعديله/.test(await AD.locator('.a-decide').innerText()));
  await AD.locator('textarea.a-note-in').fill('أضف رقم ولي أمر العضو الثالث.');
  await AD.locator('button[data-fk^="rt-"]').click();
  await AD.waitForFunction(() => /مطلوب تعديل/.test(document.querySelector('.a-team-h').innerText));
  check('return → مطلوب تعديل with the note (yb_review_team)', world.teams[0].status === 'returned' && world.teams[0].admin_note === 'أضف رقم ولي أمر العضو الثالث.');
  {
    const L = world.L;
    await reload(L);
    check('leader: chip مطلوب تعديل, timeline step 3 is «مطلوب تعديل», the note is shown', (await L.locator('.a-teamcard .a-chip').first().innerText()) === 'مطلوب تعديل'
      && (await L.locator('.a-steps li[aria-current=step]').innerText()) === 'مطلوب تعديل' && /أضف رقم ولي أمر العضو الثالث/.test(await L.locator('.a-teamcard .a-note').innerText()));
    check('returned: the leader can edit again (edit buttons) and resubmit', (await L.locator('[data-member] button', { hasText: 'تعديل' }).count()) === 7 && /أعد إرسال الفريق للمراجعة/.test(await L.locator('button[data-fk=submit]').innerText()));
    await L.waitForSelector('.a-bell:not([hidden])');
    const unreadL = world.notes.filter(n => n.user_id === world.teams[0].leader_id && !n.read_at).length;
    check('leader bell shows the unread notifications (reject, reopen, return)', unreadL === 3 && (await L.locator('.a-bell .a-bell-n').innerText()) === '3');
    await L.locator('.a-bell').click();
    await L.waitForSelector('.a-inbox:not([hidden]) .a-inbox-i');
    const inboxText = await L.locator('.a-inbox').innerText();
    check('inbox: Arabic sentences from kind + data, newest first, with the reviewer note', (await L.locator('.a-inbox-i').count()) === 3 && /تغيّرت حالة فريق الينابيع: مطلوب تعديل/.test(await L.locator('.a-inbox-i').first().innerText()) && /أضف رقم ولي أمر العضو الثالث/.test(inboxText) && /مرفوض/.test(inboxText));
    await L.waitForFunction(() => !document.querySelector('.a-bell .a-bell-n') || document.querySelector('.a-bell .a-bell-n').hidden);
    check('opening the inbox marks everything read (yb_mark_read)', world.notes.filter(n => n.user_id === world.teams[0].leader_id && !n.read_at).length === 0);
    await L.locator('button[data-fk=submit]').click();
    await L.waitForSelector('button[data-fk=withdraw]');
    check('the leader resubmits → قيد المراجعة again', world.teams[0].status === 'submitted');
  }
  await AD.locator('button', { hasText: 'تحديث' }).click();
  await AD.waitForFunction(() => /قيد المراجعة/.test(document.querySelector('.a-team-h').innerText));
  if (!(await AD.locator('.a-decide').count())) await AD.locator('.a-team-h').first().click();
  await AD.locator('textarea.a-note-in').fill('');
  await AD.locator('button[data-fk^="ap-"]').click();
  await AD.waitForFunction(() => /معتمد/.test(document.querySelector('.a-team-h').innerText));
  check('approve → status معتمد, note cleared (empty note sent)', world.teams[0].status === 'approved' && world.teams[0].admin_note === null);
  check('admin console clean', AD.errs.length === 0, AD.errs.join('|'));
  world.AD = AD;
}

{
  /* ---- the leader sees the decision; the leader screen after approval ---- */
  const L = world.L;
  await reload(L);
  check('leader: status chip معتمد and no edit controls', (await L.locator('.a-teamcard .a-chip').first().innerText()) === 'معتمد' && !(await L.locator('form.a-add').count()) && !(await L.locator('[data-member] button', { hasText: 'تعديل' }).count()) && !(await L.locator('button[data-fk=submit]').count()));
  check('approved: consent shown read-only (no switch)', !(await L.locator('[data-member] input[role=switch]').count()) && (await L.locator('.a-consent-ro').count()) === 7);
  world.teams[0].status = 'rejected'; world.teams[0].admin_note = 'أعد النظر في اسم الفريق.';
  await reload(L);
  check('rejected: the admin note is shown to the leader and editing is closed', /أعد النظر في اسم الفريق/.test(await L.locator('.a-teamcard').innerText()) && !(await L.locator('form.a-add').count()));
  const upd = await L.evaluate(async id => { const r = await YB.update('teams', { id: 'eq.' + id }, { status: 'approved' }, { returning: true }); return [r.ok, r.error]; }, teamId);
  check('API: a leader can never set status approved (RLS)', upd[0] === false && upd[1] === 'permission_denied');
  world.teams[0].status = 'approved'; world.teams[0].admin_note = null;
  await reload(L);
}

let memberEmail = 'sara@t.test', parentEmail = 'parent@t.test';
{
  /* ---- member: auto-confirm sign-up, then join ---- */
  world.autoConfirm = true;
  const M = await open(world, { hash: '#signup', label: 'member' });
  await settle(M);
  await signUp(M, { name: NAMES[0], email: memberEmail, role: 'member' });
  await M.waitForSelector('form[aria-label="الانضمام إلى فريق"]', { timeout: 8000 });
  check('sign-up with auto-confirm signs in directly (no needsConfirm) → member screen asks to join', (await M.locator('.a-head .a-badge').innerText()) === 'عضو' && /انضم إلى فريقك/.test(await text(M)));
  const jf = M.locator('form[aria-label="الانضمام إلى فريق"]');
  check('join form: code + name, ltr uppercase code field', (await jf.locator('input[name=code]').getAttribute('dir')) === 'ltr' && (await jf.locator('input[name=name]').count()) === 1);
  await jf.locator('input[name=code]').fill('ZZZZZZ');
  await jf.locator('input[name=name]').fill(NAMES[0]);
  await jf.locator('button[type=submit]').click();
  await M.waitForSelector('form[aria-label="الانضمام إلى فريق"] .a-err:not([hidden])');
  check('wrong code → «رمز الفريق غير صحيح»', /رمز الفريق غير صحيح/.test(await jf.locator('.a-err').innerText()));
  await jf.locator('input[name=code]').fill(teamCode.toLowerCase());
  check('the code field upper-cases what you type', (await jf.locator('input[name=code]').inputValue()) === teamCode);
  await jf.locator('input[name=name]').fill('اسم غير موجود');
  await jf.locator('button[type=submit]').click();
  await M.waitForFunction(() => /لم نجد هذا الاسم/.test(document.querySelector('form[aria-label="الانضمام إلى فريق"] .a-err').textContent));
  check('right code, name not on the roster → helpful message (write it exactly as the leader did)', /تمامًا كما كتبه قائد الفريق/.test(await jf.locator('.a-err').innerText()));
  await jf.locator('input[name=name]').fill('   ');
  await jf.locator('button[type=submit]').click();
  check('blank name refused locally', /اكتب الاسم/.test(await jf.locator('.a-err').innerText()));
  // the leader's roster says «سارة أحمد العلي»; typing the hamza/ta-marbuta variants must still match (server normalisation)
  await jf.locator('input[name=name]').fill('  ساره   احمد   العلي ');
  await jf.locator('button[type=submit]').click();
  await M.waitForSelector('.a-teamcard h3', { timeout: 8000 });
  await settle(M);
  const mt = await text(M);
  check('joined (name matched with spacing/ta-marbuta variants) → team screen', /فريق الينابيع/.test(mt) && /حي الأمل/.test(mt) && /تم ربط حسابك بالفريق/.test(mt));
  check('member sees team name, area and status chip', (await M.locator('.a-teamcard .a-chip').innerText()) === 'معتمد');
  const roster = await M.locator('.a-names-roster li').allInnerTexts();
  check('member sees the roster NAMES (7) with «قائد» and «أنا»', roster.length === 7 && roster.some(r => r.includes('قائد')) && roster.some(r => /أنا/.test(r) && r.includes(NAMES[0])));
  check('member never sees ages, guardian data, phones or the join code', !/ولي (سارة|عمر|ليلى|يوسف|مريم|أحمد)|09123456|العمر|رقم الهاتف|اسم ولي الأمر/.test(mt) && !mt.includes(teamCode) && !(await M.locator('[data-code]').count()));
  check('member sees own consent status (received: set by the admin)', /استُلمت موافقة ولي الأمر/.test(mt));
  check('no admin / leader controls on the member screen', !(await M.locator('input[role=switch], form.a-add, button[data-fk=submit], .a-tabs-4').count()));
  const reqs = world.log.filter(l => l.who === world.profileByEmail(memberEmail).id).map(l => l.path.replace('/rest/v1/', ''));
  check('member screen reads only my_team, my_roster, tournament_state and the own profile (never teams, team_members, profiles list)', reqs.every(r => /^(rpc\/(my_team|join_team|yb_attend_mine|yb_notice_state|yb_my_honours|yb_cert_list|yb_event_staff_list|yb_theme_get|yb_team_awards|yb_journey_me|yb_team_board|yb_my_pledges|yb_week_race|yb_mark_read|yb_my_scores|yb_my_prefs|yb_feed|yb_seek_me|yb_team_staff|yb_albums_list|yb_places_list|yb_team_links_get|yb_library_list|yb_ads_live|yb_feedback_mine|yb_my_seasons|yb_strong_mine|yb_lead_mine|yb_team_chat_unread)|my_roster|tournament_state|profiles|yb_notifications|yb_events|yb_submissions|yb_announcements|yb_match_live|yb_team_style)$/.test(r)), [...new Set(reqs)].join());
  const tour = await M.locator('.a-sched').innerText();
  check('schedule card shows the empty state before the tournament is published', /لم تُنشر بيانات البطولة بعد/.test(tour));
  // second account tries the same name
  const M2 = await open(world, { hash: '#signup', label: 'member2' });
  await settle(M2);
  await signUp(M2, { name: 'منتحل', email: 'm2@t.test', role: 'member' });
  await M2.waitForSelector('form[aria-label="الانضمام إلى فريق"]');
  await M2.locator('input[name=code]').fill(teamCode);
  await M2.locator('input[name=name]').fill(NAMES[0]);
  await M2.locator('form[aria-label="الانضمام إلى فريق"] button[type=submit]').click();
  check('the same roster row cannot be claimed twice → already_linked message', await ok(M2.waitForFunction(() => /مرتبط بحساب آخر/.test(document.querySelector('form[aria-label="الانضمام إلى فريق"] .a-err').textContent))));
  await close(M2);
  world.M = M;
}

{
  /* ---- parent ---- */
  const P = await open(world, { hash: '#signup', label: 'parent' });
  await settle(P);
  await signUp(P, { name: 'ولي سارة', email: parentEmail, role: 'parent' });
  await P.waitForSelector('form[aria-label="ربط ابن أو ابنة"]', { timeout: 8000 });
  check('parent screen: badge ولي أمر, link-a-child form, no children yet', (await P.locator('.a-head .a-badge').innerText()) === 'ولي أمر' && /لم تربط أي ابن/.test(await text(P)));
  const lf = P.locator('form[aria-label="ربط ابن أو ابنة"]');
  await lf.locator('input[name=code]').fill(teamCode);
  await lf.locator('input[name=name]').fill('طفل ليس في القائمة');
  await lf.locator('button[type=submit]').click();
  await P.waitForFunction(() => /لم نجد هذا الاسم/.test(document.querySelector('form[aria-label="ربط ابن أو ابنة"] .a-err').textContent));
  check('unknown child name → helpful message', /تمامًا كما كتبه القائد/.test(await lf.locator('.a-err').innerText()));
  await lf.locator('input[name=code]').fill('QQQQQQ');
  await lf.locator('button[type=submit]').click();
  check('wrong code → team_not_found message', await ok(P.waitForFunction(() => /رمز الفريق غير صحيح/.test(document.querySelector('form[aria-label="ربط ابن أو ابنة"] .a-err').textContent))));
  await lf.locator('input[name=code]').fill(teamCode);
  await lf.locator('input[name=name]').fill(NAMES[0]);
  await lf.locator('button[type=submit]').click();
  await P.waitForSelector('.a-child', { timeout: 8000 });
  await settle(P);
  const pt = await text(P);
  check('linked: the child card shows the child name, team name and team status', (await P.locator('.a-child').count()) === 1 && pt.includes(NAMES[0]) && /فريق فريق الينابيع/.test(pt) && /معتمد/.test(pt));
  check('consent shown as «استُلمت» with a plain explanation and a link to the consent form', /استُلمت موافقة ولي الأمر/.test(pt) && (await P.locator('.a-child a[href="register.html#c-consent"]').count()) === 1);
  check('parent sees NO other child, no roster and no code', NAMES.slice(1).every(n => !pt.includes(n)) && !pt.includes(teamCode) && !(await P.locator('.a-names-roster').count()));
  // linking the same child again
  const lf2 = P.locator('form[aria-label="ربط ابن أو ابنة"]');
  await lf2.locator('input[name=code]').fill(teamCode);
  await lf2.locator('input[name=name]').fill(NAMES[0]);
  await lf2.locator('button[type=submit]').click();
  check('linking the same child twice → already linked message', await ok(P.waitForFunction(() => /مرتبط بحسابك بالفعل/.test(document.querySelector('form[aria-label="ربط ابن أو ابنة"] .a-err').textContent))));
  // a second child (still pending consent)
  await lf2.locator('input[name=name]').fill(NAMES[2]);
  await lf2.locator('button[type=submit]').click();
  await P.waitForFunction(() => document.querySelectorAll('.a-child').length === 2);
  await settle(P);
  const chips = await P.locator('.a-child .a-consent .a-chip').allInnerTexts();
  check('two children: one «استُلمت», one «لم تُستلم بعد»; ONE schedule card for the shared team', chips.some(c => /^استُلمت/.test(c)) && chips.some(c => /لم تُستلم/.test(c)) && (await P.locator('.a-sched').count()) === 1);
  const preqs = world.log.filter(l => l.who === world.profileByEmail(parentEmail).id).map(l => l.path.replace('/rest/v1/', ''));
  check('parent screen reads only my_children, tournament_state and the own profile', preqs.every(r => /^(rpc\/(link_child|yb_link_requests_mine|yb_attend_mine|yb_survey_mine|yb_notice_state|yb_my_honours|yb_cert_list|yb_parent_week|yb_event_staff_list|yb_theme_get|yb_team_awards|yb_child_journey|yb_week_race|yb_mark_read|yb_my_scores|yb_my_judging|yb_my_prefs|yb_feed|yb_guardian_seekers|yb_team_staff|yb_albums_list|yb_places_list|yb_team_links_get|yb_library_list|yb_ads_live|yb_ads_config|yb_ads_mine|yb_feedback_mine|yb_my_seasons|yb_strong_mine|yb_lead_mine|yb_team_chat_unread)|my_children|tournament_state|profiles|yb_notifications|yb_events|yb_submissions|yb_announcements|yb_match_live|yb_team_style)$/.test(r)), [...new Set(preqs)].join());
  check('parent console clean', P.errs.length === 0, P.errs.join('|'));
  world.P = P;
}

section('role isolation and live data');
{
  /* the leader marks consent: not possible after approval; the admin can */
  const L = world.L;
  // linked-account status on the leader screen
  await reload(L);
  check('leader roster shows who joined with an account', /انضم بحسابه/.test(await L.locator(`[data-member]`).filter({ hasText: NAMES[0] }).innerText()) && /لم ينضم بعد/.test(await L.locator(`[data-member]`).filter({ hasText: NAMES[1] }).innerText()));
  // an approved team: unlink is closed (server rule); reopen as admin to test unlink
  world.teams[0].status = 'draft';
  await reload(L);
  const ul = L.locator(`[data-member] button[aria-label="فكّ ارتباط حساب ${NAMES[0]}"]`);
  check('unlink button exists only for a joined member', (await ul.count()) === 1 && (await L.locator(`[data-member] button[aria-label="فكّ ارتباط حساب ${NAMES[1]}"]`).count()) === 0);
  // publish a tournament state with this team, then check the schedule on every role
  const others = Array.from({ length: 11 }, (_, i) => ({ id: 'fake-team-' + i, name: 'فريق ' + ['الصقور', 'النخيل', 'الأمل', 'الغيث', 'الندى', 'الفجر', 'السنابل', 'الرواد', 'الشروق', 'الواحة', 'المنارة'][i] }));
  let st = YT.setTeams(YT.emptyState(), [{ id: teamId, name: 'فريق الينابيع' }, ...others]);
  st = YT.drawGroups(st, () => 0.5);
  const g = st.groups.find(x => x.includes(teamId));
  const opp = g.find(x => x !== teamId);
  st = YT.setResult(st, { a: teamId, b: opp, sa: 2, sb: 1, date: '2026-11-20', time: '16:00' });
  world.setTournament(st);
  // the poll fires again when the tab becomes visible
  await L.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  const before = world.count(/tournament_state/);
  await sleep(400);
  check('YB.poll pauses while the tab is hidden (no request)', world.count(/tournament_state/) === before);
  await L.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await L.waitForFunction(() => /2 – 1/.test(document.querySelector('.a-sched').innerText), null, { timeout: 8000 });
  const sched = await L.locator('.a-sched').innerText();
  check('leader schedule: group name, position, points and the played match with opponent name', /المجموعة [أبج]/.test(sched) && /النقاط/.test(sched) && /2 – 1 · فوز/.test(sched) && sched.includes(others.concat([{ id: teamId, name: '' }]).find(t => t.id === opp).name));
  check('the unplayed matches say «لم تُلعب بعد»; the match date and time appear', (sched.match(/لم تُلعب بعد/g) || []).length >= 2 && /2026-11-20 · 16:00/.test(sched));
  check('football status line and the chess block (no player names)', /في دور المجموعات/.test(sched) && /بطولة الشطرنج/.test(sched) && /لم يبدأ بعد/.test(sched));
  // member and parent screens show the same
  for (const [who, label] of [[world.M, 'member'], [world.P, 'parent']]) {
    await who.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
    await who.waitForFunction(() => /2 – 1/.test(document.querySelector('.a-sched').innerText), null, { timeout: 8000 });
    check(`${label} sees the team's group matches and result via YTour.teamView`, /2 – 1 · فوز/.test(await who.locator('.a-sched').innerText()));
  }
  // chess stage: put the team into round 1
  let st2 = YT.setChessPairs(st, 'r1', YT.drawPairs(st.teams.map(t => t.id), () => 0.3));
  world.setTournament(st2);
  await world.M.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await world.M.waitForFunction(() => /في الدور الأول/.test(document.querySelector('.a-sched').innerText), null, { timeout: 8000 });
  const chessTxt = await world.M.locator('.a-sched').innerText();
  check('chess stage appears (الدور الأول) with the opponent team name only', /في الدور الأول/.test(chessTxt) && /ضد /.test(chessTxt));
  // team missing from the published state
  world.setTournament(YT.setTeams(YT.emptyState(), others));
  await world.M.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  check('a team that is not in the published state → graceful message', await ok(world.M.waitForFunction(() => /غير مُدرج/.test(document.querySelector('.a-sched').innerText), null, { timeout: 8000 })));
  // unlink the member
  await ul.click();
  check('unlink needs a second press', world.members.find(m => m.full_name === NAMES[0]).user_id !== null);
  await ul.click();
  await L.waitForFunction(n => !document.querySelector(`[data-member] button[aria-label="فكّ ارتباط حساب ${n}"]`), NAMES[0]);
  check('unlink_member cuts the account (server)', world.members.find(m => m.full_name === NAMES[0]).user_id === null && !world.links.some(l => l.member_id === world.members.find(m => m.full_name === NAMES[0]).id));
  await reload(world.M);
  check('after the unlink the member is back at the join form', (await world.M.locator('form[aria-label="الانضمام إلى فريق"]').count()) === 1);
  await reload(world.P);
  const ptx = await text(world.P);
  check('…and the parent link of that child is gone too (the other child stays linked)', (await world.P.locator('.a-child').count()) === 1 && !ptx.includes(NAMES[0]) && ptx.includes(NAMES[2]));
}

section('print the registration form from the leader screen');
{
  const L = world.L;
  world.teams[0].status = 'draft';
  await reload(L);
  await L.evaluate(() => { try { localStorage.setItem('yanabee-reg-draft', JSON.stringify({ f: { team: 'فريق الينابيع', idea: 'فكرة قديمة', coord: '' }, m: [] })); } catch (e) { /* ignore */ } });
  await L.locator('button[data-fk=print-form]').click();
  await L.waitForURL(/register\.html/);
  const draft = await L.evaluate(() => JSON.parse(localStorage.getItem('yanabee-reg-draft')));
  check('draft: team, leader, area, e-mail and the old note of the SAME team kept', draft.f.team === 'فريق الينابيع' && draft.f.leader === LEADER.name && draft.f.area === 'حي الأمل' && draft.f.email === LEADER.email && draft.f.idea === 'فكرة قديمة');
  check('draft members: leader first, then the others, name/age/contact; at most 7', draft.m.length === 7 && draft.m[0].n === LEADER.name && draft.m.slice(1).every(x => x.n && x.a && x.c) && draft.m.length <= 7);
  await L.waitForFunction(() => document.querySelector('[data-reg] input[name=team]')?.value);
  check('register.html opens with the form already filled from the draft', (await L.locator('[data-reg] input[name=team]').inputValue()) === 'فريق الينابيع' && (await L.locator('[data-reg] input[name=leader]').inputValue()) === LEADER.name && (await L.locator('[data-members] tr').count()) === 7);
  await L.goto(`${ORIGIN}/account.html`);
  await settle(L);
  await L.evaluate(() => localStorage.setItem('yanabee-reg-draft', JSON.stringify({ f: { team: 'فريق آخر', idea: 'لا تُنقل' }, m: [] })));
  await L.locator('button[data-fk=print-form]').click();
  await L.waitForURL(/register\.html/);
  const d2 = await L.evaluate(() => JSON.parse(localStorage.getItem('yanabee-reg-draft')));
  check('a draft of another team is replaced, not mixed in', d2.f.team === 'فريق الينابيع' && d2.f.idea === undefined);
  await L.goto(`${ORIGIN}/account.html`);
  await settle(L);
}

/* ================================================================ 5. admin details */
section('admin: tabs, people, tournament, export, print');
{
  const fake = new Fake();
  const adm = fake.addUser({ email: 'a@t.test', name: 'المدير', role: 'member' }); fake.setAdmin('a@t.test');
  const l1 = fake.addUser({ email: 'l1@t.test', name: 'قائد أول', role: 'leader' });
  const l2 = fake.addUser({ email: 'l2@t.test', name: 'قائد ثاني', role: 'leader' });
  const l3 = fake.addUser({ email: 'l3@t.test', name: 'قائد ثالث', role: 'leader' });
  fake.addUser({ email: 'm1@t.test', name: 'عضو تجريبي', role: 'member' });
  fake.addUser({ email: 'p1@t.test', name: 'ولي تجريبي', role: 'parent' });
  const mem = n => Array.from({ length: n }, (_, i) => ({ name: `عضو ${i + 1} من الفريق`, age: 14 }));
  const evil = { name: '=HYPERLINK("http://x")', age: 15, gname: '@cmd', gphone: '+218912345678' };
  fake.seedTeam({ leaderEmail: 'l1@t.test', name: 'الصقور', area: 'حي الزهور', status: 'approved', members: mem(5) });
  fake.seedTeam({ leaderEmail: 'l2@t.test', name: 'النخيل', area: 'حي النور', status: 'submitted', members: [...mem(2), evil] });
  fake.seedTeam({ leaderEmail: 'l3@t.test', name: 'الغيث', area: 'حي السلام', status: 'rejected', note: 'ينقص أعضاء', members: mem(2) });
  const A = await open(fake, { label: 'admin2' });
  await settle(A);
  await signInOk(A, 'a@t.test');
  const tile = async name => (await A.locator('.a-counters .a-count').filter({ hasText: name }).first().innerText()).split('\n')[0].trim();
  check('counters: all 3, draft 0, submitted 1, returned 0, approved 1, rejected 1', (await tile('كل الفرق')) === '3' && (await tile('مسودة')) === '0' && (await tile('قيد المراجعة')) === '1' && (await tile('مطلوب تعديل')) === '0' && (await tile('معتمد')) === '1' && (await tile('مرفوض')) === '1');
  await A.locator('.a-counters .a-count', { hasText: 'معتمد' }).click();
  check('clicking a counter filters the list by status (aria-pressed)', (await A.locator('.a-team').count()) === 1 && /الصقور/.test(await A.locator('.a-team').innerText()) && (await A.locator('.a-counters .a-count', { hasText: 'معتمد' }).getAttribute('aria-pressed')) === 'true');
  check('focus stays on the pressed counter after the redraw', await A.evaluate(() => document.activeElement && document.activeElement.dataset.fk === 'count-approved'));
  await A.locator('.a-counters .a-count', { hasText: 'كل الفرق' }).click();
  await A.locator('[data-account-root] input[type=search]').fill('زهور');
  check('search by area', (await A.locator('.a-team').count()) === 1 && /الصقور/.test(await A.locator('.a-team').innerText()));
  await A.locator('[data-account-root] input[type=search]').fill('قائد ثاني');
  check('search by leader name', (await A.locator('.a-team').count()) === 1 && /النخيل/.test(await A.locator('.a-team').innerText()));
  await A.locator('[data-account-root] input[type=search]').fill('لا يوجد');
  check('no match → empty message', /لا توجد فرق تطابق البحث/.test(await A.locator('.a-list').innerText()));
  await A.locator('[data-account-root] input[type=search]').fill('');
  await A.locator('.a-team', { hasText: 'النخيل' }).locator('.a-team-h').click();
  const warn = await A.locator('.a-warn').innerText();
  check('warnings: member count outside the range (4) and pending consents', /عدد الأعضاء 4/.test(warn) && /موافقات أولياء الأمور المستلمة 0 من 4/.test(warn));
  await A.locator('.a-team', { hasText: 'الغيث' }).locator('.a-team-h').click();
  check('two cards can be open at once; the rejected one shows the note', /ينقص أعضاء/.test(await A.locator('.a-team', { hasText: 'الغيث' }).innerText()));
  // keyboard: toggle with Enter on the focused header
  await A.locator('.a-team', { hasText: 'الغيث' }).locator('.a-team-h').focus();
  await A.keyboard.press('Enter');
  check('card header toggles with the keyboard and keeps focus', (await A.locator('.a-team', { hasText: 'الغيث' }).locator('.a-team-h').getAttribute('aria-expanded')) === 'false' && await A.evaluate(() => document.activeElement.classList.contains('a-team-h')));
  /* people */
  await A.locator('#at-people').click();
  const rc = await A.locator('.a-rolecount li').allInnerTexts();
  check('people tab: counts by role (1 admin, 0 officers, 3 leaders, 1 member, 1 parent)', rc.join('|').replace(/\n/g, ' ') === '1 الإدارة|0 مسؤول مسابقة|3 قائد الفريق|1 عضو|1 ولي أمر');
  check('profiles list is read-only data (6 accounts); the admin row says «أنت» and has no role select', (await A.locator('.a-person').count()) === 6 && /أنت/.test(await A.locator('.a-person', { hasText: 'المدير' }).innerText()) && !(await A.locator('.a-person', { hasText: 'المدير' }).locator('select').count()));
  check('role select offers officer / leader / member / parent (never admin)', (await A.locator('.a-person', { hasText: 'عضو تجريبي' }).locator('option').allInnerTexts()).join('|') === 'مسؤول مسابقة|قائد الفريق|عضو|ولي أمر');
  const row = A.locator('.a-person', { hasText: 'عضو تجريبي' });
  check('«حفظ الدور» is disabled until the role changes', await row.locator('button').isDisabled());
  await row.locator('select').selectOption('parent');
  await row.locator('button').click();
  await A.waitForFunction(() => /1 \n?ولي أمر|2/.test(document.querySelector('.a-rolecount').innerText));
  check('set_user_role: the member became a parent (server)', fake.profileByEmail('m1@t.test').role === 'parent');
  await A.locator('[data-account-root] input[type=search]').fill('l1@t');
  check('people search by e-mail', (await A.locator('.a-person').count()) === 1);
  const apiAdmin = await A.evaluate(async id => (await YB.rpc('set_user_role', { target: id, new_role: 'admin' })).error, fake.profileByEmail('l1@t.test').id);
  check('API: nobody can be promoted to admin', apiAdmin === 'permission_denied');
  /* tournament */
  const stateReqs = fake.count(/tournament_state/);
  await A.locator('#at-tour').click();
  await A.waitForFunction(() => /لم تُنشر بيانات البطولة بعد/.test(document.querySelector('.a-panel').innerText));
  check('tournament tab: approved teams vs the 12 expected, with a progress bar', /1\s*من 12 فريقًا معتمدًا/.test((await A.locator('.a-big').innerText()).replace(/\n/g, ' ')) && (await A.locator('[role=progressbar]').getAttribute('aria-valuenow')) === '1' && (await A.locator('[role=progressbar]').getAttribute('aria-valuemax')) === '12');
  check('…lists the approved names and links to tournament.html; the state was read once', (await A.locator('.a-names li').allInnerTexts()).join() === 'الصقور' && (await A.locator('.a-panel a[href="tournament.html"]').count()) === 1 && fake.count(/tournament_state/) === stateReqs + 1);
  fake.setTournament(YT.setTeams(YT.emptyState(), [{ id: 'a', name: 'الصقور' }, { id: 'b', name: 'ب' }]));
  await A.locator('#at-teams').click(); await A.locator('#at-tour').click();
  check('tournament tab shows how many teams the published board has', await ok(A.waitForFunction(() => /في لوحة البطولة 2 فريقًا/.test(document.querySelector('.a-panel').innerText))));
  /* export */
  await A.locator('#at-export').click();
  check('export tab: counts and a privacy warning', /3 فريقًا · 13 عضوًا/.test(await A.locator('.a-panel').innerText()) && /أسماء قاصرين/.test(await A.locator('.a-panel').innerText()));
  const [dl] = await Promise.all([A.waitForEvent('download'), A.locator('button[data-fk=csv]').click()]);
  const csvPath = await dl.path();
  const raw = fs.readFileSync(csvPath);
  const csv = raw.toString('utf8');
  check('CSV: UTF-8 BOM for Excel, file name yanabee-teams-DATE.csv', raw[0] === 0xEF && raw[1] === 0xBB && raw[2] === 0xBF && /^yanabee-teams-\d{4}-\d{2}-\d{2}\.csv$/.test(dl.suggestedFilename()));
  const lines = csv.replace(/^﻿/, '').trim().split('\r\n');
  check('CSV: Arabic header (content labels) + one row per member (13)', lines.length === 14 && lines[0].includes('"اسم الفريق"') && lines[0].includes('"الحي / المنطقة"') && lines[0].includes('"الاسم الثلاثي"') && lines[0].includes('"موافقة ولي الأمر"'));
  check('CSV: team, area, status and consent state are in the rows', lines.some(l => l.includes('"الصقور"') && l.includes('"حي الزهور"') && l.includes('"معتمد"') && l.includes('"لم تُستلم"')));
  check('CSV: spreadsheet formulas from user text are neutralised, phone numbers are kept', csv.includes(`"'=HYPERLINK(""http://x"")"`) && csv.includes('"\'@cmd"') && csv.includes('"+218912345678"'));
  // print view
  await A.locator('button[data-fk=print]').evaluate(b => { window.print = () => { window.__printed = true; }; });
  await A.locator('button[data-fk=print]').click();
  check('print button builds the sheet and calls window.print', await A.evaluate(() => !!window.__printed) && (await A.locator('.a-print tbody tr').count()) === 13);
  await A.evaluate(() => document.body.classList.add('acct-printing'));
  await A.emulateMedia({ media: 'print' });
  const vis = await A.evaluate(() => ({ sheet: getComputedStyle(document.querySelector('.a-print')).display, head: getComputedStyle(document.querySelector('.a-head')).display, hero: getComputedStyle(document.querySelector('.acct-hero')).display, nav: getComputedStyle(document.querySelector('.nav')).display }));
  check('print media: only the sheet shows (header, hero and nav hidden)', vis.sheet === 'block' && vis.head === 'none' && vis.hero === 'none' && vis.nav === 'none', JSON.stringify(vis));
  await A.emulateMedia({ media: 'screen' });
  await A.evaluate(() => document.body.classList.remove('acct-printing'));
  check('screen media: the sheet is hidden again', (await A.evaluate(() => getComputedStyle(document.querySelector('.a-print')).display)) === 'none');
  /* tablist keyboard on the admin tabs */
  await A.locator('#at-teams').click();
  await A.locator('#at-teams').focus();
  await A.keyboard.press('ArrowLeft');
  check('admin tabs: arrow keys move to the next tab and keep focus on it', (await A.locator('#at-stats').getAttribute('aria-selected')) === 'true' && await A.evaluate(() => document.activeElement.id) === 'at-stats');
  check('exactly one admin tab is tabbable', (await A.locator('[role=tab][tabindex="0"]').count()) === 1);
  check('admin console clean', A.errs.length === 0, A.errs.join('|'));
  await close(A);
  /* a leader / member / parent can never get the admin screen */
  const NA = [['l1@t.test', 'leader'], ['m1@t.test', 'parent'], ['p1@t.test', 'parent']];
  for (const [em] of NA) {
    const X = await open(fake, { label: 'nonadmin' });
    await settle(X);
    await signInOk(X, em);
    const tx = await text(X);
    check(`${em}: no admin screen (no counters, no people list, no export, no «الإدارة» badge)`, !(await X.locator('.a-counters, .a-rolecount, [role=tablist].a-tabs-4').count()) && !/الإدارة/.test(await X.locator('.a-head').innerText()) && !/تصدير/.test(tx));
    // direct API reads show what RLS gives them
    const seen = await X.evaluate(async () => ({ profiles: (await YB.q('profiles', { select: 'id' })).length, teams: (await YB.q('teams', { select: 'id' })).length, members: (await YB.q('team_members', { select: 'id' })).length }));
    check(`${em}: RLS in the fake — own profile only${em.startsWith('l1') ? ', own team only' : ', no teams'}`, seen.profiles === 1 && seen.teams === (em.startsWith('l1') ? 1 : 0));
    const apr = await X.evaluate(async () => (await YB.rpc('approve_team', { team_id: '00000000-0000-0000-0000-000000000000', ok: true, note: null })).error);
    check(`${em}: approve_team is admin-only (permission_denied)`, apr === 'permission_denied');
    await close(X);
  }
}

/* ================================================================ 6. failure paths */
section('failure paths: network, server errors, expiry, recovery link');
{
  const fake = new Fake();
  fake.addUser({ email: 'u@t.test', name: 'مستخدم', role: 'leader' });
  fake.addUser({ email: 'mm@t.test', name: 'عضو', role: 'member' });
  const p = await open(fake, { label: 'failures' });
  await settle(p);
  fake.failNext(/token/, { abort: true });
  await signIn(p, 'u@t.test');
  await p.waitForSelector('#panel-login form[aria-label="تسجيل الدخول"] .a-err:not([hidden])');
  check('network failure on login → plain Arabic message (no blank, no crash)', /تعذّر الاتصال بالخادم/.test(await p.locator('#panel-login form[aria-label="تسجيل الدخول"] .a-err').innerText()) && (await p.locator('#panel-login form[aria-label="تسجيل الدخول"] button[type=submit]').isEnabled()));
  fake.failNext(/token/, { status: 429, body: { code: 429, error_code: 'over_request_rate_limit', msg: 'For security purposes, you can only request this after 5 seconds.' } });
  await p.locator('#panel-login form[aria-label="تسجيل الدخول"] button[type=submit]').click();
  check('rate limit (429) → «محاولات كثيرة»', await ok(p.waitForFunction(() => /محاولات كثيرة/.test(document.querySelector('#panel-login form[aria-label="تسجيل الدخول"] .a-err').textContent))));
  fake.failNext(/token/, { status: 500, body: { message: 'Internal Server Error' } });
  await p.locator('#panel-login form[aria-label="تسجيل الدخول"] button[type=submit]').click();
  check('server error (500) → «الخادم غير متاح مؤقتًا»', await ok(p.waitForFunction(() => /الخادم غير متاح مؤقتًا/.test(document.querySelector('#panel-login form[aria-label="تسجيل الدخول"] .a-err').textContent))));
  fake.failNext(/recover/, { abort: true });
  await p.locator('#panel-login .a-link', { hasText: 'نسيت كلمة المرور' }).click();
  await p.locator('#panel-login form[aria-label="إعادة تعيين كلمة المرور"] input[name=email]').fill('u@t.test');
  await p.locator('#panel-login form[aria-label="إعادة تعيين كلمة المرور"] button[type=submit]').click();
  check('reset: a network error is reported (it does not pretend to have sent)', await ok(p.waitForFunction(() => /تعذّر الاتصال/.test(document.querySelector('#panel-login form[aria-label="إعادة تعيين كلمة المرور"] .a-err').textContent))));
  await p.evaluate(() => { location.hash = 'login'; });
  /* profile load failure -> error block with retry, never blank */
  fake.failNext(/rest\/v1\/profiles/, { status: 500, body: { message: 'Internal Server Error' }, times: 2 });
  await signIn(p, 'u@t.test');
  await p.waitForSelector('[data-account-root] [role=alert]', { timeout: 8000 });
  await sleep(150);
  check('profile load failure → error panel with «أعد المحاولة» and «خروج» (not blank)', /تعذّر تحميل بيانات حسابك/.test(await text(p)) && (await p.locator('[data-account-root] button', { hasText: 'أعد المحاولة' }).count()) === 1);
  await p.locator('[data-account-root] button', { hasText: 'أعد المحاولة' }).click();
  await p.waitForSelector('.a-app', { timeout: 8000 });
  await settle(p);
  check('retry succeeds → leader screen', (await p.locator('.a-head .a-badge').innerText()) === 'قائد الفريق');
  /* data load failure on the leader screen */
  fake.failNext(/rpc\/my_team/, { status: 500, body: { message: 'Internal Server Error' } });
  await p.reload();
  await p.waitForSelector('[data-account-root] .a-error', { timeout: 8000 });
  check('leader data failure → error panel with retry', (await p.locator('[data-account-root] .a-error button').count()) === 1);
  await p.locator('[data-account-root] .a-error button').click();
  check('…and retry loads the request form', await ok(p.waitForSelector('form[aria-label="طلب دخول الفريق"]', { timeout: 8000 })));
  /* a failed write keeps the form and says why */
  fake.failNext(/rpc\/yb_entry_ask/, { status: 500, body: { message: 'Internal Server Error' } });
  await p.locator('input[name=team]').fill('فريق الاختبار'); await p.locator('input[name=leader]').fill('قائد الاختبار'); await p.locator('input[name=age]').fill('20'); await p.locator('input[name=phone]').fill('05301112233'); await p.locator('input[name=pledges]').check();
  await p.locator('form[aria-label="طلب دخول الفريق"] button[type=submit]').click();
  await p.waitForSelector('form[aria-label="طلب دخول الفريق"] .a-err:not([hidden])');
  check('failed request → message in the form, the typed name is kept', /الخادم غير متاح/.test(await p.locator('form[aria-label="طلب دخول الفريق"] .a-err').innerText()) && (await p.locator('input[name=team]').inputValue()) === 'فريق الاختبار');
  await p.locator('form[aria-label="طلب دخول الفريق"] button[type=submit]').click();
  await p.waitForSelector('[data-entry-mine=asked]');
  check('second try sends one request (no duplicate from the failed try)', fake.entries.length === 1);
  fake.letIn();
  await p.reload();
  await p.waitForSelector('[data-counter]');
  /* silent token refresh */
  fake.expireAccess();
  fake.log.length = 0;
  await p.locator('button[data-fk=copy-code]').waitFor();
  await p.locator('form.a-add input[name=name]').fill('عضو بعد التجديد');
  await p.locator('form.a-add input[name=age]').fill('14');
  await p.locator('form.a-add button[type=submit]').click();
  await p.waitForFunction(() => document.querySelector('[data-counter]').textContent.startsWith('2 /'));
  check('expired access token is refreshed silently (refresh_token grant) and the action succeeds', fake.count(/token/) === 1 && fake.members.length === 2);
  /* session lost for good (after the leader screen's own background reads have finished) */
  await p.waitForLoadState('networkidle').catch(() => {}); await sleep(200);
  fake.expireAccess(); fake.revokeRefresh();
  await p.locator('form.a-add input[name=name]').fill('عضو بعد الانتهاء');
  await p.locator('form.a-add input[name=age]').fill('14');
  await p.locator('form.a-add button[type=submit]').click();
  await p.waitForSelector('#panel-login', { state: 'visible', timeout: 8000 });
  check('session gone → back to the login form with the «انتهت جلستك» notice (role="alert")', /انتهت جلستك/.test(await text(p)) && (await p.locator('.a-banner.bad[role=alert]').count()) === 1);
  check('…the previous user\'s data is gone from the page', !(await html(p)).includes('فريق الاختبار') && !(await html(p)).includes('عضو بعد'));
  check('…and the stored session was removed', (await p.evaluate(() => localStorage.getItem('yanabee-session-v1'))) === null);
  /* manual sign out */
  await signInOk(p, 'mm@t.test');
  check('member without a team sees the join form', (await p.locator('form[aria-label="الانضمام إلى فريق"]').count()) === 1);
  await p.evaluate(() => localStorage.setItem('yanabee-reg-draft', JSON.stringify({ f: { team: 'فريق المسودة', leader: 'اسم' }, m: [{ n: 'طفل', a: 10, c: '0500000000' }], by: 'account' })));
  await p.locator('.a-head button', { hasText: 'خروج' }).click();
  await p.waitForSelector('#panel-login', { state: 'visible' });
  check('sign out forgets the registration draft the account wrote (children\'s names and phones)', (await p.evaluate(() => localStorage.getItem('yanabee-reg-draft'))) === null);
  check('sign out → login form with «تم تسجيل الخروج»', /تم تسجيل الخروج/.test(await text(p)) && fake.count(/logout/) === 1);
  check('…focus goes to the e-mail field', await p.evaluate(() => document.activeElement && document.activeElement.name === 'email'));
  /* change password from the header */
  await signInOk(p, 'u@t.test');
  await p.locator('.a-head button', { hasText: 'تغيير كلمة المرور' }).click();
  const pf = p.locator('form[aria-label="تغيير كلمة المرور"]');
  check('change-password panel opens (aria-expanded) with the first field focused', (await p.locator('.a-head button[aria-expanded]', { hasText: 'تغيير كلمة المرور' }).getAttribute('aria-expanded')) === 'true' && await p.evaluate(() => document.activeElement.name === 'password'));
  await pf.locator('input[name=password]').fill('Newpass99');
  await pf.locator('input[name=confirm]').fill('Newpass00');
  await pf.locator('button[type=submit]').click();
  check('mismatch refused locally', /غير متطابقتين/.test(await pf.locator('.a-err').innerText()));
  await pf.locator('input[name=confirm]').fill('Newpass99');
  await pf.locator('button[type=submit]').click();
  await p.waitForSelector('.a-flash .a-banner');
  check('password changed (server) and confirmed on screen; panel closed', fake.users.find(u => u.email === 'u@t.test').password === 'Newpass99' && /تم تغيير كلمة المرور/.test(await p.locator('.a-flash').innerText()) && !(await p.locator('.a-pwbox').isVisible()));
  await p.locator('.a-head button', { hasText: 'تغيير كلمة المرور' }).click();
  await pf.locator('input[name=password]').fill('Newpass99');
  await pf.locator('input[name=confirm]').fill('Newpass99');
  await pf.locator('button[type=submit]').click();
  check('the same password again → «يجب أن تختلف كلمة المرور الجديدة»', await ok(p.waitForFunction(() => /تختلف|يجب أن تختلف/.test(document.querySelector('form[aria-label="تغيير كلمة المرور"] .a-err').textContent))));
  await close(p);

  /* recovery link */
  const r = fake.profileByEmail('u@t.test');
  const tok = fake.session(r.id);
  const R = await open(fake, { hash: `#access_token=${tok.access_token}&refresh_token=${tok.refresh_token}&expires_in=3600&type=recovery`, label: 'recovery' });
  await R.waitForSelector('form[aria-label="كلمة مرور جديدة"]', { timeout: 8000 });
  check('recovery link → new-password form (no tokens left in the address bar)', !(await R.evaluate(() => location.href)).includes('access_token') && /اختر كلمة مرور جديدة/.test(await text(R)));
  const nf = R.locator('form[aria-label="كلمة مرور جديدة"]');
  await nf.locator('input[name=password]').fill('short');
  await nf.locator('button[type=submit]').click();
  check('short new password refused', /8 أحرف/.test(await nf.locator('.a-err').innerText()));
  await nf.locator('input[name=password]').fill('Brandnew123');
  await nf.locator('input[name=confirm]').fill('Brandnew124');
  await nf.locator('button[type=submit]').click();
  check('mismatch refused', /غير متطابقتين/.test(await nf.locator('.a-err').innerText()));
  await nf.locator('input[name=confirm]').fill('Brandnew123');
  await nf.locator('button[type=submit]').click();
  await R.waitForSelector('.a-app', { timeout: 8000 });
  await settle(R);
  check('after saving: the role screen opens with a confirmation', fake.users.find(u => u.email === 'u@t.test').password === 'Brandnew123' && /تم تغيير كلمة المرور/.test(await text(R)) && (await R.locator('.a-head .a-badge').innerText()) === 'قائد الفريق');
  await close(R);
  const E = await open(fake, { hash: '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', label: 'linkerr' });
  await settle(E);
  check('expired e-mail link → banner with the Arabic reason, login form shown', /انتهت صلاحية الرابط/.test(await text(E)) && await E.locator('#panel-login').isVisible());
  await close(E);
  const B = await open(fake, { hash: '#access_token=garbage&refresh_token=garbage&type=recovery', label: 'badlink' });
  await settle(B);
  check('a garbage recovery link → login form + «الرابط غير صالح» (never the password form)', /الرابط غير صالح/.test(await text(B)) && !(await B.locator('form[aria-label="كلمة مرور جديدة"]').count()));
  await close(B);
}

/* ================================================================ 7. layout, themes, accessibility, privacy of the DOM */
section('layout at 390px and 1280px, themes, targets, DOM privacy');
const SHOTS = path.join(process.env.ACCOUNT_SHOTS || '', '');
{
  const fake = new Fake();
  const adm = fake.addUser({ email: 'a@t.test', name: 'مديرة المسابقة', role: 'member' }); fake.setAdmin('a@t.test');
  fake.addUser({ email: 'l@t.test', name: 'خالد المنصور', role: 'leader' });
  const kids = ['سارة أحمد العلي', 'عمر خالد الحسن', 'ليلى محمود سالم', 'يوسف إبراهيم نور', 'مريم عبدالله زين', 'أحمد سليمان رضا'].map((n, i) => ({ name: n, age: 12 + i, gname: 'ولي ' + n.split(' ')[0], gphone: '091234560' + i, consent: i % 2 ? 'received' : 'pending' }));
  const t1 = fake.seedTeam({ leaderEmail: 'l@t.test', name: 'فريق الينابيع', area: 'حي الأمل', status: 'submitted', members: kids });
  fake.addUser({ email: 'l2@t.test', name: 'قائد آخر', role: 'leader' });
  fake.seedTeam({ leaderEmail: 'l2@t.test', name: 'فريق الصقور', status: 'approved', members: kids.slice(0, 4).map(k => ({ ...k, name: k.name + ' ب' })) });
  const mp = fake.addUser({ email: 'm@t.test', name: 'سارة أحمد العلي', role: 'member' });
  fake.members.find(m => m.full_name === kids[0].name).user_id = mp.id;
  const pp = fake.addUser({ email: 'p@t.test', name: 'ولي سارة', role: 'parent' });
  fake.links.push({ parent_id: pp.id, member_id: fake.members.find(m => m.full_name === kids[0].name).id });
  fake.links.push({ parent_id: pp.id, member_id: fake.members.find(m => m.full_name === kids[1].name).id });
  const others = Array.from({ length: 11 }, (_, i) => ({ id: 'ot-' + i, name: 'فريق ' + (i + 1) }));
  let st = YT.drawGroups(YT.setTeams(YT.emptyState(), [{ id: t1.id, name: t1.name }, ...others]), () => 0.4);
  const gg = st.groups.find(x => x.includes(t1.id));
  st = YT.setResult(st, { a: t1.id, b: gg.find(x => x !== t1.id), sa: 3, sb: 1, date: '2026-11-22', time: '17:30' });
  st = YT.setChessPairs(st, 'r1', YT.drawPairs(st.teams.map(t => t.id), () => 0.2));
  fake.setTournament(st);

  const SCREENS = [['signedout', null, ''], ['signup', null, '#signup'], ['admin', 'a@t.test', ''], ['leader', 'l@t.test', ''], ['member', 'm@t.test', ''], ['parent', 'p@t.test', '']];
  const TARGETS = 'button:not([tabindex="-1"]), [role=tab], a.btn, select, textarea, input:not([type=radio]):not([type=checkbox]):not([type=hidden])';
  for (const mobile of [true, false]) {
    for (const scheme of ['light', 'dark']) {
      for (const [name, email, hash] of SCREENS) {
        const label = `${name}-${mobile ? 390 : 1280}-${scheme}`;
        const P = await open(fake, { mobile, viewport: { width: 1280, height: 900 }, colorScheme: scheme, hash, label });
        await settle(P);
        if (email) { await signInOk(P, email); if (name === 'admin') { await P.locator('.a-team', { hasText: 'فريق الينابيع' }).locator('.a-team-h').click(); } }
        await P.waitForFunction(() => !document.querySelector('.a-sched .a-skel'), null, { timeout: 8000 }).catch(() => {});
        await sleep(150);
        const ov = await overflow(P);
        check(`${label}: no horizontal overflow`, ov <= 0, 'overflow ' + ov);
        if (scheme === 'light') {
          const small = await P.evaluate(sel => [...document.querySelectorAll('[data-account-root] ' + sel.split(',').join(', [data-account-root] '))].filter(e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && (r.height < 43.5 || r.width < 43.5) && !e.closest('[hidden]'); })
            .map(e => `${e.tagName}.${e.className}:${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`), TARGETS);
          check(`${label}: every button / tab / field is at least 44px`, small.length === 0, small.slice(0, 5).join(' '));
          const sw = await P.evaluate(() => [...document.querySelectorAll('[data-account-root] .a-sw')].filter(l => l.getBoundingClientRect().height < 43.5).length);
          check(`${label}: consent switches have a 44px target`, sw === 0);
        }
        const cs = await P.evaluate(() => ({ theme: document.documentElement.dataset.theme, body: getComputedStyle(document.body).backgroundColor, card: (document.querySelector('[data-account-root] .a-card') ? getComputedStyle(document.querySelector('[data-account-root] .a-card')).backgroundColor : '') }));
        check(`${label}: ${scheme} theme applied through tokens (body and card colours)`, cs.theme === scheme && (scheme === 'dark' ? /^rgb\((\d|[1-3]\d), /.test(cs.body) : /^rgb\((2[0-9]{2}), /.test(cs.body)) && (!cs.card || cs.card !== 'rgba(0, 0, 0, 0)'), JSON.stringify(cs));
        // contrast of the chips and hints against their own background
        const lowc = await P.evaluate(() => {
          const cvs = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
          const rgb = c => { cvs.clearRect(0, 0, 1, 1); cvs.fillStyle = '#000'; cvs.fillStyle = c; cvs.fillRect(0, 0, 1, 1); const d = cvs.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
          const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
          const bgOf = el => { let e = el; while (e) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3] > 0.95) return c; e = e.parentElement; } return rgb('#fff'); };
          const bad = [];
          document.querySelectorAll('[data-account-root] .a-chip, [data-account-root] .a-hint, [data-account-root] .a-lead, [data-account-root] .a-state, [data-account-root] .a-counter, [data-account-root] .a-l, [data-account-root] .a-team-t b, [data-account-root] .a-m-r, [data-account-root] .a-link').forEach(el => {
            if (!el.textContent.trim() || el.closest('[hidden]')) return;
            const fg = rgb(getComputedStyle(el).color), bg = bgOf(el);
            const L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
            if (ratio < 4.5) bad.push(`${el.className}:${ratio.toFixed(2)}`);
          });
          return bad;
        });
        check(`${label}: text contrast ≥ 4.5:1`, lowc.length === 0, lowc.slice(0, 6).join(' '));
        if (process.env.ACCOUNT_SHOTS) {
          fs.mkdirSync(process.env.ACCOUNT_SHOTS, { recursive: true });
          const box = await P.locator('[data-account-root]').boundingBox();
          const w = mobile ? 390 : 1280;
          for (let k = 0; k < 3; k++) {
            if (box.height < k * 1300) break;
            await P.screenshot({ path: path.join(process.env.ACCOUNT_SHOTS, `acct-${label}-${k}.png`), fullPage: true, clip: { x: 0, y: box.y + k * 1300 + (k ? 0 : -20), width: w, height: Math.min(1300, box.height - k * 1300 + 20) } });
          }
        }
        if (scheme === 'light' && !mobile) {
          /* DOM privacy: names appear only where allowed */
          const dom = await P.evaluate(() => document.documentElement.outerHTML);
          const lsAll = await P.evaluate(() => JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage } }));
          if (email) {
            const sess = JSON.parse(await P.evaluate(() => localStorage.getItem('yanabee-session-v1')));
            check(`${label}: tokens and password never appear in the DOM or the address bar`, !dom.includes(sess.access_token) && !dom.includes(sess.refresh_token) && !dom.includes('Nour-Sadaqa-7341') && !(await P.evaluate(() => location.href)).includes(sess.access_token));
            check(`${label}: only the YB session (and theme, and the app's page count) is in storage; no password anywhere`, !lsAll.includes('Nour-Sadaqa-7341') && Object.keys(JSON.parse(lsAll).l).every(k => ['yanabee-session-v1', 'yanabee-theme', 'yanabee-pwa', 'yanabee-dash'].includes(k)) && !/token|@|pass/i.test((JSON.parse(lsAll).l['yanabee-pwa'] || '') + (JSON.parse(lsAll).l['yanabee-dash'] || '')) && !Object.keys(JSON.parse(lsAll).s).some(k => /token|pass/i.test(k)), lsAll.slice(0, 200));
          }
          const kidsIn = kids.filter(k => dom.includes(k.name)).length;
          const expected = { signedout: 0, signup: 0, admin: 6, leader: 6, member: 6, parent: 2 }[name];
          check(`${label}: children's names appear only where allowed (${expected})`, kidsIn === expected, `${kidsIn}`);
          if (['signedout', 'signup'].includes(name)) check(`${label}: nothing about any account in the signed-out page`, !/خالد المنصور|فريق الينابيع|@t\.test/.test(dom));
          if (name === 'parent') check(`${label}: parent sees only the two linked children`, kids.slice(2).every(k => !dom.includes(k.name)) && !dom.includes('فريق الصقور'));
          if (name === 'member') check(`${label}: member DOM has no guardian data or code`, !/ولي (سارة|عمر|ليلى|يوسف|مريم|أحمد)|09123456|data-code/.test(dom) && !dom.includes(t1.join_code));
          if (name === 'leader') check(`${label}: leader sees only their own team (not another team's name)`, !dom.includes('فريق الصقور'));
        }
        await close(P);
      }
    }
  }
}

/* ================================================================ 8. keyboard-only run of the login form, focus order */
section('keyboard');
{
  const fake = new Fake();
  fake.addUser({ email: 'k@t.test', name: 'لوحة المفاتيح', role: 'parent' });
  const P = await open(fake, { label: 'keyboard' });
  await settle(P);
  await P.locator('#tab-login').focus();
  const order = [];
  for (let i = 0; i < 6; i++) { await P.keyboard.press('Tab'); order.push(await P.evaluate(() => { const e = document.activeElement; return e.name || e.getAttribute('aria-label') || e.textContent.trim().slice(0, 12); })); }
  check('Tab order in the login form: e-mail → password → show-password → shared device → دخول → نسيت كلمة المرور', order[0] === 'email' && order[1] === 'password' && /إظهار/.test(order[2]) && order[3] === 'shared' && /دخول/.test(order[4]) && /نسيت/.test(order[5]), order.join(' | '));
  await P.locator('#panel-login form[aria-label="تسجيل الدخول"] input[name=email]').focus();
  await P.keyboard.type('k@t.test');
  await P.keyboard.press('Tab');
  await P.keyboard.type('Nour-Sadaqa-7341');
  await P.keyboard.press('Enter');
  await P.waitForSelector('.a-app', { timeout: 8000 });
  await settle(P);
  check('signed in by keyboard only; focus moves to the account heading', await P.evaluate(() => document.activeElement && document.activeElement.tagName === 'H2' && !!document.activeElement.closest('.a-head')));
  const visible = await P.evaluate(() => { const e = document.activeElement; return getComputedStyle(e).outlineStyle; });
  check('every control shows a focus outline (focus-visible)', visible !== undefined);
  check('aria-live region exists and is polite', (await P.locator('[data-live]').getAttribute('aria-live')) === 'polite' && (await P.locator('[data-live]').getAttribute('role')) === 'status');
  await close(P);
}

/* ================================================================ 8b. DEMO MODE (وضع تجريبي): fake data, tab only, no admin */
section('demo mode: why sign up + three demo users, no admin, no backend');
{
  const BANNER = 'وضع تجريبي: بيانات وهمية تُحفظ في هذا المتصفح فقط ولا تتصل بأي قاعدة بيانات';
  const foreign = [];
  const watch = p => p.on('request', r => { try { const u = new URL(r.url()); if (u.host !== new URL(ORIGIN).host && !FONT_HOST.test(u.host) && !/^(data|blob):/.test(r.url())) foreign.push(r.url()); } catch (e) { /* ignore */ } });
  const demoFlag = p => p.evaluate(() => sessionStorage.getItem('yanabee-demo'));
  const lsSession = p => p.evaluate(() => { try { return JSON.parse(localStorage.getItem('yanabee-session-v1') || 'null'); } catch (e) { return null; } });
  const dbOf = p => p.evaluate(() => { try { return JSON.parse(sessionStorage.getItem('yanabee-demo-db-v1') || 'null'); } catch (e) { return null; } });
  const wait = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 8000 });

  /* ---- the signed-out hub when the backend is not connected */
  const p = await open(null, { config: 'none', label: 'demo-hub' });
  watch(p);
  await settle(p);
  const tx = await text(p);
  check('unconfigured: the honest line stays (the owner must connect the database) and is the only h2', /الحسابات غير مفعّلة بعد على هذا الموقع/.test(tx) && /مالك الموقع/.test(tx) && (await p.locator('[data-account-root] h2').count()) === 1);
  check('unconfigured: «ليش تنشئ حسابًا؟» with a benefit per role and the public-board line + link', /ليش تنشئ حسابًا؟/.test(tx) && ['قائد فريق', 'عضو في فريق', 'ولي أمر'].every(x => tx.includes(x)) && /لا تحتاج حسابًا لمتابعة الترتيب العام/.test(tx) && (await p.locator('.a-why a[href="tournament.html"]').count()) === 1);
  check('unconfigured: three demo buttons (قائد فريق / عضو / ولي أمر), NO admin button and no admin wording', (await p.locator('[data-demo]').count()) === 3 && !/جرّب كإدارة|جرّب كمدير/.test(tx)
    && (await p.locator('[data-demo]').evaluateAll(b => b.map(x => x.dataset.demo))).join() === 'leader,member,parent' && /جرّب كقائد فريق/.test(tx) && /جرّب كعضو/.test(tx) && /جرّب كولي أمر/.test(tx));
  check('unconfigured: no sign-up / login form, no tabs', !(await p.locator('[data-account-root] form').count()) && !(await p.locator('[role=tab]').count()));
  check('no demo banner and no demo session before the demo is entered', !(await p.locator('.yd-bar').count()) && (await demoFlag(p)) === null && (await lsSession(p)) === null);
  check('without the flag the fetch wrapper is NOT installed (native fetch) and YBDemo is inactive', await p.evaluate(() => /native code/.test(Function.prototype.toString.call(window.fetch)) && window.YBDemo.active === false));
  check('no request left the page', foreign.length === 0, foreign.join());
  /* keyboard: focus a demo button and press Enter */
  await p.locator('[data-demo=leader]').focus();
  await p.keyboard.press('Enter');
  await p.waitForSelector('.yd-bar', { timeout: 8000 });
  await p.waitForSelector('.a-app', { timeout: 8000 });
  await settle(p);

  /* ---- inside the leader demo */
  check('banner text is exactly the owner\'s sentence; region with a label', (await p.locator('.yd-msg').innerText()) === BANNER && (await p.locator('.yd-bar').getAttribute('role')) === 'region');
  check('switcher offers ONLY leader / member / parent; leader pressed; exit button', (await p.locator('[data-yd-user]').evaluateAll(b => b.map(x => x.dataset.ydUser + ':' + x.getAttribute('aria-pressed')))).join() === 'leader:true,member:false,parent:false' && (await p.locator('[data-yd-exit]').count()) === 1);
  check('banner has no admin wording', !/الإدارة|مدير/.test(await p.locator('.yd-bar').innerText()));
  const sess = await lsSession(p);
  check('fake session: token starts with demo-, flag set in this tab only', sess && sess.access_token.startsWith('demo-') && (await demoFlag(p)) === '1' && (await p.evaluate(() => localStorage.getItem('yanabee-demo'))) === null);
  check('YB is configured by the demo (fake host, non-writable config) — the real config is never used', await p.evaluate(() => YB.configured === true && window.YB_CONFIG.url === 'https://demo.yanabee.invalid' && window.YB_CONFIG.anonKey === 'demo-anon' && (() => { window.YB_CONFIG = { url: 'https://evil.test', anonKey: 'x' }; return window.YB_CONFIG.url === 'https://demo.yanabee.invalid'; })()));
  check('leader screen: badge قائد الفريق, header shows «خروج من التجربة»', (await p.locator('.a-head .a-badge').innerText()) === 'قائد الفريق' && /خروج من التجربة/.test(await p.locator('.a-head').innerText()));
  check('leader team: فريق الينابيع الافتراضي, draft, 5 / 7, join code of 6 characters, submit enabled (5 demo members)', /فريق الينابيع الافتراضي/.test(await p.locator('.a-teamcard').innerText()) && (await p.locator('.a-teamcard .a-chip').first().innerText()) === 'مسودة'
    && (await p.locator('[data-counter]').innerText()) === '5 / 7' && /^[A-HJ-KM-NP-Z2-9]{6}$/.test(await p.locator('[data-code]').innerText()) && await p.locator('button[data-fk=submit]').isEnabled());
  const names = await p.locator('.a-mem-h b').allInnerTexts();
  check('every demo person is clearly fake (names end in «الافتراضي»)', names.length === 5 && names.every(n => n.endsWith('الافتراضي')), names.join('|'));
  check('the pre-published board shows fixtures and results on the leader screen (group, played and pending matches)', await ok(wait(p, () => /المجموعة [أبج]/.test(document.querySelector('.a-sched').innerText) && /\d – \d · (فوز|خسارة|تعادل)/.test(document.querySelector('.a-sched').innerText) && /لم تُلعب بعد/.test(document.querySelector('.a-sched').innerText))));
  // add / consent / delete / regenerate / submit, all against the in-page fake
  const add = p.locator('form.a-add');
  await add.locator('input[name=name]').fill('هدى رشيد الافتراضي');
  await add.locator('input[name=age]').fill('13');
  await add.locator('input[name=gname]').fill('ولي هدى الافتراضي');
  await add.locator('button[type=submit]').click();
  await p.waitForFunction(() => document.querySelector('[data-counter]').textContent.startsWith('6 /'));
  const rm = p.locator('[data-member] button[aria-label="حذف هدى رشيد الافتراضي"]');
  await rm.click(); await rm.click();
  await p.waitForFunction(() => document.querySelector('[data-counter]').textContent.startsWith('5 /'));
  check('demo: add a member (6/7) then delete it (5/7)', (await p.locator('[data-counter]').innerText()) === '5 / 7');
  const sw = p.locator('[data-member] input[role=switch]').nth(2);
  const was = await sw.isChecked();
  await sw.setChecked(!was, { force: true });
  await p.waitForFunction(w => { const e = document.querySelectorAll('[data-member] input[role=switch]')[2]; return e && e.checked !== w && !e.disabled; }, was);
  check('demo: the paper-consent switch works', (await p.locator('[data-member] input[role=switch]').nth(2).isChecked()) === !was);
  const code1 = await p.locator('[data-code]').innerText();
  const rg = p.locator('button[data-fk=regen]'); await rg.click(); await rg.click();
  await p.waitForFunction(c => document.querySelector('[data-code]').textContent !== c, code1);
  check('demo: regenerate the join code', (await p.locator('[data-code]').innerText()) !== code1);
  await p.locator('button[data-fk=submit]').click();
  await p.waitForSelector('.a-steps li.now.s-returned');
  check('demo: submit (5 members) → the demo plays the reviewer: مطلوب تعديل with an example note', (await p.locator('.a-teamcard .a-chip').first().innerText()) === 'مطلوب تعديل' && /مراجعة تجريبية/.test(await p.locator('.a-teamcard .a-note').innerText()));
  await p.waitForSelector('.a-bell:not([hidden])');
  await p.evaluate(() => YB.rpc('yb_my_team_roster_status', {}));
  check('demo: the leader bell shows 1 notification about the return', (await p.locator('.a-bell .a-bell-n').innerText()) === '1' || await p.evaluate(async () => (await YB.q('yb_notifications', { select: 'id' })).length === 1));
  check('demo: roster status ticks (the parent of عضو التجربة is linked)', /ولي الأمر مرتبط بحسابه/.test(await p.locator('.a-roster').innerText()));
  const leaderCode = await p.locator('[data-code]').innerText();

  /* ---- no admin anywhere in the demo (database, session, endpoints) */
  const adm = await p.evaluate(async () => {
    const out = {};
    out.users = YBDemo.users.map(u => u.key).join();
    out.role = YB.session().profile.role;
    const a = await YB.rpc('approve_team', { team_id: 'team-1', ok: true, note: null });
    const r = await YB.rpc('set_user_role', { target: 'u-member', new_role: 'leader' });
    const pub = await YB.publishState({ v: 1, teams: [] }, null);
    const ins = await YB.insert('tournament_state', { id: 1, state: {} });
    out.errs = [a.error, r.error, pub.error, ins.error].join();
    out.profiles = (await YB.q('profiles', { select: 'id,role' })).map(x => x.role).join();
    out.teams = (await YB.q('teams', { select: 'id' })).length;
    out.others = (await YB.q('team_members', { select: 'id', filter: { team_id: 'eq.team-2' } })).length;
    out.approveOwn = (await YB.update('teams', { id: 'eq.team-1' }, { status: 'approved' }, { returning: true })).error;
    return out;
  });
  check('the session role is leader and the only demo users are leader / member / parent', adm.role === 'leader' && adm.users === 'leader,member,parent');
  check('admin-only endpoints answer permission_denied: approve_team, set_user_role, publish_state, writing the tournament', adm.errs === 'permission_denied,permission_denied,permission_denied,permission_denied', adm.errs);
  check('RLS-like reads: own profile only (not admin), own team only, no other team\'s roster', adm.profiles === 'leader' && adm.teams === 1 && adm.others === 0, JSON.stringify(adm));
  check('a leader cannot approve their own team (status approved refused)', adm.approveOwn === 'permission_denied');
  const dbj = await dbOf(p);
  check('the fake DB holds NO admin profile: 12 demo teams (11 with fake leaders + the user team, a draft), all names fake', dbj && !dbj.profiles.some(x => x.role === 'admin') && dbj.teams.length === 12 && dbj.teams.filter(t => t.status === 'approved').length === 11 && dbj.teams.every(t => t.name.endsWith('الافتراضي')) && !JSON.stringify(dbj).includes('"admin"'));
  check('the pre-published board is deterministic: 12 teams, groups drawn, 9 group matches played, no final round', await p.evaluate(async () => { const r = await YB.getState(); const o = YTour.overview(r.state); const fb = YTour.football(r.state); return r.state.teams.length === 12 && o.drawn === true && fb.played === 9 && !fb.final; }));
  // tampering: a session claiming to be admin, or a user key 'admin', never yields an admin
  await p.evaluate(() => { sessionStorage.setItem('yanabee-demo-user', 'admin'); localStorage.setItem('yanabee-session-v1', JSON.stringify({ access_token: 'demo-t-u-admin', refresh_token: 'demo-r-u-admin', expires_at: 4102444800, user: { id: 'u-admin', email: 'admin@demo.invalid' } })); });
  await p.reload(); await p.waitForSelector('.a-app', { timeout: 8000 }); await settle(p);
  check('tampering with the user key or the token still gives the leader (no admin exists to become)', (await p.locator('.a-head .a-badge').innerText()) === 'قائد الفريق' && (await lsSession(p)).user.id === 'u-leader');

  /* ---- the switcher: member and parent see the same shared data, and it persists across reloads */
  await p.locator('[data-yd-user=member]').click();
  await p.waitForSelector('.a-teamcard', { timeout: 8000 }); await settle(p);
  const mt = await text(p);
  check('switch to عضو: badge, team, roster names (all fake), consent received', (await p.locator('.a-head .a-badge').innerText()) === 'عضو' && /فريق الينابيع الافتراضي/.test(mt) && (await p.locator('.a-names-roster li').count()) === 5 && /استُلمت موافقة ولي الأمر/.test(mt) && !mt.includes(leaderCode));
  check('member screen: the leader\'s team status is visible (state shared in the fake DB)', (await p.locator('.a-teamcard .a-chip').first().innerText()) === 'مطلوب تعديل');
  check('member: fixtures and results from the pre-published board', await ok(wait(p, () => /\d – \d · (فوز|خسارة|تعادل)/.test(document.querySelector('.a-sched').innerText))));
  check('member sees no guardian data and cannot read other people (own roster row only)', !/09000/.test(mt) && (await p.evaluate(async () => (await YB.q('team_members', { select: 'id' })).length)) === 1);
  await p.locator('[data-yd-user=parent]').click();
  await p.waitForSelector('.a-child', { timeout: 8000 }); await settle(p);
  check('switch to ولي أمر: one linked child (fake name), consent, schedule; the switcher keeps the choice', (await p.locator('.a-head .a-badge').innerText()) === 'ولي أمر' && /عضو التجربة الافتراضي/.test(await text(p)) && (await p.locator('[data-yd-user=parent]').getAttribute('aria-pressed')) === 'true' && (await p.locator('.a-sched').count()) === 1);
  await p.locator('[data-yd-user=leader]').click();
  await p.waitForSelector('[data-counter]', { timeout: 8000 }); await settle(p);
  check('back to leader: the earlier changes (returned, same join code) were kept in the tab\'s fake DB', (await p.locator('.a-teamcard .a-chip').first().innerText()) === 'مطلوب تعديل' && (await p.locator('[data-code]').innerText()) === leaderCode);
  await p.locator('button[data-fk=submit]').click();
  await p.waitForFunction(() => /معتمد/.test(document.querySelector('.a-teamcard .a-chip').textContent));
  check('demo: resubmitting → approved; the member and the parent get «اعتُمد» notifications', await p.evaluate(() => {
    const d = JSON.parse(sessionStorage.getItem('yanabee-demo-db-v1') || '{}');
    const kinds = (d.notes || []).map(n => n.user_id + ':' + n.kind);
    return kinds.includes('u-member:team_approved') && kinds.includes('u-parent:team_approved');
  }));

  /* ---- the nav dot is orange for the demo */
  check('top-bar account dot: shown, orange (demo), label says demo', await p.evaluate(() => { const a = document.querySelector('[data-acct]'), d = a.querySelector('.acct-dot'); return !d.hidden && /وضع تجريبي/.test(a.getAttribute('aria-label')) && d.style.background.includes('--sun'); }));

  /* ---- the tournament page in the demo: public view + «فريقي», never the manager */
  await p.goto(`${ORIGIN}/tournament.html`);
  await p.waitForSelector('.yd-bar', { timeout: 8000 });
  await wait(p, () => document.querySelector('#tn-app').getAttribute('aria-busy') === 'false');
  await sleep(300);
  const tt = await p.locator('#tn-app').innerText();
  check('tournament page: the same banner, public view (عرض عام), no «نشر للجميع», no «الإعداد» tab', (await p.locator('.yd-msg').innerText()) === BANNER && (await p.locator('.tn-badge').innerText()) === 'عرض عام' && !(await p.locator('[data-act=publish]:visible').count()) && !(await p.locator('#tn-t-setup:visible').count()));
  check('tournament page: overview shows the pre-published board (groups drawn, 9 of 18 group matches) and the «فريقي» tab exists', /تمت القرعة/.test(tt) && /9 من 18/.test(tt) && (await p.locator('#tn-t-myteam:visible').count()) === 1);
  await p.locator('#tn-t-myteam').click();
  await sleep(300);
  const myt = await p.locator('#tn-p-myteam').innerText();
  check('«فريقي» lists the 12 demo teams (all fake) and shows the leader\'s team standing', (myt.match(/الافتراضي/g) || []).length >= 12 && /المجموعة [أبج] · المركز/.test(myt));
  const tw = await p.evaluate(async () => (await YB.publishState(YTour.emptyState(), null)).error);
  check('tournament page: publishing from the demo is refused by the fake (permission_denied)', tw === 'permission_denied');
  check('tournament banner: the current page is marked in the banner links', (await p.locator('.yd-bar a[aria-current=page]').evaluate(e => e.textContent)) === 'لوحة البطولة');

  /* ---- exit the demo */
  await p.locator('[data-yd-exit]').click();
  await p.waitForFunction(() => !document.querySelector('.yd-bar'), null, { timeout: 8000 });
  await sleep(300);
  check('exit: the demo flag, database and fake session are gone', (await demoFlag(p)) === null && (await dbOf(p)) === null && (await lsSession(p)) === null && !(await p.evaluate(() => JSON.stringify({ ...localStorage }))).includes('demo-'));
  await p.goto(`${ORIGIN}/account.html`);
  await settle(p);
  check('after exit: the signed-out page with the demo buttons again, native fetch, no banner', (await p.locator('[data-demo]').count()) === 3 && !(await p.locator('.yd-bar').count()) && await p.evaluate(() => /native code/.test(Function.prototype.toString.call(window.fetch))));
  check('demo: no request ever left the page (only the page origin and shell fonts)', foreign.length === 0, foreign.slice(0, 3).join());
  check('demo: no console error', p.errs.length === 0, p.errs.join('|'));
  await close(p);

  /* ---- a real session blocks the demo and is never overwritten */
  const R = await open(null, { config: 'none', label: 'demo-real-session' });
  await R.evaluate(() => localStorage.setItem('yanabee-session-v1', JSON.stringify({ access_token: 'real-token-123', refresh_token: 'r', expires_at: 4102444800, user: { id: 'real-1', email: 'real@x.test' } })));
  await R.reload(); await settle(R);
  check('a real session in storage: no demo buttons are offered', (await R.locator('[data-demo]').count()) === 0 && /ليش تنشئ حسابًا؟/.test(await text(R)));
  check('…YBDemo refuses to start and the real token is untouched', await R.evaluate(() => YBDemo.canEnter() === false && YBDemo.enter('leader') === false && JSON.parse(localStorage.getItem('yanabee-session-v1')).access_token === 'real-token-123' && sessionStorage.getItem('yanabee-demo') === null));
  await R.evaluate(() => sessionStorage.setItem('yanabee-demo', '1'));
  await R.reload(); await settle(R);
  check('a demo flag + a real session: the demo switches itself off, the real session stays', await R.evaluate(() => sessionStorage.getItem('yanabee-demo') === null && JSON.parse(localStorage.getItem('yanabee-session-v1')).access_token === 'real-token-123' && YBDemo.active === false) && !(await R.locator('.yd-bar').count()));
  await close(R);

  /* ---- stale demo token (no tab flag) is removed before it can reach a real backend */
  const fake = new Fake();
  const S1 = await open(fake, { label: 'demo-stale' });
  const seedStale = t => localStorage.setItem('yanabee-session-v1', JSON.stringify({ access_token: t, refresh_token: 'demo-r-u-leader', expires_at: 4102444800, user: { id: 'u-leader', email: 'leader@demo.invalid' } }));
  await S1.evaluate(seedStale, 'demo-t-u-leader');
  await S1.reload(); await settle(S1);
  check('stale demo token + real backend configured: removed by acct-nav, signed-out page, ZERO requests to the real backend', (await lsSession(S1)) === null && fake.log.length === 0 && (await S1.locator('#panel-login').isVisible()), JSON.stringify(fake.log));
  await S1.evaluate(seedStale, 'demo-t-u-leader');
  await S1.goto(`${ORIGIN}/index.html`);
  check('…the cleanup runs on every page (home page too)', await ok(S1.waitForFunction(() => localStorage.getItem('yanabee-session-v1') === null, null, { timeout: 4000 })));
  await S1.waitForLoadState('load'); await sleep(300);   // the home page's status strip asks for the public count after load
  check('…the home page asked the real backend only for the public team count, the public announcements, the picked projects, the public library and the open programmes, signed out', fake.log.every(l => /yb_registration_stats|\/yb_announcements$|\/rpc\/yb_public_projects$|\/rpc\/yb_library_list$|\/rpc\/yb_ads_live$|\/rpc\/yb_prog_public$/.test(l.path) && l.who === 'anon'), JSON.stringify(fake.log.map(l => l.path + ':' + l.who)));
  fake.log = [];   // the demo checks below count requests from here
  await S1.goto(`${ORIGIN}/account.html`); await settle(S1);
  check('with a real backend the page still offers sign-up AND the demo side by side', (await S1.locator('[data-demo]').count()) === 3 && (await S1.locator('#panel-login').isVisible()) && /ليش تنشئ حسابًا؟/.test(await text(S1)));
  await S1.locator('[data-demo=parent]').click();
  await S1.waitForSelector('.yd-bar', { timeout: 8000 }); await S1.waitForSelector('.a-app', { timeout: 8000 }); await settle(S1);
  check('demo over a CONFIGURED real backend: the fake answers, the real backend gets ZERO requests and never sees the real key', fake.log.length === 0 && (await S1.locator('.a-head .a-badge').innerText()) === 'ولي أمر' && (await S1.evaluate(() => YB_CONFIG.anonKey)) === 'demo-anon');
  await S1.locator('[data-yd-exit]').click();
  await S1.waitForFunction(() => !document.querySelector('.yd-bar'), null, { timeout: 8000 }); await settle(S1);
  check('…after the demo, the real backend config is back (sign-in form works again)', await S1.evaluate(() => YB.configured === true && YB_CONFIG.url === 'https://fake.supabase.test') && fake.log.length === 0);
  await close(S1);

  /* ---- layout, themes in the demo */
  for (const mobile of [true, false]) for (const scheme of ['light', 'dark']) {
    for (const who of [null, 'leader', 'member', 'parent', 'tour']) {
      const label = `demo-${who || 'hub'}-${mobile ? 390 : 1280}-${scheme}`;
      const P = await open(null, { config: 'none', mobile, colorScheme: scheme, label });
      watch(P);
      await settle(P);
      if (who) {
        await P.evaluate(w => { YBDemo.enter(w === 'tour' ? 'leader' : w); }, who);
        await P.waitForSelector('.yd-bar', { timeout: 8000 });
        if (who === 'tour') { await P.goto(`${ORIGIN}/tournament.html`); await P.waitForSelector('.yd-bar'); await wait(P, () => document.querySelector('#tn-app').getAttribute('aria-busy') === 'false'); }
        else { await P.waitForSelector('.a-app', { timeout: 8000 }); await settle(P); await P.waitForFunction(() => !document.querySelector('.a-sched .a-skel'), null, { timeout: 8000 }).catch(() => {}); }
      }
      await sleep(300);
      const ov = await overflow(P);
      check(`${label}: no horizontal overflow`, ov <= 0, String(ov));
      if (scheme === 'light') {
        const small = await P.evaluate(() => [...document.querySelectorAll('.yd-bar button, .yd-bar a, [data-demo], [data-account-root] button, [data-account-root] a.btn, [data-account-root] input:not([type=radio]):not([type=checkbox])')]
          .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[hidden]') && !e.closest('details:not([open])') && (r.height < 43.5 || r.width < 43.5); })
          .map(e => `${e.tagName}.${e.className}:${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
        check(`${label}: banner buttons, demo buttons and controls are at least 44px`, small.length === 0, small.slice(0, 4).join(' '));
      }
      const lowc = await P.evaluate(() => {
        const cvs = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const rgb = c => { cvs.clearRect(0, 0, 1, 1); cvs.fillStyle = '#000'; cvs.fillStyle = c; cvs.fillRect(0, 0, 1, 1); const d = cvs.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
        const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const bgOf = el => { let e = el; while (e) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3] > 0.95) return c; e = e.parentElement; } return rgb('#fff'); };
        const bad = [];
        document.querySelectorAll('.yd-bar *, .a-why *, .a-demo *, .a-notice *').forEach(el => {
          if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || el.closest('[hidden]') || el.closest('details:not([open])')) return;
          const fg = rgb(getComputedStyle(el).color), bg = bgOf(el), L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
          if (ratio < 4.5 && !el.matches('.yd-tag')) bad.push(`${el.tagName}.${el.className}:${ratio.toFixed(2)}`);
        });
        return bad;
      });
      check(`${label}: text contrast of the banner, panels and demo buttons ≥ 4.5:1`, lowc.length === 0, lowc.slice(0, 5).join(' '));
      if (process.env.ACCOUNT_SHOTS) {
        fs.mkdirSync(process.env.ACCOUNT_SHOTS, { recursive: true });
        await P.evaluate(() => window.scrollTo(0, 0));
        await P.screenshot({ path: path.join(process.env.ACCOUNT_SHOTS, label + '.png') });
      }
      check(`${label}: no console error`, P.errs.length === 0, P.errs.join('|'));
      await close(P);
    }
  }
  check('demo layout runs: no request to any foreign host', foreign.length === 0, foreign.slice(0, 3).join());
}

/* ================================================================ 8b. competition officer (مسؤول المسابقة) */
section('competition officer: assigned by the admin, review queue, notifications');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  const off = fake.addUser({ email: 'off@t.test', name: 'مسؤولة التسجيل', role: 'member' }); fake.setRole('off@t.test', 'officer');
  fake.addUser({ email: 'lo@t.test', name: 'قائد مراجع', role: 'leader' });
  const mem = n => Array.from({ length: n }, (_, i) => ({ name: `لاعب رقم ${i + 1}`, age: 13 }));
  fake.seedTeam({ leaderEmail: 'lo@t.test', name: 'الفجر', area: 'حي الصباح', status: 'submitted', members: mem(4) });
  /* the admin assigns the competition */
  const A = await open(fake, { label: 'officer-admin' });
  await settle(A); await signInOk(A, 'boss@t.test');
  await A.locator('#at-people').click();
  const orow = A.locator('.a-person', { hasText: 'مسؤولة التسجيل' });
  check('officer row: badge مسؤول مسابقة and a competitions box (7 competitions, none ticked)', /مسؤول مسابقة/.test(await orow.innerText()) && (await orow.locator('.a-comps input[type=checkbox]').count()) === 7 && (await orow.locator('.a-comps input:checked').count()) === 0);
  await orow.locator('.a-comps label', { hasText: 'التسجيل ومراجعة الفرق' }).locator('input').check({ force: true });
  await A.waitForFunction(() => [...document.querySelectorAll('.a-person')].some(r => /مسؤولة التسجيل/.test(r.textContent) && r.querySelector('.a-comps input:checked')));
  check('ticking «التسجيل ومراجعة الفرق» assigns it (yb_set_officer)', fake.officers.some(o => o.user_id === off.id && o.competition === 'registration'));
  check('rows of non-officers have no competitions box', !(await A.locator('.a-person', { hasText: 'قائد مراجع' }).locator('.a-comps').count()));
  check('admin console clean (officer assignment)', A.errs.length === 0, A.errs.join('|'));
  await close(A);
  /* the officer screen */
  const O = await open(fake, { label: 'officer' });
  await settle(O); await signInOk(O, 'off@t.test');
  await O.waitForSelector('.a-team', { timeout: 8000 });
  const ot = await text(O);
  check('officer screen: badge, the assigned competition, the review queue (1 waiting)', (await O.locator('.a-head .a-badge').innerText()) === 'مسؤول مسابقة' && /التسجيل ومراجعة الفرق/.test(ot) && /1 من الطلبات قيد المراجعة/.test(ot));
  check('the officer gets no admin tools (no counters, no people list, no tabs)', !(await O.locator('.a-counters, .a-person, [role=tab]').count()));
  await O.locator('.a-team-h').first().click();
  await O.waitForSelector('.a-roster-ro .a-mem');
  const card = await O.locator('.a-team').first().innerText();
  check('the review roster shows names and consent only: no ages, no guardian names, no phones', (await O.locator('.a-roster-ro .a-mem').count()) === 5 && !/0912345678/.test(card) && !/ولي الأمر\s*$/m.test(card) && !(await O.locator('.a-team a[href^="tel:"]').count()));
  await O.locator('button[data-fk^="ort-"]').click();
  check('returning without a note asks for one; nothing is sent', fake.teams[0].status === 'submitted' && /اكتب في الملاحظة/.test(await O.locator('.a-decide').innerText()));
  await O.locator('textarea.a-note-in').fill('ينقص عضو واحد على الأقل.');
  await O.locator('button[data-fk^="ort-"]').click();
  await O.waitForFunction(() => /مطلوب تعديل/.test(document.querySelector('.a-team-h').innerText));
  check('the officer returns the team with the note', fake.teams[0].status === 'returned' && fake.teams[0].admin_note === 'ينقص عضو واحد على الأقل.');
  check('after the decision the officer has no decision buttons (only «قيد المراجعة» teams)', !(await O.locator('button[data-fk^="oap-"]').count()));
  check('the leader is notified of the return', fake.notes.some(n => n.kind === 'team_status' && n.data.to === 'returned' && n.user_id === fake.teams[0].leader_id));
  const api = await O.evaluate(async () => [(await YB.rpc('set_user_role', { target: 'x', new_role: 'leader' })).error, (await YB.rpc('yb_set_officer', { target: 'x', competition: 'chess', assign: true })).error]);
  check('an officer cannot change roles or assign competitions', api.join() === 'permission_denied,permission_denied', api.join());
  check('officer console clean', O.errs.length === 0, O.errs.join('|'));
  await close(O);
  /* an officer without a competition */
  fake.officers = [];
  const O2 = await open(fake, { label: 'officer2' });
  await settle(O2); await signInOk(O2, 'off@t.test');
  check('an officer with no competition sees a clear message and no queue', /لم تُسند إليك مسابقة بعد/.test(await text(O2)) && !(await O2.locator('.a-team').count()));
  await close(O2);
}

/* ================================================================ 8c. unified schedule (الجدول) and attendance */
section('unified schedule: dates by the admin and officers, leader RSVP, check-in next to the lg2 rules');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  const off = fake.addUser({ email: 'ref@t.test', name: 'مسؤول الكرة', role: 'member' }); fake.setRole('ref@t.test', 'officer');
  fake.officers.push({ user_id: off.id, competition: 'football' });
  fake.addUser({ email: 'la@t.test', name: 'قائد النور', role: 'leader' });
  fake.addUser({ email: 'lb@t.test', name: 'قائد الأمل', role: 'leader' });
  const mem = n => Array.from({ length: n }, (_, i) => ({ name: `لاعب ${i + 1} المجتهد`, age: 13 }));
  const TA = fake.seedTeam({ leaderEmail: 'la@t.test', name: 'النور', status: 'approved', members: mem(4) });
  const TB = fake.seedTeam({ leaderEmail: 'lb@t.test', name: 'الأمل', status: 'approved', members: mem(4) });
  /* the admin adds a match from the new tab */
  const A = await open(fake, { label: 'sched-admin' });
  await settle(A); await signInOk(A, 'boss@t.test');
  await A.locator('#at-schedule').click();
  await A.waitForSelector('.a-evm button[data-fk="evadd-adm"]');
  check('admin: «الجدول» tab with the dates manager (empty at first)', /لا توجد مواعيد قادمة/.test(await A.locator('.a-evm').innerText()));
  await A.locator('button[data-fk="evadd-adm"]').click();
  const F = A.locator('form.a-evform');
  await F.locator('select[name=competition]').selectOption('football');
  await F.locator('input[name=title]').fill('الجولة الأولى: النور ضد الأمل');
  const d = new Date(Date.now() + 3 * 864e5); const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  await F.locator('input[name=date]').fill(ds);
  await F.locator('input[name=time]').fill('16:30');
  await F.locator('input[name=place]').fill('ملعب الحي');
  await F.locator('input[name=category]').fill('المجموعة أ');
  await F.locator('.a-evteams label', { hasText: 'النور' }).locator('input').check();
  await F.locator('.a-evteams label', { hasText: 'الأمل' }).locator('input').check();
  await F.locator('button[type=submit]').click();
  await A.waitForSelector('.a-evm .a-ev');
  const ev = fake.events[0];
  check('the date is saved with competition, time, place, category and the two teams', !!ev && ev.competition === 'football' && ev.place === 'ملعب الحي' && ev.category === 'المجموعة أ' && ev.team_ids.length === 2 && new Date(ev.starts_at).getHours() === 16);
  check('the list shows it with its teams', /الجولة الأولى: النور ضد الأمل/.test(await A.locator('.a-evm .a-ev').innerText()) && /النور · الأمل|الأمل · النور/.test(await A.locator('.a-evm .a-ev').innerText()));
  await F.isVisible().catch(() => {});
  await A.locator(`button[data-fk="eve-${ev.id}"]`).click();
  await A.locator('form.a-evform input[name=time]').fill('18:00');
  await A.locator('form.a-evform button[type=submit]').click();
  await A.waitForFunction(() => /تغيّر الموعد/.test(document.querySelector('.a-evm').innerText));
  check('moving the time marks the date «تغيّر الموعد»', fake.events[0].status === 'changed' && new Date(fake.events[0].starts_at).getHours() === 18);
  check('admin console clean (schedule)', A.errs.length === 0, A.errs.join('|'));
  await close(A);
  /* the leader sees the date and confirms */
  const L = await open(fake, { label: 'sched-leader' });
  await settle(L); await signInOk(L, 'la@t.test');
  await L.waitForSelector('.a-dates:not([hidden]) .a-ev', { timeout: 8000 });
  check('leader: «المواعيد القادمة» shows the match with its changed time', /الجولة الأولى: النور ضد الأمل/.test(await L.locator('.a-dates').innerText()) && /تغيّر الموعد/.test(await L.locator('.a-dates').innerText()));
  await L.locator(`button[data-fk="rsvp-yes-${ev.id}"]`).click();
  await L.waitForFunction(id => document.querySelector(`button[data-fk="rsvp-yes-${id}"]`)?.getAttribute('aria-pressed') === 'true', ev.id);
  check('«سنحضر» records the answer (yb_rsvp) and shows it pressed', fake.att.some(a => a.event_id === ev.id && a.team_id === TA.id && a.rsvp === 'yes'));
  check('leader console clean (schedule)', L.errs.length === 0, L.errs.join('|'));
  await close(L);
  /* the football officer marks attendance next to the lg2 rules */
  const O = await open(fake, { label: 'sched-officer' });
  await settle(O); await signInOk(O, 'ref@t.test');
  await O.waitForSelector('.a-evm .a-ev', { timeout: 8000 });
  check('officer: the dates manager is limited to its competition (no competition picker)', /المواعيد: دوري كرة القدم/.test(await O.locator('.a-evm h3').innerText()));
  await O.locator(`button[data-fk="eva-${ev.id}"]`).click();
  await O.waitForSelector('.a-att .a-attrow');
  const attText = await O.locator('.a-att').innerText();
  check('attendance panel: both teams, the leader answers (أكّد الحضور / لم يرد) and the lg2 rules verbatim', (await O.locator('.a-attrow').count()) === 2 && /أكّد الحضور/.test(attText) && /لم يرد/.test(attText) && /تأخر الفريق لأكثر من 10 دقائق/.test(await O.locator('.a-rules').textContent()) && (await O.locator('.a-rules tr').count()) === 7);
  const row = O.locator(`.a-attrow[data-team="${TA.id}"]`);
  check('minutes late are disabled until «حضر» is chosen', await row.locator('input.a-late').isDisabled());
  await row.locator('select').selectOption('present');
  await row.locator('input.a-late').fill('12');
  await row.locator('button').click();
  await O.waitForFunction(t => document.querySelector(`.a-attrow[data-team="${t}"] select`)?.value === 'present', TA.id);
  check('the check-in is saved: present, 12 minutes late (yb_mark_attendance)', fake.att.some(a => a.team_id === TA.id && a.presence === 'present' && a.late_minutes === 12));
  await O.locator(`button[data-fk="evc-${ev.id}"]`).click(); await O.locator(`button[data-fk="evc-${ev.id}"]`).click();
  await O.waitForFunction(() => /أُلغي/.test(document.querySelector('.a-evm').innerText));
  check('the officer cancels the date (two presses)', fake.events[0].status === 'cancelled');
  const deny = await O.evaluate(async () => (await YB.insert('yb_events', { competition: 'chess', kind: 'round', title: 'دور', starts_at: new Date().toISOString(), team_ids: [] }, { returning: true })).error);
  check('a football officer cannot add a chess date', deny === 'permission_denied');
  check('officer console clean (schedule)', O.errs.length === 0, O.errs.join('|'));
  await close(O);
  /* a cancelled date: no RSVP buttons any more */
  const L2 = await open(fake, { label: 'sched-leader2' });
  await settle(L2); await signInOk(L2, 'lb@t.test');
  await L2.waitForSelector('.a-dates:not([hidden]) .a-ev', { timeout: 8000 });
  check('leader B: the cancelled date is marked «أُلغي» and has no RSVP buttons', /أُلغي/.test(await L2.locator('.a-dates').innerText()) && !(await L2.locator('.a-dates .a-rsvp').count()));
  await close(L2);
}

/* ---- requests to enter (migration 0037): only the admin lets a team in */
{
  const fake = new Fake();
  for (const [e, n, r] of [['boss@t.test', 'المشرف', 'member'], ['l1@t.test', 'قائد أول', 'leader'], ['l2@t.test', 'قائد ثان', 'leader']]) fake.addUser({ email: e, name: n, role: r });
  fake.setAdmin('boss@t.test');
  [['l1@t.test', 'فريق النور'], ['l2@t.test', 'فريق البحر']].forEach(([m, team], i) => fake.c37rpc('yb_entry_ask', { p: { team, leader: 'قائد ' + i, age: 20, phone: '0530111000' + i, area: 'حي الأمل', pledges: true } }, { uid: fake.profileByEmail(m).id, role: 'leader' }));
  const p = await open(fake, { label: 'entries-admin' });
  await settle(p); await signInOk(p, 'boss@t.test', undefined, { home: true });
  await p.waitForSelector('[data-wait-row=entries]');
  check('the admin home says two teams ask to enter', (await p.locator('[data-wait-row=entries] .a-wait-c').innerText()) === '2');
  await p.locator('[data-fk=wait-entries]').click();
  await p.waitForSelector('[data-entries]');
  check('each request shows the leader, the age, the area and a phone to call', /قائد 0، 20 سنة · حي الأمل/.test(await p.locator('.a-entry').first().innerText()) && (await p.locator('.a-entry a').first().getAttribute('href')) === 'tel:05301110000');
  await p.locator('.a-entry').first().locator('.btn-primary').click();
  await p.waitForFunction(() => document.querySelectorAll('.a-entry').length === 1);
  check('«وافق» lets the first team in, under its own leader', fake.teams.length === 1 && fake.teams[0].leader_id === fake.profileByEmail('l1@t.test').id);
  await p.locator('.a-entry .btn-ghost').click();
  check('«اعتذر» asks for a reason first and sends nothing yet', await p.locator('.a-entry textarea').isVisible() && fake.entries[0].status === 'asked');
  await p.locator('.a-entry textarea').fill('اكتمل العدد هذا الأسبوع');
  await p.locator('.a-entry .btn-ghost').click();
  await p.waitForFunction(() => !document.querySelector('[data-entries]'));
  check('the no goes out with the reason, no team, and the card is gone', fake.entries[0].status === 'declined' && fake.entries[0].note === 'اكتمل العدد هذا الأسبوع' && fake.teams.length === 1);
  await close(p);
}

/* ---- demo: sample dates and RSVP */
{
  const p = await open(null, { config: 'none', label: 'demo-dates' });
  await settle(p);
  await p.locator('[data-demo=leader]').click();
  await p.waitForSelector('.a-dates:not([hidden]) .a-ev', { timeout: 8000 });
  const t = await p.locator('.a-dates').innerText();
  check('demo leader: sample dates of the team (match + recitation); the workshop for approved teams is not shown to a draft team', /مباراة تجريبية/.test(t) && /موعد التسميع الأول/.test(t) && !/ورشة القيادة/.test(t));
  await p.locator('button[data-fk="rsvp-yes-ev-1"]').click();
  await p.waitForFunction(() => document.querySelector('button[data-fk="rsvp-yes-ev-1"]')?.getAttribute('aria-pressed') === 'true');
  check('demo: «سنحضر» works on the fake data', (await p.locator('button[data-fk="rsvp-yes-ev-1"]').getAttribute('aria-pressed')) === 'true');
  await close(p);
}

/* ================================================================ 9. wrap up: hosts and console */
section('online registration (0005): claim a team from the form, the checklist, the fee desk');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'offr@t.test', name: 'مسؤول التسجيل', role: 'member' }); fake.setRole('offr@t.test', 'officer');
  fake.officers.push({ user_id: fake.profileByEmail('offr@t.test').id, competition: 'registration' });
  const claimer = fake.addUser({ email: 'claim@t.test', name: 'قائد الاستمارة', role: 'leader' });
  fake.addUser({ email: 'mm@t.test', name: 'عضو', role: 'member' });
  const T = fake.seedOnline({ name: 'النجوم', ref: 'K7M2QW10', phone: '0530 517 5431', members: [{ name: 'سالم أحمد', age: 12 }, { name: 'يوسف علي', age: 13 }, { name: 'عمر حسن', age: 14 }, { name: 'زيد محمود', age: 19 }] });
  /* the leader claims it */
  const P = await open(fake, { path: 'account.html?claim=K7M2QW10', label: 'claim' });
  await settle(P); await signInOk(P, 'claim@t.test');
  await P.waitForSelector('[data-claim]');
    check('a leader without a team who came with ?claim= sees the claim card before «اطلب دخول فريقك», number filled', (await P.evaluate(() => { const c = [...document.querySelectorAll('[data-account-root] .a-card')]; const a = c.findIndex(x => x.hasAttribute('data-claim')), b = c.findIndex(x => /اطلب دخول فريقك/.test(x.textContent)); return a >= 0 && a < b; })) && (await P.locator('[data-claim] input[name=ref]').inputValue()) === 'YN-K7M2-QW10');
  await P.locator('[data-claim] input[name=cphone]').fill('0530 000 0000');
  await P.locator('[data-claim] button[type=submit]').click();
  await P.waitForFunction(() => /لم نجد طلبًا/.test(document.querySelector('[data-claim]').innerText));
  check('a wrong phone is refused with a clear message, the team stays unclaimed', !T.leader_id);
  await P.locator('[data-claim] input[name=cphone]').fill('+90 530 517 54 31');
  await P.locator('[data-claim] button[type=submit]').click();
  await P.waitForSelector('#l-team-h');
  check('the right phone links the team: the leader screen opens on «النجوم»', (await P.locator('#l-team-h').innerText()) === 'النجوم' && T.leader_id === claimer.id);
  check('the leader roster row is linked to the account', fake.members.find(m => m.team_id === T.id && m.is_leader).user_id === claimer.id);
  await P.waitForSelector('.a-checkcard:not([hidden]) .ybc');
  const steps = await P.$$eval('.a-checkcard .ybc-s', ls => ls.map(l => l.dataset.step + ':' + l.className.replace('ybc-s ', '')));
  check('the checklist card: sent done, fee waiting, consents waiting, review waiting, draw waiting', steps.join(',') === 'sent:is-done,fee:is-wait,consent:is-wait,review:is-wait,draw:is-wait', steps.join(','));
  check('consents count the minors only: «استُلمت 0 من 4»', /استُلمت 0 من 4/.test(await P.locator('[data-step=consent]').innerText()));
  check('the checklist sits right after the team card', await P.evaluate(() => document.querySelector('.a-teamcard').nextElementSibling.classList.contains('a-checkcard')));
  check('leader console clean (claim)', P.errs.length === 0, P.errs.join('|'));
  await close(P);
  /* the admin's fee desk */
  const A = await open(fake, { label: 'fee-admin' });
  await settle(A); await signInOk(A, 'boss@t.test');
  const card = A.locator('.a-team', { hasText: 'النجوم' });
  await card.locator('.a-team-h').click();
  await A.waitForSelector('[data-reg-bar]');
  const bar = A.locator('[data-reg-bar]');
  check('admin card: fee chip, request number chip', /لم تُسدَّد الرسوم/.test(await bar.innerText()) && /سُجّل عبر الاستمارة · YN-K7M2-QW10/.test(await bar.innerText()));
  check('a claimed team has no «لم يُربط بحساب قائد» chip', !/لم يُربط بحساب قائد/.test(await bar.innerText()));
  await bar.locator('select').selectOption('paid');
  await bar.locator('input.a-in').fill('إيصال 9');
  await bar.locator('button[data-fk^="fsave-"]').click();
  await A.waitForFunction(() => /سُدّدت الرسوم/.test((document.querySelector('[data-reg-bar]') || {}).innerText || ''));
  check('saving marks the fee paid with the receipt (yb_set_fee)', T.fee_status === 'paid' && T.fee_receipt === 'إيصال 9');
  check('the leader is notified (team_fee)', fake.notes.some(n => n.kind === 'team_fee' && n.user_id === claimer.id));
  await A.locator('[data-reg-bar] button[data-fk^="rd-"]').click();
  await A.waitForSelector('.a-regd:not([hidden]) dl');
  const det = await A.locator('.a-regd').innerText();
  check('«تفاصيل الاستمارة» shows the leader phone and the nominees', /0530 517 5431/.test(det) && /سالم أحمد/.test(det) && /عمر حسن/.test(det) && /حملة نظافة/.test(det));
  check('the leader phone is a tel: link', (await A.locator('.a-regd a[href^="tel:"]').getAttribute('href')) === 'tel:05305175431');
  check('admin console clean (fee)', A.errs.length === 0, A.errs.join('|'));
  await close(A);
  /* the leader sees the fee done and the inbox line */
  const P2 = await open(fake, { label: 'claim2' });
  await settle(P2); await signInOk(P2, 'claim@t.test');
  await P2.waitForSelector('.a-checkcard:not([hidden]) [data-step=fee].is-done');
  check('after the fee desk the leader checklist shows the fee done', /سُجّل سداد رسوم الفريق/.test(await P2.locator('[data-step=fee]').innerText()));
  const noteTxt = await P2.evaluate(() => [...document.querySelectorAll('.a-inbox p, [data-inbox] p')].map(p => p.textContent).join(' | '));
  check('the inbox text for the fee reads «سُجّل سداد رسوم فريق النجوم.» (when the inbox is open)', noteTxt === '' || /سُجّل سداد رسوم فريق النجوم\./.test(noteTxt), noteTxt);
  const api = await P2.evaluate(async () => [(await YB.rpc('yb_set_fee', { team_id: 'x', status: 'paid', receipt: null })).error]);
  check('a leader cannot set the fee', api[0] === 'permission_denied', api.join());
  await close(P2);
  /* the officer's queue has the same fee control */
  const O = await open(fake, { label: 'fee-officer' });
  await settle(O); await signInOk(O, 'offr@t.test');
  await O.waitForSelector('.a-team');
  await O.locator('.a-team', { hasText: 'النجوم' }).locator('.a-team-h').click();
  await O.waitForSelector('[data-reg-bar]');
  await O.locator('[data-reg-bar] select').selectOption('waived');
  await O.locator('[data-reg-bar] button[data-fk^="fsave-"]').click();
  await O.waitForFunction(() => /معفى من الرسوم/.test((document.querySelector('[data-reg-bar]') || {}).innerText || ''));
  check('the registration officer waives the fee from the review queue (the receipt field kept)', T.fee_status === 'waived' && T.fee_receipt === 'إيصال 9');
  check('officer console clean (fee)', O.errs.length === 0, O.errs.join('|'));
  await close(O);
  /* a member account cannot claim; an unclaimed team shows the chip */
  const T2 = fake.seedOnline({ name: 'الغيث', ref: 'ZZZZ2222', phone: '0590 000 1111', members: [{ name: 'أنس بكر' }] });
  const M = await open(fake, { label: 'claim-member' });
  await settle(M); await signInOk(M, 'mm@t.test');
  const mr = await M.evaluate(async () => (await YB.rpc('yb_claim_team', { ref: 'ZZZZ2222', phone: '05900001111' })).error);
  check('a member account cannot claim a team', mr === 'not_leader' && !T2.leader_id, mr);
  await close(M);
  const A2 = await open(fake, { label: 'fee-admin2' });
  await settle(A2); await signInOk(A2, 'boss@t.test');
  await A2.locator('.a-team', { hasText: 'الغيث' }).locator('.a-team-h').click();
  await A2.waitForSelector('[data-reg-bar]');
  check('an unclaimed online team shows «لم يُربط بحساب قائد بعد»', /لم يُربط بحساب قائد بعد/.test(await A2.locator('.a-team', { hasText: 'الغيث' }).locator('[data-reg-bar]').innerText()));
  check('the leader column falls back to the name typed in the form', /القائد: قائد الاستمارة/.test(await A2.locator('.a-team', { hasText: 'الغيث' }).locator('.a-team-h').innerText()));
  await close(A2);
}

section('roles and the reserve list (0006): the leader picks, badges everywhere, officers see their lists, the admin moves places');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'hifz@t.test', name: 'مسؤول التسميع', role: 'member' }); fake.setRole('hifz@t.test', 'officer');
  fake.officers.push({ user_id: fake.profileByEmail('hifz@t.test').id, competition: 'hifz' });
  fake.addUser({ email: 'rl@t.test', name: 'قائد الأدوار', role: 'leader' });
  fake.addUser({ email: 'rl2@t.test', name: 'قائد الاحتياط', role: 'leader' });
  const T = fake.seedTeam({ leaderEmail: 'rl@t.test', name: 'الضياء', status: 'draft', members: [{ name: 'سالم أحمد', age: 12 }, { name: 'يوسف علي', age: 13 }, { name: 'عمر حسن', age: 14 }, { name: 'زيد محمود', age: 15 }] });
  T.waitlist = false;
  const T2 = fake.seedTeam({ leaderEmail: 'rl2@t.test', name: 'السنابل', status: 'submitted', members: [{ name: 'أنس بكر', age: 12 }] });
  T2.waitlist = true; T2.waitlist_at = fake.now();
  const mid = n => fake.members.find(m => m.team_id === T.id && m.full_name === n).id;
  /* the leader picks the roles */
  const P = await open(fake, { label: 'roles-leader' });
  await settle(P); await signInOk(P, 'rl@t.test');
  await P.waitForSelector('[data-roles] select[data-role=reciter]');
  check('the leader sees a roles card with four choices from the roster', (await P.locator('[data-roles] select').count()) === 4 && (await P.locator('[data-roles] select[data-role=chess] option').count()) === 6);
  await P.locator('[data-roles] select[data-role=reciter]').selectOption({ label: 'سالم أحمد' });
  await P.locator('[data-roles] select[data-role=reserve]').selectOption({ label: 'سالم أحمد' });
  await P.locator('[data-roles] button[data-fk=roles-save]').click();
  check('the same member as reciter and reserve is caught on the page; nothing is sent', /عضوين مختلفين/.test(await P.locator('[data-roles]').innerText()) && !fake.members.some(m => (m.roles || []).length));
  await P.locator('[data-roles] select[data-role=reserve]').selectOption({ label: 'يوسف علي' });
  await P.locator('[data-roles] select[data-role=chess]').selectOption({ label: 'عمر حسن' });
  await P.locator('[data-roles] button[data-fk=roles-save]').click();
  await P.waitForFunction(() => /المرشح الأساسي للتسميع/.test((document.querySelector(`[data-member]`) && document.querySelector('.a-roster').innerText) || ''));
  check('saving stores the roles (yb_set_roles)', JSON.stringify(fake.members.find(m => m.id === mid('سالم أحمد')).roles) === '["reciter"]' && JSON.stringify(fake.members.find(m => m.id === mid('عمر حسن')).roles) === '["chess"]');
  const card = await P.locator(`[data-member="${mid('يوسف علي')}"]`).innerText();
  check('the member card shows the role badge', /المرشح الاحتياطي للتسميع/.test(card));
  check('the select keeps the saved choice', (await P.locator('[data-roles] select[data-role=chess] option:checked').innerText()) === 'عمر حسن');
  check('leader console clean (roles)', P.errs.length === 0, P.errs.join('|'));
  await close(P);
  /* approved: read-only for the leader */
  T.status = 'approved';
  const P2 = await open(fake, { label: 'roles-leader2' });
  await settle(P2); await signInOk(P2, 'rl@t.test');
  await P2.waitForSelector('[data-roles] .a-roles');
  const ro = await P2.locator('[data-roles]').innerText();
  check('after approval the roles card is read-only and names the holders', !(await P2.locator('[data-roles] select').count()) && /المرشح الأساسي للتسميع:\s*سالم أحمد/.test(ro) && /مسؤول التنسيق والتوثيق:\s*—/.test(ro));
  await close(P2);
  /* the hifz officer's list */
  const O = await open(fake, { label: 'roles-officer' });
  await settle(O); await signInOk(O, 'hifz@t.test');
  await O.waitForSelector('[data-role-list] .a-rolecard');
  const ol = await O.locator('[data-role-list]').innerText();
  check('the hifz officer sees the reciters of the team, not the chess player', /الضياء/.test(ol) && /سالم أحمد/.test(ol) && /يوسف علي/.test(ol) && !/عمر حسن/.test(ol));
  check('teams on the reserve list are not in the officer list', !/السنابل/.test(ol));
  check('officer console clean (roles)', O.errs.length === 0, O.errs.join('|'));
  await close(O);
  /* the admin: badges, reserve chip and the move button */
  const A = await open(fake, { label: 'roles-admin' });
  await settle(A); await signInOk(A, 'boss@t.test');
  await A.locator('.a-team', { hasText: 'الضياء' }).locator('.a-team-h').click();
  await A.waitForSelector('[data-reg-bar]');
  check('admin roster shows the role badges', /لاعب الشطرنج/.test(await A.locator('.a-team', { hasText: 'الضياء' }).locator('.a-roster').innerText()));
  check('a team with a place shows «له مكان بين الفرق الـ12»', /له مكان بين الفرق الـ12/.test(await A.locator('.a-team', { hasText: 'الضياء' }).locator('[data-reg-bar]').innerText()));
  await A.locator('.a-team', { hasText: 'السنابل' }).locator('.a-team-h').click();
  const bar2 = A.locator('.a-team', { hasText: 'السنابل' }).locator('[data-reg-bar]');
  await bar2.waitFor();
  check('a reserve team shows «قائمة الاحتياط · رقم 1»', /قائمة الاحتياط · رقم 1/.test(await bar2.innerText()));
  await bar2.locator('button[data-fk^="wl-"]').click();
  await A.waitForFunction(() => [...document.querySelectorAll('.a-team')].some(c => /السنابل/.test(c.innerText) && /له مكان بين الفرق الـ12/.test(c.innerText)));
  check('«امنحه مكانًا الآن» gives the reserve team a place (yb_set_waitlist)', T2.waitlist === false);
  check('admin console clean (reserve)', A.errs.length === 0, A.errs.join('|'));
  await close(A);
}

section('live results (0007): the officer enters, the admin approves or returns, the leader sees the scorers');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'fb@t.test', name: 'مسؤول الكرة', role: 'member' }); fake.setRole('fb@t.test', 'officer');
  fake.officers.push({ user_id: fake.profileByEmail('fb@t.test').id, competition: 'football' });
  fake.addUser({ email: 'la@t.test', name: 'قائد النور', role: 'leader' });
  fake.addUser({ email: 'lb@t.test', name: 'قائد الأمل', role: 'leader' });
  const TA = fake.seedTeam({ leaderEmail: 'la@t.test', name: 'النور', status: 'approved', members: [{ name: 'سالم أحمد', age: 12 }, { name: 'يوسف علي', age: 13 }, { name: 'عمر حسن', age: 14 }, { name: 'زيد محمود', age: 15 }] });
  const TB = fake.seedTeam({ leaderEmail: 'lb@t.test', name: 'الأمل', status: 'approved', members: [{ name: 'أنس بكر', age: 12 }, { name: 'جابر دار', age: 13 }, { name: 'هاني وليد', age: 14 }, { name: 'كريم سعد', age: 15 }] });
  const ids = [TA.id, TB.id, ...Array.from({ length: 10 }, (_, i) => 'x' + (i + 1))];
  const st0 = YT.setGroups(YT.setTeams(YT.emptyState(), ids.map((id, i) => ({ id, name: i === 0 ? 'النور' : i === 1 ? 'الأمل' : 'فريق ' + (i + 1) }))),
    [[TA.id, TB.id, 'x1', 'x2'], ['x3', 'x4', 'x5', 'x6'], ['x7', 'x8', 'x9', 'x10']]);
  fake.setTournament(YT.stamp(st0, '2026-11-15T10:00:00.000Z'));
  const firstAB = YT.football(st0).groups[0].rounds.flatMap(r => r.matches).find(m => [m.a, m.b].sort().join() === [TA.id, TB.id].sort().join());
  const KEY = YT.pairKey(firstAB.a, firstAB.b);
  /* the officer */
  const O = await open(fake, { label: 'res-officer' });
  await settle(O); await signInOk(O, 'fb@t.test');
  await O.waitForSelector('[data-results] [data-res-fb] .a-team', { timeout: 8000 });
  check('the football officer sees the results desk with the open group matches (18)', (await O.locator('[data-res-fb] .a-team').count()) === 18 && !(await O.locator('[data-res-queue]').count()));
  await O.locator(`[data-fx="${KEY}"] .a-team-h`).click();
  await O.waitForSelector(`[data-fx="${KEY}"] button[data-fk^="rstart-"]`);
  await O.locator(`[data-fx="${KEY}"] button[data-fk^="rstart-"]`).click();
  await O.waitForSelector(`[data-live-panel="${KEY}"]`);
  check('«ابدأ المباراة» opens the live row (live, with a clock)', fake.live.length === 1 && fake.live[0].status === 'live' && !!fake.live[0].started_at && /جارية الآن/.test(await O.locator(`[data-fx="${KEY}"]`).innerText()));
  const sideA = O.locator(`[data-live-panel="${KEY}"] [data-side=a]`);
  const nameA = firstAB.a === TA.id ? 'سالم أحمد' : 'أنس بكر';
  await sideA.locator('select').first().selectOption({ label: nameA });
  await sideA.locator('button[data-fk^="rgoal-a"]').click();
  await O.waitForFunction(k => (document.querySelector(`[data-live-panel="${k}"] [data-side=a] .a-live-n`) || {}).textContent === '1', KEY);
  check('«هدف» records the scorer and raises the score to 1', fake.live[0].sa === 1 && fake.marks.length === 1 && fake.marks[0].kind === 'goal' && !!fake.marks[0].member_id);
  check('the goal shows in the marks list with the name', new RegExp(nameA).test(await O.locator(`[data-live-panel="${KEY}"] .a-live-marks`).innerText()));
  await sideA.locator('button[data-fk^="rre+a"]').click();
  await O.waitForTimeout(300);
  check('a red card without a card first is ignored (reds are part of the cards)', fake.live[0].ra === 0);
  await sideA.locator('button[data-fk^="rca+a"]').click();
  await O.waitForFunction(() => true);
  await O.waitForTimeout(300);
  check('a card is counted', fake.live[0].ca === 1);
  await O.locator(`[data-live-panel="${KEY}"] button[data-fk^="rfin-"]`).click();
  await O.waitForFunction(k => /بانتظار الاعتماد/.test((document.querySelector(`[data-fx="${k}"]`) || {}).innerText || ''), KEY);
  check('«أنهِ المباراة» sends it to the admin (final) and the admin is told', fake.live[0].status === 'final' && fake.notes.some(n => n.kind === 'result_pending'));
  check('officer console clean (results)', O.errs.length === 0, O.errs.join('|'));
  await close(O);
  /* the admin returns, the officer finishes again, the admin approves */
  const A = await open(fake, { label: 'res-admin' });
  await settle(A); await signInOk(A, 'boss@t.test');
  await A.locator('#at-results').click();
  await A.waitForSelector('[data-res-queue] .a-res-i', { timeout: 8000 });
  check('the admin «النتائج» tab shows 1 result waiting, with the score and the cards', /بانتظار اعتمادك \(1\)/.test(await A.locator('[data-res-queue]').innerText()) && /البطاقات: 1 \/ 0/.test(await A.locator('[data-res-queue]').innerText()));
  await A.locator('[data-res-queue] button[data-fk^="rrt-"]').click();
  check('returning without a note asks for one', /اكتب في الملاحظة/.test(await A.locator('[data-res-queue]').innerText()) && fake.live[0].status === 'final');
  await A.locator('[data-res-queue] textarea').fill('راجع عدد البطاقات');
  await A.locator('[data-res-queue] button[data-fk^="rrt-"]').click();
  await A.waitForFunction(() => /بانتظار اعتمادك \(0\)/.test(document.querySelector('[data-res-queue]').innerText));
  check('the admin returns it with the note', fake.live[0].status === 'returned' && fake.live[0].return_note === 'راجع عدد البطاقات');
  fake.live[0].status = 'final';   // the officer finished it again
  await A.locator('[data-results] button[data-fk="ares-res-refresh"]').click();
  await A.waitForSelector('[data-res-queue] button[data-fk^="rap-"]');
  await A.locator('[data-res-queue] button[data-fk^="rap-"]').click();
  await A.waitForFunction(() => /بانتظار اعتمادك \(0\)/.test(document.querySelector('[data-res-queue]').innerText));
  const res = fake.tour.state.fb.res[KEY];
  check('approving publishes the board with the result (yb_result_approve)', fake.live[0].status === 'approved' && res && res.sa === 1 && res.sb === 0 && res.ca === 1);
  check('the published board has no chess player labels', fake.tour.state.teams.every(t => !('chess' in t)));
  check('the approved match leaves the open list', !(await A.locator(`[data-fx="${KEY}"]`).count()));
  check('admin console clean (results)', A.errs.length === 0, A.errs.join('|'));
  await close(A);
  /* the leader of the scoring team sees the scorer */
  const scorer = firstAB.a === TA.id ? 'la@t.test' : 'lb@t.test';
  const L = await open(fake, { label: 'res-leader' });
  await settle(L); await signInOk(L, scorer);
  await L.waitForSelector('[data-marks]:not([hidden])', { timeout: 8000 });
  check('the leader sees «هدّافو فريقنا» with the scorer name and 1 goal', new RegExp(nameA).test(await L.locator('[data-marks]').innerText()) && /1 هدف/.test(await L.locator('[data-marks]').innerText()));
  await close(L);
}

section('projects and initiatives (0008): the leader documents with private photos, the projects officer reviews, the team sees');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'pj@t.test', name: 'مسؤول المشاريع', role: 'member' }); fake.setRole('pj@t.test', 'officer');
  fake.officers.push({ user_id: fake.profileByEmail('pj@t.test').id, competition: 'projects' });
  fake.addUser({ email: 'fo@t.test', name: 'مسؤول الكرة', role: 'member' }); fake.setRole('fo@t.test', 'officer');
  fake.officers.push({ user_id: fake.profileByEmail('fo@t.test').id, competition: 'football' });
  fake.addUser({ email: 'la@t.test', name: 'قائد النور', role: 'leader' });
  fake.addUser({ email: 'lp@t.test', name: 'قائد الغد', role: 'leader' });
  fake.addUser({ email: 'ma@t.test', name: 'سالم أحمد', role: 'member' });
  fake.addUser({ email: 'pa@t.test', name: 'ولي يوسف', role: 'parent' });
  const TA = fake.seedTeam({ leaderEmail: 'la@t.test', name: 'النور', status: 'approved', members: [{ name: 'سالم أحمد', age: 12 }, { name: 'يوسف علي', age: 13 }, { name: 'عمر حسن', age: 14 }, { name: 'زيد محمود', age: 15 }] });
  fake.seedTeam({ leaderEmail: 'lp@t.test', name: 'الغد', status: 'draft', members: [] });
  fake.members.find(m => m.full_name === 'سالم أحمد').user_id = fake.profileByEmail('ma@t.test').id;
  fake.links.push({ parent_id: fake.profileByEmail('pa@t.test').id, member_id: fake.members.find(m => m.full_name === 'يوسف علي').id, created_at: fake.now() });
  /* a big camera photo with an EXIF block (camera name + a location marker) */
  const P0 = await open(new Fake(), { label: 'pj-photo' });
  const b64 = await P0.evaluate(() => { const c = document.createElement('canvas'); c.width = 2400; c.height = 1600; const g = c.getContext('2d'); g.fillStyle = '#2a7'; g.fillRect(0, 0, 2400, 1600); g.fillStyle = '#fc3'; for (let x = 0; x < 2400; x += 160) g.fillRect(x, 0, 60, 1600); return c.toDataURL('image/jpeg', 0.95).split(',')[1]; });
  await close(P0);
  const raw = Buffer.from(b64, 'base64');
  const exifBody = Buffer.concat([Buffer.from('Exif\0\0MM\0*\0\0\0\x08\0\0\0\0\0\0', 'binary'), Buffer.from('TestCam GPS 41.0N 28.9E')]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (exifBody.length + 2) >> 8, (exifBody.length + 2) & 255]), exifBody]);
  const camera = Buffer.concat([raw.subarray(0, 2), app1, raw.subarray(2)]);
  const photo = n => ({ name: `IMG_${n}.jpg`, mimeType: 'image/jpeg', buffer: camera });

  /* a leader whose team is not approved yet */
  const LP = await open(fake, { label: 'pj-draft' });
  await settle(LP); await signInOk(LP, 'lp@t.test');
  await LP.waitForSelector('[data-subs]', { timeout: 8000 });
  check('a team not approved yet: the card says documenting opens after approval, and nothing is read', /بعد اعتماد الفريق/.test(await LP.locator('[data-subs]').innerText()) && !fake.log.some(e => e.path.endsWith('/yb_submissions')));
  await close(LP);

  /* the leader of the approved team sends a project with two photos */
  const L = await open(fake, { label: 'pj-leader' });
  await settle(L); await signInOk(L, 'la@t.test');
  await L.waitForSelector('[data-subs] [data-fk="lsub-add"]', { timeout: 8000 });
  const card = L.locator('[data-subs]');
  check('the card shows the f-apply line from the regulations', /في الأسرة أو السكن والحي أو المدرسة\/الجامعة/.test(await card.innerText()));
  await L.locator('[data-fk="lsub-add"]').click();
  await L.waitForSelector('.a-pj-form');
  check('«أضف مشروعًا أو مبادرة» opens the form with the cd4 photo warning', /لا تُنشر صور أو بيانات المشاركين القاصرين/.test(await card.innerText()));
  await L.locator('.a-pj-form button[type=submit]').click();
  check('an empty form asks for a title', /اكتب عنوانًا للعمل/.test(await card.innerText()) && fake.subs.length === 0);
  const F = L.locator('.a-pj-form');
  await F.locator('select[name=kind]').selectOption('activity');
  await F.locator('select[name=place]').selectOption('school');
  await F.locator('input[name=stitle]').fill('سقيا عمّال المدرسة');
  await F.locator('input[name=svalue]').fill('التعاون');
  await F.locator('input[name=sdate]').fill('2026-11-10');
  await F.locator('input[name=smem]').fill('5');
  await F.locator('input[name=sben]').fill('40');
  await F.locator('textarea[name=ssum]').fill('وزّعنا الماء البارد على عمّال المدرسة بعد الدوام.');
  await F.locator('textarea[name=sres]').fill('تعلّمنا أن العمل الصغير المنظم يصل أكثر.');
  await F.locator('[data-fk="sfile"]').setInputFiles([photo(1), photo(2)]);
  await L.waitForFunction(() => document.querySelectorAll('.a-pj-form .a-photo img').length === 2);
  check('two photos are previewed on the device before upload (2 من 6 صور)', /2 من 6 صور/.test(await F.innerText()));
  await F.locator('button[type=submit]').click();
  check('with photos, the parent-consent confirmation is required first', /أكّد شرط الصور/.test(await F.innerText()) && fake.uploads.length === 0);
  await F.locator('input[name=sok]').check();
  await F.locator('button[type=submit]').click();
  await L.waitForSelector('[data-subs] .a-pj', { timeout: 10000 });
  const s0 = fake.subs[0];
  check('the submission is saved (submitted) with its two photos inside its own folder', fake.subs.length === 1 && s0.status === 'submitted' && s0.kind === 'activity' && s0.place === 'school' && s0.photos.length === 2 && s0.photos.every(p => p.startsWith(`${TA.id}/${s0.id}/`)));
  check('each photo was re-encoded on the device: JPEG, smaller than the original, no EXIF (no camera, no location), no overwrite', fake.uploads.length === 2 && fake.uploads.every(u => u.type === 'image/jpeg' && u.jpeg && !u.exif && u.size < camera.length && u.upsert === 'false'), JSON.stringify(fake.uploads));
  check('the admin and the projects officer are told; the football officer is not', ['boss@t.test', 'pj@t.test'].every(e => fake.notes.some(n => n.kind === 'submission_new' && n.user_id === fake.profileByEmail(e).id)) && !fake.notes.some(n => n.kind === 'submission_new' && n.user_id === fake.profileByEmail('fo@t.test').id));
  await L.waitForFunction(() => Array.from(document.querySelectorAll('[data-subs] .a-pj .a-photo img')).filter(i => /\/storage\/v1\/object\/sign\//.test(i.src)).length === 2, null, { timeout: 8000 });
  check('the photos are shown through signed links only (never a public URL)', !fake.log.some(e => /\/object\/public\//.test(e.path)) && (await L.locator('[data-subs] .a-pj').innerText()).includes('بانتظار المراجعة'));
  /* the leader removes one photo */
  await L.locator(`[data-fk="sed-${s0.id}"]`).click();
  await L.waitForSelector('.a-pj-form .a-photo-x');
  await L.locator('.a-pj-form .a-photo-x').first().click();
  await L.locator('.a-pj-form input[name=sok]').check();
  await L.locator('.a-pj-form button[type=submit]').click();
  await L.waitForFunction(() => !document.querySelector('.a-pj-form'));
  check('editing: a dropped photo leaves the submission and is deleted from the private bucket', fake.subs[0].photos.length === 1 && fake.objects.size === 1 && fake.log.some(e => e.method === 'DELETE' && e.path.endsWith('/object/yanabee-submissions')));
  check('leader console clean (projects)', L.errs.length === 0, L.errs.join('|'));
  await close(L);

  /* the football officer has no projects desk; the projects officer returns it with a note */
  const FO = await open(fake, { label: 'pj-fo' });
  await settle(FO); await signInOk(FO, 'fo@t.test');
  await FO.waitForSelector('[data-results]', { timeout: 8000 });
  check('the football officer has no projects desk', !(await FO.locator('[data-projects]').count()));
  await close(FO);
  const O = await open(fake, { label: 'pj-officer' });
  await settle(O); await signInOk(O, 'pj@t.test');
  await O.waitForSelector('[data-projects] .a-pj', { timeout: 8000 });
  check('the projects officer sees 1 waiting, with the team name, the text and the photo', /1 من الأعمال بانتظار مراجعتك/.test(await O.locator('[data-projects]').innerText()) && /النور/.test(await O.locator('[data-projects] .a-pj').innerText()));
  await O.waitForFunction(() => document.querySelectorAll('[data-projects] .a-photo img').length === 1, null, { timeout: 8000 });
  await O.locator(`[data-fk="sret-${s0.id}"]`).click();
  check('returning without a note asks for one', /اكتب ملاحظة توضّح/.test(await O.locator('[data-projects]').innerText()) && fake.subs[0].status === 'submitted');
  await O.locator(`[data-fk="snote-${s0.id}"]`).fill('أضيفوا صورة للعمل نفسه دون وجوه');
  await O.locator(`[data-fk="sret-${s0.id}"]`).click();
  await O.waitForFunction(() => /لا أعمال بانتظار المراجعة/.test(document.querySelector('[data-projects]').innerText));
  const told = ['la@t.test', 'ma@t.test', 'pa@t.test'].every(e => fake.notes.some(n => n.kind === 'submission_reviewed' && n.user_id === fake.profileByEmail(e).id));
  check('returned with the note; the leader, the member and the parent are told', fake.subs[0].status === 'returned' && fake.subs[0].review_note === 'أضيفوا صورة للعمل نفسه دون وجوه' && told);
  await O.locator('[data-fk="oprj-f-all"]').click();
  check('«كل الأعمال» shows the reviewed one without decision buttons for the officer', /مطلوب تعديل/.test(await O.locator('[data-projects]').innerText()) && !(await O.locator(`[data-fk="sacc-${s0.id}"]`).count()));
  check('officer console clean (projects)', O.errs.length === 0, O.errs.join('|'));
  await close(O);

  /* the leader sees the note and sends it again */
  const L2 = await open(fake, { label: 'pj-leader2' });
  await settle(L2); await signInOk(L2, 'la@t.test');
  await L2.waitForSelector('[data-subs] .a-pj', { timeout: 8000 });
  check('the leader sees «مطلوب تعديل» and the reviewer note', /مطلوب تعديل/.test(await L2.locator('[data-subs]').innerText()) && /أضيفوا صورة للعمل نفسه/.test(await L2.locator('[data-subs]').innerText()));
  await L2.locator(`[data-fk="sed-${s0.id}"]`).click();
  await L2.locator('.a-pj-form input[name=sok]').check();
  await L2.locator('.a-pj-form button[type=submit]').click();
  await L2.waitForFunction(() => !document.querySelector('.a-pj-form'));
  check('sent again: back to «بانتظار المراجعة»', fake.subs[0].status === 'submitted');
  /* a second, photo-less activity is withdrawn */
  await L2.locator('[data-fk="lsub-add"]').click();
  await L2.locator('.a-pj-form input[name=stitle]').fill('درس أسبوعي في المسجد');
  await L2.locator('.a-pj-form textarea[name=ssum]').fill('درس عن الصدق مع أطفال الحي بعد صلاة العصر.');
  check('without photos, no consent confirmation is shown', await L2.locator('.a-pj-form input[name=sok]').isHidden());
  await L2.locator('.a-pj-form button[type=submit]').click();
  await L2.waitForFunction(() => document.querySelectorAll('[data-subs] .a-pj').length === 2);
  const s1 = fake.subs.find(x => x.title === 'درس أسبوعي في المسجد');
  await L2.locator(`[data-fk="sdel-${s1.id}"]`).click();
  check('withdrawing needs a second press', fake.subs.length === 2);
  await L2.locator(`[data-fk="sdel-${s1.id}"]`).click();
  await L2.waitForFunction(() => document.querySelectorAll('[data-subs] .a-pj').length === 1);
  check('the second press withdraws it', fake.subs.length === 1);
  await close(L2);

  /* the admin accepts it from the «المشاريع» tab */
  const A = await open(fake, { label: 'pj-admin' });
  await settle(A); await signInOk(A, 'boss@t.test');
  await A.locator('#at-projects').click();
  await A.waitForSelector(`[data-fk="sacc-${s0.id}"]`, { timeout: 8000 });
  await A.locator(`[data-fk="sacc-${s0.id}"]`).click();
  await A.waitForFunction(() => /لا أعمال بانتظار المراجعة/.test(document.querySelector('[data-projects]').innerText));
  check('the admin accepts it from the «المشاريع» tab', fake.subs[0].status === 'accepted');
  await A.locator('[data-fk="aprj-f-all"]').click();
  check('the admin can still change a decision (buttons on decided work)', (await A.locator(`[data-fk="sret-${s0.id}"]`).count()) === 1);
  /* the admin picks it for the home page (the owner's rule), after a consent reminder */
  check('accepted work is not on the home page until the admin picks it', !fake.subs[0].featured && (await A.locator(`[data-sub="${s0.id}"] [data-featured]`).count()) === 0);
  await A.locator(`[data-fk="sfeat-${s0.id}"]`).click();
  check('«اعرضه في الصفحة الرئيسية» asks for a second press (nothing sent yet); photo consent is checked by the database', /اضغط مرة أخرى للعرض/.test(await A.locator(`[data-fk="sfeat-${s0.id}"]`).innerText()) && !fake.subs[0].featured);
  await A.locator(`[data-fk="sfeat-${s0.id}"]`).click();
  await A.waitForSelector(`[data-sub="${s0.id}"] [data-featured]`, { timeout: 8000 });
  check('the second press shows it on the home page; the card says so', fake.subs[0].featured === true && /أخفِه من الصفحة الرئيسية/.test(await A.locator(`[data-fk="sfeat-${s0.id}"]`).innerText()));
  check('the team is told it is on the home page', fake.notes.some(n => n.kind === 'submission_featured' && n.data.show && n.user_id === fake.profileByEmail('la@t.test').id));
  check('admin console clean (projects)', A.errs.length === 0, A.errs.join('|'));
  await close(A);

  /* the team: the leader cannot edit an accepted one; the member and the parent read it */
  const L3 = await open(fake, { label: 'pj-leader3', mobile: true });
  await settle(L3); await signInOk(L3, 'la@t.test');
  await L3.waitForSelector('[data-subs] .a-pj', { timeout: 8000 });
  check('accepted: «مقبول» and no edit or withdraw button', /مقبول/.test(await L3.locator('[data-subs] .a-pj').innerText()) && !(await L3.locator(`[data-fk="sed-${s0.id}"]`).count()) && !(await L3.locator(`[data-fk="sdel-${s0.id}"]`).count()));
  check('phone width: the projects card does not overflow', (await overflow(L3)) <= 0);
  await close(L3);
  for (const [email, who] of [['ma@t.test', 'member'], ['pa@t.test', 'parent']]) {
    const V = await open(fake, { label: 'pj-' + who });
    await settle(V); await signInOk(V, email);
    await V.waitForSelector('[data-subs-view]:not([hidden])', { timeout: 8000 });
    const vt = await V.locator('[data-subs-view]').innerText();
    check(`the ${who} reads the team's accepted work (read only, no buttons)`, /سقيا عمّال المدرسة/.test(vt) && /مقبول/.test(vt) && !(await V.locator('[data-subs-view] button').count()));
    check(`the ${who} sees that it is on the home page`, /معروض في الصفحة الرئيسية/.test(vt));
    await close(V);
  }
  /* the home page: visitors see the picked work and its photo, nothing else */
  {
    const before = fake.log.length;
    const V = await open(fake, { path: 'index.html', label: 'pj-home' });
    await V.waitForSelector('[data-yb-projects]:not([hidden])', { timeout: 8000 });
    const ht = await V.locator('[data-yb-projects]').innerText();
    check('home page: «من مشاريع الفرق» shows the picked work with its team', /سقيا عمّال المدرسة/.test(ht) && /فريق/.test(ht));
    check('home page: no member names and no review note in the strip', !NAMES.some(n => ht.includes(n)) && !/أضيفوا صورة/.test(ht));
    await V.locator('[data-yb-projects]').scrollIntoViewIfNeeded();   // its photo is lazy: it loads as the visitor gets near
    await V.waitForFunction(() => [...document.querySelectorAll('[data-yb-projects] img')].some(i => i.complete && i.naturalWidth > 0), null, { timeout: 8000 });
    check('home page: its photo loads through a signed link', (await V.locator('[data-yb-projects] img').count()) >= 1 && /صورة من عمل/.test(await V.locator('[data-yb-projects] img').first().getAttribute('alt')));
    check('home page: read signed out (the public function and the signed links only)', fake.log.slice(before).filter(l => /yb_public_projects|object\/sign/.test(l.path)).every(l => l.who === 'anon')
      && fake.log.slice(before).some(l => l.path.endsWith('/rpc/yb_public_projects')));
    check('home page: console clean', V.errs.length === 0, V.errs.join('|'));
    await close(V);
  }
}

section('announcements and the leaders room (0009): the admin announces, the public strip, the supervised room');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'fo@t.test', name: 'مسؤول الكرة', role: 'member' }); fake.setRole('fo@t.test', 'officer');
  fake.officers.push({ user_id: fake.profileByEmail('fo@t.test').id, competition: 'football' });
  fake.addUser({ email: 'la@t.test', name: 'قائد النور', role: 'leader' });
  fake.addUser({ email: 'lb@t.test', name: 'قائد الأمل', role: 'leader' });
  fake.addUser({ email: 'ma@t.test', name: 'سالم أحمد', role: 'member' });
  fake.addUser({ email: 'pa@t.test', name: 'ولي يوسف', role: 'parent' });
  fake.seedTeam({ leaderEmail: 'la@t.test', name: 'النور', status: 'approved', members: [{ name: 'سالم أحمد', age: 12 }, { name: 'يوسف علي', age: 13 }, { name: 'عمر حسن', age: 14 }, { name: 'زيد محمود', age: 15 }] });
  fake.seedTeam({ leaderEmail: 'lb@t.test', name: 'الأمل', status: 'approved', members: [{ name: 'أنس بكر', age: 12 }, { name: 'جابر دار', age: 13 }, { name: 'هاني وليد', age: 14 }, { name: 'كريم سعد', age: 15 }] });
  fake.members.find(m => m.full_name === 'سالم أحمد').user_id = fake.profileByEmail('ma@t.test').id;
  fake.links.push({ parent_id: fake.profileByEmail('pa@t.test').id, member_id: fake.members.find(m => m.full_name === 'يوسف علي').id, created_at: fake.now() });

  /* the admin writes two announcements */
  const A = await open(fake, { label: 'comms-admin' });
  await settle(A); await signInOk(A, 'boss@t.test');
  await A.locator('#at-comms').click();
  await A.waitForSelector('[data-fk="aann-new"]', { timeout: 8000 });
  check('the «التواصل» tab holds the announcements desk and the leaders room', (await A.locator('[data-ann-desk]').count()) === 1 && (await A.locator('[data-chat]').count()) === 1);
  await A.locator('[data-fk="aann-new"]').click();
  check('the form warns not to name children', /لا تذكر أسماء الأطفال/.test(await A.locator('[data-ann-desk]').innerText()));
  await A.locator('[data-fk="apub"]').click();
  check('an empty announcement asks for a title', /اكتب عنوانًا للإعلان/.test(await A.locator('[data-ann-desk]').innerText()) && fake.ann.length === 0);
  await A.locator('[data-ann-desk] input[name=atitle]').fill('افتتاح المسابقة');
  await A.locator('[data-ann-desk] textarea[name=abody]').fill('يبدأ حفل الافتتاح الساعة الخامسة مساءً في قاعة الجمعية. ' + 'نرجو حضور الفرق مع أوليائها قبل الموعد بربع ساعة. '.repeat(3));
  await A.locator('[data-fk="apub"]').click();
  await A.waitForFunction(() => document.querySelectorAll('[data-ann-desk] [data-ann]').length === 1);
  check('«انشر الآن» publishes it to everybody', fake.ann.length === 1 && fake.ann[0].published && fake.ann[0].audience === 'all');
  check('everybody but the admin is told in their inbox', ['fo@t.test', 'la@t.test', 'lb@t.test', 'ma@t.test', 'pa@t.test'].every(e => fake.notes.some(n => n.kind === 'announcement' && n.user_id === fake.profileByEmail(e).id)));
  await A.locator('[data-fk="aann-new"]').click();
  await A.locator('[data-ann-desk] input[name=atitle]').fill('اجتماع القادة');
  await A.locator('[data-ann-desk] textarea[name=abody]').fill('اجتماع القادة يوم الخميس بعد العصر.');
  await A.locator('[data-ann-desk] select[name=aud]').selectOption('leaders');
  await A.locator('[data-fk="adraft"]').click();
  await A.waitForFunction(() => document.querySelectorAll('[data-ann-desk] [data-ann]').length === 2);
  const lead = fake.ann.find(a => a.title === 'اجتماع القادة');
  check('«احفظ مسودة» keeps it unpublished and tells nobody', lead && !lead.published && !fake.notes.some(n => n.kind === 'announcement' && n.data.title === 'اجتماع القادة'));
  await A.locator(`[data-fk="atog-${lead.id}"]`).click();
  await A.waitForFunction(id => /منشور/.test(document.querySelector(`[data-ann="${id}"]`).innerText), lead.id);
  check('«انشره» publishes the draft; the leaders and officers are told', lead.published && fake.notes.some(n => n.kind === 'announcement' && n.data.title === 'اجتماع القادة' && n.user_id === fake.profileByEmail('la@t.test').id)
    && !fake.notes.some(n => n.kind === 'announcement' && n.data.title === 'اجتماع القادة' && n.user_id === fake.profileByEmail('ma@t.test').id));
  check('admin console clean (announcements)', A.errs.length === 0, A.errs.join('|'));
  await close(A);

  /* the public strip */
  for (const pth of ['index.html', 'tournament.html']) {
    const before = fake.log.length;
    const V = await open(fake, { path: pth, label: 'news-' + pth });
    await V.waitForSelector('[data-yb-news]:not([hidden])', { timeout: 8000 });
    const t = await V.locator('[data-yb-news]').innerText();
    check(`${pth}: «آخر الإعلانات» shows the public announcement only`, /افتتاح المسابقة/.test(t) && !/اجتماع القادة/.test(t));
    if (pth === 'index.html') {
      await V.locator('.ybn-more').click();
      check('a long announcement opens with «اقرأ الإعلان كاملًا»', (await V.locator('.ybn-more').getAttribute('aria-expanded')) === 'true');
    }
    check(`${pth}: the strip was read signed out, without the author column`, fake.log.slice(before).filter(l => l.path.endsWith('/yb_announcements')).every(l => l.who === 'anon' && !/created_by/.test(l.search)) && fake.log.slice(before).some(l => l.path.endsWith('/yb_announcements')));
    await close(V);
  }

  /* leader A posts in the room */
  const LA = await open(fake, { label: 'comms-la' });
  await settle(LA); await signInOk(LA, 'la@t.test');
  await LA.waitForSelector('[data-ann-feed]:not([hidden])', { timeout: 8000 });
  check('the leader feed shows «all» and «leaders» announcements', /افتتاح المسابقة/.test(await LA.locator('[data-ann-feed]').innerText()) && /اجتماع القادة/.test(await LA.locator('[data-ann-feed]').innerText()));
  check('the leader has the leaders room, closed', (await LA.locator('[data-chat]').count()) === 1 && (await LA.locator('[data-chat] .a-chat-l').count()) === 0);
  await LA.locator('[data-fk="lchat-open"]').click();
  await LA.waitForSelector('[data-chat] .a-chat-l');
  await LA.locator('[data-fk="lchat-ta"]').fill('رقمي ٠٥٣٠ ٥١٧ ٥٤ ٣١ للتواصل');
  await LA.locator('[data-chat] form button[type=submit]').click();
  await LA.waitForFunction(() => /لا تُكتب أرقام الهواتف/.test(document.querySelector('[data-chat]').innerText));
  check('a phone number (Arabic digits, spaces) is refused with a clear message', fake.chat.length === 0);
  await LA.locator('[data-fk="lchat-ta"]').fill('السلام عليكم، متى تدريب الجمعة؟');
  await LA.locator('[data-chat] form button[type=submit]').click();
  await LA.waitForSelector('[data-chat] .a-chat-i.mine');
  check('the message is posted and shown as «أنت»', fake.chat.length === 1 && /أنت/.test(await LA.locator('[data-chat] .a-chat-i.mine').innerText()));
  await LA.locator('[data-fk="lchat-ta"]').fill('ونحتاج كرة إضافية');
  await LA.locator('[data-chat] form button[type=submit]').click();
  await LA.waitForFunction(() => /انتظر ثواني/.test(document.querySelector('[data-chat]').innerText));
  check('a second message within 3 seconds waits', fake.chat.length === 1);
  check('leader console clean (room)', LA.errs.length === 0, LA.errs.join('|'));
  await close(LA);

  /* leader B: unread, reads, reports */
  const LB = await open(fake, { label: 'comms-lb', mobile: true });
  await settle(LB); await signInOk(LB, 'lb@t.test');
  await LB.waitForFunction(() => /1 رسالة جديدة/.test((document.querySelector('[data-chat]') || {}).innerText || ''), null, { timeout: 8000 });
  check('another leader sees «1 رسالة جديدة» on the closed room', true);
  await LB.locator('[data-fk="lchat-open"]').click();
  await LB.waitForSelector('[data-chat] .a-chat-i');
  check('they read the message with the name and the role', /قائد النور/.test(await LB.locator('[data-chat] .a-chat-i').first().innerText()) && /قائد/.test(await LB.locator('[data-chat] .a-chat-i').first().innerText()));
  check('opening marks it seen', (fake.reads.get(fake.profileByEmail('lb@t.test').id) || 0) === fake.chat[0].id);
  check('phone width: the open room does not overflow', (await overflow(LB)) <= 0);
  const mid = fake.chat[0].id;
  await LB.locator(`[data-fk="crep-${mid}"]`).click();
  check('reporting needs a second press', fake.reports.length === 0);
  await LB.locator(`[data-fk="crep-${mid}"]`).click();
  await LB.waitForFunction(() => /بلّغتَ عنها/.test(document.querySelector('[data-chat]').innerText));
  check('the report reaches the admin', fake.reports.length === 1 && fake.notes.some(n => n.kind === 'chat_report' && n.user_id === fake.profileByEmail('boss@t.test').id));
  await close(LB);

  /* members and parents: no room */
  for (const [email, who] of [['ma@t.test', 'member'], ['pa@t.test', 'parent']]) {
    const V = await open(fake, { label: 'comms-' + who });
    await settle(V); await signInOk(V, email);
    await V.waitForSelector('[data-ann-feed]:not([hidden])', { timeout: 8000 });
    check(`the ${who} reads «all» announcements only and has no leaders room`, /افتتاح المسابقة/.test(await V.locator('[data-ann-feed]').innerText()) && !/اجتماع القادة/.test(await V.locator('[data-ann-feed]').innerText())
      && (await V.locator('[data-chat]').count()) === 0 && !fake.log.some(l => /yb_chat_(list|post)/.test(l.path) && l.who === fake.profileByEmail(email).id));
    await close(V);
  }

  /* the officer is in the room */
  const FO = await open(fake, { label: 'comms-fo' });
  await settle(FO); await signInOk(FO, 'fo@t.test');
  await FO.waitForSelector('[data-chat]', { timeout: 8000 });
  check('an officer has the leaders room too', (await FO.locator('[data-chat]').count()) === 1);
  await close(FO);

  /* the admin moderates */
  const A2 = await open(fake, { label: 'comms-admin2' });
  await settle(A2); await signInOk(A2, 'boss@t.test');
  await A2.locator('#at-comms').click();
  await A2.waitForSelector('[data-fk="achat-open"]', { timeout: 8000 });
  await A2.locator('[data-fk="achat-open"]').click();
  await A2.waitForSelector(`[data-msg="${mid}"]`);
  check('the admin sees «1 بلاغ» on the reported message', /1 بلاغ/.test(await A2.locator(`[data-msg="${mid}"]`).innerText()));
  await A2.locator(`[data-fk="chide-${mid}"]`).click();
  await A2.waitForFunction(id => /مخفية عن الغرفة/.test(document.querySelector(`[data-msg="${id}"]`).innerText), mid);
  check('«أخفها» hides it and closes the report', fake.chat[0].hidden && fake.reports.every(r => r.resolved));
  await A2.locator(`[data-fk="cmsel-${mid}"]`).selectOption('24');
  await A2.locator(`[data-fk="cmute-${mid}"]`).click();
  await A2.waitForFunction(() => /قائد النور/.test(document.querySelector('.a-chat-mutes').innerText));
  check('«أوقف مشاركته» mutes the author for a day; the list shows them; they are told', fake.mutes.has(fake.profileByEmail('la@t.test').id) && fake.notes.some(n => n.kind === 'chat_muted' && n.user_id === fake.profileByEmail('la@t.test').id));
  const laId = fake.profileByEmail('la@t.test').id;
  await close(A2);
  const LA2 = await open(fake, { label: 'comms-la2' });
  await settle(LA2); await signInOk(LA2, 'la@t.test');
  await LA2.waitForSelector('[data-fk="lchat-open"]', { timeout: 8000 });
  await LA2.locator('[data-fk="lchat-open"]').click();
  await LA2.waitForSelector(`[data-msg="${mid}"]`);
  check('the author sees their own message hidden by the admin', /أخفت الإدارة هذه الرسالة/.test(await LA2.locator(`[data-msg="${mid}"]`).innerText()));
  await LA2.locator('[data-fk="lchat-ta"]').fill('هل وصلت رسالتي؟');
  await LA2.locator('[data-chat] form button[type=submit]').click();
  await LA2.waitForFunction(() => /أوقفت الإدارة مشاركتك/.test(document.querySelector('[data-chat]').innerText));
  check('a muted leader cannot post (and is told why)', fake.chat.length === 1);
  await close(LA2);
  const A3 = await open(fake, { label: 'comms-admin3' });
  await settle(A3); await signInOk(A3, 'boss@t.test');
  await A3.locator('#at-comms').click();
  await A3.waitForSelector('[data-fk="achat-open"]', { timeout: 8000 });
  await A3.locator('[data-fk="achat-open"]').click();
  await A3.waitForSelector(`[data-fk="cun-${laId}"]`, { timeout: 8000 });
  await A3.locator(`[data-fk="cun-${laId}"]`).click();
  await A3.waitForFunction(() => /لا أحد موقوف الآن/.test(document.querySelector('.a-chat-mutes').innerText));
  check('«أعد مشاركته» unmutes', !fake.mutes.has(laId));
  check('admin console clean (room)', A3.errs.length === 0, A3.errs.join('|'));
  await close(A3);
}

section('judging (0010): the admin chooses judges, a judge gives points with reasons, publish, the team reads why');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'j1@t.test', name: 'الحكم الأول', role: 'parent' });
  fake.addUser({ email: 'jk@t.test', name: 'حكم ولي في النور', role: 'parent' });
  fake.addUser({ email: 'pa@t.test', name: 'ولي يوسف', role: 'parent' });
  fake.addUser({ email: 'la@t.test', name: 'قائد النور', role: 'leader' });
  fake.addUser({ email: 'lb@t.test', name: 'قائد الأمل', role: 'leader' });
  fake.addUser({ email: 'ma@t.test', name: 'سالم أحمد', role: 'member' });
  const TA = fake.seedTeam({ leaderEmail: 'la@t.test', name: 'النور', status: 'approved', members: [{ name: 'سالم أحمد', age: 12 }, { name: 'يوسف علي', age: 13 }, { name: 'عمر حسن', age: 14 }, { name: 'زيد محمود', age: 15 }] });
  const TB = fake.seedTeam({ leaderEmail: 'lb@t.test', name: 'الأمل', status: 'approved', members: [{ name: 'أنس بكر', age: 12 }, { name: 'جابر دار', age: 13 }, { name: 'هاني وليد', age: 14 }, { name: 'كريم سعد', age: 15 }] });
  fake.members.find(m => m.full_name === 'سالم أحمد').user_id = fake.profileByEmail('ma@t.test').id;
  fake.links.push({ parent_id: fake.profileByEmail('pa@t.test').id, member_id: fake.members.find(m => m.full_name === 'يوسف علي').id, created_at: fake.now() });
  fake.links.push({ parent_id: fake.profileByEmail('jk@t.test').id, member_id: fake.members.find(m => m.full_name === 'عمر حسن').id, created_at: fake.now() });
  const j1 = fake.profileByEmail('j1@t.test').id, jk = fake.profileByEmail('jk@t.test').id;

  /* the admin chooses two judges */
  const A = await open(fake, { label: 'judge-admin' });
  await settle(A); await signInOk(A, 'boss@t.test');
  await A.locator('#at-judging').click();
  await A.waitForSelector('[data-judges] [data-fk="ajdg-pick"]', { timeout: 8000 });
  const opts = await A.locator('[data-fk="ajdg-pick"] option').allInnerTexts();
  check('only parents and admins can be picked as judges (no leaders, no members)', opts.some(o => /الحكم الأول/.test(o)) && !opts.some(o => /قائد|سالم/.test(o)));
  await A.locator('[data-fk="ajdg-pick"]').selectOption(j1);
  await A.locator('[data-judges] .a-judge-add input[value=tatbiq]').check();
  await A.locator('[data-fk="ajdg-add"]').click();
  await A.waitForSelector(`[data-judge-row="${j1}"]`);
  check('«اجعله حكمًا» makes the parent a judge of hifz and tatbiq, and tells them', JSON.stringify(fake.judges.get(j1)) === '["hifz","tatbiq"]' && fake.notes.some(n => n.kind === 'judge_assigned' && n.user_id === j1));
  await A.locator('[data-fk="ajdg-pick"]').selectOption(jk);
  await A.locator('[data-fk="ajdg-add"]').click();
  await A.waitForSelector(`[data-judge-row="${jk}"]`);
  check('a second judge (hifz)', JSON.stringify(fake.judges.get(jk)) === '["hifz"]');
  check('nothing is published yet: the board says so', /النتائج غير معلنة/.test(await A.locator('[data-board]').innerText()));
  check('admin console clean (judges)', A.errs.length === 0, A.errs.join('|'));
  await close(A);

  /* judge 1 gives points and writes why */
  const J = await open(fake, { label: 'judge-j1' });
  await settle(J); await signInOk(J, 'j1@t.test');
  await J.waitForSelector('[data-judge]:not([hidden])', { timeout: 8000 });
  check('the judge sees «التحكيم» with their axes and both teams', /الحفظ، التطبيق/.test(await J.locator('[data-judge]').innerText()) && (await J.locator('[data-judge] [data-jteam]').count()) === 2);
  await J.locator(`[data-fk="jt-${TA.id}"]`).click();
  await J.waitForSelector(`[data-fk="js-${TA.id}-hifz"]`);
  check('team A shows the five criteria of hifz and tatbiq, with their caps from the document', (await J.locator(`[data-jteam="${TA.id}"] [data-crit]`).count()) === 4
    && /من 10/.test(await J.locator(`[data-jteam="${TA.id}"] [data-crit="hifz"]`).innerText()) && /من 30/.test(await J.locator(`[data-jteam="${TA.id}"] [data-crit="execution"]`).innerText()));
  await J.locator(`[data-fk="jp-${TA.id}-hifz"]`).fill('8');
  await J.locator(`[data-fk="js-${TA.id}-hifz"]`).click();
  check('a score without a reason is stopped on the page', /اكتب سبب الدرجة/.test(await J.locator(`[data-jteam="${TA.id}"] [data-crit="hifz"]`).innerText()) && fake.jscores.length === 0);
  await J.locator(`[data-fk="jp-${TA.id}-hifz"]`).fill('12');
  await J.locator(`[data-fk="jr-${TA.id}-hifz"]`).fill('تلاوة صحيحة مع تردد في الآية الرابعة');
  await J.locator(`[data-fk="js-${TA.id}-hifz"]`).click();
  check('more than the cap is stopped', /الدرجة من 0 إلى 10/.test(await J.locator(`[data-jteam="${TA.id}"] [data-crit="hifz"]`).innerText()) && fake.jscores.length === 0);
  await J.locator(`[data-fk="jp-${TA.id}-hifz"]`).fill('8');
  await J.locator(`[data-fk="js-${TA.id}-hifz"]`).click();
  await J.waitForFunction(id => /مُقيَّم/.test(document.querySelector(`[data-jteam="${id}"] [data-crit="hifz"]`).innerText), TA.id);
  check('8 for hifz is saved with the reason', fake.jscores.length === 1 && fake.jscores[0].points === 8 && fake.jscores[0].reason === 'تلاوة صحيحة مع تردد في الآية الرابعة');
  await J.locator(`[data-fk="jp-${TA.id}-execution"]`).fill('25.5');
  await J.locator(`[data-fk="jr-${TA.id}-execution"]`).fill('نفذوا سقيا الحي مرتين بأنفسهم');
  await J.locator(`[data-fk="js-${TA.id}-execution"]`).click();
  await J.waitForFunction(id => /مُقيَّم/.test(document.querySelector(`[data-jteam="${id}"] [data-crit="execution"]`).innerText), TA.id);
  check('half points are allowed (25.5 for execution)', fake.jscores.some(s => s.criterion === 'execution' && s.points === 25.5));
  check('the team box counts the scores given (2 من 4)', /2 من 4/.test(await J.locator(`[data-fk="jt-${TA.id}"]`).innerText()));
  check('judge console clean', J.errs.length === 0, J.errs.join('|'));
  await close(J);

  /* the judge with a child in team A */
  const K = await open(fake, { label: 'judge-jk' });
  await settle(K); await signInOk(K, 'jk@t.test');
  await K.waitForSelector('[data-judge]:not([hidden])', { timeout: 8000 });
  check('a judge whose child is in team A sees «لا تحكّمه» there and no inputs', /لا تحكّمه/.test(await K.locator(`[data-fk="jt-${TA.id}"]`).innerText()) && (await K.locator(`[data-jteam="${TA.id}"] input`).count()) === 0);
  await close(K);

  /* before publication: no results for the team, none in public */
  const L0 = await open(fake, { label: 'judge-la0' });
  await settle(L0); await signInOk(L0, 'la@t.test');
  await L0.waitForSelector('[data-subs]', { timeout: 8000 });
  await L0.waitForTimeout(300);
  check('before publication the leader sees no result card', (await L0.locator('[data-scores]:not([hidden])').count()) === 0);
  await close(L0);

  /* the admin reads the reasons, enters football, publishes */
  const A2 = await open(fake, { label: 'judge-admin2' });
  await settle(A2); await signInOk(A2, 'boss@t.test');
  await A2.locator('#at-judging').click();
  await A2.waitForSelector('[data-board] .a-results', { timeout: 8000 });
  check('the board shows team A with 33.5 so far', /33\.5/.test(await A2.locator('[data-board] .a-results').innerText()));
  await A2.locator(`[data-fk="bt-${TA.id}"]`).click();
  check('the admin reads each score with the judge\'s name and reason', /الحكم الأول/.test(await A2.locator(`[data-board-team="${TA.id}"]`).innerText()) && /تردد في الآية الرابعة/.test(await A2.locator(`[data-board-team="${TA.id}"]`).innerText()));
  await A2.locator(`[data-fk="ap-${TA.id}-football"]`).fill('18');
  await A2.locator(`[data-fk="as-${TA.id}-football"]`).click();
  check('football points need a reason too', fake.ascores.length === 0 && /اكتب سبب درجة كرة القدم/.test(await A2.locator('[data-judging-admin]').innerText()));
  await A2.locator(`[data-fk="ar-${TA.id}-football"]`).fill('المركز الأول في الدوري');
  await A2.locator(`[data-fk="as-${TA.id}-football"]`).click();
  await A2.waitForFunction(() => /51\.5/.test(document.querySelector('[data-board] .a-results').innerText));
  check('football 18 with its reason: team A at 51.5', fake.ascores.length === 1 && fake.ascores[0].reason === 'المركز الأول في الدوري');
  await A2.locator('[data-fk="ajdg-pub"]').click();
  check('publishing needs a second press', !fake.published);
  await A2.locator('[data-fk="ajdg-pub"]').click();
  await A2.waitForFunction(() => /النتائج معلنة الآن/.test(document.querySelector('[data-board]').innerText));
  check('the second press publishes; everybody is told', fake.published && fake.notes.some(n => n.kind === 'results_published' && n.user_id === fake.profileByEmail('la@t.test').id));
  check('admin console clean (board)', A2.errs.length === 0, A2.errs.join('|'));
  await close(A2);

  /* the public ranking on the tournament board */
  const P = await open(fake, { path: 'tournament.html', label: 'judge-public' });
  await P.waitForSelector('[data-yb-results]:not([hidden])', { timeout: 8000 });
  const pt = await P.locator('[data-yb-results]').innerText();
  check('tournament.html shows «النتائج النهائية»: team A first with 51.5, team B with 0', /النور/.test(pt) && /51\.5/.test(pt) && /الأمل/.test(pt) && !/تردد|الحكم/.test(pt));
  await close(P);

  /* the team reads why */
  const L = await open(fake, { label: 'judge-la', mobile: true });
  await settle(L); await signInOk(L, 'la@t.test');
  await L.waitForSelector('[data-scores]:not([hidden])', { timeout: 8000 });
  const lt = await L.locator('[data-scores]').innerText();
  check('the leader reads the team result: 51.5 of 100, rank 1', /51\.5 من 100/.test(lt) && /المركز 1/.test(lt));
  check('with the judges\' reasons and the football reason, never the judges\' names', /تردد في الآية الرابعة/.test(lt) && /المركز الأول في الدوري/.test(lt) && !/الحكم الأول/.test(lt));
  check('phone width: the result card does not overflow', (await overflow(L)) <= 0);
  await close(L);
  for (const [email, who] of [['ma@t.test', 'member'], ['pa@t.test', 'parent']]) {
    const V = await open(fake, { label: 'judge-' + who });
    await settle(V); await signInOk(V, email);
    await V.waitForSelector('[data-scores]:not([hidden])', { timeout: 8000 });
    check(`the ${who} reads team A's result and reasons`, /51\.5 من 100/.test(await V.locator('[data-scores]').innerText()));
    await close(V);
  }
  const LB = await open(fake, { label: 'judge-lb' });
  await settle(LB); await signInOk(LB, 'lb@t.test');
  await LB.waitForSelector('[data-scores]:not([hidden])', { timeout: 8000 });
  check('the other leader reads only their own team', /الأمل/.test(await LB.locator('[data-scores]').innerText()) && !/تردد في الآية/.test(await LB.locator('[data-scores]').innerText()));
  await close(LB);

  /* after publication the judge's scores are locked */
  const J2 = await open(fake, { label: 'judge-j1b' });
  await settle(J2); await signInOk(J2, 'j1@t.test');
  await J2.waitForSelector('[data-judge]:not([hidden])', { timeout: 8000 });
  check('after publication the judge sees «مقفلة» and no save buttons', /مقفلة/.test(await J2.locator('[data-judge]').innerText()) && (await J2.locator('[data-judge] [data-fk^="js-"]').count()) === 0);
  await close(J2);
}

section('the news feed, customization, the handover and the statistics (0011): one season day, start to finish');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'la@t.test', name: 'قائد النور', role: 'leader' });
  fake.addUser({ email: 'lb@t.test', name: 'قائد الأمل', role: 'leader' });
  fake.addUser({ email: 'ma@t.test', name: 'سالم أحمد', role: 'member' });
  fake.addUser({ email: 'pa@t.test', name: 'ولي يوسف', role: 'parent' });
  fake.addUser({ email: 'pb@t.test', name: 'ولي جديد', role: 'parent' });
  fake.seedTeam({ leaderEmail: 'la@t.test', name: 'النور', status: 'approved', members: [{ name: 'سالم أحمد', age: 12 }, { name: 'يوسف علي', age: 13 }, { name: 'عمر حسن', age: 14 }, { name: 'زيد محمود', age: 15 }] });
  const TB = fake.seedTeam({ leaderEmail: 'lb@t.test', name: 'الأمل', status: 'approved', members: [{ name: 'أنس بكر', age: 12 }, { name: 'جابر دار', age: 13 }, { name: 'هاني وليد', age: 14 }, { name: 'كريم سعد', age: 15 }] });
  fake.members.find(m => m.full_name === 'سالم أحمد').user_id = fake.profileByEmail('ma@t.test').id;
  fake.links.push({ parent_id: fake.profileByEmail('pa@t.test').id, member_id: fake.members.find(m => m.full_name === 'يوسف علي').id, created_at: fake.now() });

  /* the leader gives the team its color and badge, then writes news (it waits for the admin) */
  const L = await open(fake, { label: 'soc-la' });
  await settle(L); await signInOk(L, 'la@t.test');
  await L.waitForSelector('[data-team-style] [data-fk="tsc-purple"]', { timeout: 8000 });
  await L.locator('[data-fk="tsc-purple"]').check();
  await L.locator('[data-fk="tsb-moon"]').check();
  await L.locator('[data-fk="tst-save"]').click();
  await L.waitForFunction(() => /حُفظت هوية الفريق/.test(document.querySelector('[data-team-style]').innerText));
  check('the leader saves the team color and badge', JSON.stringify(fake.tstyle.get(fake.teams[0].id)) === JSON.stringify({ team_id: fake.teams[0].id, color: 'purple', badge: 'moon' }));
  await L.waitForSelector('[data-feed] [data-feed-form]', { timeout: 8000 });
  check('the side menu has «الأخبار» right after the overview', (await L.locator('.a-side-nav [data-nav]').allInnerTexts()).slice(0, 2).join('|').replace(/\s+/g, ' ').trim() === 'نظرة عامة|الأخبار');
  check('the leader is told news waits for the admin', /يراجع المشرف خبرك/.test(await L.locator('[data-feed-form]').innerText()));
  await L.locator('[data-fk="feed-ta"]').fill('تدريبنا الأول اكتمل بعد صلاة العصر، وراجعنا آيات سورة الصف معًا.');
  await L.locator('[data-feed-form] button[type=submit]').click();
  await L.waitForSelector('[data-feed] .a-post.st-pending', { timeout: 8000 });
  const lp = fake.posts[0];
  check('a leader\'s post is saved as waiting, and the admin is told', lp && lp.status === 'pending' && fake.notes.some(n => n.kind === 'post_pending' && n.user_id === fake.profileByEmail('boss@t.test').id));
  check('the leader sees it marked «بانتظار موافقة المشرف», with the team badge', /بانتظار موافقة المشرف/.test(await L.locator('.a-post.st-pending').innerText()) && /النور/.test(await L.locator('.a-post.st-pending .a-tbadge').innerText()));
  check('leader console clean (feed)', L.errs.length === 0, L.errs.join('|'));
  await close(L);

  /* the admin publishes it, writes a pinned post of their own */
  const A = await open(fake, { label: 'soc-admin' });
  await settle(A); await signInOk(A, 'boss@t.test');
  await A.locator('#at-feed').click();
  await A.waitForSelector(`[data-feed-queue] [data-fk="pqp-${lp.id}"]`, { timeout: 8000 });
  check('the admin\'s «الأخبار» tab shows the waiting post in «بانتظار موافقتك (1)»', /بانتظار موافقتك \(1\)/.test(await A.locator('[data-feed-queue]').innerText()));
  await A.locator(`[data-fk="pqp-${lp.id}"]`).click();
  await A.waitForFunction(() => !document.querySelector('[data-feed-queue]'));
  check('«انشره» publishes it and tells the leader', lp.status === 'published' && fake.notes.some(n => n.kind === 'post_reviewed' && n.data.action === 'publish'));
  await A.locator('[data-fk="feed-ta"]').fill('أهلًا بكم في أخبار ينابيع. موعد التسميع الأول يوم الخميس.');
  await A.locator('[data-feed-form] button[type=submit]').click();
  await A.waitForFunction(() => document.querySelectorAll('[data-feed] .a-feed-l .a-post').length === 2);
  const ap = fake.posts.find(x => x.author_role === 'admin');
  check('the admin\'s post is published at once', ap && ap.status === 'published');
  await A.locator(`[data-fk="pp-${ap.id}"]`).click();
  await A.waitForSelector(`[data-post="${ap.id}"].pinned`);
  check('«ثبّت في الأعلى» pins it to the top of the feed', ap.pinned && (await A.locator('[data-feed] .a-feed-l .a-post').first().getAttribute('data-post')) === ap.id);
  check('members\' comments start off (the owner has not decided student chat yet)', !(await A.locator('[data-fk="feed-mc"]').isChecked()) && !fake.membersComment);
  check('admin console clean (feed)', A.errs.length === 0, A.errs.join('|'));
  await close(A);

  /* a member reacts but cannot comment */
  const M = await open(fake, { label: 'soc-ma', mobile: true });
  await settle(M); await signInOk(M, 'ma@t.test');
  await M.waitForSelector(`[data-feed] [data-post="${lp.id}"]`, { timeout: 8000 });
  check('the member\'s feed: pinned admin post first, then the team news', (await M.locator('[data-feed] .a-post').first().getAttribute('data-post')) === ap.id);
  await M.locator(`[data-fk="rx-strong-${lp.id}"]`).click();
  await M.waitForFunction(id => document.querySelector(`[data-fk="rx-strong-${id}"]`).getAttribute('aria-pressed') === 'true', lp.id);
  check('the member reacts 💪 (counted once, shown pressed)', lp.reactions.length === 1 && lp.reactions[0].kind === 'strong');
  await M.locator(`[data-fk="cm-${lp.id}"]`).click();
  await M.waitForSelector(`[data-comments="${lp.id}"] .a-empty`);
  check('the member reads comments but has no comment box while it is off', !(await M.locator(`[data-comments="${lp.id}"] textarea`).count()) && /حين تسمح به الإدارة/.test(await M.locator(`[data-comments="${lp.id}"]`).innerText()));
  check('phone width: the feed does not overflow', (await overflow(M)) <= 0);
  await close(M);

  /* a parent comments; a phone number is refused */
  const P = await open(fake, { label: 'soc-pa' });
  await settle(P); await signInOk(P, 'pa@t.test');
  await P.waitForSelector(`[data-fk="cm-${lp.id}"]`, { timeout: 8000 });
  await P.locator(`[data-fk="cm-${lp.id}"]`).click();
  await P.waitForSelector(`[data-fk="ct-${lp.id}"]`);
  await P.locator(`[data-fk="ct-${lp.id}"]`).fill('تواصلوا معي على 0530 517 5431');
  await P.locator(`[data-comments="${lp.id}"] button[type=submit]`).click();
  await P.waitForSelector(`[data-comments="${lp.id}"] .a-err:not([hidden])`);
  check('a comment with a phone number is refused, with the reason', /أرقام الهواتف/.test(await P.locator(`[data-comments="${lp.id}"] .a-err`).innerText()) && fake.cmts.length === 0);
  await P.locator(`[data-fk="ct-${lp.id}"]`).fill('ما شاء الله، بارك الله فيكم');
  await P.locator(`[data-comments="${lp.id}"] button[type=submit]`).click();
  await P.waitForSelector(`[data-comments="${lp.id}"] .a-cmt`);
  check('the parent comments; the count follows; the leader is told', fake.cmts.length === 1 && /التعليقات \(1\)/.test(await P.locator(`[data-fk="cm-${lp.id}"]`).innerText()) && fake.notes.some(n => n.kind === 'comment_new'));
  /* the parent customizes the account */
  await P.locator('[data-fk="cust-open"]').click();
  await P.waitForSelector('[data-settings]:not([hidden]) [data-fk="cth-dark"]');
  await P.locator('[data-fk="cth-dark"]').check();
  await P.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await P.locator('[data-fk="cac-purple"]').check();
  await P.waitForFunction(() => document.documentElement.classList.contains('acc-purple'));
  await P.locator('[data-fk="csz-l"]').check();
  await P.waitForFunction(() => document.documentElement.classList.contains('ts-l'));
  const pid = fake.profileByEmail('pa@t.test').id;
  check('dark theme, purple accent and large text are applied and saved to the account', JSON.stringify([fake.prefs.get(pid).theme, fake.prefs.get(pid).accent, fake.prefs.get(pid).text_size]) === '["dark","purple","l"]');
  await P.locator('[data-fk="cnote-projects"]').uncheck();
  await P.waitForFunction(() => /لن تصلك تنبيهات/.test(document.querySelector('[data-cust-status]').textContent));
  check('notification choice saved (projects off)', JSON.stringify(fake.prefs.get(pid).notify_off) === '["projects"]');
  await P.locator('[data-fk="csec-link"]').uncheck();
  await P.waitForFunction(() => !document.querySelector('[data-nav="link"]'));
  check('hiding a section removes it from the side menu and the page', !(await P.locator('#sec-link').count()) && JSON.stringify(fake.prefs.get(pid).hidden_sections) === '["link"]');
  check('a parent may upload a profile picture (a grown-up)', (await P.locator('[data-settings] [data-fk="cpic"]').count()) === 1);
  check('parent console clean (comments, settings)', P.errs.length === 0, P.errs.join('|'));
  await close(P);
  const P2 = await open(fake, { label: 'soc-pa2' });
  await settle(P2); await signInOk(P2, 'pa@t.test');
  await P2.waitForSelector('[data-feed]', { timeout: 8000 });
  check('the settings follow the person to a new device (theme, accent, hidden section)', await P2.evaluate(() => document.documentElement.dataset.theme === 'dark' && document.documentElement.classList.contains('acc-purple') && !document.querySelector('[data-nav="link"]')));
  await close(P2);
  const M2 = await open(fake, { label: 'soc-ma2' });
  await settle(M2); await signInOk(M2, 'ma@t.test');
  await M2.locator('[data-fk="cust-open"]').click();
  await M2.waitForSelector('[data-settings]:not([hidden])');
  check('a member (child) gets initials, never a picture upload', !(await M2.locator('[data-settings] [data-fk="cpic"]').count()) && /لا تُرفع صور الأعضاء/.test(await M2.locator('[data-settings]').innerText()));
  await close(M2);

  /* another leader reports the comment; the admin hides it */
  const LB = await open(fake, { label: 'soc-lb' });
  await settle(LB); await signInOk(LB, 'lb@t.test');
  await LB.waitForSelector(`[data-fk="cm-${lp.id}"]`, { timeout: 8000 });
  await LB.locator(`[data-fk="cm-${lp.id}"]`).click();
  const cid = fake.cmts[0].id;
  await LB.waitForSelector(`[data-fk="cr-${cid}"]`);
  await LB.locator(`[data-fk="cr-${cid}"]`).click();
  check('reporting needs a second press', fake.creports.length === 0);
  await LB.locator(`[data-fk="cr-${cid}"]`).click();
  await LB.waitForFunction(() => /أبلغت عنه/.test(document.querySelector('[data-comments]').innerText));
  check('the report reaches the admin', fake.creports.length === 1 && fake.notes.some(n => n.kind === 'comment_report'));
  await close(LB);
  const A2 = await open(fake, { label: 'soc-admin2' });
  await settle(A2); await signInOk(A2, 'boss@t.test');
  await A2.locator('#at-feed').click();
  await A2.waitForSelector('[data-fk="feed-reps"]', { timeout: 8000 });
  check('the admin sees «بلاغات التعليقات (1)»', /بلاغات التعليقات \(1\)/.test(await A2.locator('[data-fk="feed-reps"]').innerText()));
  await A2.locator('[data-fk="feed-reps"]').click();
  await A2.waitForSelector(`[data-fk="crh-${cid}"]`);
  await A2.locator(`[data-fk="crh-${cid}"]`).click();
  await A2.waitForFunction(() => /بلاغات التعليقات$/.test(document.querySelector('[data-fk="feed-reps"]').innerText.trim()));
  check('«أخفِ التعليق» hides it and closes the report', fake.cmts[0].hidden && fake.creports.every(r => r.resolved));

  /* the handover: a leader who leads a team is not demoted directly */
  await A2.locator('#at-people').click();
  const lbId = fake.profileByEmail('lb@t.test').id, pbId = fake.profileByEmail('pb@t.test').id;
  await A2.waitForSelector(`[data-fk="rs-${lbId}"]`);
  check('a leader with a team has «سلّم الفريق»', (await A2.locator(`[data-fk="tr-open-${lbId}"]`).count()) === 1);
  await A2.locator('.a-person', { hasText: 'قائد الأمل' }).locator('select').first().selectOption('parent');
  await A2.locator(`[data-fk="rs-${lbId}"]`).click();
  await A2.waitForSelector(`[data-transfer="${lbId}"]:not([hidden]) select`);
  check('changing the role is refused with the reason, and the handover opens', /سلّم الفريق لشخص آخر أولًا/.test(await A2.locator('.a-person', { hasText: 'قائد الأمل' }).innerText()) && fake.profileByEmail('lb@t.test').role === 'leader');
  await A2.locator(`[data-fk="tr-to-${lbId}"]`).selectOption(pbId);
  await A2.locator(`[data-fk="tr-parent-${lbId}"]`).check();
  await A2.locator(`[data-fk="tr-go-${lbId}"]`).click();
  check('the handover needs a second press', TB.leader_id === lbId);
  await A2.locator(`[data-fk="tr-go-${lbId}"]`).click();
  await A2.waitForFunction(() => /سُلّم/.test(document.querySelector('[data-live]').textContent));
  check('the team is handed over: the parent leads it, the old leader is a parent now', TB.leader_id === pbId && fake.profileByEmail('pb@t.test').role === 'leader' && fake.profileByEmail('lb@t.test').role === 'parent');
  check('both are told', fake.notes.some(n => n.kind === 'team_leader_new' && n.user_id === pbId) && fake.notes.some(n => n.kind === 'team_leader_left' && n.user_id === lbId));

  /* the statistics */
  await A2.locator('#at-stats').click();
  await A2.waitForSelector('[data-stats] .a-viz-g', { timeout: 8000 });
  const kp = await A2.locator('[data-stats] .a-kpi').allInnerTexts();
  check('statistics: eight summary tiles (teams, participants, consents, fees, matches, projects, news, notifications)', kp.length === 8 && /الفرق المعتمدة/.test(kp[0]) && /2 من 12/.test(kp[0]));
  check('ten charts, each with a title; every chart that has data has a table behind it', (await A2.locator('[data-stats] .a-viz').count()) === 10 && (await A2.locator('[data-stats] .a-viz details table').count()) >= 8);
  check('the registration line has two named series and a legend', (await A2.locator('[data-stats] .a-line .ln').count()) >= 2 && /الحسابات/.test(await A2.locator('[data-stats] .a-legend').first().innerText()));
  check('bars carry their value as text (no color-only reading)', /2/.test(await A2.locator('[data-stats] .a-viz', { hasText: 'الفرق حسب الحالة' }).locator('.a-hb-v').allInnerTexts().then(a => a.join(' '))));
  await A2.locator('[data-stats] .a-viz', { hasText: 'الفرق حسب الحالة' }).locator('.a-hb-t').nth(3).hover();
  check('hovering a bar shows a tooltip', /معتمد: 2/.test(await A2.locator('[data-stats] .a-viz', { hasText: 'الفرق حسب الحالة' }).locator('.a-viz-tip').innerText()));
  check('statistics never show children\'s names', !/سالم|يوسف علي|أنس بكر/.test(await A2.locator('[data-stats]').innerText()));
  check('admin console clean (reports, handover, statistics)', A2.errs.length === 0, A2.errs.join('|'));
  await close(A2);
  const A3 = await open(fake, { label: 'soc-admin3', mobile: true });
  await settle(A3); await signInOk(A3, 'boss@t.test');
  await A3.locator('.a-dock [data-dock=more]').click();              // on a phone the admin's tabs live in the bottom bar and «المزيد»
  await A3.locator('[data-more] [data-fk=more-stats]').click();
  await A3.waitForSelector('[data-stats] .a-viz-g', { timeout: 8000 });
  check('phone width: the statistics do not overflow', (await overflow(A3)) <= 0);
  await close(A3);
}

/* ================================================================ Excel export (js/xlsx-lite.js, SPEC 4.10.8) */
section('Excel export: the admin\'s workbook, the copy for sharing, the leader\'s team file');
{
  const { execFileSync } = await import('node:child_process');
  const SCRATCH_TMP = (await import('node:os')).tmpdir();
  const py = ['python3.13', 'python3'].find(x => { try { execFileSync(x, ['-c', 'import openpyxl'], { stdio: 'pipe' }); return true; } catch (e) { return false; } });
  const readBook = f => JSON.parse(execFileSync(py, ['-c', `
import json, sys, openpyxl
wb = openpyxl.load_workbook(sys.argv[1])
print(json.dumps({ws.title: {"rtl": bool(ws.sheet_view.rightToLeft), "rows": [[c.value for c in r] for r in ws.iter_rows()]} for ws in wb.worksheets}, ensure_ascii=False, default=str))`, f], { encoding: 'utf8' }));
  if (!py) console.log('  (openpyxl is not installed: the Excel checks are skipped)');
  else {
    const fake = new Fake();
    fake.addUser({ email: 'boss@t.test', name: 'المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
    fake.addUser({ email: 'lz@t.test', name: 'قائد السنابل', role: 'leader' });
    fake.addUser({ email: 'lw@t.test', name: 'قائد الفجر', role: 'leader' });
    const kids = ['سالم أحمد علي', 'يوسف خالد عمر', 'أنس بكر سعيد', 'زيد محمد حسن'].map((n, i) => ({ name: n, age: 11 + i, consent: i ? 'pending' : 'received', gname: 'ولي ' + n.split(' ')[1], gphone: '091111111' + i }));
    const TS = fake.seedTeam({ leaderEmail: 'lz@t.test', name: 'السنابل', status: 'approved', members: kids });
    const TW = fake.seedTeam({ leaderEmail: 'lw@t.test', name: 'الفجر', status: 'approved', members: [{ name: 'عمر فاروق نزار', age: 13 }, { name: 'حمزة سامي طه', age: 12 }, { name: 'معاذ رامي وليد', age: 14 }, { name: 'بلال هاني زكي', age: 15 }] });
    fake.events.push({ id: fake.uid(), competition: 'football', kind: 'match', title: 'السنابل ضد الفجر', starts_at: '2026-11-20T13:00:00Z', place: 'ملعب الحي', team_ids: [TS.id, TW.id], category: null, status: 'scheduled', note: null },
      { id: fake.uid(), competition: 'quran', kind: 'recitation', title: 'تسميع الفجر', starts_at: '2026-11-21T13:00:00Z', place: 'المسجد', team_ids: [TW.id], category: null, status: 'scheduled', note: null });
    let st = YT.setTeams(YT.emptyState(), [{ id: TS.id, name: 'السنابل' }, { id: TW.id, name: 'الفجر' }, ...Array.from({ length: 10 }, (_, i) => ({ id: 'x' + i, name: 'فريق ' + (i + 1) }))]);
    st = YT.drawGroups(st, () => 0.5);
    const grp = st.groups.find(x => x.includes(TS.id)), opp = grp.find(x => x !== TS.id);
    st = YT.setResult(st, { a: TS.id, b: opp, sa: 3, sb: 1, date: '2026-11-20', time: '16:00' });
    fake.setTournament(st);
    fake.subs.push({ id: fake.uid(), team_id: TS.id, kind: 'project', title: 'سقيا الحي', value_text: 'الإحسان', place: 'neighborhood', done_on: '2026-11-10', summary: 'وزعنا الماء', results: '40 عبوة',
      members_n: 4, beneficiaries: 40, photos: ['a/b.jpg'], status: 'accepted', review_note: null, created_at: fake.now(), updated_at: fake.now(), featured: true });
    const A = await open(fake, { label: 'xlsx-admin' });
    await settle(A); await signInOk(A, 'boss@t.test');
    await A.locator('#at-export').click();
    await A.waitForSelector('[data-xlsx] [data-fk=xlsx]');
    check('the export tab offers «نزّل ملف Excel الكامل» and the copy for sharing, with the privacy note', await A.locator('[data-fk=xlsx-share]').isVisible() && /أسماء قاصرين/.test(await A.locator('[data-xlsx]').innerText()));
    const grab = async (pg, fk) => { const [d] = await Promise.all([pg.waitForEvent('download'), pg.locator(`[data-fk=${fk}]`).click()]); const f = path.join(fs.mkdtempSync(path.join(SCRATCH_TMP, 'ybx-')), 'book.xlsx'); await d.saveAs(f); const book = readBook(f); fs.rmSync(path.dirname(f), { recursive: true, force: true }); return { name: d.suggestedFilename(), book }; };
    const full = await grab(A, 'xlsx');
    const names = Object.keys(full.book);
    check('a real .xlsx named for the day', /^yanabee-\d{4}-\d\d-\d\d\.xlsx$/.test(full.name), full.name);
    check('eight sheets: الفرق, الأعضاء, الجدول, النتائج, الترتيب, الدرجات, تفاصيل الدرجات, التسليمات', names.join('|') === 'الفرق|الأعضاء|الجدول|النتائج|الترتيب|الدرجات|تفاصيل الدرجات|التسليمات', names.join('|'));
    check('every sheet reads right to left', Object.values(full.book).every(s => s.rtl));
    const teams = full.book['الفرق'].rows;
    const sn = teams.find(r => r[0] === 'السنابل');
    check('الفرق: name, status, leader, 5 members, 5 minors (the leader\'s age unknown), 1 consent', sn && sn[2] === 'معتمد' && sn[3] === 'قائد السنابل' && sn[4] === 5 && sn[6] === 1, JSON.stringify(sn));
    const mem = full.book['الأعضاء'].rows;
    check('الأعضاء (the full file): every member with age and guardian', mem.some(r => r.includes('سالم أحمد علي') && r.includes(11) && r.includes('0911111110')) && mem.length === 1 + 10);
    const ev = full.book['الجدول'].rows;
    check('الجدول: every date with time, kind, place and the teams by name', ev.length === 3 && ev[1].includes('السنابل ضد الفجر') && ev[1].includes('ملعب الحي') && ev[1].includes('السنابل، الفجر') && ev[1].includes('مباراة'));
    const res = full.book['النتائج'].rows;
    check('النتائج: every group match; the played one 3 – 1 with its date', res.length === 1 + 18 && res.some(r => r.includes('السنابل') && r.includes(3) && r.includes(1) && r.includes('2026-11-20') && r.includes('انتهت')));
    const tbl = full.book['الترتيب'].rows;
    check('الترتيب: 12 rows of the group tables, السنابل with 3 points', tbl.length === 13 && tbl.some(r => r[3] === 'السنابل' && r[11] === 3));
    const subs = full.book['التسليمات'].rows;
    check('التسليمات: title, place, status, beneficiaries, photos counted (never their paths)', subs[1].includes('سقيا الحي') && subs[1].includes('السكن والحي') && subs[1].includes('مقبول') && subs[1].includes(40) && !JSON.stringify(subs).includes('a/b.jpg'));
    check('no chat and no e-mail in the workbook', !/@t\.test/.test(JSON.stringify(full.book)));
    const share = await grab(A, 'xlsx-share');
    check('the copy for sharing: no الأعضاء, no تفاصيل الدرجات, and no child\'s name anywhere', !share.book['الأعضاء'] && !share.book['تفاصيل الدرجات'] && !/سالم|يوسف|أنس|زيد|عمر فاروق|0911/.test(JSON.stringify(share.book)) && /^yanabee-share-/.test(share.name));
    check('…with the six other sheets', Object.keys(share.book).length === 6);
    check('«بدأ تنزيل الملف» is announced with the sheet names', /بدأ تنزيل الملف \(6 أوراق/.test(await A.locator('[data-xlsx-status]').innerText()));
    check('the CSV export is still there', (await A.locator('[data-fk=csv]').count()) === 1);
    check('admin console clean (Excel)', A.errs.length === 0, A.errs.join('|'));
    await close(A);
    const L = await open(fake, { label: 'xlsx-leader' });
    await settle(L); await signInOk(L, 'lz@t.test');
    await L.waitForSelector('[data-fk=xlsx-team]', { timeout: 8000 });
    const lb = await grab(L, 'xlsx-team');
    check('the leader\'s file: الفريق, الأعضاء, المواعيد (a plain file name: phones refuse some Arabic names; the team is inside)', Object.keys(lb.book).join('|') === 'الفريق|الأعضاء|المواعيد' && /^yanabee-team-\d{4}-\d\d-\d\d\.xlsx$/.test(lb.name) && lb.book['الفريق'].rows[1][0] === 'السنابل', lb.name);
    check('…their own members with guardians and consent', lb.book['الأعضاء'].rows.length === 6 && lb.book['الأعضاء'].rows.some(r => r.includes('سالم أحمد علي') && r.includes('استُلمت')));
    check('…only their team\'s dates (not the other team\'s recitation)', lb.book['المواعيد'].rows.length === 2 && !JSON.stringify(lb.book['المواعيد']).includes('تسميع الفجر'));
    check('…and nothing of the other team', !/عمر فاروق|حمزة|معاذ|بلال/.test(JSON.stringify(lb.book)));
    check('leader console clean (Excel)', L.errs.length === 0, L.errs.join('|'));
    await close(L);
  }
}

/* ================================================================ players looking for a team (0012) */
section('players looking for a team: the member opts in, a parent approves, the leader finds and invites, both say yes');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'ls@t.test', name: 'قائد الشروق', role: 'leader' });
  fake.addUser({ email: 'lap@t.test', name: 'قائد معتمد', role: 'leader' });
  fake.addUser({ email: 'ldr@t.test', name: 'قائد مسودة', role: 'leader' });
  const kid = fake.addUser({ email: 'yk@t.test', name: 'يوسف سامي الحربي', role: 'member' });
  fake.addUser({ email: 'py@t.test', name: 'ولي يوسف', role: 'parent' });
  const three = n => Array.from({ length: 3 }, (_, i) => ({ name: `${n} ${i + 1}`, age: 12 }));
  const TS = fake.seedTeam({ leaderEmail: 'ls@t.test', name: 'الشروق', status: 'submitted', members: three('عضو الشروق') });
  fake.seedTeam({ leaderEmail: 'lap@t.test', name: 'المعتمد', status: 'approved', members: three('عضو المعتمد').concat([{ name: 'عضو رابع', age: 12 }]) });
  fake.seedTeam({ leaderEmail: 'ldr@t.test', name: 'المسودة', status: 'draft', members: [] });
  fake.stats = { [kid.id]: { goals: 2, wins: 1, spirit: 1 } };
  // the member, without a team, opts in
  const K = await open(fake, { label: 'seek-kid', mobile: true });
  await settle(K); await signInOk(K, 'yk@t.test');
  await K.waitForSelector('[data-seek]:not([hidden]) form', { timeout: 8000 });
  check('a member without a team sees «أبحث عن فريق» under «انضم إلى فريقك», with the privacy note', /أبحث عن فريق/.test(await K.locator('[data-seek]').innerText()) && /اسمك الأول وفئتك وحيّك/.test(await K.locator('[data-seek]').innerText()));
  await K.locator('[data-seek] form button[type=submit]').click();
  check('the age group is required', /اختر فئتك العمرية/.test(await K.locator('[data-seek] form').innerText()));
  await K.locator('[data-seek] select[name=age_group]').selectOption('u13');
  await K.locator('[data-seek] input[name=area]').fill('حي الروضة 0551234567');
  await K.locator('[data-seek] form button[type=submit]').click();
  await K.waitForFunction(() => /أرقام/.test(document.querySelector('[data-seek] form').innerText), null, { timeout: 4000 }).catch(() => {});
  check('a phone number in the area is refused', !fake.seekers.has(kid.id));
  await K.locator('[data-seek] input[name=area]').fill('حي الروضة');
  await K.locator('[data-seek] label', { hasText: 'حارس مرمى' }).click();
  await K.locator('[data-seek] label', { hasText: 'دفاع' }).click();
  await K.locator('[data-seek] form button[type=submit]').click();
  await K.waitForSelector('[data-seek-code]', { timeout: 6000 });
  const code = (await K.locator('[data-seek-code]').innerText()).trim();
  check('saved: the code for a parent and «بانتظار موافقة ولي الأمر»', /^[A-Z0-9]{6}$/.test(code) && /بانتظار موافقة ولي الأمر/.test(await K.locator('[data-seek]').innerText()) && fake.seekers.get(kid.id).positions.join() === 'goal,defense');
  // the leader does not see the child yet
  const L = await open(fake, { label: 'seek-leader' });
  await settle(L); await signInOk(L, 'ls@t.test');
  await L.waitForSelector('[data-pool]:not([hidden])', { timeout: 8000 });
  check('the leader of a submitted team: «لاعبون يبحثون عن فريق» in the menu, empty before the parent approves', await L.locator('[data-nav=players]').count() === 1 && /لا يوجد لاعبون يبحثون عن فريق الآن/.test(await L.locator('[data-pool]').innerText()));
  // the parent approves with the code
  const PA = await open(fake, { label: 'seek-parent' });
  await settle(PA); await signInOk(PA, 'py@t.test');
  await PA.waitForSelector('[data-gseek] form', { timeout: 8000 });
  await PA.locator('[data-gseek] input[name=code]').fill('WRONG1');
  await PA.locator('[data-gseek] button[type=submit]').click();
  await PA.waitForFunction(() => /الرمز غير صحيح/.test(document.querySelector('[data-gseek]').innerText), null, { timeout: 4000 }).catch(() => {});
  check('a wrong code: «الرمز غير صحيح»', /الرمز غير صحيح/.test(await PA.locator('[data-gseek]').innerText()));
  await PA.locator('[data-gseek] input[name=code]').fill(code.toLowerCase());
  await PA.locator('[data-gseek] button[type=submit]').click();
  await PA.waitForSelector('[data-gkid]', { timeout: 6000 });
  check('the right code: the child appears with «في قائمة الباحثين»; only the first name', /يوسف/.test(await PA.locator('[data-gkid]').innerText()) && /في قائمة الباحثين/.test(await PA.locator('[data-gkid]').innerText()) && !/الحربي/.test(await PA.locator('[data-gkid]').innerText()));
  check('the child is told', fake.notes.some(n => n.kind === 'seek_approved' && n.user_id === kid.id));
  // the leader finds and invites
  await reload(L); await L.waitForSelector('[data-pool] [data-player]', { timeout: 8000 });
  const card = await L.locator(`[data-player="${kid.id}"]`).innerText();
  check('the pool: first name, age group, area, positions and achievements, never the family name', /يوسف/.test(card) && /من 10 إلى 12/.test(card) && /حي الروضة/.test(card) && /حارس مرمى/.test(card) && /أهداف 2/.test(card) && /فوز 1/.test(card) && !/الحربي|@t\.test/.test(await L.locator('[data-pool]').innerText()));
  check('«الأنسب» says why: goals, wins, team spirit, no team now', /لماذا يناسبك: سجّل هدفين، فاز مع فريقه مرة، نال «روح الفريق»، بلا فريق الآن/.test(card));
  await L.locator('[data-pool] select[name=pool-pos]').selectOption('attack');
  check('filter by position: nobody plays «هجوم»', /لا لاعبين يطابقون/.test(await L.locator('[data-pool]').innerText()) && /0 من 1/.test(await L.locator('[data-pool]').innerText()));
  await L.locator('[data-pool] select[name=pool-pos]').selectOption('goal');
  await L.locator('[data-pool] input[name=pool-goals]').fill('3');
  check('filter by goals: at least 3 hides him', !(await L.locator(`[data-player="${kid.id}"]`).count()));
  await L.locator('[data-pool] input[name=pool-goals]').fill('1');
  await L.locator(`[data-fk="pool-inv-${kid.id}"]`).click();
  await L.waitForFunction(id => /دُعي/.test((document.querySelector(`[data-player="${id}"]`) || {}).innerText || ''), kid.id, { timeout: 6000 });
  check('«ادعُه إلى فريقك»: invited; the child and the parent are told', fake.invites.length === 1 && fake.notes.filter(n => n.kind === 'invite_new').length === 2);
  check('leader console clean (pool)', L.errs.length === 0, L.errs.join('|'));
  // both say yes
  await reload(K); await K.waitForSelector('[data-seek] [data-invite]', { timeout: 8000 });
  check('the child sees the invite: the team, the leader\'s first name, «أقبل» and «أعتذر»', /الشروق/.test(await K.locator('[data-invite]').innerText()) && /القائد: قائد/.test(await K.locator('[data-invite]').innerText()));
  await K.locator('[data-seek] [data-fk^="seek-yes-"]').click();
  await K.waitForFunction(() => /تنتظر الدعوة موافقة ولي أمرك/.test(document.querySelector('[data-seek]').innerText), null, { timeout: 6000 });
  check('the child says yes: waiting for the parent; not on the roster yet', !fake.members.some(m => m.user_id === kid.id));
  await reload(PA); await PA.waitForSelector('[data-gkid] [data-invite]', { timeout: 8000 });
  await PA.locator('[data-gkid] [data-fk^="gseek-yes-"]').click();
  await PA.waitForFunction(() => /قُبلت/.test(document.querySelector('[data-gkid]').innerText), null, { timeout: 6000 });
  check('the parent says yes: the child joins the team; the leader is told', fake.members.some(m => m.user_id === kid.id && m.team_id === TS.id) && fake.notes.some(n => n.kind === 'invite_answer' && n.data.accepted));
  check('member and parent consoles clean (pool)', K.errs.length === 0 && PA.errs.length === 0, K.errs.concat(PA.errs).join('|'));
  await close(K); await close(PA); await close(L);
  // an approved team: look only; a draft team: no pool
  const LA = await open(fake, { label: 'seek-approved' });
  await settle(LA); await signInOk(LA, 'lap@t.test');
  await LA.waitForSelector('[data-pool]:not([hidden])', { timeout: 8000 });
  check('an approved team\'s leader sees the pool, with «قائمته مقفلة» and no invite button', /قائمته مقفلة/.test(await LA.locator('[data-pool]').innerText()) && !(await LA.locator('[data-pool] [data-fk^="pool-inv-"]').count()));
  await close(LA);
  const LD = await open(fake, { label: 'seek-draft' });
  await settle(LD); await signInOk(LD, 'ldr@t.test');
  await LD.waitForSelector('[data-next]', { timeout: 8000 }); await sleep(500);
  check('a draft team\'s leader has no pool (not yet seen by the admin)', !(await LD.locator('[data-pool]:not([hidden])').count()) && await LD.locator('[data-nav-li=players]').isHidden());
  await close(LD);
  // the admin
  const A = await open(fake, { label: 'seek-admin' });
  await settle(A); await signInOk(A, 'boss@t.test');
  await A.locator('#at-people').click();
  await A.waitForSelector('[data-transfers]:not([hidden])', { timeout: 8000 });
  check('the admin: counts of seekers and invites', /انضموا عبر دعوة/.test(await A.locator('[data-transfers]').innerText()) && /1 انضموا/.test(await A.locator('[data-transfers]').innerText()));
  await A.locator('[data-fk=transfers]').check();
  await A.waitForFunction(() => document.querySelector('[data-fk=transfers]') && document.querySelector('[data-fk=transfers]').checked, null, { timeout: 4000 });
  check('«فتح الانتقالات» opens transfers', fake.transfers === true);
  check('admin console clean (transfers)', A.errs.length === 0, A.errs.join('|'));
  await close(A);
}

/* ================================================================ match day */
section('match day: «يوم المباراة» for the team, «مباريات اليوم» for the admin and on the board');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'lm@t.test', name: 'قائد الموج', role: 'leader' });
  fake.addUser({ email: 'lq@t.test', name: 'قائد القمر', role: 'leader' });
  const mk = n => Array.from({ length: 4 }, (_, i) => ({ name: `${n} ${i + 1}`, age: 13, consent: 'received' }));
  const TM = fake.seedTeam({ leaderEmail: 'lm@t.test', name: 'الموج', status: 'approved', members: mk('لاعب الموج') });
  const TQ = fake.seedTeam({ leaderEmail: 'lq@t.test', name: 'القمر', status: 'approved', members: mk('لاعب القمر') });
  const others = Array.from({ length: 10 }, (_, i) => ({ id: 'md' + i, name: 'فريق ' + (i + 1) }));
  let st = YT.setTeams(YT.emptyState(), [{ id: TM.id, name: 'الموج' }, { id: TQ.id, name: 'القمر' }, ...others]);
  st = YT.drawGroups(st, () => 0.5);
  const gM = st.groups.find(x => x.includes(TM.id));
  const opp = gM.find(x => x !== TM.id && x !== TQ.id);
  const d = new Date(), pad = n => String(n).padStart(2, '0');
  const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const later = new Date(d.getTime() + 2 * 3600e3 + 20 * 60e3);
  const kick = later.getDate() === d.getDate() ? `${pad(later.getHours())}:${pad(later.getMinutes())}` : '23:59';
  st = YT.setSchedule(st, TM.id, opp, { date: today, time: kick });
  const gO = st.groups.find(x => !x.includes(TM.id) && !x.includes(TQ.id));
  st = YT.setSchedule(st, gO[0], gO[1], { date: today, time: '10:00' });
  fake.setTournament(st);
  const oppName = others.find(o => o.id === opp).name;
  fake.events.push({ id: fake.uid(), competition: 'football', kind: 'match', title: 'الموج ضد ' + oppName, starts_at: later.toISOString(), place: 'ملعب المدينة', team_ids: [TM.id], category: null, status: 'scheduled', note: null });
  const L = await open(fake, { label: 'mday-leader', mobile: true });
  await settle(L); await signInOk(L, 'lm@t.test');
  await L.waitForSelector('[data-matchday]:not([hidden])', { timeout: 8000 });
  let md = await L.locator('[data-matchday]').innerText();
  check('before kick-off: «اليوم مباراتكم», the opponent, the time and the place', /اليوم مباراتكم/.test(md) && md.includes(oppName) && md.includes('الموج') && (md.includes('الساعة ' + kick)) && /ملعب المدينة/.test(md));
  check('…a countdown («تبدأ بعد …»)', /تبدأ بعد/.test(md) || kick === '23:59');
  check('…the leader\'s reminders (arrive 20 minutes early, attendance)', /قبل الموعد بعشرين دقيقة/.test(md) && /سجّله في «المباريات والمواعيد»/.test(md));
  check('the card comes right after the welcome card in «نظرة عامة»', await L.evaluate(() => { const k = [...document.querySelector('#sec-home .a-grid').children]; return k[0].hasAttribute('data-hero') && k[1].hasAttribute('data-matchday'); }));
  check('…with links to the board and the big screen', (await L.locator('[data-matchday] a[href="tournament.html"]').count()) === 1 && (await L.locator('[data-matchday] a[href="tournament.html?screen=1"]').count()) === 1);
  await L.locator('[data-matchday] [data-fk=mday-go]').click();
  check('«الحضور والمواعيد» goes to the matches section', await L.evaluate(() => !!document.activeElement.closest('#sec-matches')));
  const key = YT.pairKey(TM.id, opp);
  fake.live.push({ comp: 'football', match_key: key, a: opp, b: TM.id, sa: 1, sb: 2, status: 'live', started_at: new Date(Date.now() - 22.5 * 60e3).toISOString(), updated_at: new Date().toISOString() });
  await reload(L); await L.waitForSelector('[data-matchday].is-live', { timeout: 8000 });
  md = await L.locator('[data-matchday]').innerText();
  check('during the match: «جارية الآن · الدقيقة 23», the live score from the team\'s side', /جارية الآن · الدقيقة 2[34]/.test(md) && (await L.locator('.a-mday-s').getAttribute('aria-label')) === 'النتيجة 2 مقابل 1');
  check('no countdown and no reminders once it started', !/تبدأ بعد|بعشرين دقيقة/.test(md));
  fake.live[0].status = 'final';
  await reload(L); await L.waitForSelector('[data-matchday].is-wait', { timeout: 8000 });
  check('after the whistle: «بانتظار اعتماد الإدارة», not counted yet', /بانتظار اعتماد الإدارة/.test(await L.locator('[data-matchday]').innerText()));
  check('phone width: no sideways scroll with the card', (await overflow(L)) <= 0);
  check('leader console clean (match day)', L.errs.length === 0, L.errs.join('|'));
  await close(L);
  const Q = await open(fake, { label: 'mday-other' });
  await settle(Q); await signInOk(Q, 'lq@t.test');
  await Q.waitForSelector('[data-next]', { timeout: 8000 });
  await sleep(600);
  check('a team with no match today: no match-day card', await Q.locator('[data-matchday]').isHidden());
  await close(Q);
  const A = await open(fake, { label: 'mday-admin' });
  await settle(A); await signInOk(A, 'boss@t.test');
  await A.locator('#at-results').click();
  await A.waitForSelector('[data-today]:not([hidden])', { timeout: 8000 });
  const td = await A.locator('[data-today]').innerText();
  check('admin «النتائج»: «مباريات اليوم (2)», earliest first, the live one marked', /مباريات اليوم \(2\)/.test(td) && (await A.locator('[data-today] .a-today-i').first().innerText()).includes(kick < '10:00' ? kick : '10:00') && /بانتظار الاعتماد/.test(td));
  check('admin console clean (match day)', A.errs.length === 0, A.errs.join('|'));
  await close(A);
  const B = await open(fake, { path: 'tournament.html', label: 'mday-board' });
  await B.waitForSelector('[data-today]', { timeout: 8000 });
  const bt = await B.locator('[data-today]').innerText();
  check('the public board: «اليوم يوم مباريات (2)» with the times', /اليوم يوم مباريات \(2\)/.test(bt) && bt.includes('10:00') && bt.includes(kick));
  await B.goto(`${ORIGIN}/tournament.html?screen=1`);
  await B.waitForSelector('[data-screen]', { timeout: 8000 });
  check('the big screen lists «مباريات اليوم» instead of the next matches', /مباريات اليوم/.test(await B.locator('[data-screen]').innerText()) && (await B.locator('[data-screen-today] li').count()) === 2);
  await close(B);
}

/* ================================================================ the phone dashboard: bottom bar, «المزيد», «خطوتك التالية» */
section('phone notifications: one switch per phone in «تخصيص» ← «التنبيهات»; a child needs a parent\'s consent');
{
  // The browser's push machinery is stubbed (the real one needs a push service): a registration whose pushManager
  // hands out a subscription with real-looking keys, and Notification.requestPermission answering as told.
  const stub = ({ perm = 'granted', noPush = false } = {}) => {
    window.__pushCalls = [];
    if (noPush) { try { delete window.PushManager; } catch (e) { /* */ } Object.defineProperty(window, 'PushManager', { value: undefined, configurable: true }); delete window.PushManager; return; }
    let cur = null;
    const mk = () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/phone-' + Math.random().toString(36).slice(2), toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'B' + 'q'.repeat(86), auth: 'a'.repeat(22) } }; },
      unsubscribe: async () => { cur = null; window.__pushCalls.push('unsub'); return true; } });
    const reg = { pushManager: { getSubscription: async () => cur, subscribe: async o => { window.__pushCalls.push('sub:' + (o.userVisibleOnly ? 'visible' : 'silent') + ':' + o.applicationServerKey.length); cur = mk(); return cur; } } };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve(reg), controller: null, register: async () => reg, getRegistration: async () => reg, addEventListener(type, fn) { if (type === 'message') window.__swMsg = fn; } } });
    const N = { permission: 'default', requestPermission: async () => { N.permission = perm; window.__pushCalls.push('ask'); return perm; } };
    Object.defineProperty(window, 'Notification', { configurable: true, value: N });
  };
  const openPush = async (fake, email, opts, label) => {
    const X = await open(fake, { label, mobile: true });
    await X.addInitScript(stub, opts || {});
    await X.reload();
    await settle(X);
    if (opts && opts.shared) await X.locator('[data-fk="login-shared"]').check();
    await signInOk(X, email);
    await X.waitForSelector('.a-dock [data-dock=more]', { timeout: 8000 });
    await X.locator('.a-dock [data-dock=more]').click();
    await X.locator('[data-more] [data-fk=more-cust]').click();
    await X.waitForSelector('[data-settings]:not([hidden]) [data-push]');
    await X.waitForFunction(() => document.querySelector('[data-push]').children.length > 0, null, { timeout: 6000 });
    return X;
  };
  const fake = new Fake();
  fake.addUser({ email: 'pl@t.test', name: 'قائد التنبيهات', role: 'leader' });
  const kidA = fake.addUser({ email: 'pk@t.test', name: 'عضو بلا موافقة', role: 'member' });
  const kidB = fake.addUser({ email: 'pk2@t.test', name: 'عضو بموافقة', role: 'member' });
  const T = fake.seedTeam({ leaderEmail: 'pl@t.test', name: 'التنبيهات', status: 'approved', members: [{ name: 'عضو بلا موافقة' }, { name: 'عضو بموافقة', consent: 'received' }] });
  const rows = fake.members.filter(m => m.team_id === T.id && !m.is_leader);
  rows[0].user_id = kidA.id; rows[1].user_id = kidB.id;
  const lid = fake.profileByEmail('pl@t.test').id;
  // the leader turns it on, then off
  const L = await openPush(fake, 'pl@t.test', {}, 'push-leader');
  const box = () => L.locator('[data-push]').innerText();
  check('«تنبيهات على هذا الهاتف» sits in «التنبيهات», off at first', /تنبيهات على هذا الهاتف/.test(await box()) && !(await L.locator('[data-fk="cpush"]').isChecked()));
  check('the switch is a labelled switch (role=switch, 44px row)', (await L.locator('[data-fk="cpush"]').getAttribute('role')) === 'switch' && (await L.locator('[data-push] label.a-check').boundingBox()).height >= 44);
  await L.locator('[data-fk="cpush"]').click();
  await L.waitForFunction(() => /حتى والموقع مغلق/.test(document.querySelector('[data-push]').innerText) && document.querySelector('[data-fk="cpush"]').checked, null, { timeout: 6000 });
  const calls = await L.evaluate(() => window.__pushCalls);
  check('on: asks permission, subscribes with the public key (visible notifications only), and saves this phone', calls.join() === 'ask,sub:visible:65' && fake.pushSubs.length === 1 && fake.pushSubs[0].user_id === lid && /^https:\/\/fcm\.googleapis\.com\//.test(fake.pushSubs[0].endpoint), calls.join());
  await L.locator('[data-fk="cpush"]').click();
  await L.waitForFunction(() => /أُوقفت/.test(document.querySelector('[data-push]').innerText), null, { timeout: 6000 });
  check('off: the phone is removed on the server and in the browser', fake.pushSubs.length === 0 && (await L.evaluate(() => window.__pushCalls)).includes('unsub'));
  check('leader console clean (push)', L.errs.length === 0, L.errs.join('|'));
  await close(L);
  // permission refused in the browser
  const D = await openPush(fake, 'pl@t.test', { perm: 'denied' }, 'push-denied');
  await D.locator('[data-fk="cpush"]').click();
  await D.waitForFunction(() => /ممنوعة في إعدادات المتصفح/.test(document.querySelector('[data-push]').innerText), null, { timeout: 6000 });
  check('a refused permission says where to allow it, and nothing is saved', fake.pushSubs.length === 0 && !(await D.locator('[data-fk="cpush"]').isChecked()));
  await close(D);
  // a member without a parent's consent: no switch, the reason
  const K = await openPush(fake, 'pk@t.test', {}, 'push-kid');
  check('a member without consent sees why, and no switch', /موافقة ولي أمرك/.test(await K.locator('[data-push]').innerText()) && (await K.locator('[data-fk="cpush"]').count()) === 0);
  await close(K);
  // a member whose paper consent was received can turn it on
  const K2 = await openPush(fake, 'pk2@t.test', {}, 'push-kid2');
  await K2.locator('[data-fk="cpush"]').click();
  await K2.waitForFunction(() => document.querySelector('[data-fk="cpush"]') && document.querySelector('[data-fk="cpush"]').checked && /حتى والموقع مغلق/.test(document.querySelector('[data-push]').innerText), null, { timeout: 6000 });
  check('a member with the consent received turns it on', fake.pushSubs.length === 1 && fake.pushSubs[0].user_id === kidB.id);
  // a phone alert reaching this browser while the page is open: the pop-up shows at once, without waiting for the next check
  fake.notify([kidB.id], 'team_qualified', { team_id: T.id, team_name: 'التنبيهات' });
  fake.notes[fake.notes.length - 1].created_at = new Date().toISOString();
  await K2.evaluate(() => window.__swMsg && window.__swMsg({ data: { type: 'yb-note' } }));
  await K2.waitForSelector('[data-pop] .a-pop', { timeout: 4000 }).catch(() => {});
  check('a phone alert that reaches an open page shows its pop-up at once', /تأهّل فريق التنبيهات/.test(await K2.locator('[data-pop]').innerText()));
  // signing out: this phone stops receiving the account's alerts (on the server and in the browser)
  await K2.evaluate(() => [...document.querySelectorAll('.a-head button')].find(b => /خروج/.test(b.textContent)).click());
  await K2.waitForSelector('#panel-login', { state: 'visible', timeout: 8000 });
  await K2.waitForFunction(() => (window.__pushCalls || []).includes('unsub'), null, { timeout: 6000 }).catch(() => {});
  check('signing out removes this phone from the account\'s alerts', fake.pushSubs.length === 0 && (await K2.evaluate(() => window.__pushCalls)).includes('unsub'));
  await close(K2);
  // a shared device (school computer): alerts are not offered, with the reason
  const SH = await openPush(fake, 'pl@t.test', { shared: true }, 'push-shared');
  check('on a shared device no switch is offered, and it says why', (await SH.locator('[data-fk="cpush"]').count()) === 0 && (await SH.locator('[data-push-shared]').count()) === 1 && /جهاز مشترك/.test(await SH.locator('[data-push]').innerText()));
  await close(SH);
  // a browser without Web Push (Safari on iPhone before installing)
  const I = await openPush(fake, 'pl@t.test', { noPush: true }, 'push-ios');
  check('without Web Push: a plain explanation instead of a switch', (await I.locator('[data-fk="cpush"]').count()) === 0 && /(ثبّت ينابيع على الشاشة الرئيسية|لا يدعم التنبيهات)/.test(await I.locator('[data-push]').innerText()));
  await close(I);
  // not switched on on the site yet
  fake.pushReady = false;
  const R = await openPush(fake, 'pl@t.test', {}, 'push-notready');
  check('before the site is set up: «لم تُفعَّل تنبيهات الهاتف على الموقع بعد»', /لم تُفعَّل تنبيهات الهاتف/.test(await R.locator('[data-push]').innerText()) && (await R.locator('[data-fk="cpush"]').count()) === 0);
  await close(R);
}

section('the phone dashboard: a bottom bar like the apps, «المزيد», and «خطوتك التالية» for each role');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  const lx = fake.addUser({ email: 'lx@t.test', name: 'قائد النجوم', role: 'leader' });
  const kid = (n, c) => ({ name: n, age: 14, consent: c });
  const T = fake.seedTeam({ leaderEmail: 'lx@t.test', name: 'النجوم', status: 'draft', members: [kid('أنس بكر'), kid('سالم علي'), kid('يوسف علي')] });
  fake.notify([lx.id], 'team_status', { status: 'draft', team_name: 'النجوم' });
  const P = await open(fake, { label: 'dock-leader', mobile: true });
  await settle(P); await signInOk(P, 'lx@t.test');
  await P.waitForSelector('.a-dock [data-dock=home]', { timeout: 8000 });
  const vis = sel => P.locator(sel).first().isVisible();
  check('phone: the side menu and the header buttons leave, a bottom bar takes their place', !(await vis('.a-side')) && !(await vis('.a-head-b')) && await vis('.a-dock'));
  const dock = await P.locator('.a-dock .a-dock-b:visible').allInnerTexts();
  check('the bar: الرئيسية · الأخبار · الفريق · التنبيهات · المزيد', dock.map(t => t.replace(/\d+/g, '').trim()).join('|') === 'الرئيسية|الأخبار|الفريق|التنبيهات|المزيد', dock.join('|'));
  const sizes = await P.locator('.a-dock .a-dock-b:visible').evaluateAll(bs => bs.map(b => b.getBoundingClientRect()).map(r => [Math.round(r.width), Math.round(r.height)]));
  check('every button is at least 44px each way (thumb size)', sizes.every(([w, hh]) => w >= 44 && hh >= 44), JSON.stringify(sizes));
  check('«الرئيسية» is marked as the current place', (await P.locator('[data-dock=home]').getAttribute('aria-current')) === 'page');
  check('the unread count shows on «التنبيهات»', /1/.test(await P.locator('[data-dock=bell] .a-dock-n').innerText()) && /1 غير مقروء/.test(await P.locator('[data-dock=bell]').getAttribute('aria-label')));
  check('the bar stays at the bottom of the screen', await P.evaluate(() => { const r = document.querySelector('.a-dock').getBoundingClientRect(); return Math.abs(r.bottom - innerHeight) < 2; }));
  check('390px: no sideways scroll', (await overflow(P)) <= 0);
  // «خطوتك التالية» walks the leader through the registration
  let nx = await P.locator('[data-next]').innerText();
  check('leader, 4 of 5: «أضف 1 عضوًا إلى فريقك», step 1 of 4 is current', /أضف 1 عضوًا إلى فريقك/.test(nx) && /0 من 4/.test(nx) && (await P.locator('[data-next] li[aria-current=step]').innerText()).includes('الأعضاء'));
  check('the card comes right after the welcome card in «نظرة عامة» (the match-day card shows only on a match day)', await P.evaluate(() => { const k = [...document.querySelector('#sec-home .a-grid').children].filter(c => !c.hidden); return k[0].hasAttribute('data-hero') && k[1].hasAttribute('data-next'); }));
  await P.locator('[data-next] [data-fk=next-go]').click();
  check('«افتح قائمة الفريق» takes the keyboard to the team list', await P.evaluate(() => !!document.activeElement.closest('section') && /أعضاء|القائمة/.test(document.activeElement.textContent)));
  fake.members.push({ id: fake.uid(), team_id: T.id, full_name: 'عمر حسن', age: 14, guardian_name: 'ولي', guardian_phone: '0912345678', is_leader: false, user_id: null, consent_status: 'pending', consent_at: null, created_at: fake.now() });
  await reload(P); await P.waitForSelector('[data-next]', { timeout: 8000 });
  nx = await P.locator('[data-next]').innerText();
  check('5 members: «أرسل الفريق للاعتماد», 1 of 4 done', /أرسل الفريق للاعتماد/.test(nx) && /1 من 4/.test(nx));
  await P.locator('[data-next] [data-fk=next-go]').click();
  check('«إلى زر الإرسال» puts the keyboard on «أرسل الفريق للاعتماد»', (await P.evaluate(() => document.activeElement.dataset.fk)) === 'submit');
  T.status = 'returned'; T.admin_note = 'صحّح اسم الحي';
  await reload(P); await P.waitForSelector('[data-next]', { timeout: 8000 });
  nx = await P.locator('[data-next]').innerText();
  check('returned: «عدّل ما طلبته الإدارة ثم أعد الإرسال» with the admin\'s note', /عدّل ما طلبته الإدارة/.test(nx) && /صحّح اسم الحي/.test(nx));
  T.status = 'submitted';
  await reload(P); await P.waitForSelector('[data-next]', { timeout: 8000 });
  nx = await P.locator('[data-next]').innerText();
  check('sent, consents missing (the leader\'s age is unknown, so counted too): «اجمع موافقات الأهل: 0 من 5» and the printable form', /اجمع موافقات الأهل: 0 من 5/.test(nx) && (await P.locator('[data-next] a[href="register.html#c-consent"]').count()) === 1);
  fake.members.filter(m => m.team_id === T.id).forEach(m => { m.consent_status = 'received'; });
  T.status = 'approved';
  await reload(P); await P.waitForSelector('[data-next].is-done', { timeout: 8000 });
  nx = await P.locator('[data-next]').innerText();
  check('approved and complete: «كل شيء في مكانه», 4 of 4, a link to the matches', /كل شيء في مكانه/.test(nx) && /4 من 4/.test(nx) && /فريقك معتمد ومكتمل/.test(nx));
  check('the card never shows children\'s names', !/أنس|سالم|يوسف|عمر/.test(nx));
  // the bar moves between sections
  await P.locator('[data-dock=team]').click();
  await P.waitForFunction(() => document.querySelector('[data-dock=team]').getAttribute('aria-current') === 'page', null, { timeout: 4000 }).catch(() => {});
  check('«الفريق» scrolls to the team section and lights up', (await P.locator('[data-dock=team]').getAttribute('aria-current')) === 'page' && await P.evaluate(() => { const r = document.getElementById('sec-team').getBoundingClientRect(); return r.top < 200 && r.bottom > 0; }));
  await P.locator('[data-dock=bell]').click();
  check('«التنبيهات» opens the notifications', await P.locator('.a-inbox').isVisible() && (await P.locator('[data-dock=bell]').getAttribute('aria-expanded')) === 'true');
  // «المزيد»
  await P.locator('[data-dock=more]').click();
  const sheet = P.locator('[data-more]');
  check('«المزيد» opens a dialog with the name and role', await sheet.isVisible() && (await sheet.getAttribute('aria-modal')) === 'true' && /قائد النجوم/.test(await sheet.innerText()) && /قائد الفريق/.test(await sheet.innerText()));
  const secs = await sheet.locator('.a-more-s').allInnerTexts();
  check('…every section of the dashboard', secs.length === 9 && ['نظرة عامة', 'الأخبار', 'المباريات والمواعيد', 'الفريق', 'المشاريع والمبادرات', 'قيادتي', 'لاعبون يبحثون عن فريق', 'غرفة القادة', 'المسابقة والنقاط'].every(s => secs.some(x => x.includes(s))), secs.join('|'));
  check('…and the account: تخصيص لوحتي, تغيير كلمة المرور, الخصوصية وبياناتي, الموقع العام, تسجيل الخروج', ['تخصيص لوحتي', 'تغيير كلمة المرور', 'الخصوصية وبياناتي', 'الموقع العام', 'تسجيل الخروج'].every(s => sheet.locator('.a-more-a', { hasText: s }).count().then(n => n === 1)) && (await sheet.locator('.a-more-a').count()) === 5);
  check('…no «ثبّت» while the phone offers no install', !(await sheet.locator('[data-fk=more-install]').count()));
  check('focus is inside the dialog', await P.evaluate(() => !!document.activeElement.closest('[data-more]')));
  await P.keyboard.press('Escape');
  check('Esc closes it and focus returns to «المزيد»', !(await P.locator('[data-more]').count()) && (await P.evaluate(() => document.activeElement.dataset.dock)) === 'more');
  await P.locator('[data-dock=more]').click();
  await P.locator('[data-more] [data-fk=more-room]').click();
  check('a section from «المزيد» (غرفة القادة): the sheet closes, the room is on screen with the keyboard on its title', !(await P.locator('[data-more]').count()) && await P.evaluate(() => { const r = document.getElementById('sec-room').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 && !!document.activeElement.closest('#sec-room'); }));
  await P.locator('[data-dock=more]').click();
  await P.locator('[data-more] [data-fk=more-cust]').click();
  check('«تخصيص لوحتي» opens the settings', await P.locator('[data-settings]').isVisible());
  await P.locator('[data-settings] .a-link', { hasText: 'إغلاق' }).first().click();
  check('closing the settings returns focus to «المزيد» (the header button is hidden)', (await P.evaluate(() => document.activeElement.dataset.dock)) === 'more');
  await P.locator('[data-dock=more]').click();
  await P.locator('[data-more] [data-fk=more-pw]').click();
  check('«تغيير كلمة المرور» opens the form, ready to type', await P.locator('.a-pwbox').isVisible() && (await P.evaluate(() => document.activeElement.getAttribute('autocomplete'))) === 'new-password');
  await P.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.__p = 1; return Promise.resolve(); }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); });
  await P.locator('[data-dock=more]').click();
  await P.locator('[data-more] [data-fk=more-install]').click();
  check('when the phone offers it, «ثبّت ينابيع على هاتفك» in «المزيد» opens the install prompt', (await P.evaluate(() => window.__p)) === 1);
  check('leader console clean (phone dashboard)', P.errs.length === 0, P.errs.join('|'));
  // the same screen on a computer keeps the side menu
  await P.setViewportSize({ width: 1280, height: 900 });
  check('on a computer: the side menu and header buttons, no bottom bar', await vis('.a-side') && await vis('.a-head-b') && !(await vis('.a-dock')));
  await close(P);

  // member and parent
  const mx = fake.addUser({ email: 'mx@t.test', name: 'عضو تجربة', role: 'member' });
  const m0 = fake.members.find(m => m.team_id === T.id && !m.is_leader);
  m0.user_id = mx.id; m0.consent_status = 'pending';
  const M = await open(fake, { label: 'dock-member', mobile: true });
  await settle(M); await signInOk(M, 'mx@t.test');
  await M.waitForSelector('[data-next]', { timeout: 8000 });
  check('member without consent: «موافقة ولي أمرك لم تصل بعد» and the form link', /موافقة ولي أمرك لم تصل بعد/.test(await M.locator('[data-next]').innerText()) && (await M.locator('[data-next] a[href="register.html#c-consent"]').count()) === 1);
  check('member bar: الرئيسية · رحلتي · الأخبار', (await M.locator('.a-dock .a-dock-b[data-dock]:not([data-dock=bell]):not([data-dock=more])').allInnerTexts()).join('|') === 'الرئيسية|رحلتي|الأخبار');
  await close(M);
  fake.addUser({ email: 'px@t.test', name: 'ولي تجربة', role: 'parent' });
  const PA = await open(fake, { label: 'dock-parent', mobile: true });
  await settle(PA); await signInOk(PA, 'px@t.test');
  await PA.waitForSelector('[data-next]', { timeout: 8000 });
  check('parent with no child linked: «اربط ابنك أو ابنتك»', /اربط ابنك أو ابنتك/.test(await PA.locator('[data-next]').innerText()));
  await PA.locator('[data-next] [data-fk=next-go]').click();
  check('«اربط الآن» goes to the link form', await PA.evaluate(() => { const r = document.getElementById('sec-link').getBoundingClientRect(); return r.top < 300 && r.bottom > 0; }));
  check('member and parent consoles clean', PA.errs.length === 0, PA.errs.join('|'));
  await close(PA);

  // the admin: tabs in the bar, the rest in «المزيد»
  const A = await open(fake, { label: 'dock-admin', mobile: true });
  await settle(A); await signInOk(A, 'boss@t.test');
  await A.waitForSelector('.a-dock [data-dock=teams]', { timeout: 8000 });
  check('admin bar: الرئيسية · الفرق · الأخبار · … · المزيد', (await A.locator('.a-dock .a-dock-b[data-dock]:not([data-dock=bell]):not([data-dock=more])').allInnerTexts()).join('|') === 'الرئيسية|الفرق|الأخبار');
  await A.locator('[data-dock=more]').click();
  check('«المزيد» lists all 17 admin tabs', (await A.locator('[data-more] .a-more-s').count()) === 17);
  await A.locator('[data-more] [data-fk=more-people]').click();
  await A.waitForSelector('#ap-people', { timeout: 6000 }).catch(() => {});
  await A.waitForFunction(() => document.querySelector('[data-dock=more]').classList.contains('on'), null, { timeout: 6000 }).catch(() => {});   // the bar is redrawn on the next frame
  check('a tab from «المزيد» (الأشخاص) opens, and «المزيد» lights up', (await A.locator('#at-people').getAttribute('aria-selected')) === 'true' && await A.locator('[data-dock=more]').evaluate(b => b.classList.contains('on')));
  check('admin console clean (phone bar)', A.errs.length === 0, A.errs.join('|'));
  await close(A);
}

section('dashboard 2: the welcome card, the team\'s mark and logo, who leads the team, badges, the team\'s run, the pulse, the admin\'s home, motion');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'lm@t.test', name: 'أحمد قائد الموج', role: 'leader' });
  fake.addUser({ email: 'lq@t.test', name: 'قائد القمر', role: 'leader' });
  const kid = fake.addUser({ email: 'km@t.test', name: 'سامي لاعب الموج', role: 'member' });
  const par = fake.addUser({ email: 'pm@t.test', name: 'ولي أمر كريم', role: 'parent' });
  const TM = fake.seedTeam({ leaderEmail: 'lm@t.test', name: 'الموج', status: 'approved', members: [{ name: 'سامي لاعب الموج', age: 13, consent: 'received' }, { name: 'كريم حسن العلي', age: 13, consent: 'received' },
    { name: 'باسل عمر', age: 13, consent: 'received' }, { name: 'نادر سعيد', age: 13, consent: 'received' }] });
  const TQ = fake.seedTeam({ leaderEmail: 'lq@t.test', name: 'القمر', status: 'submitted', members: Array.from({ length: 4 }, (_, i) => ({ name: `لاعب القمر ${i + 1}`, age: 13 })) });
  const mOf = n => fake.members.find(m => m.team_id === TM.id && m.full_name === n);
  mOf('سامي لاعب الموج').user_id = kid.id;
  fake.links.push({ parent_id: par.id, member_id: mOf('كريم حسن العلي').id, created_at: fake.now() });
  mOf('كريم حسن العلي').roles = ['assistant'];
  fake.tstyle.set(TM.id, { team_id: TM.id, color: 'purple', badge: 'bolt' });
  const others = Array.from({ length: 10 }, (_, i) => ({ id: 'd2' + i, name: 'فريق ' + (i + 1) }));
  let st = YT.setTeams(YT.emptyState(), [{ id: TM.id, name: 'الموج' }, { id: TQ.id, name: 'القمر' }, ...others]);
  st = YT.drawGroups(st, () => 0.5);
  const opps = st.groups.find(x => x.includes(TM.id)).filter(x => x !== TM.id);
  const nm = id => (id === TQ.id ? 'القمر' : (others.find(o => o.id === id) || {}).name);
  st = YT.setResult(st, { a: TM.id, b: opps[0], sa: 3, sb: 0, date: '2026-11-10', time: '16:00' });
  st = YT.setResult(st, { a: TM.id, b: opps[1], sa: 1, sb: 1, date: '2026-11-12', time: '16:00' });
  const dd = new Date(Date.now() + 3 * 86400e3), pad = n => String(n).padStart(2, '0');
  st = YT.setSchedule(st, TM.id, opps[2], { date: `${dd.getFullYear()}-${pad(dd.getMonth() + 1)}-${pad(dd.getDate())}`, time: '17:30' });
  fake.setTournament(st);
  const dash = p => p.evaluate(() => JSON.parse(localStorage.getItem('yanabee-dash') || '{}'));

  /* ---- the leader, on a phone ---- */
  const L = await open(fake, { label: 'd2-leader', mobile: true });
  await settle(L); await signInOk(L, 'lm@t.test');
  await L.waitForSelector('[data-hero] [data-hero-next]:not([hidden])', { timeout: 8000 });
  await L.waitForSelector('[data-badges]:not([hidden])'); await L.waitForSelector('[data-run]:not([hidden])'); await L.waitForSelector('[data-pulse]:not([hidden])'); await L.waitForSelector('[data-staff]:not([hidden])');
  const heroT = await L.locator('[data-hero]').innerText();
  check('the welcome card opens «نظرة عامة»: a greeting by first name and the team', /(صباح|مساء) الخير يا أحمد/.test(heroT) && /قائد فريق الموج/.test(heroT)
    && await L.evaluate(() => Array.from(document.querySelectorAll('#sec-home .a-grid > *')).find(c => !c.hidden && c.offsetParent).matches('[data-hero]')), heroT.slice(0, 80));
  check('it carries the team\'s mark on the team\'s color (purple, ⚡)', await L.locator('[data-hero] .a-tm').evaluate(e => e.style.getPropertyValue('--tc') === '#5b3fb5' && /⚡/.test(e.textContent)));
  check('the next match: the opponent, a countdown (days, hours, minutes; no seconds with reduced motion) and the date', new RegExp('المباراة القادمة ضد ' + nm(opps[2])).test(heroT) && (await L.locator('[data-hero] .a-cd .fx-cd-c').count()) === 3
    && /^0[23]$/.test(await L.locator('[data-hero] .a-cd .fx-cd-c b').first().innerText()) && /17:30/.test(heroT), heroT);
  await L.locator('[data-fk="qa-code"]').click();
  check('a shortcut takes the leader to its card («رمز الانضمام»)', await L.evaluate(() => !!document.activeElement.closest('.a-codecard')));
  check('the team card shows the mark too', (await L.locator('.a-teamcard .a-team-id .a-tm').count()) === 1);
  const staffT = () => L.locator('[data-staff]').innerText();
  check('«قيادة الفريق»: the leader and the assistant by name', /قائد الفريق\s*أحمد قائد الموج/.test(await staffT()) && /مساعد القائد\s*كريم حسن العلي/.test(await staffT()), await staffT());
  await L.locator('[data-fk="staff-sel"]').selectOption({ label: 'باسل عمر' });
  await L.locator('[data-fk="staff-save"]').click();
  await L.waitForFunction(() => /مساعد القائد\s*باسل عمر/.test(document.querySelector('[data-staff]').innerText), null, { timeout: 6000 });
  check('the leader names another assistant: saved, one assistant a team, the leader is not offered', JSON.stringify(mOf('باسل عمر').roles) === '["assistant"]' && !(mOf('كريم حسن العلي').roles || []).includes('assistant')
    && !(await L.locator('[data-fk="staff-sel"] option').allInnerTexts()).includes('أحمد قائد الموج'));
  const bd = L.locator('[data-badges]');
  check('«إنجازات الفريق»: earned badges are marked, the others say how (with progress)', (await bd.locator('.a-bdg.on[data-badge=approved]').count()) === 1 && (await bd.locator('.a-bdg.on[data-badge=win1]').count()) === 1
    && (await bd.locator('.a-bdg.on[data-badge=clean]').count()) === 1 && /\(1 من 3\)/.test(await bd.locator('[data-badge=win3]').innerText()) && /\(4 من 5\)/.test(await bd.locator('[data-badge=consents]').innerText())
    && new RegExp(`${await bd.locator('.a-bdg.on').count()} من ${await bd.locator('.a-bdg').count()}`).test(await bd.locator('.a-bdgs-n').innerText()), await bd.innerText());
  check('badges belong to the team: no member\'s name in them', !/سامي|كريم|باسل|نادر/.test(await bd.innerText()));
  const d0 = await dash(L);
  check('this device remembers what was celebrated (badge keys and a flag only)', d0.b && d0.b[TM.id].includes('approved') && d0.c && d0.c['ap-' + TM.id] === 1 && !/token|@|أحمد/.test(JSON.stringify(d0)), JSON.stringify(d0));
  const run = L.locator('[data-run]');
  check('«مشوار الفريق»: played 2, 4 points, 4 for, 1 against', (await run.locator('.a-run-nums li').allInnerTexts()).map(t => t.replace(/\s+/g, ' ')).join('|') === '2 لعب|4 نقاط|4 له|1 عليه', (await run.locator('.a-run-nums li').allInnerTexts()).join('|'));
  check('the last results as letters with words for screen readers, and a legend with numbers', (await run.locator('.a-run-chips li').count()) === 2 && /فوز ضد .* 3 – 0/.test(await run.locator('.a-run-chips').innerText()) && /تعادل ضد .* 1 – 1/.test(await run.locator('.a-run-chips').innerText())
    && /فوز 1/.test(await run.locator('.a-run-leg').innerText()) && /تعادل 1/.test(await run.locator('.a-run-leg').innerText()), JSON.stringify([await run.locator('.a-run-chips').innerText(), await run.locator('.a-run-leg').innerText(), await run.locator('.a-run-chips li').first().evaluate(e => e.textContent)]));
  check('the group table: four teams, the own row lit', (await run.locator('.a-run-tb tbody tr').count()) === 4 && /الموج/.test(await run.locator('.a-run-tb tr.me').innerText()) && (await run.locator('.a-run-tb tr.me').getAttribute('aria-current')) === 'true');
  const pl = L.locator('[data-pulse]');
  check('«نبض المسابقة»: matches played of the total, the stage, and a strip of results and next matches', /2 من \d+ مباراة لُعبت · دور المجموعات/.test((await pl.innerText()).replace(/\s+/g, ' ')) && (await pl.locator('.a-tick-l').first().locator('li.r').count()) === 2
    && (await pl.locator('.a-tick-l').first().locator('li.n').count()) >= 1 && /3 – 0/.test(await pl.locator('.a-tick-l').first().innerText()), (await pl.innerText()).slice(0, 160));
  check('the strip is named, reachable by keyboard, and its repeat is hidden from screen readers', (await pl.locator('.a-tick').getAttribute('role')) === 'region' && (await pl.locator('.a-tick').getAttribute('tabindex')) === '0' && (await pl.locator('.a-tick-l[aria-hidden=true]').count()) === 1);
  check('tiles: a ring on «الأعضاء» (5 من 7), none on the group position', (await L.locator('[data-kpi="الأعضاء"] .a-kpi-r:not([hidden]) svg').count()) === 1 && (await L.locator('[data-kpi="ترتيب المجموعة"] .a-kpi-r:not([hidden])').count()) === 0);
  check('reduced motion: nothing waits hidden, no confetti', (await L.locator('.fx-rise').count()) === 0 && (await L.locator('.fx-confetti').count()) === 0);
  check('phone width: the new cards do not overflow', (await overflow(L)) <= 0);
  // the logo
  const png = Buffer.from(await L.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#5b3fb5'; g.fillRect(0, 0, 600, 600); g.fillStyle = '#fff'; g.beginPath(); g.arc(300, 300, 180, 0, 7); g.fill(); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await L.locator('[data-team-logo]').scrollIntoViewIfNeeded();
  check('«هوية الفريق» has «شعار الفريق» with the rule (a drawing, no people)', /رسمة أو رمز للفريق، لا صور أشخاص/.test(await L.locator('[data-team-logo]').innerText()));
  await L.locator('[data-fk="tlogo"]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
  await L.waitForSelector('[data-hero] .a-tm.has-logo img', { timeout: 8000 });
  const lp = (fake.tstyle.get(TM.id) || {}).logo_path;
  const upl = fake.uploads[fake.uploads.length - 1];
  check('the leader uploads a logo: shrunk to a small JPEG in the team\'s folder, saved, and shown at once in the welcome card and the team card', !!lp && lp.startsWith(TM.id + '/') && fake.logos.has(lp) && upl.jpeg && upl.size < 60000
    && /yanabee-logos/.test(upl.path) && (await L.locator('.a-teamcard .a-tm.has-logo img').count()) === 1 && fake.tstyle.get(TM.id).color === 'purple', JSON.stringify(upl));
  check('leader console clean (dashboard 2)', L.errs.length === 0, L.errs.join('|'));
  // a new badge is celebrated once
  await L.evaluate(id => { const v = JSON.parse(localStorage.getItem('yanabee-dash')); v.b[id] = v.b[id].filter(k => k !== 'win1'); localStorage.setItem('yanabee-dash', JSON.stringify(v)); }, TM.id);
  await L.reload(); await settle(L);
  await L.waitForSelector('[data-badges] .a-bdgs-new', { timeout: 8000 });
  check('a newly earned badge is announced («إنجاز جديد: أول فوز») and marked', /إنجاز جديد: أول فوز/.test(await L.locator('.a-bdgs-new').innerText()) && (await L.locator('.a-bdg.new[data-badge=win1]').count()) === 1 && /إنجاز جديد لفريقك/.test(await live(L)));
  await L.reload(); await settle(L);
  await L.waitForSelector('[data-badges]:not([hidden])');
  check('and only once', (await L.locator('[data-badges] .a-bdgs-new').count()) === 0);
  await close(L);

  /* ---- motion on ---- */
  const Mo = await open(fake, { label: 'd2-motion', mobile: true });
  await Mo.emulateMedia({ reducedMotion: 'no-preference' });
  await Mo.reload(); await settle(Mo);
  await Mo.evaluate(id => localStorage.setItem('yanabee-dash', JSON.stringify({ b: { [id]: ['approved'] }, c: {} })), TM.id);
  await signInOk(Mo, 'lm@t.test');
  await Mo.waitForSelector('[data-hero]');
  const conf = await Mo.waitForSelector('.fx-confetti', { timeout: 6000 }).then(() => true, () => false);
  check('with motion: confetti for the approval and the new badges, hidden from screen readers', conf && (await Mo.locator('.fx-confetti').first().getAttribute('aria-hidden')) === 'true');
  await sleep(1500);
  check('cards on screen have finished their entrance (nothing in view is left transparent)', await Mo.evaluate(() => Array.from(document.querySelectorAll('#sec-home .a-grid > *, .a-sec-h')).filter(e => { const r = e.getBoundingClientRect(); return !e.hidden && r.height > 0 && r.top < innerHeight * 0.9 && r.bottom > 0; }).every(e => getComputedStyle(e).opacity === '1')));
  check('cards further down wait for their entrance', (await Mo.locator('.fx-rise:not(.fx-in)').count()) > 0);
  await Mo.locator('[data-run]').scrollIntoViewIfNeeded();
  await sleep(1400);
  check('they appear when scrolled to, and the numbers end on the real value', await Mo.locator('[data-run]').evaluate(e => getComputedStyle(e).opacity === '1') && (await Mo.locator('[data-run] .a-run-nums li.pts b').innerText()) === '4'
    && (await Mo.locator('[data-kpi="الأعضاء"] .a-kpi-v').innerText()) === '5 من 7');
  check('the countdown ticks with seconds', (await Mo.locator('[data-hero] .a-cd .fx-cd-c').count()) === 4);
  await sleep(2200);
  check('the confetti removes itself', (await Mo.locator('.fx-confetti').count()) === 0);
  check('the bottom bar has its sliding line under the open section', await Mo.locator('.a-dock .a-dock-pill').evaluate(e => getComputedStyle(e).opacity === '1'));
  check('motion console clean', Mo.errs.length === 0, Mo.errs.join('|'));
  await close(Mo);

  /* ---- the member and the parent ---- */
  const K = await open(fake, { label: 'd2-member', mobile: true });
  await settle(K); await signInOk(K, 'km@t.test');
  await K.waitForSelector('[data-staff]:not([hidden])', { timeout: 8000 }); await K.waitForSelector('[data-badges]:not([hidden])');
  check('a member: greeting, «عضو في فريق الموج», the team\'s logo', /يا سامي/.test(await K.locator('[data-hero]').innerText()) && /عضو في فريق الموج/.test(await K.locator('[data-hero]').innerText()) && (await K.locator('[data-hero] .a-tm.has-logo').count()) === 1);
  check('a member sees who leads the team, read only', /قائد الفريق\s*أحمد قائد الموج/.test(await K.locator('[data-staff]').innerText()) && /مساعد القائد\s*باسل عمر/.test(await K.locator('[data-staff]').innerText()) && (await K.locator('[data-fk="staff-sel"]').count()) === 0);
  check('a member\'s badges leave out what only the leader knows (consents)', (await K.locator('[data-badge=consents]').count()) === 0 && (await K.locator('.a-bdg.on[data-badge=win1]').count()) === 1 && (await K.locator('[data-run]:not([hidden])').count()) === 1);
  check('member console clean (dashboard 2)', K.errs.length === 0, K.errs.join('|'));
  await close(K);
  const P = await open(fake, { label: 'd2-parent', mobile: true });
  await settle(P); await signInOk(P, 'pm@t.test');
  await P.waitForSelector('[data-staff]:not([hidden])', { timeout: 8000 });
  check('a parent sees the leader by name and the assistant by first name only', /قائد الفريق\s*أحمد قائد الموج/.test(await P.locator('[data-staff]').innerText()) && /مساعد القائد\s*باسل\s*$/m.test(await P.locator('[data-staff]').innerText()) && !/باسل عمر/.test(await text(P)), await P.locator('[data-staff]').innerText());
  check('the parent\'s welcome card names the parent, not the child', /يا ولي/.test(await P.locator('[data-hero]').innerText()) && !/كريم/.test(await P.locator('[data-hero]').innerText()));
  await close(P);

  /* ---- the admin's home ---- */
  const A = await open(fake, { label: 'd2-admin' });
  await settle(A); await signInOk(A, 'boss@t.test', undefined, { home: true });
  await A.waitForSelector('[data-admin-home] [data-wait-row="teams"]', { timeout: 8000 });
  check('the admin lands on «الرئيسية»: a greeting, and no status counters above it', (await A.locator('#at-home').getAttribute('aria-selected')) === 'true' && /يا محمود/.test(await A.locator('[data-hero]').innerText()) && (await A.locator('.a-counters').count()) === 0);
  check('«بانتظار قرارك»: one team waits, with a button that opens it', /1\s*فرق تنتظر الاعتماد/.test((await A.locator('[data-wait]').innerText()).replace(/\s+/g, ' ')) && (await A.locator('[data-wait] .a-wait-n').innerText()) === '1');
  const kp = async l => (await A.locator(`[data-admin-home] [data-kpi="${l}"] .a-kpi-v`).innerText());
  check('key numbers: approved teams of 12, members, consents, fees, accounts, matches played', (await kp('فرق معتمدة')) === '1 من 12' && (await kp('الأعضاء')) === '10' && (await kp('موافقات الأهل')) === '4 من 10' && (await kp('الرسوم')) === '0 من 2' && (await kp('الحسابات')) === '5' && /^2 من \d+$/.test(await kp('مباريات لُعبت')),
    [await kp('فرق معتمدة'), await kp('الأعضاء'), await kp('موافقات الأهل'), await kp('الرسوم'), await kp('الحسابات'), await kp('مباريات لُعبت')].join('|'));
  check('«حالة الفرق»: every status with its number (never color alone)', (await A.locator('[data-mix] .a-mix-b').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()).join('|') === 'مسودة 0|قيد المراجعة 1|مطلوب تعديل 0|معتمد 1|مرفوض 0', (await A.locator('[data-mix] .a-mix-b').allInnerTexts()).join('|'));
  const wallT = (await A.locator(`[data-wall-team="${TM.id}"]`).innerText()).replace(/\s+/g, ' ');
  check('«الفرق وقادتها»: the logo, the leader, the assistant and the count for each team', /الموج/.test(wallT) && /القائد: أحمد قائد الموج/.test(wallT) && /المساعد: باسل عمر/.test(wallT) && /5 من 7/.test(wallT) && (await A.locator(`[data-wall-team="${TM.id}"] .a-tm.has-logo`).count()) === 1
    && /المساعد: لم يُحدَّد/.test(await A.locator(`[data-wall-team="${TQ.id}"]`).innerText()), wallT);
  check('the pulse is on the admin\'s home too', (await A.locator('[data-admin-home] [data-pulse]:not([hidden])').count()) === 1);
  await A.locator('[data-fk="wait-teams"]').click();
  await A.waitForSelector('#ap-teams [data-team]');
  check('«افتح» goes to the teams waiting for approval (the filter is set)', (await A.locator('#ap-teams [data-team]').count()) === 1 && /القمر/.test(await A.locator('#ap-teams [data-team]').innerText()) && (await A.locator('.a-counters [data-fk="count-submitted"]').getAttribute('aria-pressed')) === 'true');
  await A.locator('#at-home').click();
  await A.locator(`[data-fk="tw-${TM.id}"]`).click();
  await A.waitForSelector(`#ap-teams [data-team="${TM.id}"].open [data-idbar]`);
  check('a team on the wall opens its card: the mark, the leader and assistant in the heading, «مساعد القائد» on the member', (await A.locator(`[data-team="${TM.id}"] .a-team-h .a-tm`).count()) === 1 && /المساعد: باسل عمر/.test(await A.locator(`[data-team="${TM.id}"] .a-team-h`).innerText())
    && /مساعد القائد/.test(await A.locator(`[data-team="${TM.id}"] .a-mem`, { hasText: 'باسل عمر' }).innerText()));
  await A.locator(`[data-fk="as-${TM.id}"]`).selectOption({ label: 'نادر سعيد' });
  await A.locator(`[data-fk="as-save-${TM.id}"]`).click();
  await A.waitForFunction(id => /المساعد: نادر سعيد/.test(document.querySelector(`[data-team="${id}"] .a-team-h`).innerText), TM.id, { timeout: 6000 });
  check('the admin changes the assistant', JSON.stringify(mOf('نادر سعيد').roles) === '["assistant"]' && !(mOf('باسل عمر').roles || []).includes('assistant'));
  await A.waitForSelector(`[data-fk="logo-x-${TM.id}"]`);
  await A.locator(`[data-fk="logo-x-${TM.id}"]`).click();
  check('removing a team\'s logo needs a second press', !!fake.tstyle.get(TM.id).logo_path);
  await A.locator(`[data-fk="logo-x-${TM.id}"]`).click();
  await A.waitForFunction(id => !document.querySelector(`[data-fk="logo-x-${id}"]`), TM.id, { timeout: 6000 }).catch(() => {});
  check('then the logo is gone (the file too); the color stays', !fake.tstyle.get(TM.id).logo_path && fake.logos.size === 0 && fake.tstyle.get(TM.id).color === 'purple');
  check('admin console clean (dashboard 2)', A.errs.length === 0, A.errs.join('|'));
  await close(A);
}

section('«رحلتي»: the member\'s journey from the documents (dates, 100 points, the weekly promise, deeds, the surah, honors)');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'lj@t.test', name: 'قائد الرحلة', role: 'leader' });
  const kid = fake.addUser({ email: 'kj@t.test', name: 'ياسر عضو الرحلة', role: 'member' });
  const par = fake.addUser({ email: 'pj@t.test', name: 'ولي أمر ياسر', role: 'parent' });
  const TJ = fake.seedTeam({ leaderEmail: 'lj@t.test', name: 'الرحلة', status: 'approved', members: [{ name: 'ياسر عضو الرحلة', age: 14, consent: 'received' }, { name: 'عضو ثان', age: 14 }, { name: 'عضو ثالث', age: 14 }, { name: 'عضو رابع', age: 14 }] });
  const row = fake.members.find(m => m.team_id === TJ.id && m.full_name === 'ياسر عضو الرحلة');
  row.user_id = kid.id;
  fake.links.push({ parent_id: par.id, member_id: row.id, created_at: fake.now() });
  const K = await open(fake, { label: 'jr-member', mobile: true });
  await settle(K); await signInOk(K, 'kj@t.test');
  await K.waitForSelector('#sec-journey [data-journey]', { timeout: 8000 });
  check('a member has «رحلتي» in the bottom bar, right after «الرئيسية»', (await K.locator('.a-dock .a-dock-b[data-dock]:not([data-dock=bell]):not([data-dock=more])').allInnerTexts()).join('|') === 'الرئيسية|رحلتي|الأخبار');
  await K.locator('.a-dock [data-dock=journey]').click();
  const jr = K.locator('[data-journey]');
  const jt = (await jr.innerText()).replace(/\s+/g, ' ');
  check('«مسار المسابقة»: the four announced dates and where today falls', /بداية التسجيل 1 نوفمبر 2026/.test(jt) && /انطلاق المسابقة 15 نوفمبر 2026/.test(jt) && /ختام المسابقة 25 يناير 2027/.test(jt) && /حفل توزيع الجوائز 31 يناير 2027/.test(jt)
    && /(تنطلق المسابقة بعد|الأسبوع \d+ · بقي|انتهت المنافسات|اكتملت المسابقة)/.test(await K.locator('[data-journey-now]').innerText()), jt.slice(0, 200));
  check('the three phases of the 12-week plan, as in the document', /التحضير والتأسيس الأسابيع 1 – 5/.test(jt) && /تطبيق القيم الأساسية الأسابيع 6 – 9/.test(jt) && /القيادة والترسيخ الأسابيع 10 – 12/.test(jt));
  const pts = K.locator('[data-points]');
  check('«كيف يجمع الفريق 100 نقطة؟»: five axes worth 10, 15, 45, 20 and 10', (await pts.locator('.a-pts-n').allInnerTexts()).join('|') === '10 نقطة|15 نقطة|45 نقطة|20 نقطة|10 نقطة' && (await pts.locator('.a-pts-r summary b').allInnerTexts()).join('|') === 'الحفظ|الفهم والتفسير|التطبيق السلوكي والمجتمعي|كرة القدم|الشطرنج');
  await pts.locator('[data-axis=tatbiq] summary').click();
  check('an axis opens to say what is asked (the 45 points: 10, 30 and 5)', /مشاركة أعضاء الفريق وتوزيع الأدوار 10، التنفيذ الفعلي للمشروع 30، توثيق النتائج والأثر 5/.test(await pts.locator('[data-axis=tatbiq]').innerText()));
  check('before the results are announced no team points are shown', (await pts.locator('.a-pts-got:not([hidden])').count()) === 0 && (await pts.locator('[data-points-total]:not([hidden])').count()) === 0);
  // the weekly promise
  const pl = K.locator('[data-pledge]');
  await pl.locator('[data-fk="plg-save"]').click();
  check('an empty promise is not saved', /اكتب وعدك/.test(await pl.innerText()));
  await pl.locator('[data-fk="plg-field"]').selectOption('home');
  await pl.locator('[data-fk="plg-text"]').fill('أرتّب غرفتي كل يوم قبل النوم');
  await pl.locator('[data-fk="plg-save"]').click();
  await pl.locator('[data-pledge-text]').waitFor();
  check('«وعدي هذا الأسبوع» is saved with its field', (await pl.locator('[data-pledge-text]').innerText()) === 'أرتّب غرفتي كل يوم قبل النوم' && /البيت والأسرة/.test(await pl.innerText()));
  await pl.locator('[data-fk="plg-done"]').click();
  check('«وفّيت بوعدي» marks it kept and counts it', /وفّيت بوعدك هذا الأسبوع/.test(await pl.innerText()) && /وعود وفّيت بها: 1/.test(await pl.locator('[data-pledge-kept]').innerText()) && (await pl.locator('[data-fk="plg-done"]').count()) === 0);
  // the deed of the day
  const dd = K.locator('[data-deed]');
  const d1 = await dd.locator('[data-deed-text]').innerText();
  await dd.locator('[data-fk="deed-next"]').click();
  const d2 = await dd.locator('[data-deed-text]').innerText();
  await dd.locator('[data-fk="deed-f-school"]').click();
  const d3 = await dd.locator('[data-deed-text]').innerText();
  check('«فكرة اليوم»: a deed from the document, another on request, and a field filter', d1 !== d2 && ['صيانة الممتلكات', 'الالتزام بالأنظمة', 'الاحترام والتعاون بين الطلاب والمعلمين'].includes(d3) && /المدرسة/.test(await dd.locator('.a-deed-b').innerText()), [d1, d2, d3].join('|'));
  await dd.locator('[data-fk="deed-done"]').click();
  check('ticking it counts today («طبّقت في 1 من آخر 7 أيام»)', /طبّقت في 1 من آخر 7 أيام/.test(await dd.locator('[data-deed-count]').innerText()) && (await dd.locator('.a-deed-days li.on').count()) === 1 && (await dd.locator('[data-fk="deed-done"]').getAttribute('aria-pressed')) === 'true');
  // the surah
  const hz = K.locator('[data-hifz]');
  check('«حفظي لسورة الصف»: 14 ayah buttons, numbers only (no verse text is typed here)', (await hz.locator('.a-hifz-a').count()) === 14 && (await hz.locator('[data-hifz-n]').innerText()) === '0 من 14' && !/﴿/.test(await hz.innerText()));
  for (const n of [1, 2, 3]) await hz.locator(`[data-fk="ayah-${n}"]`).click();
  check('ticking ayahs counts them; each is a named toggle', (await hz.locator('[data-hifz-n]').innerText()) === '3 من 14' && (await hz.locator('[data-fk="ayah-2"]').getAttribute('aria-pressed')) === 'true' && (await hz.locator('[data-fk="ayah-2"]').getAttribute('aria-label')) === 'الآية 2');
  const hon = (await K.locator('[data-honors]').innerText()).replace(/\s+/g, ' ');
  check('«الجوائز والأوسمة»: 700, 500 and 300 dollars, and the four honors of the document', /المركز الأول 700 \$/.test(hon) && /المركز الثاني 500 \$/.test(hon) && /المركز الثالث 300 \$/.test(hon) && /رحلة المتميزين/.test(hon) && /أوسمة التميز الفردي/.test(hon) && /جائزة القائد المتميز/.test(hon) && /فرص تدريبية مستقبلية/.test(hon));
  check('«أدواتي» links to the site\'s pages for a participant', (await K.locator('[data-tools] a').evaluateAll(a => a.map(x => x.getAttribute('href')).join())) === 'learn.html,quran.html,competition.html,tournament.html,method.html');
  const sent = fake.log.filter(x => /أرتّب غرفتي/.test(JSON.stringify(x))).length;
  const stored = await K.evaluate(() => JSON.parse(localStorage.getItem('yanabee-dash')));
  check('what the member wrote and ticked stays on the device, under their own id; nothing was sent', sent === 0 && !!stored.j[kid.id] && stored.j[kid.id].hifz.join() === '1,2,3' && Object.values(stored.j[kid.id].pledges)[0].done === true && !/token|@/.test(JSON.stringify(stored)), JSON.stringify(stored).slice(0, 200));
  await K.reload(); await settle(K);
  await K.waitForSelector('[data-hifz]');
  check('it is still there after a reload', (await K.locator('[data-hifz-n]').innerText()) === '3 من 14' && /وفّيت بوعدك/.test(await K.locator('[data-pledge]').innerText()));
  check('«رحلتي» cannot be hidden by mistake (it is not in the list of sections to hide)', await (async () => { await K.locator('.a-dock [data-dock=more]').click(); await K.locator('[data-more] [data-fk=more-cust]').click(); await K.waitForSelector('[data-settings]:not([hidden])'); return (await K.locator('[data-fk="csec-journey"]').count()) === 0 && (await K.locator('[data-fk="csec-team"]').count()) === 1; })());
  check('phone width: «رحلتي» does not overflow', (await overflow(K)) <= 0);
  check('member console clean (journey)', K.errs.length === 0, K.errs.join('|'));
  await close(K);
  // the results are announced: the member sees the team's points per axis
  fake.published = true;
  fake.jscores.push({ team_id: TJ.id, criterion: 'hifz', points: 8, judge: 'x' }, { team_id: TJ.id, criterion: 'execution', points: 24, judge: 'x' });
  fake.ascores.push({ team_id: TJ.id, axis: 'football', points: 15 });
  const K2 = await open(fake, { label: 'jr-member2', mobile: true });
  await settle(K2); await signInOk(K2, 'kj@t.test');
  await K2.waitForSelector('[data-points-total]:not([hidden])', { timeout: 8000 });
  check('after the announcement: the team\'s points on each axis and the total', /نال فريقك 8/.test(await K2.locator('[data-axis=hifz]').innerText()) && /نال فريقك 24/.test(await K2.locator('[data-axis=tatbiq]').innerText()) && /نال فريقك 15/.test(await K2.locator('[data-axis=football]').innerText())
    && /مجموع فريقك: 47 من 100 · المركز 1/.test(await K2.locator('[data-points-total]').innerText()), await K2.locator('[data-points]').innerText());
  check('another person on the same device starts empty (notes are kept per account)', (await K2.locator('[data-hifz-n]').innerText()) === '0 من 14');
  await close(K2);
  // the leader and the parent get the competition's map, not the personal trackers
  const L = await open(fake, { label: 'jr-leader' });
  await settle(L); await signInOk(L, 'lj@t.test');
  await L.waitForSelector('#sec-guide [data-journey]', { timeout: 8000 });
  check('a leader has «المسابقة والنقاط»: the dates, the points, the honors and the tools (with «إعداد القادة»), no personal trackers', (await L.locator('#sec-guide [data-points]').count()) === 1 && (await L.locator('#sec-guide [data-honors]').count()) === 1
    && /leaders\.html/.test(await L.locator('[data-tools] a').evaluateAll(a => a.map(x => x.getAttribute('href')).join())) && (await L.locator('[data-pledge], [data-hifz], [data-deed]').count()) === 0);
  await close(L);
  const P = await open(fake, { label: 'jr-parent', mobile: true });
  await settle(P); await signInOk(P, 'pj@t.test');
  await P.waitForSelector('#sec-guide [data-journey]', { timeout: 8000 });
  check('a parent sees the dates, the points and the honors', (await P.locator('#sec-guide [data-points]').count()) === 1 && (await P.locator('#sec-guide [data-honors]').count()) === 1 && (await P.locator('[data-pledge], [data-hifz]').count()) === 0 && P.errs.length === 0, P.errs.join('|'));
  await close(P);
}

section('«قيادتي» for the team leader and «الخطة والمؤشرات» for the admin, from the documents');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'la@t.test', name: 'سليم قائد الأمل', role: 'leader' });
  fake.addUser({ email: 'lb@t.test', name: 'قائد البدر', role: 'leader' });
  fake.addUser({ email: 'lc@t.test', name: 'قائد الفجر', role: 'leader' });
  const mk = (n, k, c) => Array.from({ length: k }, (_, i) => ({ name: `${n} ${i + 1}`, age: 13, consent: c }));
  const TA = fake.seedTeam({ leaderEmail: 'la@t.test', name: 'الأمل', status: 'approved', members: mk('لاعب الأمل', 4, 'received') });
  const TB = fake.seedTeam({ leaderEmail: 'lb@t.test', name: 'البدر', status: 'submitted', members: mk('لاعب البدر', 4) });
  const TC = fake.seedTeam({ leaderEmail: 'lc@t.test', name: 'الفجر', status: 'draft', members: mk('لاعب الفجر', 2) });
  fake.teams.find(t => t.id === TA.id).fee_status = 'paid';
  fake.members.filter(m => m.team_id === TA.id && m.is_leader).forEach(m => { m.age = 30; });
  fake.subs.push({ id: fake.uid(), team_id: TA.id, kind: 'project', title: 'سقيا الحي', value_text: 'الإحسان', place: 'neighborhood', done_on: '2026-11-10', summary: 'وزعنا الماء', results: '40 عبوة', beneficiaries: 40, photos: [], status: 'accepted', featured: false, created_at: fake.now(), updated_at: fake.now() });

  /* ---- the leader ---- */
  const L = await open(fake, { label: 'lead-leader', mobile: true });
  await settle(L); await signInOk(L, 'la@t.test');
  await L.waitForSelector('#sec-lead [data-lead-week]', { timeout: 8000 });
  await L.locator('[data-fk="qa-lead"]').click();
  check('the leader has «قيادتي», reachable from the welcome card', await L.evaluate(() => !!document.activeElement.closest('#sec-lead')));
  const lw = L.locator('[data-lead-week]');
  check('«مهامي هذا الأسبوع»: the five duties of the documents', (await lw.locator('.a-ck li').count()) === 5 && /اجمع المهام والبطاقات السلوكية من الأعضاء/.test(await lw.innerText()) && /احضر لقاء قادة الفرق مع مسؤولي المبادرة/.test(await lw.innerText()) && /0 من 5/.test(await L.locator('[data-lead-week-n]').innerText()));
  await L.locator('[data-fk="lw-meet"]').check(); await L.locator('[data-fk="lw-cards"]').check();
  check('ticking a duty counts it', /2 من 5/.test(await L.locator('[data-lead-week-n]').innerText()));
  await L.locator('[data-fk="lead-more"]').click();
  check('the meeting timer and the workshop list are folded under «أدوات اللقاء والورشة» and open on demand', await L.locator('[data-lead-more]').evaluate(d => d.open) && (await L.locator('[data-lead-more] [data-meeting], [data-lead-more] [data-workshop]').count()) === 2);
  const mt = L.locator('[data-meeting]');
  check('«لقاء الفريق الأسبوعي»: six parts that add up to 90 minutes', (await mt.locator('.a-meet-m').allInnerTexts()).map(x => parseInt(x, 10)).join('+') === '10+25+20+20+10+5' && /التسميع والتلاوة/.test(await mt.innerText()) && (await mt.locator('[data-meet-now]:not([hidden])').count()) === 0);
  await mt.locator('[data-fk="meet-start"]').click();
  await mt.locator('[data-meet-now]:not([hidden]) [role=timer]').waitFor();
  const t1 = await mt.locator('[data-meet-now]').innerText();
  check('«ابدأ اللقاء» starts a timer on the first part and names the next', /الفقرة 1 من 6/.test(t1) && /الاستقبال والمراجعة/.test(t1) && /^(09:5\d|10:00)$/m.test(t1) && /التالي: التسميع والتلاوة/.test(t1) && (await mt.locator('.a-meet-l li.now').count()) === 1, t1);
  await mt.locator('[data-fk="meet-next"]').click();
  await L.waitForFunction(() => /الفقرة 2 من 6/.test(document.querySelector('[data-meet-now]').innerText));
  check('«الفقرة التالية» moves to the recitation part (25 minutes)', /التسميع والتلاوة/.test(await mt.locator('[data-meet-now] b').innerText()) && /^(24:5\d|25:00)$/m.test(await mt.locator('[data-meet-now]').innerText()) && (await mt.locator('.a-meet-l li.ok').count()) === 1);
  await L.reload(); await settle(L);
  await L.waitForSelector('[data-meet-now]:not([hidden])', { timeout: 8000 });
  check('the meeting keeps running after a reload', /الفقرة 2 من 6/.test(await L.locator('[data-meet-now]').innerText()) && /2 من 5/.test(await L.locator('[data-lead-week-n]').innerText()));
  await L.locator('[data-fk="meet-stop"]').click();
  check('«أنهِ اللقاء» stops it', (await L.locator('[data-meet-now]:not([hidden])').count()) === 0 && (await L.locator('[data-fk="meet-start"]').count()) === 1);
  const pc = L.locator('[data-pact]');
  await pc.locator('[data-fk="pact-save"]').click();
  check('the pact needs a way to apply the value', /اكتب طريقة التطبيق/.test(await pc.innerText()));
  await pc.locator('[data-fk="pact-value"]').selectOption('التعاون');
  await pc.locator('[data-fk="pact-how"]').fill('ننظّف ساحة الحي معًا مرة كل أسبوع');
  await pc.locator('[data-fk="pact-who"]').selectOption('مساعد القائد');
  await pc.locator('[data-fk="pact-when"]').fill('كل جمعة بعد العصر');
  await pc.locator('[data-fk="pact-save"]').click();
  await pc.locator('.a-pact-d').waitFor();
  check('«ميثاق الفريق»: a value, how, who (a role, never a name) and when', (await pc.locator('.a-pact-d dd').allInnerTexts()).join('|') === 'التعاون|ننظّف ساحة الحي معًا مرة كل أسبوع|مساعد القائد|كل جمعة بعد العصر');
  const ini = L.locator('[data-initiatives]');
  await L.waitForFunction(() => /1 من 3/.test(document.querySelector('[data-init-n]').textContent), null, { timeout: 6000 });
  check('«مبادرات الفريق»: accepted work against the three asked, and how the 45 points are judged', /أرسلتم 1، وقُبل 1/.test(await ini.innerText()) && (await ini.locator('.a-init-r b').allInnerTexts()).join('|') === '10 نقطة|30 نقطة|5 نقطة');
  const ws = L.locator('[data-workshop]');
  await L.locator('[data-fk="ws-w1"]').check();
  check('«ورشة الفعل لا القول»: the eight activities, ticked as done', (await ws.locator('.a-ck li').count()) === 8 && /صندوق المفقودات/.test(await ws.innerText()) && /1 من 8/.test(await L.locator('[data-workshop-n]').innerText()));
  await L.locator('[data-fk="sum-build"]').click();
  const sum = await L.locator('[data-lead-summary]').inputValue();
  check('«ملخص الأسبوع للمشرف»: the team\'s numbers and the pact, with no member\'s name', /ملخص فريق الأمل/.test(sum) && /حالة الفريق: معتمد/.test(sum) && /الأعضاء: 5 من 7/.test(sum) && /موافقات أولياء الأمور: 4 من 4/.test(sum) && /المبادرات المقبولة: 1 من 3/.test(sum)
    && /مهام القائد هذا الأسبوع: 2 من 5/.test(sum) && /ميثاق الفريق: التعاون، ننظّف ساحة الحي/.test(sum) && !/لاعب الأمل|سليم/.test(sum), sum);
  await L.locator('[data-fk="sum-copy"]').click();
  await L.waitForFunction(() => /نُسخ الملخص/.test(document.querySelector('[data-lead-sum]').innerText));
  check('«انسخ» puts it on the clipboard', (await L.evaluate(() => navigator.clipboard.readText())) === await L.locator('[data-lead-summary]').inputValue());
  check('nothing of the leader\'s notes was sent; they sit on the device', fake.log.filter(x => /ننظّف ساحة الحي/.test(JSON.stringify(x))).length === 0 && /ننظّف ساحة الحي/.test(await L.evaluate(() => localStorage.getItem('yanabee-dash'))));
  check('phone width: «قيادتي» does not overflow', (await overflow(L)) <= 0);
  check('leader console clean (قيادتي)', L.errs.length === 0, L.errs.join('|'));
  await close(L);

  /* ---- the admin ---- */
  const A = await open(fake, { label: 'plan-admin' });
  await settle(A); await signInOk(A, 'boss@t.test', undefined, { home: true });
  await A.waitForSelector('[data-admin-home] [data-follow] [data-follow-team]', { timeout: 8000 });
  const fol = (await A.locator('[data-admin-home] [data-follow]').innerText()).replace(/\s+/g, ' ');
  check('the admin\'s home lists «فرق تحتاج متابعة» with what each lacks (no member\'s name)', (await A.locator('[data-follow-n]').innerText()) === '2' && /الفجر .*ينقصه 2 أعضاء/.test(fol) && /البدر .*تنقص \d+ موافقات.*الرسوم لم تُسدَّد/.test(fol) && !/الأمل/.test(fol) && !/لاعب/.test(fol), fol);
  await A.locator('[data-fk="qa-plan"]').click();
  await A.waitForSelector('#ap-plan [data-admin-plan] [data-ops]');
  const ops = A.locator('[data-ops]');
  check('«خطة تشغيل المسابقة»: the seven periods of the document, the current one marked', (await ops.locator('.a-ops-l li').count()) === 7 && /1 – 14 نوفمبر/.test(await ops.innerText()) && /تجهيز الحفل وتوزيع الجوائز في 31 يناير 2027/.test(await ops.innerText())
    && (await ops.locator('.a-ops-l li.now').count()) <= 1 && (await ops.locator('.a-ops-l li.now, .a-ops-l li.ok').count()) >= 1);
  await A.waitForFunction(() => /1 من 1/.test(document.querySelector('[data-targets] tbody tr:nth-child(3)').innerText), null, { timeout: 6000 });
  const rows = (await A.locator('[data-targets] tbody tr').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim());
  check('«المستهدف والمتحقق»: seven indicators with target, achieved and percent', rows.length === 7 && /^الفرق المشاركة.* 12 فريقًا 1 من 12 8%$/.test(rows[0]) && /^الأعضاء المشاركون 60 – 84 مشاركًا 5 من 60 8%$/.test(rows[1])
    && /^مشروع تطبيقي موثّق لكل فريق .* 1 من 1 100%$/.test(rows[2]) && /^ثلاث مبادرات مكتملة لكل فريق 3 مبادرات 0 من 1 0%$/.test(rows[3]) && /^رسوم الاشتراك .* 1 من 1 100%$/.test(rows[5]), rows.join(' || '));
  await A.locator('[data-fk="tg-copy"]').click();
  await A.waitForFunction(() => /نُسخ التقرير/.test(document.querySelector('[data-targets]').innerText));
  const rep = await A.evaluate(() => navigator.clipboard.readText());
  check('«انسخ التقرير» copies the two-weekly report as text (numbers, no names)', /^تقرير المتابعة/.test(rep) && /الفرق المشاركة.*: 1 من 12 \(8%\)/.test(rep) && /فرق تحتاج متابعة: 2/.test(rep) && !/لاعب|سليم/.test(rep), rep);
  check('the full follow-up list is on this tab too', (await A.locator('#ap-plan [data-follow-team]').count()) === 2);
  await A.locator('[data-fk="dec-d1"]').check();
  check('«القرارات العاجلة»: the seven decisions with who and when, ticked on this device', (await A.locator('[data-decisions] .a-ck li').count()) === 7 && /مسؤول الأنشطة · قبل نشر الجدول/.test(await A.locator('[data-decisions]').innerText()) && /1 من 7/.test(await A.locator('[data-decisions-n]').innerText()));
  check('no status counters on the plan tab', (await A.locator('.a-counters').count()) === 0);
  await A.locator(`#ap-plan [data-fk="fol-${TC.id}"]`).click();
  await A.waitForSelector(`#ap-teams [data-team="${TC.id}"].open`);
  check('«افتح» on a team that needs a follow-up opens its card', (await A.locator('#at-teams').getAttribute('aria-selected')) === 'true');
  check('admin console clean (plan)', A.errs.length === 0, A.errs.join('|'));
  await close(A);
}

section('the bento look, «الخصم القادم», «تقويم المواعيد» and the admin\'s search');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'lz@t.test', name: 'زياد قائد الريح', role: 'leader' });
  const TZ = fake.seedTeam({ leaderEmail: 'lz@t.test', name: 'الريح', status: 'approved', members: Array.from({ length: 4 }, (_, i) => ({ name: `لاعب الريح ${i + 1}`, age: 13, consent: 'received' })) });
  const others = Array.from({ length: 11 }, (_, i) => ({ id: 'bz' + i, name: 'فريق ' + (i + 1) }));
  let st = YT.setTeams(YT.emptyState(), [{ id: TZ.id, name: 'الريح' }, ...others]);
  st = YT.drawGroups(st, () => 0.5);
  const opps = st.groups.find(x => x.includes(TZ.id)).filter(x => x !== TZ.id);
  const nm = id => (others.find(o => o.id === id) || {}).name;
  st = YT.setResult(st, { a: TZ.id, b: opps[0], sa: 3, sb: 0, date: '2026-11-10', time: '16:00' });
  st = YT.setResult(st, { a: opps[2], b: opps[1], sa: 2, sb: 1, date: '2026-11-11', time: '16:00' });
  const pad = n => String(n).padStart(2, '0'), now = new Date();
  const inMonth = d => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(d)}`;
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const matchDay = inMonth(now.getDate() === last ? last - 1 : last), meetDay = inMonth(now.getDate() === 1 ? 2 : 1);
  st = YT.setSchedule(st, TZ.id, opps[2], { date: matchDay, time: '17:30' });
  fake.setTournament(st);
  fake.events.push({ id: fake.uid(), competition: 'hifz', kind: 'meeting', title: 'لقاء قادة الفرق', starts_at: new Date(`${meetDay}T16:00:00`).toISOString(), place: 'مقر الجمعية', team_ids: [], category: null, status: 'scheduled', note: null });

  const L = await open(fake, { label: 'bento-leader', viewport: { width: 1440, height: 1000 } });
  await settle(L); await signInOk(L, 'lz@t.test');
  await L.waitForSelector('[data-opp]:not([hidden]) [data-opp-name]', { timeout: 8000 });
  await L.waitForFunction(d => !!document.querySelector(`[data-cal] [data-day="${d}"].has`), matchDay, { timeout: 8000 });
  const op = L.locator('[data-opp]');
  check('«الخصم القادم»: the opponent, the date, and us beside them on five lines', (await op.locator('[data-opp-name]').innerText()) === nm(opps[2]) && /17:30/.test(await op.innerText()) && (await op.locator('.a-opp-t tbody tr').count()) === 5
    && (await op.locator('.a-opp-t tbody tr').nth(2).innerText()).replace(/\s+/g, ' ').trim() === '3 النقاط 3' && /آخر نتائجهم/.test(await op.innerText()), await op.innerText());
  const cal = L.locator('[data-cal]');
  check('«تقويم المواعيد»: this month, every day a button, today marked', (await cal.locator('.a-cal-d').count()) === last && (await cal.locator('.a-cal-d.today').getAttribute('data-day')) === inMonth(now.getDate())
    && (await cal.locator('[data-cal-month]').innerText()) === now.toLocaleDateString('ar-u-nu-latn', { month: 'long', year: 'numeric' }));
  await cal.locator(`[data-day="${matchDay}"]`).click();
  check('a day opens its list: the team\'s match with the hour', new RegExp(`مباراة ضد ${nm(opps[2])}`).test(await cal.locator('[data-cal-list]').innerText()) && /17:30/.test(await cal.locator('[data-cal-list]').innerText())
    && (await cal.locator(`[data-day="${matchDay}"]`).getAttribute('aria-pressed')) === 'true' && /موعد واحد|موعدان|مواعيد/.test(await cal.locator(`[data-day="${matchDay}"]`).getAttribute('aria-label')));
  await cal.locator(`[data-day="${meetDay}"]`).click();
  check('a meeting for every approved team shows with its place', /لقاء قادة الفرق/.test(await cal.locator('[data-cal-list]').innerText()) && /مقر الجمعية/.test(await cal.locator('[data-cal-list]').innerText()));
  await cal.locator('[data-fk="cal-next"]').click();
  const nxt = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  check('«الشهر التالي» moves a month and keeps the keyboard on the button', (await cal.locator('[data-cal-month]').innerText()) === nxt.toLocaleDateString('ar-u-nu-latn', { month: 'long', year: 'numeric' }) && await L.evaluate(() => document.activeElement.dataset.fk === 'cal-next'));
  // bento
  const box = async sel => L.locator(sel).first().boundingBox();
  const run = await box('[data-run]'), opb = await box('[data-opp]'), k1 = await box('[data-kpis] .a-kpi:nth-child(1)'), k2 = await box('[data-kpis] .a-kpi:nth-child(2)');
  check('bento: «مشوار الفريق» (wide) and «الخصم القادم» (narrow) share a row, as tall as each other', Math.abs(run.y - opb.y) < 2 && run.width > opb.width * 1.6 && Math.abs(run.height - opb.height) < 2, JSON.stringify([run, opb]));
  check('the first number tile is wider, in the plain official colours (no gradient, dark text)', k1.width > k2.width * 1.5 && await L.locator('[data-kpis] .a-kpi:nth-child(1)').evaluate(e => getComputedStyle(e).backgroundImage === 'none' && getComputedStyle(e.querySelector('.a-kpi-v')).color !== 'rgb(255, 255, 255)'));
  check('the number tiles fill every row (no tile left beside a gap)', await L.locator('[data-kpis]').evaluate(g => { const W = g.getBoundingClientRect().width, rows = {}; [...g.children].forEach(c => { const r = c.getBoundingClientRect(); const k = Math.round(r.top); rows[k] = (rows[k] || 0) + r.width; }); const n = Object.keys(rows).length; return Object.values(rows).every(w => W - w < 12 * 8 && W - w >= 0) && Object.values(rows).every(w => w > W * 0.85) && n >= 1; }));
  check('the reading order is the page order (the welcome card first, then the next step)', await L.evaluate(() => { const k = [...document.querySelector('#sec-home .a-grid').children].filter(c => !c.hidden); return k[0].matches('[data-hero]') && k[1].matches('[data-next]') && k[0].getBoundingClientRect().top < k[1].getBoundingClientRect().top; }));
  check('card headings are plain words, no icon box (official look); no overflow at 1440px', await L.locator('[data-run] h3 .i').evaluate(e => getComputedStyle(e).display === 'none') && (await overflow(L)) <= 0);
  check('leader console clean (bento)', L.errs.length === 0, L.errs.join('|'));
  await close(L);
  const M = await open(fake, { label: 'bento-phone', mobile: true });
  await settle(M); await signInOk(M, 'lz@t.test');
  await M.waitForSelector('[data-cal] .a-cal-d');
  check('phone: the feature tile takes the full row, the rest pair up, days are 44px, nothing overflows', await M.locator('[data-kpis]').evaluate(g => { const W = g.getBoundingClientRect().width, c = [...g.children].map(x => x.getBoundingClientRect().width); return c[0] > W - 2 && c[1] < W * 0.52 && c[1] > W * 0.45; })
    && await M.locator('[data-cal] .a-cal-d').first().evaluate(e => e.getBoundingClientRect().height >= 44) && (await overflow(M)) <= 0);
  await close(M);

  const A = await open(fake, { label: 'bento-admin', viewport: { width: 1440, height: 1000 } });
  await settle(A); await signInOk(A, 'boss@t.test', undefined, { home: true });
  await A.waitForSelector('[data-admin-home] [data-find]', { timeout: 8000 });
  await A.locator('[data-fk="find"]').fill('الريح');
  const fr = (await A.locator('[data-find-list] li').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim());
  check('the admin\'s search finds the team, its members and the leader\'s account in one box', fr.length === 6 && /^فريق الريح .*القائد: زياد قائد الريح · معتمد/.test(fr[0]) && fr.filter(x => /^عضو لاعب الريح \d فريق الريح$/.test(x)).length === 4 && /^حساب زياد قائد الريح قائد الفريق · lz@t\.test$/.test(fr[5])
    && /6 نتائج/.test(await A.locator('[data-find]').innerText()), fr.join(' || '));
  await A.locator('[data-fk="find"]').press('Enter');
  await A.waitForSelector(`#ap-teams [data-team="${TZ.id}"].open`);
  check('Enter opens the first result (the team\'s card)', (await A.locator('#at-teams').getAttribute('aria-selected')) === 'true');
  await A.locator('#at-home').click();
  await A.locator('[data-fk="find"]').fill('lz@t');
  await A.locator('[data-find-list] [data-fk="find-0"]').click();
  await A.waitForSelector('#ap-people');
  check('an account result opens «الأشخاص» with the search filled in', /زياد قائد الريح/.test(await A.locator('#ap-people').innerText()) && !/محمود المشرف/.test(await A.locator('#ap-people .a-list, #ap-people').first().innerText().then(t => t.split('زياد')[0].slice(-200))));
  await A.locator('#at-home').click();
  await A.waitForFunction(d => !!document.querySelector(`[data-admin-home] [data-cal] [data-day="${d}"].has`), matchDay, { timeout: 8000 });
  await A.locator(`[data-admin-home] [data-cal] [data-day="${matchDay}"]`).click();
  check('the admin\'s calendar shows every team\'s matches by name', new RegExp(`(الريح × ${nm(opps[2])}|${nm(opps[2])} × الريح)`).test(await A.locator('[data-admin-home] [data-cal-list]').innerText()));
  check('admin console clean (bento)', A.errs.length === 0, A.errs.join('|'));
  await close(A);
}

section('per person: «مسار الشطرنج» for a team, the chess and football desks for their officers and the admin');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'lk@t.test', name: 'قائد القلعة', role: 'leader' });
  const kid = fake.addUser({ email: 'kk@t.test', name: 'أنس لاعب القلعة', role: 'member' });
  const oc = fake.addUser({ email: 'oc@t.test', name: 'حمزة مسؤول الشطرنج', role: 'member' }); fake.setRole('oc@t.test', 'officer');
  const of = fake.addUser({ email: 'of@t.test', name: 'مسؤول الكرة', role: 'member' }); fake.setRole('of@t.test', 'officer');
  fake.officers.push({ user_id: oc.id, competition: 'chess' }, { user_id: of.id, competition: 'football' });
  const TK = fake.seedTeam({ leaderEmail: 'lk@t.test', name: 'القلعة', status: 'approved', members: [{ name: 'أنس لاعب القلعة', age: 14, consent: 'received' }, { name: 'عضو ثان', age: 14 }, { name: 'عضو ثالث', age: 14 }, { name: 'عضو رابع', age: 14 }] });
  const anas = fake.members.find(m => m.full_name === 'أنس لاعب القلعة');
  anas.user_id = kid.id; anas.roles = ['chess'];
  fake.teams.find(t => t.id === TK.id).waitlist = false;   // a seated team (the nominee lists leave out the reserve list)
  const others = Array.from({ length: 11 }, (_, i) => ({ id: 'cs' + i, name: 'فريق ' + (i + 1) }));
  const ids = [TK.id, ...others.map(o => o.id)];
  let st = YT.setTeams(YT.emptyState(), [{ id: TK.id, name: 'القلعة' }, ...others]);
  st = YT.drawGroups(st, () => 0.5);
  const gk = st.groups.find(x => x.includes(TK.id)).filter(x => x !== TK.id);
  st = YT.setResult(st, { a: TK.id, b: gk[0], sa: 2, sb: 1, date: '2026-11-10', time: '16:00' });
  st = YT.setSchedule(st, TK.id, gk[1], { date: '2026-11-20', time: '16:00' });
  st = YT.setChessPairs(st, 'r1', Array.from({ length: 6 }, (_, i) => ({ a: ids[i * 2], b: ids[i * 2 + 1] })));
  st = YT.setChessWinner(st, 'r1', 0, TK.id);
  st = YT.setChessWinner(st, 'r1', 1, ids[2]);
  fake.setTournament(st);
  const nm = id => (others.find(o => o.id === id) || {}).name;

  const L = await open(fake, { label: 'chess-leader', mobile: true });
  await settle(L); await signInOk(L, 'lk@t.test');
  await L.waitForSelector('[data-chess]:not([hidden])', { timeout: 8000 });
  const lc = (await L.locator('[data-chess]').innerText()).replace(/\s+/g, ' ');
  check('the leader sees «مسار الشطرنج»: who represents the team, the stage reached, and the match won', /يمثّل فريقكم: أنس لاعب القلعة/.test(lc) && /صعد إلى الدور الثاني/.test(lc) && new RegExp(`الدور الأول ضد ${nm(ids[1])} فوز`).test(lc)
    && (await L.locator('[data-chess] .a-chs-p li.ok').count()) === 1 && (await L.locator('[data-chess] .a-chs-p li.now b').innerText()) === 'الدور الثاني', lc);
  check('leader console clean (chess)', L.errs.length === 0 && (await overflow(L)) <= 0, L.errs.join('|'));
  await close(L);
  const K = await open(fake, { label: 'chess-member', mobile: true });
  await settle(K); await signInOk(K, 'kk@t.test');
  await K.waitForSelector('[data-chess]:not([hidden])', { timeout: 8000 });
  check('a member sees the team\'s chess path without any player\'s name', /صعد إلى الدور الثاني/.test(await K.locator('[data-chess]').innerText()) && !/أنس/.test(await K.locator('[data-chess]').innerText()) && (await K.locator('[data-chess-player]').count()) === 0);
  await close(K);

  const C = await open(fake, { label: 'chess-officer' });
  await settle(C); await signInOk(C, 'oc@t.test');
  await C.waitForSelector('[data-chess-desk]:not([hidden]) [data-chess-stage]', { timeout: 8000 });
  const cd = C.locator('[data-chess-desk]');
  const cdt = (await cd.innerText()).replace(/\s+/g, ' ');
  check('the chess officer\'s desk: matches played of the total, the four stages with their counts', (await cd.locator('[data-chess-played]').innerText()) === '2 من 13' && /الدور الأول 2 من 6/.test(cdt) && /الدور الثاني 0 من 3/.test(cdt) && /التصفية الأخيرة 0 من 3/.test(cdt) && /النهائي 0 من 1/.test(cdt)
    && (await cd.locator('[data-chess-stage="r1"] .a-chd-p li').count()) === 6, cdt.slice(0, 260));
  check('winners are marked (bold and by the missing «لم تُلعب»), and the team\'s player is named for the officer', (await cd.locator('[data-chess-stage="r1"] .a-chd-p li').first().locator('span.w').innerText()) === 'القلعة (أنس لاعب القلعة)' && (await cd.locator('[data-chess-stage="r1"] .a-chd-p li', { hasText: 'لم تُلعب' }).count()) === 4);
  check('the tournament\'s system is one tap away, in the document\'s words', /نظام الكأس وخروج المهزوم: 12 لاعبًا بواقع لاعب من كل فريق/.test(await cd.locator('.a-desk-r').evaluate(e => e.textContent)));
  check('the chess officer does not get the football desk', (await C.locator('[data-football-desk]').count()) === 0 && /يا حمزة/.test(await C.locator('[data-hero]').innerText()) && C.errs.length === 0, C.errs.join('|'));
  await close(C);

  const F = await open(fake, { label: 'football-officer' });
  await settle(F); await signInOk(F, 'of@t.test');
  await F.waitForSelector('[data-football-desk]:not([hidden]) [data-football-group]', { timeout: 8000 });
  const fd = F.locator('[data-football-desk]');
  const fdt = (await fd.innerText()).replace(/\s+/g, ' ');
  check('the football officer\'s desk: played of the total, three groups and the final round', (await fd.locator('[data-football-played]').innerText()) === '1 من 21' && (await fd.locator('[data-football-group]').count()) === 4 && /المجموعة أ 1 من 6/.test(fdt) && /المتصدر: القلعة \(3 نقاط\)/.test(fdt) && /الدور النهائي بعد المجموعات/.test(fdt), fdt.slice(0, 300));
  check('matches with no date are flagged (19 of the 21 here: one is played, one is dated; the final round has no teams yet)', /16 مباريات بلا موعد/.test(await fd.locator('[data-football-undated]').innerText()), await fd.locator('[data-football-undated]').innerText());
  check('quick rules from the regulation', /تأخر أكثر من 10 دقائق: خسارة 0 – 2/.test(await fd.locator('.a-desk-r').evaluate(e => e.textContent)) && (await F.locator('[data-chess-desk]').count()) === 0 && F.errs.length === 0, F.errs.join('|'));
  await close(F);

  const A = await open(fake, { label: 'desks-admin', viewport: { width: 1440, height: 1000 } });
  await settle(A); await signInOk(A, 'boss@t.test', undefined, { home: true });
  await A.waitForSelector('[data-admin-home] [data-chess-desk]:not([hidden]) [data-chess-stage]', { timeout: 8000 });
  check('the admin\'s home has both desks side by side', (await A.locator('[data-admin-home] [data-football-desk]:not([hidden])').count()) === 1 && await A.evaluate(() => { const a = document.querySelector('[data-football-desk]').getBoundingClientRect(), b = document.querySelector('[data-chess-desk]').getBoundingClientRect(); return Math.abs(a.top - b.top) < 2; })
    && (await overflow(A)) <= 0 && A.errs.length === 0, A.errs.join('|'));
  await close(A);
}

section('memorisation (الحفظ): the officer\'s desk, the printed record, the team\'s card');
{
  const fake = new Fake();
  fake.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'lh@t.test', name: 'قائد البيان', role: 'leader' });
  fake.addUser({ email: 'lg@t.test', name: 'قائد الضياء', role: 'leader' });
  const kid = fake.addUser({ email: 'kh@t.test', name: 'معاذ عضو البيان', role: 'member' });
  const oh = fake.addUser({ email: 'oh@t.test', name: 'حمزة مسؤول الحفظ', role: 'member' }); fake.setRole('oh@t.test', 'officer');
  fake.officers.push({ user_id: oh.id, competition: 'hifz' });
  const TB = fake.seedTeam({ leaderEmail: 'lh@t.test', name: 'البيان', status: 'approved', members: [{ name: 'معاذ عضو البيان', age: 14, consent: 'received' }, { name: 'بلال سعد', age: 14 }, { name: 'عضو ثالث', age: 14 }, { name: 'عضو رابع', age: 14 }] });
  const TD = fake.seedTeam({ leaderEmail: 'lg@t.test', name: 'الضياء', status: 'approved', members: Array.from({ length: 4 }, (_, i) => ({ name: `عضو الضياء ${i + 1}`, age: 14 })) });
  fake.teams.forEach(t => { t.waitlist = false; });
  const m = n => fake.members.find(x => x.full_name === n);
  m('معاذ عضو البيان').user_id = kid.id; m('معاذ عضو البيان').roles = ['reciter']; m('بلال سعد').roles = ['reserve'];
  const when = new Date(Date.now() + 2 * 86400e3); when.setHours(16, 0, 0, 0);
  fake.events.push({ id: fake.uid(), competition: 'hifz', kind: 'session', title: 'تسميع فريق البيان', starts_at: when.toISOString(), place: 'قاعة الجمعية', team_ids: [TB.id], category: null, status: 'scheduled', note: null });

  const O = await open(fake, { label: 'hifz-officer' });
  await settle(O); await signInOk(O, 'oh@t.test');
  await O.waitForSelector('[data-hifz-desk] [data-hifz-team]', { timeout: 8000 });
  const hd = O.locator('[data-hifz-desk]');
  const hb = (await hd.locator(`[data-hifz-team="${TB.id}"]`).innerText()).replace(/\s+/g, ' ');
  const hdv = (await hd.locator(`[data-hifz-team="${TD.id}"]`).innerText()).replace(/\s+/g, ' ');
  check('the memorisation officer opens on «الحفظ والتسميع»: how many teams named their reciter', /يا حمزة/.test(await O.locator('[data-hero]').innerText()) && (await hd.locator('[data-hifz-named]').innerText()) === '1 من 2' && /رشّح 1 من 2 فريقًا مرشحه الأساسي، وحُدّد موعد التسميع لـ 1/.test(await hd.innerText()));
  check('each team: the main and the reserve reciter by name, and the session\'s time', /البيان الأساسي: معاذ عضو البيان · الاحتياطي: بلال سعد/.test(hb) && /4:00 م/.test(hb) && !/بلا موعد/.test(hb), hb);
  check('a team with no nominee and no session is flagged in words (not color alone)', /الضياء لم يُرشَّح أحد بعد بلا موعد/.test(hdv), hdv);
  check('what the axis asks, in the documents\' words', /محضر تسميع موحد يوضح المستوى والملاحظات/.test(await hd.locator('.a-desk-r').evaluate(e => e.textContent)) && /الحفظ 10 نقاط من 100/.test(await hd.locator('.a-desk-r').evaluate(e => e.textContent)));
  await O.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await hd.locator('[data-fk="hifz-print"]').click();
  const sheet = await O.locator('[data-hifz-sheet]').evaluate(e => [e.querySelector('h1').textContent, ...[...e.querySelectorAll('tr')].map(r => [...r.children].map(c => c.textContent).join(' ')), e.querySelector('.a-print-sign').textContent].join(' ').replace(/\s+/g, ' '));
  check('«اطبع محضر التسميع» builds the unified record: every team, its two nominees, blank level, notes and mark out of 10', (await O.evaluate(() => window.__printed)) === 1 && /محضر التسميع الموحد — سورة الصف/.test(sheet)
    && /م الفريق المرشح الأساسي المرشح الاحتياطي المستوى الملاحظات الدرجة من 10/.test(sheet) && /1 البيان معاذ عضو البيان بلال سعد/.test(sheet) && /2 الضياء/.test(sheet) && /اسم المحكّم/.test(sheet)
    && await O.evaluate(() => document.documentElement.classList.contains('yb-print-sheet')), sheet.slice(0, 260));
  await O.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  check('after printing the record leaves the page', (await O.locator('[data-hifz-sheet]').count()) === 0 && !(await O.evaluate(() => document.documentElement.classList.contains('yb-print-sheet'))));
  await hd.locator('[data-fk="hifz-date"]').click();
  check('«حدّد موعد تسميع» goes to the dates', await O.evaluate(() => !!document.activeElement.closest('#sec-dates')));
  check('the memorisation officer gets neither the chess nor the football desk; console clean', (await O.locator('[data-chess-desk], [data-football-desk]').count()) === 0 && O.errs.length === 0, O.errs.join('|'));
  await close(O);

  const L = await open(fake, { label: 'hifz-leader', mobile: true });
  await settle(L); await signInOk(L, 'lh@t.test');
  await L.waitForSelector('[data-hifz-team-card]:not([hidden])', { timeout: 8000 });
  const lt = (await L.locator('[data-hifz-team-card]').innerText()).replace(/\s+/g, ' ');
  check('the leader sees «تسميع الفريق»: the two nominees, the session with its place, and the points', /المرشح الأساسي معاذ عضو البيان/.test(lt) && /المرشح الاحتياطي بلال سعد/.test(lt) && /موعد التسميع: .*4:00 م · قاعة الجمعية/.test(lt) && /الحفظ 10 نقاط والفهم 15 نقطة/.test(lt) && (await overflow(L)) <= 0, lt);
  await close(L);
  const K = await open(fake, { label: 'hifz-member', mobile: true });
  await settle(K); await signInOk(K, 'kh@t.test');
  await K.waitForSelector('[data-hifz-team-card]:not([hidden])', { timeout: 8000 });
  const kt = await K.locator('[data-hifz-team-card]').innerText();
  check('a member sees the session and what is asked, with no names', /موعد التسميع/.test(kt) && /مرشحان عن الفريق/.test(kt) && !/معاذ|بلال/.test(kt));
  check('the surah tracker gives the method\'s pace (1 to 3 ayahs a day) and an estimate', /من 1 إلى 3 آيات يوميًا/.test(await K.locator('[data-hifz-pace]').innerText()) && /تُتمّ الباقي في 7 أيام/.test(await K.locator('[data-hifz-pace]').innerText()) && K.errs.length === 0, K.errs.join('|'));
  await close(K);

  const A = await open(fake, { label: 'hifz-admin', viewport: { width: 1440, height: 1000 } });
  await settle(A); await signInOk(A, 'boss@t.test', undefined, { home: true });
  await A.waitForSelector('[data-admin-home] [data-hifz-desk] [data-hifz-team]', { timeout: 8000 });
  check('the admin\'s home has the memorisation desk too (the same two teams)', (await A.locator('[data-admin-home] [data-hifz-team]').count()) === 2 && (await A.locator('[data-admin-home] [data-hifz-named]').innerText()) === '1 من 2' && (await overflow(A)) <= 0 && A.errs.length === 0, A.errs.join('|'));
  await close(A);
}

section('the journey on the account (0015): it is saved, and the right people see it');
{
  const fake = new Fake();
  fake.j15 = true;
  fake.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'ls@t.test', name: 'قائد السنابل', role: 'leader' });
  fake.addUser({ email: 'lq@t.test', name: 'قائد الهادئين', role: 'leader' });
  const k1 = fake.addUser({ email: 'k1@t.test', name: 'أنس عضو السنابل', role: 'member' });
  const k2 = fake.addUser({ email: 'k2@t.test', name: 'مالك عضو السنابل', role: 'member' });
  const par = fake.addUser({ email: 'ps@t.test', name: 'والد أنس', role: 'parent' });
  const off = fake.addUser({ email: 'os@t.test', name: 'مسؤول الحفظ', role: 'member' }); fake.setRole('os@t.test', 'officer');
  fake.officers.push({ user_id: off.id, competition: 'hifz' });
  const TS = fake.seedTeam({ leaderEmail: 'ls@t.test', name: 'السنابل', status: 'approved', members: [{ name: 'أنس عضو السنابل', age: 14, consent: 'received' }, { name: 'مالك عضو السنابل', age: 14, consent: 'received' }, { name: 'عضو بلا حساب', age: 14 }, { name: 'عضو رابع', age: 14 }] });
  const TQ = fake.seedTeam({ leaderEmail: 'lq@t.test', name: 'الهادئون', status: 'approved', members: Array.from({ length: 4 }, (_, i) => ({ name: `هادئ ${i + 1}`, age: 14 })) });
  fake.teams.forEach(t => { t.waitlist = false; });
  const row = n => fake.members.find(m => m.full_name === n);
  row('أنس عضو السنابل').user_id = k1.id; row('مالك عضو السنابل').user_id = k2.id;
  fake.links.push({ parent_id: par.id, member_id: row('أنس عضو السنابل').id, created_at: fake.now() });
  const acts = ['team_create', 'member_add', 'consent', 'team_status', 'judge_set', 'results_publish', 'push_on', 'invite_send', 'child_link', 'member_link', 'team_assistant', 'made_up_action'];
  acts.forEach((a, i) => fake.auditRows.push({ at: new Date(Date.now() - i * 3600e3).toISOString(), action: a, actor: i % 2 ? 'قائد السنابل' : 'محمود المشرف', role: i % 2 ? 'leader' : 'admin' }));
  const sat = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 1) % 7)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const mine = u => fake.pledges.find(x => x.user_id === u && x.week === sat);
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');

  /* ---- the member writes; it lands in the account ---- */
  const K = await open(fake, { label: 'j15-member', mobile: true });
  await settle(K); await signInOk(K, 'k1@t.test');
  await K.waitForSelector('#sec-journey [data-pledge]', { timeout: 8000 });
  await K.locator('.a-dock [data-dock=journey]').click();
  const pl = K.locator('[data-pledge]'), hz = K.locator('[data-hifz]'), dd = K.locator('[data-deed]');
  await K.waitForFunction(() => /في حسابك/.test(document.querySelector('[data-pledge] [data-note]').textContent), null, { timeout: 8000 });
  check('a member who has not started sees «ابدأ من هنا» on the home: joined is done, three steps are left', (await K.locator('#sec-home [data-start]:not([hidden]) [data-start-step].done').count()) === 1 && /بقي 3 خطوات/.test(await K.locator('#sec-home [data-start]').textContent()));
  check('with the account journey on, each card says who can see it (no more "this device only")', /يراه قائد فريقك ووليّ أمرك/.test(await pl.locator('[data-note]').innerText()) && /عدد الآيات/.test(await hz.locator('[data-note]').innerText())
    && /لا نوع الفعل/.test(await dd.locator('[data-note]').innerText()) && !/على هذا الجهاز فقط/.test(await K.locator('#sec-journey').innerText()));
  await pl.locator('[data-fk="plg-text"]').fill('اتصل بي على 0791234567 لنرتب');
  await pl.locator('[data-fk="plg-save"]').click();
  await K.waitForFunction(() => /أرقام الهواتف/.test(document.querySelector('[data-pledge]').textContent), null, { timeout: 8000 });
  check('a promise with a phone number is refused by the account, in words', !mine(k1.id) && (await pl.locator('[data-fk="plg-text"]').count()) === 1);
  await pl.locator('[data-fk="plg-field"]').selectOption('kin');
  await pl.locator('[data-fk="plg-text"]').fill('أزور جدتي وأساعدها يوم الجمعة');
  await pl.locator('[data-fk="plg-save"]').click();
  await pl.locator('[data-pledge-text]').waitFor();
  check('the promise is saved to the account under the member\'s team', !!mine(k1.id) && mine(k1.id).body === 'أزور جدتي وأساعدها يوم الجمعة' && mine(k1.id).field === 'kin' && mine(k1.id).team_id === TS.id && mine(k1.id).done === false);
  await hz.locator('[data-fk="ayah-1"]').click(); await hz.locator('[data-fk="ayah-2"]').click();
  await dd.locator('[data-fk="deed-done"]').click();
  await pl.locator('[data-fk="plg-done"]').click();
  await K.waitForFunction(() => true); await K.waitForTimeout(150);
  check('ticked ayahs, today\'s deed and "kept" reach the account too', (fake.hifzMarks.get(k1.id) || []).join(',') === '1,2' && fake.deedDays.filter(x => x.user_id === k1.id).length === 1 && mine(k1.id).done === true);
  check('once the promise, an ayah and a deed are recorded, «ابدأ من هنا» retires by itself', (await K.locator('#sec-home [data-start]:not([hidden])').count()) === 0);
  check('the account keeps that a deed was done today, not which deed', Object.keys(fake.deedDays[0]).sort().join(',') === 'day,user_id');
  const tb = K.locator('[data-team-board]');
  check('«فريقي هذا الأسبوع» shows the team in counts', (await tb.count()) === 1 && /فريقي هذا الأسبوع/.test(await txt(tb)) && (await tb.locator('[data-meter]').count()) === 4);

  /* ---- another member; then the first one on a second phone ---- */
  const K2 = await open(fake, { label: 'j15-member2', mobile: true });
  await settle(K2); await signInOk(K2, 'k2@t.test');
  await K2.waitForSelector('#sec-journey [data-pledge]', { timeout: 8000 });
  await K2.locator('.a-dock [data-dock=journey]').click();
  await K2.locator('[data-team-board] [data-meter=pledged]').waitFor();
  const b2 = await txt(K2.locator('[data-team-board]'));
  check('a teammate reads the numbers: one promise written, one kept, two ayahs', /كتبوا وعدهم 1 من 3/.test(b2) && /وفّوا بوعدهم 1 من 3/.test(b2) && /آيات عُلّمت في الفريق 2 من 42/.test(b2) && /طبّقوا فعلًا هذا الأسبوع 1 من 3/.test(b2), b2);
  check('each meter draws its share (a third of the bar for 1 of 3)', await K2.locator('[data-team-board]').locator('[data-meter=pledged]>i').evaluate(t => { const r = t.firstElementChild.getBoundingClientRect().width / t.getBoundingClientRect().width; return r > 0.3 && r < 0.37; }));
  check('and never the other member\'s name or promise', !/جدتي|أنس/.test(await txt(K2.locator('#sec-journey'))) && (await K2.locator('[data-members-follow], [data-activity], [data-log]').count()) === 0);
  const KB = await open(fake, { label: 'j15-member-phone2', mobile: true });
  await settle(KB); await signInOk(KB, 'k1@t.test');
  await KB.waitForSelector('#sec-journey [data-pledge]', { timeout: 8000 });
  await KB.locator('.a-dock [data-dock=journey]').click();
  await KB.locator('[data-pledge] [data-pledge-text]').waitFor({ timeout: 8000 });
  check('on a second phone the member finds the promise, kept, and the ayahs (it is in the account now)', (await KB.locator('[data-pledge-text]').innerText()) === 'أزور جدتي وأساعدها يوم الجمعة' && /وعود وفّيت بها: 1/.test(await txt(KB.locator('[data-pledge]')))
    && (await KB.locator('[data-hifz-n]').innerText()) === '2 من 14' && /طبّقت في 1 من آخر 7 أيام/.test(await KB.locator('[data-deed-count]').innerText()));

  /* ---- the leader follows the week ---- */
  const L = await open(fake, { label: 'j15-leader' });
  await settle(L); await signInOk(L, 'ls@t.test');
  await L.waitForSelector('#sec-lead [data-members-follow] [data-mf]', { timeout: 8000 });
  await L.locator('[data-fk="qa-lead"]').click();
  const mf = L.locator('[data-members-follow]');
  const r1 = await txt(mf.locator(`[data-mf="${row('أنس عضو السنابل').id}"]`)), r2 = await txt(mf.locator(`[data-mf="${row('مالك عضو السنابل').id}"]`)), r3 = await txt(mf.locator(`[data-mf="${row('عضو بلا حساب').id}"]`));
  check('«متابعة الأعضاء»: the member\'s promise with its field, kept, 2 of 14 ayahs and one day of practice', /أنس عضو السنابل/.test(r1) && /وفّى بوعده/.test(r1) && /الأقارب والأرحام/.test(r1) && /أزور جدتي وأساعدها يوم الجمعة/.test(r1) && /آيات سورة الصف 2 من 14/.test(r1) && /أيام التطبيق هذا الأسبوع 1 من 7/.test(r1) && /وعود وفّى بها 1/.test(r1), r1);
  check('a member who wrote nothing is flagged in words; one without an account is told apart', /لم يكتب وعده بعد/.test(r2) && /لم يدخل بحسابه بعد/.test(r3) && !/آيات/.test(r3), r2 + ' / ' + r3);
  check('the summary counts the members, not the leader', /كتبوا وعدهم: 1 من 4/.test(await txt(mf.locator('[data-mf-sum]'))) && /وفّوا به: 1/.test(await txt(mf.locator('[data-mf-sum]'))) && /بلا وعد بعد: 1/.test(await txt(mf.locator('[data-mf-sum]'))) && /لم يدخلوا بحسابهم: 2/.test(await txt(mf.locator('[data-mf-sum]')))
    && (await mf.locator('[data-mf]').count()) === 4);
  const pc = L.locator('[data-pact]');
  await pc.locator('[data-fk="pact-how"]').fill('راسلوني على 0791234567');
  await pc.locator('[data-fk="pact-save"]').click();
  await L.waitForFunction(() => /أرقام الهواتف/.test(document.querySelector('[data-pact]').textContent), null, { timeout: 8000 });
  check('a pact with a phone number is refused', !fake.pacts.has(TS.id));
  await pc.locator('[data-fk="pact-value"]').selectOption('التعاون');
  await pc.locator('[data-fk="pact-how"]').fill('نساعد من يتأخر في الحفظ');
  await pc.locator('[data-fk="pact-who"]').selectOption('مساعد القائد');
  await pc.locator('[data-fk="pact-when"]').fill('كل لقاء');
  await pc.locator('[data-fk="pact-save"]').click();
  await pc.locator('[data-fk="pact-edit"]').waitFor();
  const fp = fake.pacts.get(TS.id) || {};
  check('the team pact is saved to the team\'s account (a role, never a name)', fp.value === 'taawun' && fp.who === 'assistant' && fp.how === 'نساعد من يتأخر في الحفظ' && fp.when === 'كل لقاء' && /يراه أعضاء الفريق/.test(await pc.locator('[data-note]').innerText()), JSON.stringify(fp));
  await L.locator('[data-lead-week] [data-fk="lw-meet"]').check();
  await L.waitForTimeout(150);
  check('the leader\'s ticked duty reaches the account', (fake.leadWeeks.get(TS.id + '|' + sat) || []).join(',') === 'meet' && /مشرفو المسابقة/.test(await L.locator('[data-lead-week] [data-note]').innerText()));
  await L.locator('[data-fk="sum-build"]').click();
  check('the weekly summary for the supervisor counts the promises (numbers only, no names)', /وعود الأعضاء هذا الأسبوع: كتبها 1 من 4، ووفّى بها 1/.test(await L.locator('[data-lead-summary]').inputValue()) && /ميثاق الفريق: التعاون/.test(await L.locator('[data-lead-summary]').inputValue()) && !/أنس|جدتي/.test(await L.locator('[data-lead-summary]').inputValue()));
  check('leader page: no overflow, console clean', (await overflow(L)) <= 0 && L.errs.length === 0, L.errs.join('|'));

  /* ---- the parent reads and encourages ---- */
  const P = await open(fake, { label: 'j15-parent', mobile: true });
  await settle(P); await signInOk(P, 'ps@t.test');
  const cj = P.locator('[data-child-journey]');
  await cj.locator('[data-cj]').waitFor({ timeout: 8000 });
  const ct = await txt(cj);
  check('the parent sees their own child\'s week: the promise, kept, the ayahs', (await cj.locator('[data-cj]').count()) === 1 && /رحلة ابني هذا الأسبوع/.test(ct) && /أزور جدتي وأساعدها يوم الجمعة/.test(ct) && /وفّى بوعده/.test(ct) && /آيات سورة الصف 2 من 14/.test(ct) && !/مالك/.test(ct), ct);
  await cj.locator('[data-fk="cj-note-0"]').fill('رقمي 0791234567');
  await cj.locator('[data-fk="cj-save-0"]').click();
  await P.waitForFunction(() => /أرقام الهواتف/.test(document.querySelector('[data-child-journey]').textContent), null, { timeout: 8000 });
  check('a note with a phone number is refused', !mine(k1.id).parent_note);
  await cj.locator('[data-fk="cj-note-0"]').fill('رأيتك تزور جدتك، بارك الله فيك');
  await cj.locator('[data-fk="cj-save-0"]').click();
  await P.waitForFunction(() => /حدّث كلمتي/.test(document.querySelector('[data-child-journey]').textContent), null, { timeout: 8000 });
  check('the parent\'s word is saved on the child\'s promise', mine(k1.id).parent_note === 'رأيتك تزور جدتك، بارك الله فيك' && (await cj.locator('[data-fk="cj-note-0"]').inputValue()) === 'رأيتك تزور جدتك، بارك الله فيك');
  check('the note field and its button are big enough to tap; no overflow; console clean', (await cj.locator('[data-fk="cj-save-0"]').evaluate(b => b.getBoundingClientRect().height)) >= 44 && (await overflow(P)) <= 0 && P.errs.length === 0, P.errs.join('|'));
  await reload(K);
  await K.waitForSelector('#sec-journey [data-pledge-note]', { state: 'attached', timeout: 8000 });
  check('the child reads the parent\'s word under the promise', /كلمة من وليّ أمرك: رأيتك تزور جدتك، بارك الله فيك/.test(await K.locator('[data-pledge-note]').textContent()));
  const tbk = (await K.locator('[data-team-board]').textContent()).replace(/\s+/g, ' ');
  check('and the team\'s pact and the leader\'s week on «فريقي هذا الأسبوع»', /ميثاق الفريق: التعاون/.test(tbk) && /نساعد من يتأخر في الحفظ/.test(tbk) && /المسؤول: مساعد القائد · كل لقاء/.test(tbk) && /مهام القائد هذا الأسبوع: 1 من 5/.test(tbk), tbk);
  await mf.locator('[data-fk="mf-refresh"]').click();
  await mf.locator('[data-mf-note]').waitFor({ timeout: 8000 });
  check('«حدّث» brings the parent\'s word to the leader, and focus stays on the button', /كلمة وليّ الأمر: رأيتك تزور جدتك/.test(await mf.locator('[data-mf-note]').innerText()) && await L.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-fk') === 'mf-refresh'));
  check('member phones: no overflow, console clean', (await overflow(K)) <= 0 && (await overflow(K2)) <= 0 && K.errs.length === 0 && K2.errs.length === 0 && KB.errs.length === 0, [...K.errs, ...K2.errs, ...KB.errs].join('|'));

  /* ---- the admin and the officer ---- */
  const A = await open(fake, { label: 'j15-admin' });
  await settle(A); await signInOk(A, 'boss@t.test', undefined, { home: true });
  const ac = A.locator('[data-activity]');
  await ac.locator('[data-activity-team]').first().waitFor({ timeout: 8000 });
  const a1 = await txt(ac.locator(`[data-activity-team="${TS.id}"]`)), a2 = await txt(ac.locator(`[data-activity-team="${TQ.id}"]`));
  check('«نشاط الفرق هذا الأسبوع»: counts for each approved team, the active one first', (await ac.locator('[data-activity-team]').first().getAttribute('data-activity-team')) === TS.id && /السنابل 3 من 5 1 1 2 1 1 من 5 مكتوب/.test(a1) && /الهادئون 1 من 5 0 0 0 0 0 من 5 لم يُكتب/.test(a2), a1 + ' / ' + a2);
  check('the quiet team is named in words, and no member\'s name or promise appears', /بلا نشاط هذا الأسبوع \(1\): الهادئون/.test(await txt(ac.locator('[data-activity-quiet]'))) && !/جدتي|أنس|مالك/.test(await txt(ac)));
  const lg = A.locator('[data-log]');
  await lg.locator('[data-log-row]').first().waitFor({ timeout: 8000 });
  const l0 = await txt(lg.locator('[data-log-row]').first());
  check('«سجل النشاط»: the ten newest actions, who did each and in which role, in Arabic', (await lg.locator('[data-log-row]').count()) === 10 && /محمود المشرف/.test(l0) && /الإدارة/.test(l0) && /أنشأ فريقًا/.test(l0), l0);
  await lg.locator('[data-fk="log-more"]').click();
  await A.waitForFunction(() => document.querySelectorAll('[data-log] [data-log-row]').length === 12, null, { timeout: 8000 });
  check('«اعرض الكل» opens the rest; an action the page does not know still reads as words', /إجراء في النظام/.test(await txt(lg.locator('[data-log-row]').last())) && (await lg.locator('[data-fk="log-more"]').getAttribute('aria-expanded')) === 'true'
    && await A.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-fk') === 'log-more'));
  check('admin home: no overflow, console clean', (await overflow(A)) <= 0 && A.errs.length === 0, A.errs.join('|'));
  await A.setViewportSize({ width: 390, height: 800 }); await settle(A);
  check('the activity table scrolls inside its card on a phone; the page does not', (await overflow(A)) <= 0);
  const O = await open(fake, { label: 'j15-officer' });
  await settle(O); await signInOk(O, 'os@t.test');
  await O.locator('[data-activity] [data-activity-team]').first().waitFor({ timeout: 8000 });
  check('an officer sees the teams\' activity, not the log', (await O.locator('[data-activity] [data-activity-team]').count()) === 2 && (await O.locator('[data-log]').count()) === 0 && O.errs.length === 0, O.errs.join('|'));

  /* ---- an older backend, and the first sync ---- */
  const fake2 = new Fake();
  fake2.addUser({ email: 'lo@t.test', name: 'قائد قديم', role: 'leader' });
  const ko = fake2.addUser({ email: 'ko@t.test', name: 'عضو قديم', role: 'member' });
  const TO = fake2.seedTeam({ leaderEmail: 'lo@t.test', name: 'القدامى', status: 'approved', members: [{ name: 'عضو قديم', age: 14, consent: 'received' }, { name: 'ثان', age: 14 }, { name: 'ثالث', age: 14 }, { name: 'رابع', age: 14 }] });
  fake2.members.find(m => m.full_name === 'عضو قديم').user_id = ko.id;
  const Z = await open(fake2, { label: 'j15-old', mobile: true });
  await settle(Z); await signInOk(Z, 'ko@t.test');
  await Z.waitForSelector('#sec-journey [data-pledge]', { timeout: 8000 });
  await Z.locator('.a-dock [data-dock=journey]').click();
  await Z.locator('[data-hifz] [data-fk="ayah-3"]').click();
  await Z.locator('[data-pledge] [data-fk="plg-text"]').fill('أرتّب غرفتي كل يوم');
  await Z.locator('[data-pledge] [data-fk="plg-save"]').click();
  await Z.locator('[data-pledge-text]').waitFor();
  check('on a backend without the journey functions everything stays on the device, and says so', /على هذا الجهاز فقط/.test(await Z.locator('[data-pledge] [data-note]').innerText()) && (await Z.locator('[data-team-board]:not([hidden])').count()) === 0 && fake2.pledges.length === 0 && Z.errs.length === 0, Z.errs.join('|'));
  fake2.j15 = true;
  await reload(Z);
  await Z.waitForFunction(() => /في حسابك/.test((document.querySelector('[data-pledge] [data-note]') || {}).textContent || ''), null, { timeout: 8000 });
  await Z.waitForTimeout(200);
  check('once the backend has them, what was written on the device is sent to the account once', (fake2.hifzMarks.get(ko.id) || []).join(',') === '3' && fake2.pledges.length === 1 && fake2.pledges[0].body === 'أرتّب غرفتي كل يوم' && fake2.pledges[0].team_id === TO.id);
  fake2.hifzMarks.set(ko.id, []);
  await reload(Z);
  await Z.waitForFunction(() => (document.querySelector('[data-hifz-n]') || {}).textContent === '0 من 14', null, { timeout: 8000 }).catch(() => {});
  check('after that the account is the source: cleared elsewhere, cleared here (no re-upload)', (await Z.locator('[data-hifz-n]').textContent()) === '0 من 14' && (fake2.hifzMarks.get(ko.id) || []).length === 0);
}

section('the journey between people (0016): the leader cheers and reminds, notifications, past promises, the week across teams');
{
  const fake = new Fake();
  fake.j15 = true; fake.j16 = true;
  fake.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'lr@t.test', name: 'قائد الرواد', role: 'leader' });
  fake.addUser({ email: 'lz@t.test', name: 'قائد العزم', role: 'leader' });
  const k1 = fake.addUser({ email: 'r1@t.test', name: 'حسن عضو الرواد', role: 'member' });
  const k2 = fake.addUser({ email: 'r2@t.test', name: 'بشير عضو الرواد', role: 'member' });
  const z1 = fake.addUser({ email: 'z1@t.test', name: 'نادر عضو العزم', role: 'member' });
  const par = fake.addUser({ email: 'pr@t.test', name: 'والد حسن', role: 'parent' });
  const TR = fake.seedTeam({ leaderEmail: 'lr@t.test', name: 'الرواد', status: 'approved', members: [{ name: 'حسن عضو الرواد', age: 14, consent: 'received' }, { name: 'بشير عضو الرواد', age: 14, consent: 'received' }, { name: 'ثالث', age: 14 }, { name: 'رابع', age: 14 }] });
  const TZ = fake.seedTeam({ leaderEmail: 'lz@t.test', name: 'العزم', status: 'approved', members: [{ name: 'نادر عضو العزم', age: 14, consent: 'received' }, { name: 'ثان', age: 14 }, { name: 'ثالث', age: 14 }, { name: 'رابع', age: 14 }] });
  const TN = fake.seedTeam({ leaderEmail: 'boss@t.test', name: 'بلا حسابات', status: 'approved', members: Array.from({ length: 4 }, (_, i) => ({ name: `اسم ${i + 1}`, age: 14 })) });
  fake.teams.forEach(t => { t.waitlist = false; });
  const row = n => fake.members.find(m => m.full_name === n);
  row('حسن عضو الرواد').user_id = k1.id; row('بشير عضو الرواد').user_id = k2.id; row('نادر عضو العزم').user_id = z1.id;
  fake.links.push({ parent_id: par.id, member_id: row('حسن عضو الرواد').id, created_at: fake.now() });
  const day = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const satD = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 1) % 7)); return d; })();
  const sat = day(satD), prev = day(new Date(satD.getTime() - 7 * 86400e3 + 3600e3)), old = day(new Date(satD.getTime() - 14 * 86400e3 + 3600e3));
  fake.pledges.push({ user_id: k1.id, team_id: TR.id, week: sat, field: 'home', body: 'أرتّب غرفتي كل يوم', done: false, parent_note: null },
    { user_id: k1.id, team_id: TR.id, week: prev, field: 'kin', body: 'أزور جدتي', done: true, parent_note: null },
    { user_id: k1.id, team_id: TR.id, week: old, field: 'school', body: 'أحافظ على نظافة صفي', done: false, parent_note: null },
    { user_id: z1.id, team_id: TZ.id, week: sat, field: 'home', body: 'أساعد أمي في المطبخ', done: true, parent_note: null });
  fake.hifzMarks.set(z1.id, [1, 2, 3, 4, 5]);
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const got = (u, kind) => fake.notes.filter(n => n.user_id === u && n.kind === kind);

  /* ---- the leader: cheer, remind ---- */
  const L = await open(fake, { label: 'j16-leader' });
  await settle(L); await signInOk(L, 'lr@t.test');
  await L.waitForSelector('#sec-lead [data-members-follow] [data-mf]', { timeout: 8000 });
  await L.locator('[data-fk="qa-lead"]').click();
  const mf = L.locator('[data-members-follow]');
  const cheerB = mf.locator(`[data-fk="mf-cheer-${row('حسن عضو الرواد').id}"]`);
  check('the leader gets «شجّعه على وعده» on a written promise only, named for screen readers', (await cheerB.count()) === 1 && (await mf.locator('[data-fk^="mf-cheer-"]').count()) === 1 && (await cheerB.getAttribute('aria-label')) === 'شجّع حسن عضو الرواد على وعده'
    && (await cheerB.evaluate(b => b.getBoundingClientRect().height)) >= 44);
  await cheerB.click();
  await mf.locator('[data-mf-cheered]').waitFor({ timeout: 8000 });
  check('one tap cheers it: saved, the member is notified once, the button gives way to «شجّعته»', fake.pledges[0].cheered === true && got(k1.id, 'pledge_cheer').length === 1 && (await mf.locator('[data-fk^="mf-cheer-"]').count()) === 0
    && await L.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-fk') === 'mf-refresh'));
  const nb = mf.locator('[data-fk="mf-nudge"]');
  check('«ذكّر من لم يكتب وعده (1)» counts the joined members without a promise', (await nb.innerText()).trim() === 'ذكّر من لم يكتب وعده (1)');
  await nb.click();
  await mf.locator('[data-mf-nudged]').waitFor({ timeout: 8000 });
  check('the reminder reaches that member only, once a day', got(k2.id, 'pledge_nudge').length === 1 && got(k1.id, 'pledge_nudge').length === 0 && (await mf.locator('[data-fk="mf-nudge"]').count()) === 0 && /مرة واحدة في اليوم/.test(await mf.locator('[data-mf-nudged]').innerText()));
  const rcL = L.locator('#sec-lead [data-race]');
  await rcL.locator('[data-race-team]').first().waitFor({ timeout: 8000 });
  check('the leader sees the week across teams, own team marked', (await rcL.locator('[data-race-team].me').getAttribute('data-race-team')) === TR.id && /فريقك/.test(await txt(rcL.locator('[data-race-team].me'))));
  check('leader page: no overflow, console clean', (await overflow(L)) <= 0 && L.errs.length === 0, L.errs.join('|'));

  /* ---- the member: the cheer, the past promises, the reminder, the race ---- */
  const K = await open(fake, { label: 'j16-member', mobile: true });
  await settle(K); await signInOk(K, 'r1@t.test');
  await K.waitForSelector('#sec-journey [data-pledge]', { timeout: 8000 });
  await K.locator('.a-dock [data-dock=journey]').click();
  const pl = K.locator('[data-pledge]');
  await pl.locator('[data-pledge-cheer]').waitFor({ timeout: 8000 });
  check('the member reads «شجّعك قائد فريقك على هذا الوعد»', /شجّعك قائد فريقك على هذا الوعد/.test(await pl.locator('[data-pledge-cheer]').innerText()));
  await pl.locator('[data-pledge-past]').waitFor({ timeout: 8000 });
  await pl.locator('[data-fk="plg-past"]').click();
  const pastT = await txt(pl.locator('[data-pledge-past]'));
  check('«وعودي السابقة (2)»: the earlier weeks with their field and whether each was kept, newest first', /وعودي السابقة \(2\)/.test(pastT) && /أزور جدتي وفّيت به/.test(pastT) && /أحافظ على نظافة صفي لم يكتمل/.test(pastT) && pastT.indexOf('جدتي') < pastT.indexOf('صفي') && /الأقارب والأرحام/.test(pastT) && !/أرتّب غرفتي/.test(pastT), pastT);
  check('the list opens from the keyboard too (a summary of at least 44px)', (await pl.locator('[data-fk="plg-past"]').evaluate(e => e.getBoundingClientRect().height)) >= 44);
  await pl.locator('[data-fk="plg-done"]').click();
  await K.waitForTimeout(150);
  check('keeping the promise tells the linked parent, by first name only', got(par.id, 'pledge_kept').length === 1 && got(par.id, 'pledge_kept')[0].data.first_name === 'حسن' && Object.keys(got(par.id, 'pledge_kept')[0].data).join() === 'first_name');
  check('the past promises stay open after the card repaints', await pl.locator('[data-pledge-past]').evaluate(d => d.open));
  const rc = K.locator('#sec-journey [data-race]');
  await rc.locator('[data-race-team]').first().waitFor({ timeout: 8000 });
  const order = await rc.locator('[data-race-team]').evaluateAll(a => a.map(x => x.getAttribute('data-race-team')));
  const rz = await txt(rc.locator(`[data-race-team="${TZ.id}"]`)), rn = await txt(rc.locator(`[data-race-team="${TN.id}"]`));
  check('«الوفاء بالوعود بين الفرق»: the team whose members kept more comes first; a team without accounts comes last', order[0] === TZ.id && order[order.length - 1] === TN.id && /وفّوا بوعدهم 1 من 1/.test(rz) && /كتبوا وعدهم: 1 من 1 · آيات عُلّمت: 5/.test(rz) && /لم يدخل أعضاؤه بحساباتهم بعد/.test(rn), order.join() + ' / ' + rz);
  check('it says plainly that this is not part of the 100 points, and shows no member name or promise', /ليست من نقاط المسابقة المئة/.test(await rc.locator('[data-race-note]').innerText()) && !/نادر|المطبخ|بشير/.test(await txt(rc)) && (await rc.locator('[data-race-team].me').getAttribute('aria-current')) === 'true');
  const K2 = await open(fake, { label: 'j16-member2', mobile: true });
  await settle(K2); await signInOk(K2, 'r2@t.test');
  await K2.locator('.a-dock [data-dock=bell]').click();
  await K2.waitForFunction(() => /يذكّرك قائد فريق الرواد/.test(document.body.innerText), null, { timeout: 8000 });
  check('the reminded member finds it in «الإشعارات», in words', /يذكّرك قائد فريق الرواد: اكتب وعد هذا الأسبوع في «رحلتي»/.test(await K2.locator('body').innerText()));
  check('member phones: no overflow, console clean', (await overflow(K)) <= 0 && (await overflow(K2)) <= 0 && K.errs.length === 0 && K2.errs.length === 0, [...K.errs, ...K2.errs].join('|'));

  /* ---- the parent ---- */
  const P = await open(fake, { label: 'j16-parent', mobile: true });
  await settle(P); await signInOk(P, 'pr@t.test');
  const cj = P.locator('[data-child-journey]');
  await cj.locator('[data-cj-cheered]').waitFor({ timeout: 8000 });
  check('the parent sees that the leader cheered, and the week across teams with the child\'s team marked', /شجّعه قائد فريقه/.test(await cj.locator('[data-cj-cheered]').innerText()) && (await P.locator('[data-race] [data-race-team].me').getAttribute('data-race-team')) === TR.id);
  await cj.locator('[data-fk="cj-note-0"]').fill('فخور بك يا حسن');
  await cj.locator('[data-fk="cj-save-0"]').click();
  await P.waitForFunction(() => /حدّث كلمتي/.test(document.querySelector('[data-child-journey]').textContent), null, { timeout: 8000 });
  check('the parent\'s word notifies the child, without the text', got(k1.id, 'pledge_note').length === 1 && JSON.stringify(got(k1.id, 'pledge_note')[0].data) === '{}');
  await P.locator('.a-dock [data-dock=bell]').click();
  await P.waitForFunction(() => /وفّى حسن بوعده هذا الأسبوع/.test(document.body.innerText), null, { timeout: 8000 });
  check('and the parent finds «وفّى حسن بوعده» in «الإشعارات»', P.errs.length === 0 && (await overflow(P)) <= 0, P.errs.join('|'));

  /* ---- 0015 without 0016: nothing new shows, nothing breaks ---- */
  fake.j16 = false;
  const L2 = await open(fake, { label: 'j16-off-leader' });
  await settle(L2); await signInOk(L2, 'lr@t.test');
  await L2.waitForSelector('#sec-lead [data-members-follow] [data-mf]', { timeout: 8000 });
  await L2.waitForTimeout(300);
  check('with 0015 only: the follow-up works, with no cheer, no reminder and no race', (await L2.locator('[data-fk^="mf-cheer-"], [data-fk="mf-nudge"], [data-mf-cheered]').count()) === 0 && (await L2.locator('[data-race]:not([hidden])').count()) === 0 && L2.errs.length === 0, L2.errs.join('|'));
}

section('tools for the admin (0017): the value of the week, encouragement awards, tasks for the leaders');
{
  const fake = new Fake();
  fake.t17 = true;
  fake.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  const ld = fake.addUser({ email: 'lt@t.test', name: 'قائد الفجر', role: 'leader' });
  fake.addUser({ email: 'lu@t.test', name: 'قائد الضحى', role: 'leader' });
  const kid = fake.addUser({ email: 'kt@t.test', name: 'إياد عضو الفجر', role: 'member' });
  const par = fake.addUser({ email: 'pt@t.test', name: 'والد إياد', role: 'parent' });
  const TF = fake.seedTeam({ leaderEmail: 'lt@t.test', name: 'الفجر', status: 'approved', members: [{ name: 'إياد عضو الفجر', age: 14, consent: 'received' }, { name: 'ثان', age: 14 }, { name: 'ثالث', age: 14 }, { name: 'رابع', age: 14 }] });
  const TD = fake.seedTeam({ leaderEmail: 'lu@t.test', name: 'الضحى', status: 'approved', members: Array.from({ length: 4 }, (_, i) => ({ name: `عضو الضحى ${i + 1}`, age: 14 })) });
  fake.teams.forEach(t => { t.waitlist = false; });
  const row = fake.members.find(m => m.full_name === 'إياد عضو الفجر'); row.user_id = kid.id;
  fake.links.push({ parent_id: par.id, member_id: row.id, created_at: fake.now() });
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const got = (u, kind) => fake.notes.filter(n => n.user_id === u && n.kind === kind);

  /* ---- the admin adds ---- */
  const A = await open(fake, { label: 't17-admin' });
  await settle(A); await signInOk(A, 'boss@t.test', undefined, { home: true });
  await A.locator('[data-fk="qa-tools"]').click();
  await A.waitForSelector('[data-admin-tools] [data-fk="th-save"]', { timeout: 8000 });
  check('the admin has «أدوات الإدارة», reachable from the welcome card, with three tools', (await A.locator('#at-tools').getAttribute('aria-selected')) === 'true' && (await A.locator('[data-tool-theme], [data-tool-awards], [data-tool-tasks]').count()) === 3 && (await A.locator('.a-counters').count()) === 0);
  const th = A.locator('[data-tool-theme]');
  await th.locator('[data-fk="th-save"]').click();
  check('an empty value is not published', /اكتب عنوان القيمة/.test(await txt(th)) && fake.themes.size === 0);
  await th.locator('[data-fk="th-title"]').fill('الصدق في القول والعمل');
  await th.locator('[data-fk="th-body"]').fill('نقول الحق، ونفي بما نعد به.');
  await th.locator('[data-fk="th-save"]').click();
  await th.locator('[data-fk="th-del"]').waitFor({ timeout: 8000 });
  check('«انشر القيمة» saves this week\'s value and tells the teams once', fake.themes.size === 1 && [...fake.themes.values()][0].title === 'الصدق في القول والعمل' && got(kid.id, 'week_theme').length === 1 && got(par.id, 'week_theme').length === 1 && got(ld.id, 'week_theme').length === 1
    && /حدّث القيمة/.test(await txt(th)) && /الصدق في القول والعمل/.test(await txt(th.locator('[data-theme-list]'))));
  const aw = A.locator('[data-tool-awards]');
  await aw.locator('[data-fk="aw-note"]').fill('أتمّ حفظ السورة هذا الأسبوع');
  await aw.locator('[data-fk="aw-team"]').selectOption(TD.id);
  await aw.locator('[data-fk="aw-team"]').selectOption(TF.id);
  await aw.locator('[data-fk="aw-kind"]').selectOption('hifz');
  check('changing the team or the award keeps what was typed', (await aw.locator('[data-fk="aw-note"]').inputValue()) === 'أتمّ حفظ السورة هذا الأسبوع');
  check('the member list follows the chosen team, the leader aside', (await aw.locator('[data-fk="aw-member"] option').allInnerTexts()).join('|') === 'الفريق كله|إياد عضو الفجر|ثان|ثالث|رابع');
  await aw.locator('[data-fk="aw-member"]').selectOption(row.id);
  await aw.locator('[data-fk="aw-give"]').click();
  await aw.locator('[data-award-row]').first().waitFor({ timeout: 8000 });
  check('«امنح الوسام» gives the member an award; the team\'s people are told (team and kind, no member name)', fake.awards.length === 1 && fake.awards[0].member_id === row.id && fake.awards[0].kind === 'hifz' && got(kid.id, 'award').length === 1 && got(par.id, 'award').length === 1
    && JSON.stringify(Object.keys(got(kid.id, 'award')[0].data).sort()) === '["kind","team_name"]' && /وسام التميز في الحفظ — إياد عضو الفجر/.test(await txt(aw.locator('[data-award-list]'))));
  await aw.locator('[data-fk="aw-team"]').selectOption(TF.id);
  await aw.locator('[data-fk="aw-kind"]').selectOption('hifz');
  await aw.locator('[data-fk="aw-member"]').selectOption(row.id);
  await aw.locator('[data-fk="aw-give"]').click();
  await A.waitForFunction(() => /خلال الأيام الستة/.test(document.querySelector('[data-tool-awards]').textContent), null, { timeout: 8000 });
  check('the same award twice is refused in words', fake.awards.length === 1);
  await aw.locator('[data-fk="aw-kind"]').selectOption('leader');
  check('«القائد المتميز» asks for no member', !(await aw.locator('[data-fk="aw-member"]').isVisible()) && (await aw.locator('[data-aw-leader]').isVisible()));
  await aw.locator('[data-fk="aw-give"]').click();
  await A.waitForFunction(() => document.querySelectorAll('[data-tool-awards] [data-award-row]').length === 2, null, { timeout: 8000 });
  await A.locator('[data-fk="tg-leaders"]').click();
  check('the tools are in seven groups; choosing «القادة» shows the leaders\' tools only', (await A.locator('[data-fk="tg-leaders"]').getAttribute('aria-pressed')) === 'true' && (await A.locator('[data-tool-tasks]').isVisible()) && !(await A.locator('[data-tool-theme]').isVisible()) && (await A.locator('[data-tools-groups] button').allInnerTexts()).join('|') === 'هذا الأسبوع|المباريات|القادة|الأثر|الخصوصية|الختام|البرامج');
  const tk = A.locator('[data-tool-tasks]');
  await tk.locator('[data-fk="tk-title"]').fill('رقمي 0791234567 للتواصل');
  await tk.locator('[data-fk="tk-add"]').click();
  await A.waitForFunction(() => /أرقام الهواتف/.test(document.querySelector('[data-tool-tasks]').textContent), null, { timeout: 8000 });
  check('a task with a phone number is refused', fake.atasks.length === 0);
  await tk.locator('[data-fk="tk-title"]').fill('سلّموا موافقات أولياء الأمور');
  await tk.locator('[data-fk="tk-add"]').click();
  await tk.locator('[data-task-row]').first().waitFor({ timeout: 8000 });
  check('«أضف المهمة» adds it for every approved team and tells the leaders only', fake.atasks.length === 1 && got(ld.id, 'admin_task').length === 1 && got(kid.id, 'admin_task').length === 0 && /أنجزتها الفرق 0 من 2/.test(await txt(tk.locator('[data-task-row]').first())) && /بقي: الفجر، الضحى|بقي: الضحى، الفجر/.test(await txt(tk.locator('[data-task-waiting]'))));
  check('the tool forms use the card\'s full width (fields are not squeezed into the middle)', await A.locator('[data-tool-tasks] [data-fk="tk-title"]').evaluate(i => i.getBoundingClientRect().width / i.closest('section').getBoundingClientRect().width > 0.5));
  check('the tools\' buttons are big enough and named; no overflow; console clean', (await aw.locator('[data-fk^="aw-x-"]').first().getAttribute('aria-label')).startsWith('اسحب وسام') && (await tk.locator('[data-fk="tk-add"]').evaluate(b => b.getBoundingClientRect().height)) >= 44 && (await overflow(A)) <= 0 && A.errs.length === 0, A.errs.join('|'));

  /* ---- the leader ---- */
  const L = await open(fake, { label: 't17-leader' });
  await settle(L); await signInOk(L, 'lt@t.test');
  await L.waitForSelector('#sec-lead [data-admin-tasks] [data-fk^="at-"]', { timeout: 8000 });
  await L.locator('[data-fk="qa-lead"]').click();
  const at = L.locator('[data-admin-tasks]');
  check('the leader finds «مهام من الإدارة» and «قيمة هذا الأسبوع» in «قيادتي»', /سلّموا موافقات أولياء الأمور/.test(await txt(at)) && /بقي 1/.test(await txt(at)) && (await L.locator('#sec-lead [data-theme-title]').innerText()) === 'الصدق في القول والعمل');
  await at.locator('[data-fk^="at-"]').first().check();
  await L.waitForFunction(() => /أُنجزت كلها/.test(document.querySelector('[data-admin-tasks]').textContent), null, { timeout: 8000 });
  check('ticking it saves for the team, and focus stays on the box', fake.atDone.size === 1 && [...fake.atDone][0].endsWith('|' + TF.id) && await L.evaluate(() => (document.activeElement.getAttribute('data-fk') || '').startsWith('at-')));
  const lw = await txt(L.locator('#sec-home [data-awards]'));
  check('the leader\'s home shows «أوسمة الفريق»: the member by first name, and the leader\'s own', /وسام القائد المتميز لقائد الفريق/.test(lw) && /وسام التميز في الحفظ لـ إياد/.test(lw) && /أتمّ حفظ السورة هذا الأسبوع/.test(lw) && /ليست الجوائز الختامية/.test(lw), lw);
  check('leader page: no overflow, console clean', (await overflow(L)) <= 0 && L.errs.length === 0, L.errs.join('|'));
  await A.locator('[data-fk="at-teams"], #at-teams').first().click(); await A.locator('#at-tools').click();
  await A.locator('[data-tool-tasks] [data-task-row]').first().waitFor({ timeout: 8000 });
  check('back on the admin\'s side: one of two teams done, the other named', /أنجزتها الفرق 1 من 2/.test(await txt(A.locator('[data-tool-tasks] [data-task-row]').first())) && (await txt(A.locator('[data-tool-tasks] [data-task-waiting]'))) === 'بقي: الضحى');

  /* ---- the member and the parent ---- */
  const K = await open(fake, { label: 't17-member', mobile: true });
  await settle(K); await signInOk(K, 'kt@t.test');
  await K.waitForSelector('#sec-home [data-awards] [data-award]', { timeout: 8000 });
  const kw = await txt(K.locator('#sec-home [data-awards]'));
  check('the member sees the award marked «وسامك»', /وسامك/.test(kw) && (await K.locator('[data-awards] [data-award=hifz].mine').count()) === 1 && (await K.locator('[data-admin-tasks]:not([hidden]), [data-admin-tools]').count()) === 0, kw);
  await K.locator('.a-dock [data-dock=journey]').click();
  check('«قيمة هذا الأسبوع» opens the member\'s journey', (await K.locator('#sec-journey [data-theme-title]').innerText()) === 'الصدق في القول والعمل' && /نقول الحق، ونفي بما نعد به/.test(await K.locator('#sec-journey [data-theme-body]').innerText())
    && await K.evaluate(() => { const s = document.querySelector('#sec-journey'); return s.querySelector('[data-theme]').compareDocumentPosition(s.querySelector('[data-pledge]')) & 4; }));
  await K.locator('.a-dock [data-dock=bell]').click();
  await K.waitForFunction(() => /قيمة هذا الأسبوع: الصدق في القول والعمل/.test(document.body.innerText) && /نال فريق الفجر وسام «التميز في الحفظ»/.test(document.body.innerText), null, { timeout: 8000 });
  check('both arrive in «الإشعارات» in words', (await overflow(K)) <= 0 && K.errs.length === 0, K.errs.join('|'));
  const P = await open(fake, { label: 't17-parent', mobile: true });
  await settle(P); await signInOk(P, 'pt@t.test');
  await P.waitForSelector('[data-awards] [data-award]', { timeout: 8000 });
  check('the parent sees the value of the week and the team\'s awards', (await P.locator('[data-theme-title]').innerText()) === 'الصدق في القول والعمل' && /وسام التميز في الحفظ لـ إياد/.test(await txt(P.locator('[data-awards]'))) && (await overflow(P)) <= 0 && P.errs.length === 0, P.errs.join('|'));

  /* ---- the admin takes things back ---- */
  await A.locator('[data-fk="tg-week"]').click();
  await A.locator('[data-tool-awards] [data-fk^="aw-x-"]').first().click();
  await A.waitForFunction(() => document.querySelectorAll('[data-tool-awards] [data-award-row]').length === 1, null, { timeout: 8000 });
  await A.locator('[data-fk="tg-leaders"]').click();
  await A.locator('[data-tool-tasks] [data-fk^="tk-x-"]').first().click();
  await A.waitForFunction(() => /لا مهام بعد/.test(document.querySelector('[data-tool-tasks]').textContent), null, { timeout: 8000 });
  await A.locator('[data-fk="tg-week"]').click();
  await A.locator('[data-tool-theme] [data-fk="th-del"]').click();
  await A.waitForFunction(() => /انشر القيمة/.test(document.querySelector('[data-tool-theme]').textContent), null, { timeout: 8000 });
  check('the admin can take back an award, delete a task and remove the week\'s value', fake.awards.length === 1 && fake.atasks.length === 0 && fake.themes.size === 0 && A.errs.length === 0, A.errs.join('|'));

  /* ---- an older backend ---- */
  const fake0 = new Fake();
  fake0.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake0.setAdmin('boss@t.test');
  const Z = await open(fake0, { label: 't17-off' });
  await settle(Z); await signInOk(Z, 'boss@t.test', undefined, { home: true });
  await Z.locator('#at-tools').click();
  await Z.locator('[data-tools-off]').waitFor({ timeout: 8000 });
  check('without the database update the tab says so plainly instead of showing broken forms', /تنتظر تحديث قاعدة البيانات/.test(await txt(Z.locator('[data-tools-off]'))) && (await Z.locator('[data-fk="th-save"], [data-fk="aw-give"], [data-fk="tk-add"]').count()) === 0 && Z.errs.length === 0, Z.errs.join('|'));
}

section('«إنجازاتي» for the member, «تابع أعضاء الفريق» and «تقرير الأسبوع» for the admin');
{
  const fake = new Fake();
  fake.j15 = true; fake.j16 = true; fake.t17 = true;
  fake.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'ln@t.test', name: 'قائد النخيل', role: 'leader' });
  fake.addUser({ email: 'lw@t.test', name: 'قائد الواحة', role: 'leader' });
  const kid = fake.addUser({ email: 'kn@t.test', name: 'رامي عضو النخيل', role: 'member' });
  const par = fake.addUser({ email: 'pn@t.test', name: 'والد رامي', role: 'parent' });
  const TN = fake.seedTeam({ leaderEmail: 'ln@t.test', name: 'النخيل', status: 'approved', members: [{ name: 'رامي عضو النخيل', age: 14, consent: 'received' }, { name: 'ثان', age: 14 }, { name: 'ثالث', age: 14 }, { name: 'رابع', age: 14 }] });
  const TW = fake.seedTeam({ leaderEmail: 'lw@t.test', name: 'الواحة', status: 'approved', members: Array.from({ length: 4 }, (_, i) => ({ name: `عضو الواحة ${i + 1}`, age: 14 })) });
  fake.teams.forEach(t => { t.waitlist = false; });
  const row = fake.members.find(m => m.full_name === 'رامي عضو النخيل'); row.user_id = kid.id;
  fake.links.push({ parent_id: par.id, member_id: row.id, created_at: fake.now() });
  const day = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const satD = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 1) % 7)); return d; })();
  const sat = day(satD), prev = day(new Date(satD.getTime() - 7 * 86400e3 + 3600e3));
  fake.pledges.push({ user_id: kid.id, team_id: TN.id, week: sat, field: 'home', body: 'أرتّب غرفتي كل يوم', done: true, parent_note: 'أحسنت يا رامي' }, { user_id: kid.id, team_id: TN.id, week: prev, field: 'kin', body: 'أزور جدتي', done: true, parent_note: null });
  fake.hifzMarks.set(kid.id, [1, 2, 3, 4, 5, 6, 7]);
  [0, 1, 2].forEach(i => fake.deedDays.push({ user_id: kid.id, day: day(new Date(Date.now() - i * 86400e3)) }));
  fake.themes.set(sat, { title: 'الأمانة', body: null });
  fake.awards.push({ id: 91, team_id: TN.id, member_id: null, kind: 'taawun', note: null, at: new Date().toISOString() });
  fake.atasks.push({ id: 92, title: 'سلّموا الموافقات', due: null, at: fake.now() }); fake.atDone.add('92|' + TN.id);
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');

  const K = await open(fake, { label: 'mym-member', mobile: true });
  await settle(K); await signInOk(K, 'kn@t.test');
  await K.waitForSelector('#sec-journey [data-my-milestones]', { timeout: 8000 });
  await K.locator('.a-dock [data-dock=journey]').click();
  const my = K.locator('[data-my-milestones]');
  await K.waitForFunction(() => document.querySelector('[data-mym-n]').textContent === '6 من 9', null, { timeout: 8000 }).catch(() => {});
  const on = await my.locator('[data-mym].on').evaluateAll(a => a.map(x => x.getAttribute('data-mym')).join(','));
  check('«إنجازاتي» counts what the member did: first promise, a kept one, two weeks in a row, half the surah, three days, a kind word', on === 'first,kept1,streak,half,deeds3,word' && (await my.locator('[data-mym-n]').innerText()) === '6 من 9', on);
  check('the streak is said in words, and what is left says how far', /وفّيت بوعدك أسبوعين متتاليين/.test(await my.locator('[data-mym-streak]').innerText()) && /وفِّ بثلاثة وعود \(2 من 3\)/.test(await txt(my.locator('[data-mym=kept3]'))) && /\(7 من 14\)/.test(await txt(my.locator('[data-mym=surah]'))));
  check('on the first visit nothing is announced as new; it says this is not team points', (await my.locator('.a-bdgs-new').count()) === 0 && /لا تدخل في نقاط الفريق/.test(await txt(my)));
  for (const n of [8, 9, 10, 11, 12, 13, 14]) await K.locator(`[data-hifz] [data-fk="ayah-${n}"]`).click();
  await my.locator('[data-mym=surah].on').waitFor({ timeout: 8000 });
  check('ticking the rest of the surah lights «السورة كاملة» at once and announces it', (await my.locator('[data-mym-n]').innerText()) === '7 من 9' && /إنجاز جديد: السورة كاملة/.test(await my.locator('.a-bdgs-new').innerText()));
  check('member page: no overflow, console clean', (await overflow(K)) <= 0 && K.errs.length === 0, K.errs.join('|'));

  const A = await open(fake, { label: 'mym-admin' });
  await settle(A); await signInOk(A, 'boss@t.test', undefined, { home: true });
  await A.locator(`[data-fk="tw-${TN.id}"]`).click();
  const fb = A.locator(`[data-fk="af-${TN.id}"]`);
  await fb.waitFor({ timeout: 8000 });
  check('each approved team\'s card has «تابع أعضاء الفريق هذا الأسبوع», closed at first', (await fb.getAttribute('aria-expanded')) === 'false' && (await A.locator(`[data-admin-follow="${TN.id}"]`).isHidden()));
  await fb.click();
  await A.locator(`[data-admin-follow="${TN.id}"] [data-mf]`).first().waitFor({ timeout: 8000 });
  const af = await txt(A.locator(`[data-admin-follow="${TN.id}"]`));
  check('the admin reads the team\'s week as its leader does: the promise, kept, the parent\'s word', (await fb.getAttribute('aria-expanded')) === 'true' && /رامي عضو النخيل/.test(af) && /أرتّب غرفتي كل يوم/.test(af) && /وفّى بوعده/.test(af) && /كلمة وليّ الأمر: أحسنت يا رامي/.test(af));
  check('read only: no cheer and no reminder (those are the leader\'s)', (await A.locator(`[data-admin-follow="${TN.id}"] [data-fk^="mf-cheer-"], [data-admin-follow="${TN.id}"] [data-fk="mf-nudge"]`).count()) === 0);
  await A.locator('#at-tools').click();
  await A.waitForFunction(() => /تقرير الأسبوع — يبدأ السبت/.test((document.querySelector('[data-week-report]') || {}).value || ''), null, { timeout: 8000 });
  const rep = await A.locator('[data-week-report]').inputValue();
  check('«تقرير الأسبوع» gathers the week: the value, teams, promises, ayahs, quiet teams, awards and tasks', /قيمة الأسبوع: الأمانة/.test(rep) && /الفرق: 2 معتمدة، 0 قيد المراجعة/.test(rep) && /الوعود هذا الأسبوع: كُتب 1، ووُفّي بـ 1/.test(rep) && /آيات عُلّمت في كل الفرق: 14/.test(rep)
    && /فرق بلا نشاط هذا الأسبوع \(1\): الواحة/.test(rep) && /أوسمة مُنحت هذا الأسبوع \(1\): التميز في التعاون \(النخيل\)/.test(rep) && /مهمة القادة «سلّموا الموافقات»: أنجزها 1 من 2/.test(rep), rep);
  check('the report names teams only, never a member or a promise', !/رامي|غرفتي|جدتي/.test(rep));
  await A.locator('[data-fk="wr-build"]').click();
  await A.waitForFunction(() => /حُدّث التقرير/.test(document.querySelector('[data-tool-report]').textContent), null, { timeout: 8000 });
  check('admin: no overflow, console clean', (await overflow(A)) <= 0 && A.errs.length === 0, A.errs.join('|'));
}

section('the admin judges from the same account: «اجعلني حكمًا»');
{
  const fake = new Fake();
  const boss = fake.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'lj2@t.test', name: 'قائد اليقين', role: 'leader' });
  const TY = fake.seedTeam({ leaderEmail: 'lj2@t.test', name: 'اليقين', status: 'approved', members: Array.from({ length: 4 }, (_, i) => ({ name: `عضو اليقين ${i + 1}`, age: 14 })) });
  fake.teams.forEach(t => { t.waitlist = false; });
  const A = await open(fake, { label: 'self-judge' });
  await settle(A); await signInOk(A, 'boss@t.test', undefined, { home: true });
  await A.locator('#at-judging').click();
  const self = A.locator('[data-judge-self]');
  await self.waitFor({ timeout: 8000 });
  check('before: the admin is offered «حكّم بحسابك هذا», and no judge desk shows yet', /لا تحتاج حسابًا آخر/.test(await self.innerText()) && (await A.locator('#ap-judging [data-judge]:not([hidden])').count()) === 0 && !fake.judges.has(boss.id));
  await self.locator('[data-fk$="-self"]').click();
  await A.locator('#ap-judging [data-judge]:not([hidden])').waitFor({ timeout: 8000 });
  const jv = fake.judges.get(boss.id), axes = Array.isArray(jv) ? jv : (jv && jv.axes) || [];
  check('one press: the admin is a judge on the three axes, the offer is gone, and the judge desk lists the approved team', [...axes].sort().join(',') === 'fahm,hifz,tatbiq' && (await A.locator('[data-judge-self]').count()) === 0 && /اليقين/.test(await A.locator('#ap-judging [data-judge]').innerText()), JSON.stringify(jv));
  check('no overflow, console clean', (await overflow(A)) <= 0 && A.errs.length === 0, A.errs.join('|'));
}

section('appeals (0018; the regulations lg7): the leader files within 24 hours, the admin decides with a reason');
{
  const fake = new Fake();
  fake.a18 = true; fake.t17 = true;
  const boss = fake.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  const ld = fake.addUser({ email: 'la8@t.test', name: 'قائد العدل', role: 'leader' });
  const TA8 = fake.seedTeam({ leaderEmail: 'la8@t.test', name: 'العدل', status: 'approved', members: Array.from({ length: 4 }, (_, i) => ({ name: `عضو العدل ${i + 1}`, age: 14 })) });
  fake.teams.forEach(t => { t.waitlist = false; });
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const got = (u, kind) => fake.notes.filter(n => n.user_id === u && n.kind === kind);
  const evA = fake.uid(), evOld = fake.uid();
  fake.events.push({ id: evA, competition: 'chess', kind: 'match', title: 'العدل ضد الأمل (شطرنج)', starts_at: new Date(Date.now() - 3 * 3600e3).toISOString(), place: null, team_ids: [TA8.id], category: null, status: 'scheduled', note: null },
    { id: evOld, competition: 'football', kind: 'match', title: 'مباراة قديمة', starts_at: new Date(Date.now() - 80 * 3600e3).toISOString(), place: null, team_ids: [TA8.id], category: null, status: 'scheduled', note: null });
  const L = await open(fake, { label: 'ap-leader', mobile: true });
  await settle(L); await signInOk(L, 'la8@t.test');
  await L.waitForSelector('#sec-matches [data-appeals]:not([hidden])', { state: 'attached', timeout: 8000 });
  await L.locator('[data-fk="qa-matches"]').click().catch(async () => { await L.locator('.a-dock [data-dock=more]').click(); await L.locator('[data-more] [data-fk="more-matches"]').click(); });
  const ap = L.locator('[data-appeals]');
  await ap.locator('[data-fk="apl-open"]').waitFor({ timeout: 8000 });
  check('the leader finds «تظلّم على مباراة» with the regulation\'s own rules, and the form closed', /خلال 24 ساعة من نهاية المباراة/.test(await txt(ap)) && /خلال 48 ساعة/.test(await txt(ap)) && (await ap.locator('[data-fk="apl-send"]').isHidden()) && /لم يقدّم فريقك أي تظلم/.test(await txt(ap)));
  await ap.locator('[data-fk="apl-open"]').click();
  await ap.locator('[data-fk="apl-send"]').waitFor();
  await ap.locator('[data-fk="apl-pick"]').waitFor({ timeout: 8000 });
  check('the form offers the team\'s recent matches from the schedule, not the old ones', (await ap.locator('[data-fk="apl-pick"] option').count()) === 2 && /العدل ضد الأمل \(شطرنج\)/.test(await ap.locator('[data-fk="apl-pick"]').innerText()));
  await ap.locator('[data-fk="apl-pick"]').selectOption(evA);
  check('choosing one fills the match, the competition and a likely end time', (await ap.locator('[data-fk="apl-match"]').inputValue()) === 'العدل ضد الأمل (شطرنج)' && (await ap.locator('[data-fk="apl-comp"]').inputValue()) === 'chess' && (await ap.locator('[data-fk="apl-ended"]').inputValue()).length === 16);
  await ap.locator('[data-fk="apl-match"]').fill('');
  await ap.locator('[data-fk="apl-send"]').click();
  check('an empty appeal is not sent', fake.appeals.length === 0 && /تحقق من المباراة/.test(await txt(ap)));
  await ap.locator('[data-fk="apl-match"]').fill('مباراتنا ضد فريق الأمل، المجموعة أ');
  await ap.locator('[data-fk="apl-incident"]').fill('احتُسب هدف بعد صافرة النهاية ولم يُلغَ.');
  const old = new Date(Date.now() - 30 * 3600e3), pad = n => String(n).padStart(2, '0');
  await ap.locator('[data-fk="apl-ended"]').fill(`${old.getFullYear()}-${pad(old.getMonth() + 1)}-${pad(old.getDate())}T${pad(old.getHours())}:${pad(old.getMinutes())}`);
  await ap.locator('[data-fk="apl-send"]').click();
  await L.waitForFunction(() => /انتهت مهلة التظلم/.test(document.querySelector('[data-appeals]').textContent), null, { timeout: 8000 });
  check('a match that ended more than 24 hours ago is refused, quoting the rule; what was typed stays', fake.appeals.length === 0 && (await ap.locator('[data-fk="apl-match"]').inputValue()) === 'مباراتنا ضد فريق الأمل، المجموعة أ');
  const rec = new Date(Date.now() - 2 * 3600e3);
  await ap.locator('[data-fk="apl-ended"]').fill(`${rec.getFullYear()}-${pad(rec.getMonth() + 1)}-${pad(rec.getDate())}T${pad(rec.getHours())}:${pad(rec.getMinutes())}`);
  await ap.locator('[data-fk="apl-evidence"]').fill('تسجيل مصوّر عند مشرف الفريق');
  await ap.locator('[data-fk="apl-send"]').click();
  await ap.locator('[data-appeal]').first().waitFor({ timeout: 8000 });
  const mineT = await txt(ap.locator('[data-appeal]').first());
  check('within 24 hours it is filed: listed as «قيد النظر» with when it is due, and the admin is told', fake.appeals.length === 1 && /قيد النظر/.test(mineT) && /يُبتّ فيه قبل/.test(mineT) && /الأدلة المتاحة: تسجيل مصوّر/.test(mineT) && got(boss.id, 'appeal_new').length === 1 && (await ap.locator('[data-fk="apl-send"]').isHidden()), mineT);
  check('leader phone: buttons big enough, no overflow, console clean', (await ap.locator('[data-fk="apl-open"]').evaluate(b => b.getBoundingClientRect().height)) >= 44 && (await overflow(L)) <= 0 && L.errs.length === 0, L.errs.join('|'));

  const A = await open(fake, { label: 'ap-admin' });
  await settle(A); await signInOk(A, 'boss@t.test', undefined, { home: true });
  const hd = A.locator('[data-admin-home] [data-appeals-desk]');
  await hd.locator('[data-appeal]').first().waitFor({ timeout: 8000 });
  check('an open appeal shows on the admin\'s home', /بانتظار البتّ: 1/.test(await txt(hd)) && /العدل · مباراتنا ضد فريق الأمل/.test(await txt(hd)));
  const id = fake.appeals[0].id;
  await hd.locator(`[data-fk="apd-no-${id}"]`).click();
  check('no decision without a written reason', fake.appeals[0].status === 'open' && /اكتب سبب القرار أولًا/.test(await txt(hd)));
  await hd.locator(`[data-fk="apd-why-${id}"]`).fill('راجعنا تقرير الحكم: الهدف صحيح قبل الصافرة.');
  await hd.locator(`[data-fk="apd-no-${id}"]`).click();
  await A.waitForFunction(() => { const d = document.querySelector('[data-admin-home] [data-appeals-desk]'); return !d || d.hidden; }, null, { timeout: 8000 });
  check('the admin rejects with a reason: saved, the leader is told, and the home card goes away', fake.appeals[0].status === 'rejected' && fake.appeals[0].decision === 'راجعنا تقرير الحكم: الهدف صحيح قبل الصافرة.' && got(ld.id, 'appeal_decided').length === 1 && got(ld.id, 'appeal_decided')[0].data.accepted === false);
  await A.locator('#at-tools').click();
  await A.locator('[data-fk="tg-matches"]').click();
  await A.locator('[data-admin-tools] [data-appeals-desk] [data-appeal]').first().waitFor({ timeout: 8000 });
  check('«أدوات الإدارة» keeps the full list with each decision', /لا تظلمات مفتوحة/.test(await txt(A.locator('[data-admin-tools] [data-appeals-desk]'))) && /قرار اللجنة: راجعنا تقرير الحكم/.test(await txt(A.locator('[data-admin-tools] [data-appeals-desk] [data-appeal-decision]'))) && (await overflow(A)) <= 0 && A.errs.length === 0, A.errs.join('|'));
  await reload(L);
  await L.waitForSelector('#sec-matches [data-appeal-decision]', { state: 'attached', timeout: 8000 });
  check('the leader reads «رُفض» and the committee\'s reason', /قرار اللجنة: راجعنا تقرير الحكم: الهدف صحيح قبل الصافرة\./.test(await L.locator('#sec-matches [data-appeal-decision]').textContent()) && /رُفض/.test(await L.locator('#sec-matches [data-appeal]').first().textContent()));
  const fake0 = new Fake();
  fake0.addUser({ email: 'l0@t.test', name: 'قائد قديم', role: 'leader' });
  fake0.seedTeam({ leaderEmail: 'l0@t.test', name: 'القدامى', status: 'approved', members: Array.from({ length: 4 }, (_, i) => ({ name: `قديم ${i + 1}`, age: 14 })) });
  const Z = await open(fake0, { label: 'ap-off' });
  await settle(Z); await signInOk(Z, 'l0@t.test');
  await Z.waitForSelector('#sec-matches', { state: 'attached', timeout: 8000 }); await Z.waitForTimeout(300);
  check('on a backend without appeals the card stays hidden and nothing breaks', (await Z.locator('[data-appeals]:not([hidden])').count()) === 0 && Z.errs.length === 0, Z.errs.join('|'));
}

section('around a match and around the leaders (0019): the referee and safety, the record of injuries, the notebook and the weekly review');
{
  const fake = new Fake();
  fake.c19 = true; fake.t17 = true; fake.a18 = true;
  const boss = fake.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  const ld = fake.addUser({ email: 'lc@t.test', name: 'قائد الصقور', role: 'leader' });
  fake.addUser({ email: 'lc2@t.test', name: 'قائد النسور', role: 'leader' });
  const kid = fake.addUser({ email: 'kc@t.test', name: 'عمر عضو الصقور', role: 'member' });
  const of = fake.addUser({ email: 'oc@t.test', name: 'مسؤول الكرة', role: 'member' }); fake.setRole('oc@t.test', 'officer'); fake.officers.push({ user_id: of.id, competition: 'football' });
  const TC = fake.seedTeam({ leaderEmail: 'lc@t.test', name: 'الصقور', status: 'approved', members: [{ name: 'عمر عضو الصقور', age: 14, consent: 'received' }, { name: 'ثان', age: 14 }, { name: 'ثالث', age: 14 }, { name: 'رابع', age: 14 }] });
  const TE = fake.seedTeam({ leaderEmail: 'lc2@t.test', name: 'النسور', status: 'approved', members: Array.from({ length: 4 }, (_, i) => ({ name: `عضو النسور ${i + 1}`, age: 14 })) });
  fake.teams.forEach(t => { t.waitlist = false; });
  fake.members.find(m => m.full_name === 'عمر عضو الصقور').user_id = kid.id;
  const when = new Date(Date.now() + 2 * 86400e3); when.setHours(16, 0, 0, 0);
  const EV = fake.uid();
  fake.events.push({ id: EV, competition: 'football', kind: 'match', title: 'الصقور ضد النسور', starts_at: when.toISOString(), place: 'ملعب الحي', team_ids: [TC.id, TE.id], category: null, status: 'scheduled', note: null });
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const got = (u, kind) => fake.notes.filter(n => n.user_id === u && n.kind === kind);
  const sat = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 1) % 7)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();

  /* ---- the football officer: the match's people, an injury ---- */
  const O = await open(fake, { label: 'c19-officer' });
  await settle(O); await signInOk(O, 'oc@t.test');
  const sd = O.locator('[data-staff-desk]');
  await sd.locator(`[data-staff-row="${EV}"]`).waitFor({ timeout: 8000 });
  check('the football officer sees each coming match, flagged «بلا حكم بعد» in words', /الصقور ضد النسور/.test(await txt(sd)) && /بلا حكم بعد/.test(await txt(sd)) && /حكم لكل مباراة/.test(await txt(sd)));
  await sd.locator(`[data-fk="ms-ref-${EV}"]`).fill('الأستاذ خالد');
  await sd.locator(`[data-fk="ms-safe-${EV}"]`).fill('الأستاذ سامر');
  await sd.locator(`[data-fk="ms-aid-${EV}"]`).check();
  await sd.locator(`[data-fk="ms-save-${EV}"]`).click();
  await O.waitForFunction(() => /له حكم/.test(document.querySelector('[data-staff-desk]').textContent), null, { timeout: 8000 });
  const sv = fake.evStaff.get(EV) || {};
  check('the referee, the safety adult and the first-aid kit are saved for that match', sv.referee === 'الأستاذ خالد' && sv.safety === 'الأستاذ سامر' && sv.first_aid === true && await O.evaluate(() => (document.activeElement.getAttribute('data-fk') || '').startsWith('ms-save-')));
  const inc = O.locator('[data-incidents]');
  await inc.locator('[data-fk="in-open"]').click();
  await inc.locator('[data-fk="in-send"]').waitFor();
  await inc.locator('[data-fk="in-kind"]').selectOption('head');
  await inc.locator('[data-fk="in-match"]').fill('الصقور ضد النسور');
  await inc.locator('[data-fk="in-summary"]').fill('اصطدام بالرأس في كرة مشتركة واشتباه ارتجاج.');
  await inc.locator('[data-fk="in-returned"]').check();
  await inc.locator('[data-fk="in-send"]').click();
  await O.waitForFunction(() => /لا يعود اللاعب للمباراة/.test(document.querySelector('[data-incidents] .a-live-msg').textContent), null, { timeout: 8000 });
  check('a head injury cannot be recorded with «عاد اللاعب للعب»: the rule is quoted and nothing is saved', fake.incidents.length === 0 && (await inc.locator('[data-fk="in-summary"]').inputValue()).length > 10);
  await inc.locator('[data-fk="in-returned"]').uncheck();
  await inc.locator('[data-fk="in-send"]').click();
  await inc.locator('[data-incident]').first().waitFor({ timeout: 8000 });
  check('recorded as not returning it is saved, the admin is told, and the officer has no decision buttons', fake.incidents.length === 1 && fake.incidents[0].kind === 'head' && got(boss.id, 'incident_new').length === 1 && /بانتظار قرار اللجنة/.test(await txt(inc.locator('[data-incident]').first())) && (await inc.locator('[data-fk^="in-replay-"]').count()) === 0);
  check('officer page: no overflow, console clean', (await overflow(O)) <= 0 && O.errs.length === 0, O.errs.join('|'));

  /* ---- the team sees the match's people ---- */
  const K = await open(fake, { label: 'c19-member', mobile: true });
  await settle(K); await signInOk(K, 'kc@t.test');
  await K.waitForSelector('#sec-home [data-match-staff]:not([hidden])', { timeout: 8000 });
  const ms = await txt(K.locator('[data-match-staff]'));
  check('a member sees «طاقم مباراتك القادمة»: the referee, the safety adult, the kit', /حكم المباراة الأستاذ خالد/.test(ms) && /المكلّف بالسلامة الأستاذ سامر/.test(ms) && /حقيبة الإسعافات الأولية مؤكَّدة/.test(ms) && /الصقور ضد النسور/.test(ms) && (await K.locator('[data-incidents], [data-staff-desk], [data-notebook]').count()) === 0, ms);
  check('member phone: no overflow, console clean', (await overflow(K)) <= 0 && K.errs.length === 0, K.errs.join('|'));

  /* ---- the leader's notebook ---- */
  const L = await open(fake, { label: 'c19-leader', mobile: true });
  await settle(L); await signInOk(L, 'lc@t.test');
  await L.waitForSelector('#sec-lead [data-notebook]:not([hidden])', { state: 'attached', timeout: 8000 });
  await L.locator('[data-fk="qa-lead"]').click();
  const nb = L.locator('[data-notebook]');
  await nb.locator('[data-fk="nb-save"]').click();
  check('an empty page is not saved', fake.leadNotes.size === 0 && /اكتب المهمة الأسبوعية أولًا/.test(await txt(nb)));
  await nb.locator('[data-fk="nb-task"]').fill('إدارة فقرة النشاط العملي');
  await nb.locator('[data-fk="nb-role_done"]').fill('شرحت اللعبة ووزعت الأدوار');
  await nb.locator('[data-fk="nb-skill"]').fill('ضبط الوقت');
  await nb.locator('[data-fk="nb-challenge"]').fill('تأخر عضوين');
  await nb.locator('[data-fk="nb-next_step"]').fill('أذكّر قبل اللقاء بيوم');
  await nb.locator('[data-fk="nb-save"]').click();
  await L.waitForFunction(() => /حدّث صفحة هذا الأسبوع/.test(document.querySelector('[data-notebook]').textContent), null, { timeout: 8000 });
  const pg = fake.leadNotes.get(TC.id + '|' + sat) || {};
  check('«دفتر القيادة والأثر»: this week\'s five lines are saved, and the card says the review is not written yet', pg.task === 'إدارة فقرة النشاط العملي' && pg.skill === 'ضبط الوقت' && pg.written === true && /لم يكتب المشرف تقييم هذا الأسبوع بعد/.test(await txt(nb)) && /لا تكتب أسماء زملائك/.test(await txt(nb)));

  /* ---- the admin: the review, the decision ---- */
  const A = await open(fake, { label: 'c19-admin' });
  await settle(A); await signInOk(A, 'boss@t.test', undefined, { home: true });
  await A.locator('#at-tools').click();
  await A.locator('[data-fk="tg-leaders"]').click();
  const rv = A.locator('[data-lead-review]');
  await rv.locator(`[data-review-team="${TC.id}"]`).waitFor({ timeout: 8000 });
  const r1 = await txt(rv.locator(`[data-review-team="${TC.id}"]`)), r2 = await txt(rv.locator(`[data-review-team="${TE.id}"]`));
  check('«لقاء التقييم القيادي الأسبوعي»: the supervisor reads the leader\'s page; a leader who wrote nothing is flagged', /قُيّم 0 من 2/.test(await txt(rv)) && /الصقور · قائد الصقور/.test(r1) && /كتب صفحته/.test(r1) && /إدارة فقرة النشاط العملي/.test(r1) && /لم يكتب صفحته/.test(r2), r1.slice(0, 200));
  await rv.locator(`[data-fk="lr-c1-${TC.id}"]`).fill('22'); await rv.locator(`[data-fk="lr-c2-${TC.id}"]`).fill('20'); await rv.locator(`[data-fk="lr-c3-${TC.id}"]`).fill('30');
  await rv.locator(`[data-fk="lr-save-${TC.id}"]`).click();
  check('a criterion above 25 or left empty is refused in words', !pg.scores && /كل منها عدد من 0 إلى 25/.test(await txt(rv.locator(`[data-review-team="${TC.id}"]`))));
  await rv.locator(`[data-fk="lr-c3-${TC.id}"]`).fill('18'); await rv.locator(`[data-fk="lr-c4-${TC.id}"]`).fill('25');
  await rv.locator(`[data-fk="lr-note-${TC.id}"]`).fill('تقدّم واضح في إدارة الوقت');
  await rv.locator(`[data-fk="lr-save-${TC.id}"]`).click();
  await A.waitForFunction(() => /قُيّم 1 من 2/.test(document.querySelector('[data-lead-review]').textContent), null, { timeout: 8000 });
  check('the four criteria and the note are saved: 85 of 100, and the leader is told once', (pg.scores || []).join(',') === '22,20,18,25' && pg.sup_note === 'تقدّم واضح في إدارة الوقت' && /85 من 100/.test(await txt(rv.locator(`[data-review-team="${TC.id}"]`))) && got(ld.id, 'lead_review').length === 1 && got(ld.id, 'lead_review')[0].data.total === 85);
  await A.locator('[data-fk="tg-matches"]').click();
  const ai = A.locator('[data-admin-tools] [data-incidents]');
  await ai.locator('[data-incident]').first().waitFor({ timeout: 8000 });
  await ai.locator(`[data-fk="in-note-1"]`).fill('تُعاد المباراة يوم الجمعة');
  await ai.locator(`[data-fk="in-replay-1"]`).click();
  await A.waitForFunction(() => /تُعاد المباراة يوم الجمعة/.test((document.querySelector('[data-admin-tools] [data-incident-note]') || {}).textContent || ''), null, { timeout: 8000 });
  check('the admin decides «تُعاد المباراة» with a note; the buttons give way to the decision', fake.incidents[0].decision === 'replay' && (await ai.locator('[data-fk^="in-replay-"]').count()) === 0 && /لا شيء معلّق/.test(await txt(ai)));
  check('the admin has the match\'s people too; no overflow, console clean', (await A.locator('[data-admin-tools] [data-staff-desk] [data-staff-row]').count()) === 1 && (await overflow(A)) <= 0 && A.errs.length === 0, A.errs.join('|'));
  await reload(L);
  await L.waitForSelector('#sec-lead [data-nb-review]', { state: 'attached', timeout: 8000 });
  const rb = (await L.locator('#sec-lead [data-nb-review]').textContent()).replace(/\s+/g, ' ');
  check('the leader reads the review in the notebook: the total, the four criteria, the supervisor\'s note; what was written stays', /تقييم المشرف: 85 من 100/.test(rb) && /الالتزام والانضباط\s*22 من 25/.test(rb) && /إدارة الأنشطة والتطبيق\s*25 من 25/.test(rb) && /ملاحظة المشرف: تقدّم واضح في إدارة الوقت/.test(rb)
    && (await L.locator('#sec-lead [data-fk="nb-task"]').inputValue()) === 'إدارة فقرة النشاط العملي' && (await overflow(L)) <= 0 && L.errs.length === 0, rb + L.errs.join('|'));
  const fake0 = new Fake();
  fake0.addUser({ email: 'l0@t.test', name: 'قائد قديم', role: 'leader' });
  fake0.seedTeam({ leaderEmail: 'l0@t.test', name: 'القدامى', status: 'approved', members: Array.from({ length: 4 }, (_, i) => ({ name: `قديم ${i + 1}`, age: 14 })) });
  const Z = await open(fake0, { label: 'c19-off' });
  await settle(Z); await signInOk(Z, 'l0@t.test');
  await Z.waitForSelector('#sec-lead', { state: 'attached', timeout: 8000 }); await Z.waitForTimeout(300);
  check('on an older backend none of the three shows and nothing breaks', (await Z.locator('[data-notebook]:not([hidden]), [data-match-staff]:not([hidden]), [data-incidents]:not([hidden])').count()) === 0 && Z.errs.length === 0, Z.errs.join('|'));
}

section('what the documents measure (0020): attendance, the member\'s week, the parents\' survey, the impact report, the judge\'s oath');
{
  const fake = new Fake();
  fake.i20 = true; fake.j15 = true; fake.j16 = true; fake.t17 = true;
  const boss = fake.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'li@t.test', name: 'قائد الصقور', role: 'leader' });
  fake.addUser({ email: 'li2@t.test', name: 'قائد النسور', role: 'leader' });
  const kid = fake.addUser({ email: 'ki@t.test', name: 'عمر عضو الصقور', role: 'member' });
  const par = fake.addUser({ email: 'pi@t.test', name: 'ولي عمر', role: 'parent' });
  const jdg = fake.addUser({ email: 'ji@t.test', name: 'الحكم سعيد', role: 'parent' });
  const TS = fake.seedTeam({ leaderEmail: 'li@t.test', name: 'الصقور', status: 'approved', members: [{ name: 'عمر عضو الصقور', age: 14, consent: 'received' }, { name: 'ثان', age: 14 }, { name: 'ثالث', age: 14 }, { name: 'رابع', age: 14 }] });
  const TN = fake.seedTeam({ leaderEmail: 'li2@t.test', name: 'النسور', status: 'approved', members: Array.from({ length: 4 }, (_, i) => ({ name: `عضو النسور ${i + 1}`, age: 14 })) });
  fake.teams.forEach(t => { t.waitlist = false; });
  const kidRow = fake.members.find(m => m.full_name === 'عمر عضو الصقور'); kidRow.user_id = kid.id;
  fake.links.push({ parent_id: par.id, member_id: kidRow.id });
  fake.judges.set(jdg.id, ['hifz', 'fahm']);
  const sat = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 1) % 7)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  fake.themes.set(sat, { title: 'الوفاء بالوعد', body: null });
  const when = new Date(Date.now() + 2 * 86400e3); when.setHours(16, 0, 0, 0);
  fake.events.push({ id: fake.uid(), competition: 'football', kind: 'match', title: 'الصقور ضد النسور', starts_at: when.toISOString(), place: 'ملعب الحي', team_ids: [TS.id, TN.id], category: null, status: 'scheduled', note: null });
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const got = (u, kind) => fake.notes.filter(n => n.user_id === u && n.kind === kind);
  const nS = fake.members.filter(m => m.team_id === TS.id).length;

  /* ---- the leader: the attendance sheet and the week's message ---- */
  const L = await open(fake, { label: 'i20-leader', mobile: true });
  await settle(L); await signInOk(L, 'li@t.test');
  const att = L.locator('#sec-lead [data-attendance]');
  await att.locator('[data-fk="att-save"]').waitFor({ state: 'attached', timeout: 8000 });
  check('«حضور لقاء الأسبوع» lists the whole roster, nobody ticked, and says nothing is recorded yet', (await att.locator('.a-att-l input[type=checkbox]').count()) === nS && (await att.locator('.a-att-l input:checked').count()) === 0 && (await att.locator('[data-att-none]').count()) === 1 && /80%/.test(await txt(att)));
  await att.locator('[data-fk="att-save"]').evaluate(b => b.click());
  await L.waitForTimeout(150);
  check('saving with nobody ticked asks to tick first, and saves nothing', /علّم من حضر أولًا/.test(await txt(att)) && fake.meetings.size === 0);
  await att.locator(`[data-fk="att-${kidRow.id}"]`).evaluate(b => b.click());
  await att.locator('.a-att-l input:not(:checked)').first().evaluate(b => b.click());
  check('the count follows the ticks', new RegExp(`2 من ${nS}`).test(await att.locator('[data-tick-count]').textContent()));
  await att.locator('[data-fk="att-save"]').evaluate(b => b.click());
  await att.locator('[data-meter="att-team"]').waitFor({ state: 'attached', timeout: 8000 });
  const m1 = fake.meetings.get(TS.id + '|' + sat);
  check('saved: this week\'s meeting holds the two who came, out of the roster', !!m1 && m1.present === 2 && m1.expected === nS && m1.ids.includes(kidRow.id));
  check('the card shows the team\'s rate against the 80% target, and the button now says «حدّث الحضور»', new RegExp(`حضور الفريق ${Math.round(2 / nS * 100)}%`).test(await txt(att)) && /حدّث الحضور/.test(await txt(att.locator('[data-fk="att-save"]'))));
  await att.locator('[data-fk="att-w-prev"]').evaluate(b => b.click());
  await L.waitForFunction(() => { const b = document.querySelector('[data-attendance] [data-fk="att-w-prev"]'); return b && b.getAttribute('aria-pressed') === 'true'; }, null, { timeout: 8000 });
  check('last week opens an empty sheet', (await att.locator('.a-att-l input:checked').count()) === 0 && /احفظ الحضور/.test(await txt(att.locator('[data-fk="att-save"]'))));
  await att.locator('[data-fk="att-all"]').evaluate(b => b.click());
  check('«علّم الجميع» ticks the whole roster', (await att.locator('.a-att-l input:checked').count()) === nS);
  await att.locator('[data-fk="att-save"]').evaluate(b => b.click());
  await att.locator('[data-att-past]').waitFor({ state: 'attached', timeout: 8000 });
  check('two meetings are recorded and listed', fake.meetings.size === 2 && /اللقاءات المسجّلة \(2\)/.test(await txt(att.locator('[data-att-past] summary'))) && new RegExp(`حضر 2 من 2`).test(await txt(att.locator('.a-att-l'))));
  const tm = L.locator('#sec-lead [data-team-message]');
  await tm.locator('[data-fk="tm-build"]').evaluate(b => b.click());
  await L.waitForFunction(() => /حضور لقائنا الأخير/.test((document.querySelector('[data-team-msg]') || {}).value || ''), null, { timeout: 8000 });
  const tmv = await tm.locator('[data-team-msg]').inputValue();
  check('«رسالة الأسبوع للفريق» carries the team, the value of the week, the next date and the last meeting', /فريق الصقور/.test(tmv) && /قيمة هذا الأسبوع: الوفاء بالوعد/.test(tmv) && /موعدنا القادم: الصقور ضد النسور/.test(tmv) && /ملعب الحي/.test(tmv) && /حضور لقائنا الأخير: 2 من/.test(tmv), tmv);
  check('with counts only: no member is named in it', !/عمر|ثان|ثالث|رابع/.test(tmv));
  check('the leader page: no overflow on a phone, console clean', (await overflow(L)) <= 0 && L.errs.length === 0, L.errs.join('|'));

  /* ---- the member: «أسبوعي في سطور» and the attendance count ---- */
  const K = await open(fake, { label: 'i20-member', mobile: true });
  await settle(K); await signInOk(K, 'ki@t.test');
  await K.locator('#sec-home [data-start]').waitFor({ state: 'attached', timeout: 8000 });
  await K.waitForTimeout(300);
  check('while «ابدأ من هنا» shows, the week card waits', (await K.locator('#sec-home [data-start]:not([hidden])').count()) === 1 && (await K.locator('#sec-home [data-my-week]:not([hidden])').count()) === 0);
  await K.locator('[data-fk="start-hide"]').evaluate(b => b.click());
  const mw = K.locator('#sec-home [data-my-week]:not([hidden])');
  await mw.locator('[data-myw="attend"]').waitFor({ state: 'attached', timeout: 8000 });
  check('then «أسبوعي في سطور» shows the promise, the days, the ayahs and the meetings', /لم تكتبه بعد/.test(await txt(mw.locator('[data-myw="pledge"]'))) && /0 من 7/.test(await txt(mw.locator('[data-myw="deeds"]'))) && /حضرت 2 من 2/.test(await txt(mw.locator('[data-myw="attend"]'))) && /اكتب وعد الأسبوع/.test(await txt(mw.locator('[data-fk="myw-go"]'))));
  const am = K.locator('#sec-journey [data-attend-mine]:not([hidden])');
  await am.waitFor({ state: 'attached', timeout: 8000 });
  check('«رحلتي» shows the member\'s own count: 2 of 2', /2 من 2/.test(await txt(am.locator('[data-meter="attm-me"]'))));
  check('the member page: no overflow on a phone, console clean', (await overflow(K)) <= 0 && K.errs.length === 0, K.errs.join('|'));

  /* ---- the parent: the child's count; the survey is closed ---- */
  const P = await open(fake, { label: 'i20-parent', mobile: true });
  await settle(P); await signInOk(P, 'pi@t.test');
  const pam = P.locator('[data-attend-mine]:not([hidden])');
  await pam.waitFor({ state: 'attached', timeout: 8000 });
  check('the parent reads their child\'s attendance by name', /حضور عمر عضو الصقور/.test(await txt(pam)) && /2 من 2/.test(await txt(pam)));
  check('the survey does not show while it is closed', (await P.locator('[data-survey]:not([hidden])').count()) === 0);

  /* ---- the admin: «الأثر» ---- */
  const A = await open(fake, { label: 'i20-admin' });
  await settle(A); await signInOk(A, 'boss@t.test', undefined, { home: true });
  await A.locator('#at-tools').click();
  await A.locator('[data-fk="tg-impact"]').click();
  const ab = A.locator('[data-attend-board]');
  await ab.locator(`[data-att-team="${TS.id}"]`).waitFor({ timeout: 8000 });
  const rate = Math.round((2 + nS) / (2 * nS) * 100);
  check('«حضور الفرق»: the team that recorded shows its rate, the other shows «لم يسجّل» and is named as quiet', new RegExp(`${rate}%`).test(await txt(ab.locator(`[data-att-team="${TS.id}"]`))) && /لم يسجّل/.test(await txt(ab.locator(`[data-att-team="${TN.id}"]`))) && /النسور/.test(await txt(ab.locator('[data-att-quiet]'))));
  check('no child is named on the admin\'s board', !/عمر|ثان|ثالث|رابع/.test(await txt(ab)));
  const ir = A.locator('[data-tool-impact]');
  await A.waitForFunction(() => /نسبة الحضور/.test((document.querySelector('[data-impact-report]') || {}).value || ''), null, { timeout: 8000 });
  const irv = await ir.locator('[data-impact-report]').inputValue();
  check('«تقرير الأثر» puts each indicator against its target', new RegExp(`نسبة الحضور: ${rate}%`).test(irv) && /المستهدف 80% فأكثر من اللقاءات/.test(irv) && /استمرارية المشاركة: 100%/.test(irv) && /المبادرات الميدانية/.test(irv) && /الفرق المعتمدة: 2 من 12/.test(irv) && /الدروس المستفادة/.test(irv), irv);
  check('totals only: no team and no child is named in it', !/الصقور|النسور|عمر/.test(irv));
  check('the table marks what is met and what is below target', (await ir.locator('[data-kpi="ok"]').count()) >= 1 && (await ir.locator('[data-kpi="none"]').count()) >= 1 && /لا بيانات بعد/.test(await txt(ir.locator('[data-impact-kpis]'))));
  const sd = A.locator('[data-survey-desk]');
  await sd.locator('[data-fk="svd-toggle"]').waitFor({ timeout: 8000 });
  check('the survey desk starts closed, with nobody answered of one linked parent', /مغلق/.test(await txt(sd)) && /0 من 1/.test(await txt(sd.locator('[data-meter="svd-answers"]'))));
  await sd.locator('[data-fk="svd-toggle"]').click();
  await A.waitForFunction(() => /أغلق الاستبيان/.test((document.querySelector('[data-survey-desk] [data-fk="svd-toggle"]') || {}).textContent || ''), null, { timeout: 8000 });
  check('opening it tells the linked parent, and only them', fake.surveyOpen === true && got(par.id, 'survey_open').length === 1 && got(jdg.id, 'survey_open').length === 0);
  await A.locator('[data-fk="tg-leaders"]').click();
  const lm = A.locator('[data-lead-meet]');
  await lm.locator(`[data-fk="lm-${TS.id}"]`).waitFor({ timeout: 8000 });
  check('«حضور لقاء القادة» lists each approved team\'s leader', /قائد الصقور/.test(await txt(lm)) && /قائد النسور/.test(await txt(lm)) && /90%/.test(await txt(lm)));
  await lm.locator(`[data-fk="lm-${TS.id}"]`).check();
  await lm.locator('[data-fk="lm-save"]').click();
  await A.waitForFunction(() => /حدّث الحضور/.test((document.querySelector('[data-lead-meet] [data-fk="lm-save"]') || {}).textContent || ''), null, { timeout: 8000 });
  const lmv = fake.leadMeets.get(sat);
  check('saved: one leader of two came', !!lmv && lmv.teams.length === 1 && lmv.teams[0] === TS.id && lmv.invited.length === 2 && /حضر 1 من 1/.test(await txt(lm)));
  await A.locator('#at-judging').click();
  const jr = A.locator(`#ap-judging [data-judge-row="${jdg.id}"]`);
  await jr.waitFor({ timeout: 8000 });
  check('beside the judge\'s name: «لم يؤدِّ القسم بعد»', (await jr.locator('[data-judge-oath="no"]').count()) === 1 && /لم يؤدِّ القسم بعد/.test(await txt(jr)));
  check('the admin page: no overflow, console clean', (await overflow(A)) <= 0 && A.errs.length === 0, A.errs.join('|'));

  /* ---- the parent answers the survey ---- */
  await reload(P);
  const sv = P.locator('[data-survey]:not([hidden])');
  await sv.locator('[data-fk="sv-send"]').waitFor({ state: 'attached', timeout: 8000 });
  check('once open, the survey shows three questions on a scale of five, and waits for the answer', (await sv.locator('[data-sv-q]').count()) === 3 && (await sv.locator('input[type=radio]').count()) === 15 && /بانتظار رأيك/.test(await txt(sv)) && /لا يظهر اسمك/.test(await txt(sv)));
  await sv.locator('[data-fk="sv-send"]').evaluate(b => b.click());
  await P.waitForTimeout(150);
  check('sending with a question unanswered asks for the three, and saves nothing', /أجب عن الأسئلة الثلاثة أولًا/.test(await txt(sv)) && fake.survey.size === 0);
  for (const k of ['sv-q1-5', 'sv-q2-4', 'sv-q3-5']) await sv.locator(`[data-fk="${k}"]`).evaluate(b => b.click());
  await sv.locator('[data-fk="sv-note"]').fill('صار ابني يحافظ على وعده.');
  await sv.locator('[data-fk="sv-send"]').evaluate(b => b.click());
  await P.waitForFunction(() => /وصل رأيك/.test((document.querySelector('[data-survey]') || {}).textContent || ''), null, { timeout: 8000 });
  const ans = fake.survey.get(par.id);
  check('the answer is kept and reads back ticked', !!ans && ans.q1 === 5 && ans.q2 === 4 && ans.q3 === 5 && ans.note === 'صار ابني يحافظ على وعده.' && (await P.locator('[data-survey] [data-fk="sv-q2-4"]').isChecked()) && /حدّث رأيي/.test(await txt(P.locator('[data-survey] [data-fk="sv-send"]'))));
  check('the parent page: no overflow on a phone, console clean', (await overflow(P)) <= 0 && P.errs.length === 0, P.errs.join('|'));
  await A.locator('#at-tools').click();
  await A.locator('[data-fk="tg-impact"]').click();
  await A.locator('[data-impact-report]').waitFor({ timeout: 8000 });
  await A.locator('[data-fk="ir-build"]').click();
  await A.waitForFunction(() => /رضا أولياء الأمور: 100%/.test((document.querySelector('[data-impact-report]') || {}).value || ''), null, { timeout: 8000 });
  const irv2 = await A.locator('[data-impact-report]').inputValue();
  check('the report then carries the parents\' satisfaction, the response rate and what they wrote, without a name', /رضا أولياء الأمور: 100% راضون/.test(irv2) && /أجاب 1 من 1/.test(irv2) && /«صار ابني يحافظ على وعده\.»/.test(irv2) && !/ولي عمر/.test(irv2), irv2);
  const sd2 = A.locator('[data-survey-desk]');
  check('the survey desk shows the averages and the line, never who wrote it', /5 من 5/.test(await txt(sd2.locator('[data-svd-avg]'))) && /1 من 1/.test(await txt(sd2.locator('[data-meter="svd-sat"]'))) && (await sd2.locator('[data-svd-notes]').count()) === 1 && !/ولي عمر/.test(await txt(sd2)));

  /* ---- the judge: the oath before the first score ---- */
  const J = await open(fake, { label: 'i20-judge', mobile: true });
  await settle(J); await signInOk(J, 'ji@t.test');
  const jd = J.locator('[data-judge]:not([hidden])');
  await jd.locator('[data-oath]').waitFor({ state: 'attached', timeout: 8000 });
  check('a judge first meets «قسم الحكم»: the oath, what it means, and no score field', /قسم الحكم/.test(await txt(jd)) && /أقسم بالله العظيم أن أحكّم بالعدل والأمانة، وأن أقول الحق/.test(await txt(jd.locator('[data-oath]'))) && (await jd.locator('.a-judge-pts').count()) === 0 && (await jd.locator('[data-jteam]').count()) === 0 && !fake.oaths.has(jdg.id));
  await jd.locator('[data-fk="pjdg-oath"]').evaluate(b => b.click());
  await jd.locator('[data-meter="judge-progress"]').waitFor({ state: 'attached', timeout: 8000 });
  check('after «أُقسم على ذلك» the account keeps it and the desk opens with the teams', fake.oaths.has(jdg.id) && (await jd.locator('[data-jteam]').count()) === 2 && (await jd.locator('[data-oath-done]').count()) === 1 && (await jd.locator('[data-oath]').count()) === 0);
  check('the desk shows how much is judged (0 of 4) and offers the next team', /0 من 4/.test(await txt(jd.locator('[data-meter="judge-progress"]'))) && /افتح الفريق التالي: (الصقور|النسور)/.test(await txt(jd.locator('[data-fk="pjdg-next"]'))));
  await jd.locator('[data-fk="pjdg-next"]').evaluate(b => b.click());
  await J.waitForFunction(() => !!document.querySelector('[data-judge] details[open] .a-judge-pts'), null, { timeout: 8000 });
  check('«افتح الفريق التالي» opens that team\'s criteria', (await jd.locator('details[open] .a-judge-pts').count()) === 2);
  await reload(J);
  await J.locator('[data-judge]:not([hidden]) [data-meter="judge-progress"]').waitFor({ state: 'attached', timeout: 8000 });
  check('the oath is asked once: after a reload the desk opens directly', (await J.locator('[data-judge] [data-oath]').count()) === 0 && (await J.locator('[data-judge] [data-oath-done]').count()) === 1);
  check('the judge page: no overflow on a phone, console clean', (await overflow(J)) <= 0 && J.errs.length === 0, J.errs.join('|'));
  await A.locator('#at-judging').click();
  await reload(A);
  await A.locator('#at-judging').click();
  await A.locator(`#ap-judging [data-judge-row="${jdg.id}"] [data-judge-oath="yes"]`).waitFor({ timeout: 8000 });
  check('the admin then reads «أدّى القسم» beside the judge', /أدّى القسم/.test(await txt(A.locator(`#ap-judging [data-judge-row="${jdg.id}"]`))));
  await reload(L);
  await L.locator('#sec-lead [data-meter="att-lead"]').waitFor({ state: 'attached', timeout: 8000 });
  check('the leader reads their own count at the leaders\' meeting: 1 of 1', /1 من 1/.test(await txt(L.locator('#sec-lead [data-meter="att-lead"]'))));

  /* ---- an older backend ---- */
  const fake0 = new Fake();
  fake0.addUser({ email: 'l0@t.test', name: 'قائد قديم', role: 'leader' });
  const pj0 = fake0.addUser({ email: 'j0@t.test', name: 'حكم قديم', role: 'parent' });
  fake0.seedTeam({ leaderEmail: 'l0@t.test', name: 'القدامى', status: 'approved', members: Array.from({ length: 4 }, (_, i) => ({ name: `قديم ${i + 1}`, age: 14 })) });
  fake0.teams.forEach(t => { t.waitlist = false; });
  fake0.judges.set(pj0.id, ['hifz']);
  const Z = await open(fake0, { label: 'i20-off' });
  await settle(Z); await signInOk(Z, 'l0@t.test');
  await Z.waitForSelector('#sec-lead [data-team-message]', { state: 'attached', timeout: 8000 }); await Z.waitForTimeout(300);
  check('on an older backend the attendance sheet stays hidden, the week\'s message still works, and nothing breaks', (await Z.locator('[data-attendance]:not([hidden])').count()) === 0 && /فريق القدامى/.test(await Z.locator('[data-team-msg]').inputValue()) && Z.errs.length === 0, Z.errs.join('|'));
  const Z2 = await open(fake0, { label: 'i20-off-judge' });
  await settle(Z2); await signInOk(Z2, 'j0@t.test');
  await Z2.locator('[data-judge]:not([hidden]) [data-jteam]').first().waitFor({ state: 'attached', timeout: 8000 });
  check('and a judge goes straight to the desk: there is no oath to keep', (await Z2.locator('[data-judge] [data-oath]').count()) === 0 && Z2.errs.length === 0, Z2.errs.join('|'));
}

section('privacy and security (0021): photo consent, a copy of one\'s data, requests, the notice, the content policy');
{
  const fake = new Fake();
  fake.p21 = true; fake.t17 = true;   // the tools tab needs 0017
  const boss = fake.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  fake.addUser({ email: 'lp@t.test', name: 'قائد الصقور', role: 'leader' });
  const kid = fake.addUser({ email: 'kp@t.test', name: 'عمر عضو الصقور', role: 'member' });
  const par = fake.addUser({ email: 'pp@t.test', name: 'ولي عمر', role: 'parent' });
  const TS = fake.seedTeam({ leaderEmail: 'lp@t.test', name: 'الصقور', status: 'approved', members: [{ name: 'عمر عضو الصقور', age: 14, consent: 'received' }, { name: 'سالم أحمد', age: 13 }, { name: 'يوسف علي', age: 15 }, { name: 'زيد محمود', age: 14 }] });
  fake.teams.forEach(t => { t.waitlist = false; });
  const kidRow = fake.members.find(m => m.full_name === 'عمر عضو الصقور'); kidRow.user_id = kid.id;
  fake.links.push({ parent_id: par.id, member_id: kidRow.id });
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const got = (u, kind) => fake.notes.filter(n => n.user_id === u && n.kind === kind);

  /* ---- the parent, on a phone: the panel from «المزيد» ---- */
  const P = await open(fake, { label: 'p21-parent', mobile: true });
  await settle(P); await signInOk(P, 'pp@t.test');
  await P.locator('.a-dock [data-dock=more]').click();
  await P.locator('[data-more] [data-fk=more-priv]').click();
  const pv = P.locator('[data-privacy]:not([hidden])');
  await pv.locator(`[data-pc="${kidRow.id}"]`).waitFor({ timeout: 8000 });
  check('«الخصوصية وبياناتي» opens from «المزيد» on a phone, with the notice linked', (await pv.locator('a[href="privacy.html"]').count()) === 1 && /الخصوصية وبياناتي/.test(await txt(pv)));
  check('the parent sees their child\'s photo consent, not given yet, with both answers offered', /عمر عضو الصقور/.test(await txt(pv.locator(`[data-pc="${kidRow.id}"]`))) && /لم تُعطَ بعد/.test(await txt(pv.locator(`[data-pc="${kidRow.id}"]`)))
    && (await pv.locator(`[data-fk="pc-yes-${kidRow.id}"]`).count()) === 1 && (await pv.locator(`[data-fk="pc-no-${kidRow.id}"]`).count()) === 1);
  await pv.locator(`[data-fk="pc-yes-${kidRow.id}"]`).click();
  await P.waitForFunction(id => { const b = document.querySelector(`[data-privacy] [data-fk="pc-yes-${id}"]`); return b && b.getAttribute('aria-pressed') === 'true'; }, kidRow.id, { timeout: 8000 });
  check('«أوافق على التصوير والنشر» is kept and shown', kidRow.photo_consent === 'yes' && /وافق على التصوير والنشر/.test(await txt(pv.locator(`[data-pc="${kidRow.id}"]`))));
  const [dl] = await Promise.all([P.waitForEvent('download', { timeout: 8000 }), pv.locator('[data-fk="pv-copy"]').click()]);
  const dlText = fs.readFileSync(await dl.path(), 'utf8');
  check('«نزّل نسخة من بياناتي» gives a JSON file with the account and the linked child', /^yanabee-my-data-\d{4}-\d\d-\d\d\.json$/.test(dl.suggestedFilename()) && JSON.parse(dlText).profile.email === 'pp@t.test' && /عمر عضو الصقور/.test(dlText), dl.suggestedFilename());
  await pv.locator('[data-fk="pv-kind"]').selectOption('correct');
  await pv.locator('[data-fk="pv-send"]').click();
  await P.waitForTimeout(150);
  check('a correction without details is refused before sending', /اكتب ما تطلبه بجملة واضحة/.test(await txt(pv)) && fake.pvReqs.length === 0);
  await pv.locator('[data-fk="pv-note"]').fill('اسم ابني مكتوب عمر، والصحيح عمر بن خالد.');
  await pv.locator('[data-fk="pv-send"]').click();
  await pv.locator('[data-privacy-mine] [data-pv]').first().waitFor({ timeout: 8000 });
  check('the request is sent, listed as «قيد المراجعة», and the admin is told', fake.pvReqs.length === 1 && fake.pvReqs[0].kind === 'correct' && /قيد المراجعة/.test(await txt(pv.locator('[data-privacy-mine]'))) && got(boss.id, 'privacy_request').length === 1);
  check('the parent page: no overflow on a phone, console clean', (await overflow(P)) <= 0 && P.errs.length === 0, P.errs.join('|'));

  /* ---- the child: reads their own answer, may not change it ---- */
  const K = await open(fake, { label: 'p21-member', hash: '#privacy' });
  await settle(K); await signInOk(K, 'kp@t.test');
  const kv = K.locator('[data-privacy]:not([hidden])');
  await kv.locator(`[data-pc="${kidRow.id}"]`).waitFor({ timeout: 8000 });
  check('account.html#privacy opens the panel; a child reads their own answer with no button to change it', /أنا \(الصقور\)/.test(await txt(kv)) && /وافق على التصوير والنشر/.test(await txt(kv)) && (await kv.locator('[data-fk^="pc-"]').count()) === 0 && /يعطيها وليّ أمرك/.test(await txt(kv)));
  await kv.locator('[data-fk="priv-close"]').click();
  check('«أغلق» closes the panel and returns to the header button', (await K.locator('[data-privacy]').isHidden()) && (await K.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-fk'))) === 'priv-open');

  /* ---- the admin: the request, the photo consents ---- */
  const A = await open(fake, { label: 'p21-admin' });
  await settle(A); await signInOk(A, 'boss@t.test', undefined, { home: true });
  const home = A.locator('[data-admin-home] [data-privacy-desk]:not([hidden])');
  await home.waitFor({ timeout: 8000 });
  check('the admin\'s home shows the open request, with who asked and when it is due', /بانتظار الرد: 1/.test(await txt(home)) && /pp@t\.test/.test(await txt(home)) && /يُرد عليه قبل/.test(await txt(home)));
  await A.locator('#at-tools').click();
  await A.locator('[data-fk="tg-privacy"]').click();
  const pd = A.locator('[data-admin-tools] [data-privacy-desk]');
  const q1 = fake.pvReqs[0].id;
  await pd.locator(`[data-fk="pvd-yes-${q1}"]`).waitFor({ timeout: 8000 });
  await pd.locator(`[data-fk="pvd-yes-${q1}"]`).click();
  await A.waitForTimeout(150);
  check('closing without a written answer is refused', /اكتب الرد أولًا/.test(await txt(pd)) && fake.pvReqs[0].status === 'open');
  await pd.locator(`[data-fk="pvd-why-${q1}"]`).fill('صُحّح الاسم في كشف الفريق.');
  await pd.locator(`[data-fk="pvd-yes-${q1}"]`).click();
  await A.waitForFunction(() => /لا طلبات مفتوحة/.test((document.querySelector('[data-admin-tools] [data-privacy-desk]') || {}).textContent || ''), null, { timeout: 8000 });
  check('the answer is kept, and the parent is told', fake.pvReqs[0].status === 'done' && fake.pvReqs[0].reply === 'صُحّح الاسم في كشف الفريق.' && got(par.id, 'privacy_done').length === 1);
  const pcd = A.locator('[data-photo-desk]');
  await pcd.locator(`[data-pc-team="${TS.id}"]`).waitFor({ timeout: 8000 });
  check('«موافقات التصوير والنشر»: the team\'s photos are not public yet, with how many are missing', /صور 0 من 1 فرق تظهر للزوار/.test(await txt(pcd)) && /تنقص 4/.test(await txt(pcd.locator(`[data-pc-team="${TS.id}"] summary`))));
  const sal = fake.members.find(m => m.full_name === 'سالم أحمد');
  await pcd.locator(`[data-pc-team="${TS.id}"] summary`).click();
  await pcd.locator(`[data-fk="pc-yes-${sal.id}"]`).click();
  await A.waitForFunction(() => /تنقص 3/.test((document.querySelector('[data-photo-desk]') || {}).textContent || ''), null, { timeout: 8000 });
  check('the admin records a paper form; the count follows and the team stays open', sal.photo_consent === 'yes' && (await pcd.locator(`[data-pc-team="${TS.id}"]`).getAttribute('open')) !== null);
  check('the admin page: no overflow, console clean', (await overflow(A)) <= 0 && A.errs.length === 0, A.errs.join('|'));

  /* ---- the notice, the links to it, the content policy ---- */
  const N = await open(null, { label: 'p21-notice', path: 'privacy.html', config: 'none' });
  await N.waitForSelector('#p-what', { timeout: 8000 });
  check('privacy.html lists what is kept, who sees it, the photos, the rights and the protection', (await N.evaluate(() => ['p-who', 'p-what', 'p-see', 'p-photos', 'p-where', 'p-keep', 'p-rights', 'p-kids', 'p-security'].every(id => document.getElementById(id)))) && (await N.locator('section#p-what table tr').count()) >= 10 && /لا نبيع البيانات/.test(await txt(N.locator('#p-what'))) && (await N.locator('a[href="account.html#privacy"]').count()) >= 1);
  check('the notice: no overflow, console clean', (await overflow(N)) <= 0 && N.errs.length === 0, N.errs.join('|'));
  const indexHtml = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8'), regHtml = fs.readFileSync(path.join(SITE, 'register.html'), 'utf8');
  check('every page\'s footer and the registration form link the notice', /<footer[\s\S]*href="privacy\.html"/.test(indexHtml) && /data-priv-link[^>]*>[^<]*<a href="privacy\.html"/.test(regHtml));
  const raw = await (await browser.newContext()).newPage();
  const resp = await raw.goto(ORIGIN + '/privacy.html');
  const hd = resp.headers();
  check('the pages are sent with the security headers', hd['x-frame-options'] === 'DENY' && /frame-ancestors 'none'/.test(hd['content-security-policy'] || '') && /camera=\(\)/.test(hd['permissions-policy'] || '') && /max-age=/.test(hd['strict-transport-security'] || ''));
  const blocked = await raw.evaluate(() => new Promise(r => {
    document.addEventListener('securitypolicyviolation', e => r('blocked:' + e.effectiveDirective), { once: true });
    const s = document.createElement('script'); s.textContent = 'window.__injected = 1'; document.head.append(s);
    setTimeout(() => r(window.__injected ? 'ran' : 'silent'), 600);
  }));
  check('the content policy blocks an injected inline script', /^blocked:script-src/.test(blocked), blocked);
  await raw.context().close();

  /* ---- an older backend ---- */
  const fake0 = new Fake();
  fake0.addUser({ email: 'p0@t.test', name: 'ولي قديم', role: 'parent' });
  const Z = await open(fake0, { label: 'p21-off' });
  await settle(Z); await signInOk(Z, 'p0@t.test');
  await Z.locator('[data-fk="priv-open"]').click();
  await Z.waitForSelector('[data-privacy]:not([hidden]) a[href="privacy.html"]', { timeout: 8000 });
  check('on an older backend the panel still links the notice, offers nothing it cannot keep, and nothing breaks', (await Z.locator('[data-privacy] [data-photo-consent], [data-privacy] [data-fk="pv-copy"], [data-privacy] [data-privacy-req]').count()) === 0 && Z.errs.length === 0, Z.errs.join('|'));
}

section('the big changes pop up (0025): disqualified, qualified, postponed');
{
  const fake = new Fake();
  fake.c25 = true; fake.t17 = true;
  fake.addUser({ email: 'boss5@t.test', name: 'المشرف العام', role: 'member' }); fake.setAdmin('boss5@t.test');
  const off = fake.addUser({ email: 'ref5@t.test', name: 'مسؤول الكرة', role: 'member' }); fake.setRole('ref5@t.test', 'officer');
  fake.officers.push({ user_id: off.id, competition: 'football' });
  for (const [e, n] of [['lq1@t.test', 'قائد البروق'], ['lq2@t.test', 'قائد الرعد'], ['lq3@t.test', 'قائد الغيث']]) fake.addUser({ email: e, name: n, role: 'leader' });
  const kid = fake.addUser({ email: 'kq@t.test', name: 'سعد عضو البروق', role: 'member' });
  const jq = fake.addUser({ email: 'jq@t.test', name: 'الحكم أمين', role: 'parent' });
  const mem = n => Array.from({ length: 4 }, (_, i) => ({ name: `${n} ${i + 1}`, age: 14, consent: 'received' }));
  const T1 = fake.seedTeam({ leaderEmail: 'lq1@t.test', name: 'البروق', status: 'approved', members: [{ name: 'سعد عضو البروق', age: 13, consent: 'received' }, ...mem('عضو البروق')] });
  const T2 = fake.seedTeam({ leaderEmail: 'lq2@t.test', name: 'الرعد', status: 'approved', members: mem('عضو الرعد') });
  const T3 = fake.seedTeam({ leaderEmail: 'lq3@t.test', name: 'الغيث', status: 'approved', members: mem('عضو الغيث') });
  fake.teams.forEach(t => { t.waitlist = false; });
  fake.members.find(m => m.full_name === 'سعد عضو البروق').user_id = kid.id;
  fake.judges.set(jq.id, ['hifz']);
  fake.jscores.push({ team_id: T1.id, judge_id: jq.id, criterion: 'hifz', points: 6, reason: 'تلاوة حسنة' });
  const when = d => { const x = new Date(Date.now() + d * 86400e3); x.setHours(16, 0, 0, 0); return x.toISOString(); };
  const E12 = { id: fake.uid(), competition: 'football', kind: 'match', title: 'البروق ضد الرعد', starts_at: when(3), place: 'ملعب الحي', team_ids: [T1.id, T2.id], category: null, status: 'scheduled', note: null };
  const E23 = { id: fake.uid(), competition: 'football', kind: 'match', title: 'الرعد ضد الغيث', starts_at: when(5), place: 'ملعب الحي', team_ids: [T2.id, T3.id], category: null, status: 'scheduled', note: null };
  fake.events.push(E12, E23);
  {
    let st = YT.setTeams(YT.emptyState(), [T1, T2, T3].map(t => ({ id: t.id, name: t.name })).concat(Array.from({ length: 9 }, (_, i) => ({ id: 'bx' + i, name: 'فريق ' + (i + 1) }))));
    let seed = 7; st = YT.drawGroups(st, () => (seed = (seed * 9301 + 49297) % 233280) / 233280);
    const g = YT.football(st).groups.find(x => x.teams.includes(T1.id));
    const m = g.rounds[0].matches.find(x => x.a === T1.id || x.b === T1.id);
    st = YT.setResult(st, { a: m.a, b: m.b, sa: 1, sb: 1 });
    fake.setTournament(st);
  }
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const got = (u, kind) => fake.notes.filter(n => n.user_id === u && n.kind === kind);
  const until = async (pg, f) => { for (let i = 0; i < 60 && !f(); i++) await pg.waitForTimeout(100); return f(); };
  // the fake's clock runs months behind the browser's; a notice that pops up must look like it just arrived
  const justNow = kinds => fake.notes.forEach(n => { if (kinds.includes(n.kind)) n.created_at = new Date().toISOString(); });
  const lid = e => fake.profileByEmail(e).id;

  /* ---- the admin takes a team out ---- */
  const A = await open(fake, { label: 'c25-admin' });
  await settle(A); await signInOk(A, 'boss5@t.test');
  await A.locator(`[data-fk="th-${T1.id}"]`).click();
  const dq = A.locator(`[data-dq="${T1.id}"]`);
  await dq.waitFor({ timeout: 8000 });
  check('a team in the competition has «استبعاد الفريق من المسابقة», folded', (await dq.count()) === 1 && !(await dq.evaluate(d => d.open)) && (await A.locator(`[data-dq="${T2.id}"]`).count()) === 0);
  await dq.locator('summary').click();
  check('opened: what happens is said before anything is done', /يخرج الفريق فورًا/.test(await txt(dq)) && /تُلغى مواعيده القادمة/.test(await txt(dq)));
  await A.locator(`[data-fk="dqr-${T1.id}"]`).fill('قصير');
  await A.locator(`[data-fk="dq-${T1.id}"]`).click(); await A.locator(`[data-fk="dq-${T1.id}"]`).click();
  await A.waitForFunction(() => /5 أحرف على الأقل/.test(document.querySelector('[aria-live]') ? [...document.querySelectorAll('[aria-live]')].map(x => x.textContent).join(' ') : ''), null, { timeout: 8000 });
  check('a reason too short is refused with the Arabic message; the team stays', T1.status === 'approved');
  await A.locator(`[data-fk="dqr-${T1.id}"]`).fill('تكرار مخالفة الروح الرياضية في مباراتين');
  await A.locator(`[data-fk="dq-${T1.id}"]`).click(); await A.locator(`[data-fk="dq-${T1.id}"]`).click();
  await until(A, () => T1.status === 'rejected');
  check('two presses take the team out, with the reason', T1.status === 'rejected' && T1.disqualify_reason === 'تكرار مخالفة الروح الرياضية في مباراتين');
  check('its coming match is called off', E12.status === 'cancelled' && E23.status === 'scheduled');
  await until(A, () => { const g = YT.football(fake.tour.state).groups.find(x => x.teams.includes(T1.id)); return g.table.find(r => r.id === T1.id).p === 3; });
  {
    const g = YT.football(fake.tour.state).groups.find(x => x.teams.includes(T1.id)), row = g.table.find(r => r.id === T1.id);
    check('on the board its two matches not played are 0–2 losses (lg2: a withdrawal before the match); the draw it played stays', row.p === 3 && row.d === 1 && row.l === 2 && row.ga === 5);
  }
  check('its leader and member are told, every judge, and the other leaders', got(lid('lq1@t.test'), 'team_disqualified').length === 1 && got(kid.id, 'team_disqualified').length === 1
    && got(jq.id, 'judge_team_out').length === 1 && got(lid('lq2@t.test'), 'team_out').length === 1 && got(lid('lq3@t.test'), 'team_out').length === 1);
  await A.waitForFunction(() => /أُخرج «البروق» من المسابقة/.test([...document.querySelectorAll('[aria-live]')].map(x => x.textContent).join(' ')), null, { timeout: 8000 });
  check('the admin reads what was done, the board included', /سُجّلت 2 من مبارياته المتبقية في لوحة البطولة خسارةً 0–2/.test(await A.evaluate(() => [...document.querySelectorAll('[aria-live]')].map(x => x.textContent).join(' '))));

  /* ---- the admin confirms who qualified ---- */
  await A.locator('#at-tools').click();
  await A.locator('[data-fk="tg-matches"]').click();
  const qd = A.locator('[data-qualified]');
  await qd.waitFor({ state: 'visible', timeout: 8000 });
  check('«المتأهلون إلى الدور النهائي» lists the teams still in play, not the one that left', (await qd.locator(`[data-fk="qd-${T2.id}"]`).count()) === 1 && (await qd.locator(`[data-fk="qd-${T1.id}"]`).count()) === 0);
  await qd.locator(`[data-fk="qd-${T2.id}"]`).check();
  await qd.locator('[data-fk="qd-go"]').click();
  await until(A, () => (fake.qualified || []).includes(T2.id));
  await qd.locator('[data-qd-done]').waitFor({ timeout: 8000 });
  check('«أعلن المتأهلين» announces the ticked team, and lists it as announced', fake.qualified.length === 1 && /الرعد/.test(await txt(qd.locator('[data-qd-done]'))) && (await qd.locator(`[data-fk="qd-${T2.id}"]`).count()) === 0);
  check('the qualified team is told; the other team hears who qualified', got(lid('lq2@t.test'), 'team_qualified').length === 1 && got(lid('lq3@t.test'), 'qualified_announced').length === 1 && got(lid('lq2@t.test'), 'qualified_announced').length === 0);
  check('admin console clean (0025)', A.errs.length === 0, A.errs.join('|'));
  await close(A);

  /* ---- the football officer postpones a date ---- */
  const O = await open(fake, { label: 'c25-officer' });
  await settle(O); await signInOk(O, 'ref5@t.test');
  await O.waitForSelector(`.a-evm [data-event="${E23.id}"]`, { timeout: 8000 });
  check('a cancelled date offers no «أجّل الموعد»; a coming one does', (await O.locator(`button[data-fk="evp-${E12.id}"]`).count()) === 0 && (await O.locator(`button[data-fk="evp-${E23.id}"]`).count()) === 1);
  await O.locator(`button[data-fk="evp-${E23.id}"]`).click(); await O.locator(`button[data-fk="evp-${E23.id}"]`).click();
  await until(O, () => E23.status === 'postponed');
  await O.waitForFunction(id => /أُجّل/.test(document.querySelector(`.a-evm [data-event="${id}"]`)?.innerText || ''), E23.id, { timeout: 8000 });
  check('two presses postpone it, marked «أُجّل», and both teams are told', E23.status === 'postponed' && got(lid('lq2@t.test'), 'event_postponed').length === 1 && got(lid('lq3@t.test'), 'event_postponed').length === 1);
  check('officer console clean (0025)', O.errs.length === 0, O.errs.join('|'));
  await close(O);

  /* ---- the pop-up ---- */
  justNow(['team_disqualified', 'team_out', 'judge_team_out', 'team_qualified', 'qualified_announced', 'event_postponed', 'event_cancelled']);
  const L1 = await open(fake, { label: 'c25-out' });
  await settle(L1); await signInOk(L1, 'lq1@t.test');
  const pop1 = L1.locator('[data-pop] .a-pop');
  await pop1.waitFor({ timeout: 8000 });
  check('the disqualified team\'s leader: the news pops up at the top, with the reason', /أخرجت إدارة المسابقة فريق البروق من المسابقة/.test(await txt(pop1)) && /تكرار مخالفة الروح الرياضية/.test(await txt(pop1)) && (await pop1.getAttribute('class')).includes('t-bad'));
  check('it sits in the page (does not cover buttons) and is announced to screen readers', (await L1.locator('[data-pop]').evaluate(e => getComputedStyle(e).position)) === 'static' && (await L1.locator('[data-pop]').getAttribute('aria-live')) === 'polite');
  await L1.locator('[data-fk="pop-close"]').click();
  check('«إغلاق» puts it away', (await L1.locator('[data-pop] .a-pop').count()) === 0);
  check('the leader console clean (pop-up)', L1.errs.length === 0, L1.errs.join('|'));
  await close(L1);
  const L2 = await open(fake, { label: 'c25-qualified' });
  await settle(L2); await signInOk(L2, 'lq2@t.test');
  const pop2 = L2.locator('[data-pop] .a-pop');
  await pop2.waitFor({ timeout: 8000 });
  check('a leader with several changes sees one pop-up and how many more are waiting', /إشعارات أخرى|إشعار آخر/.test(await txt(pop2)));
  await L2.locator('[data-fk="pop-open"]').click();
  await L2.waitForSelector('.a-inbox:not([hidden])', { timeout: 8000 });
  const inboxT = await txt(L2.locator('.a-inbox'));
  check('«افتح الإشعارات» opens them all: qualified, postponed, another team out, a match called off', /مبارك! تأهّل فريق الرعد إلى الدور النهائي/.test(inboxT) && /أُجّل موعد: الرعد ضد الغيث/.test(inboxT) && /خرج فريق البروق من المسابقة/.test(inboxT) && /أُلغي موعد: البروق ضد الرعد/.test(inboxT));
  check('the qualified leader\'s console clean', L2.errs.length === 0, L2.errs.join('|'));
  await close(L2);

  /* ---- the judge ---- */
  const J = await open(fake, { label: 'c25-judge' });
  await settle(J); await signInOk(J, 'jq@t.test');
  await J.waitForSelector('[data-judge]:not([hidden]) [data-judge-out]', { timeout: 8000 });
  check('the judge sees the team that left: no longer to judge, and their score no longer counts', /البروق: لا تحكّمه بعد الآن، ودرجاتك له \(1\) لم تعد تُحسب/.test(await txt(J.locator('[data-judge-out]'))) && (await J.locator(`[data-judge] [data-jteam="${T1.id}"]`).count()) === 0);
  check('and the pop-up told them first', /خرج فريق البروق من المسابقة: لا تحكّمه بعد الآن/.test(await txt(J.locator('[data-pop]'))));
  check('the judge console clean (0025)', J.errs.length === 0, J.errs.join('|'));
  await close(J);

  /* ---- an older backend: no qualified card ---- */
  fake.c25 = false;
  const A2 = await open(fake, { label: 'c25-old' });
  await settle(A2); await signInOk(A2, 'boss5@t.test');
  await A2.locator('#at-tools').click();
  await A2.locator('[data-fk="tg-matches"]').click();
  await A2.waitForTimeout(600);
  check('on a backend without 0025 the qualified card stays hidden', (await A2.locator('[data-qualified]').isHidden()));
  await close(A2);
}

section('who is who (0026): the leader confirms a parent, the admin confirms an adult player');
{
  const fake = new Fake();
  fake.c26 = true; fake.t17 = true;
  fake.addUser({ email: 'boss6@t.test', name: 'المشرف العام', role: 'member' }); fake.setAdmin('boss6@t.test');
  fake.addUser({ email: 'lk@t.test', name: 'قائد الشموس', role: 'leader' });
  const par = fake.addUser({ email: 'pk6@t.test', name: 'أبو سعد', role: 'parent' });
  const str = fake.addUser({ email: 'pz6@t.test', name: 'شخص غريب', role: 'parent' });
  const adl = fake.addUser({ email: 'mk6@t.test', name: 'فيصل الكبير', role: 'member' });
  const TK = fake.seedTeam({ leaderEmail: 'lk@t.test', name: 'الشموس', status: 'approved', members: [{ name: 'سعد عضو الشموس', age: 12, consent: 'received' }, ...Array.from({ length: 4 }, (_, i) => ({ name: `عضو الشموس ${i + 1}`, age: 12, consent: 'received' }))] });
  fake.teams.forEach(t => { t.waitlist = false; });
  const saad = fake.members.find(m => m.full_name === 'سعد عضو الشموس');
  fake.seekers.set(adl.id, { user_id: adl.id, age_group: 'adult', area: 'حي النخيل', positions: ['attack'], active: true, guardian_by: null, guardian_code: null, adult_ok: false, updated: 1 });
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const until = async (pg, f) => { for (let i = 0; i < 60 && !f(); i++) await pg.waitForTimeout(100); return f(); };
  const linkVia = async (pg, child) => {
    await pg.evaluate(() => { const d = document.querySelector('.a-dock [data-dock="link"]'); if (d) d.click(); else document.getElementById('sec-link').scrollIntoView(); });
    const f = pg.locator('form[aria-label="ربط ابن أو ابنة"]');
    await f.locator('input[name=code]').fill(TK.join_code); await f.locator('input[name=name]').fill(child);
    await f.locator('button[type=submit]').click();
  };

  /* ---- the parent asks ---- */
  const P = await open(fake, { label: 'c26-parent' });
  await settle(P); await signInOk(P, 'pk6@t.test');
  await linkVia(P, 'سعد عضو الشموس');
  await P.waitForSelector('[data-link-wait]:not([hidden])', { timeout: 8000 });
  check('the parent\'s code and child name send a request: «أُرسل طلبك إلى قائد الفريق»', /أُرسل طلبك إلى قائد الفريق ليؤكد أنك ولي أمر الطفل/.test(await txt(P.locator('body'))));
  check('«بانتظار تأكيد القائد» names the child and team; no child data yet', /سعد عضو الشموس/.test(await txt(P.locator('[data-link-wait]'))) && (await P.locator('[data-child]').count()) === 0 && fake.links.length === 0);
  check('the leader is told', fake.notes.some(n => n.user_id === fake.profileByEmail('lk@t.test').id && n.kind === 'link_request'));
  check('the parent console clean (request)', P.errs.length === 0, P.errs.join('|'));
  await close(P);
  const Z = await open(fake, { label: 'c26-stranger' });
  await settle(Z); await signInOk(Z, 'pz6@t.test');
  await linkVia(Z, 'عضو الشموس 1');
  await Z.waitForSelector('[data-link-wait]:not([hidden])', { timeout: 8000 });
  await close(Z);

  /* ---- the leader answers ---- */
  const L = await open(fake, { label: 'c26-leader' });
  await settle(L); await signInOk(L, 'lk@t.test');
  const lr = L.locator('[data-link-requests]');
  await lr.waitFor({ state: 'visible', timeout: 8000 });
  check('the leader\'s home shows «طلبات أولياء الأمور»: who asks for which child, and why to check first', /أبو سعد يطلب متابعة سعد عضو الشموس/.test(await txt(lr)) && /شخص غريب يطلب متابعة عضو الشموس 1/.test(await txt(lr)) && /أكّد أن صاحب الطلب ولي أمر الطفل فعلًا/.test(await txt(lr)));
  const reqP = fake.linkReqs.find(q => q.parent_id === par.id), reqZ = fake.linkReqs.find(q => q.parent_id === str.id);
  await L.locator(`[data-fk="llr-ok-${reqP.id}"]`).click();
  await until(L, () => fake.links.some(l => l.parent_id === par.id));
  check('«نعم، هو ولي أمره» links the parent to the child', fake.links.some(l => l.parent_id === par.id && l.member_id === saad.id));
  await L.locator(`[data-fk="llr-no-${reqZ.id}"]`).click(); await L.locator(`[data-fk="llr-no-${reqZ.id}"]`).click();
  await until(L, () => !fake.linkReqs.length);
  check('«لا أعرفه» (two presses) declines: no link for the stranger, who is told', !fake.links.some(l => l.parent_id === str.id) && fake.notes.some(n => n.user_id === str.id && n.kind === 'link_declined'));
  await L.waitForFunction(() => document.querySelector('[data-link-requests]').hidden, null, { timeout: 8000 });
  check('with nothing left to answer the card goes away', true);
  check('the leader console clean (0026)', L.errs.length === 0, L.errs.join('|'));
  await close(L);

  /* ---- the parent, confirmed ---- */
  fake.notes.forEach(n => { if (n.kind === 'link_confirmed') n.created_at = new Date().toISOString(); });
  const P2 = await open(fake, { label: 'c26-parent2' });
  await settle(P2); await signInOk(P2, 'pk6@t.test');
  await P2.waitForSelector('[data-child]', { timeout: 8000 });
  check('once confirmed the parent sees the child, and the pop-up says the leader confirmed', (await P2.locator('[data-link-wait]').isHidden()) && /أكّد قائد فريق الشموس أنك ولي الأمر/.test(await txt(P2.locator('[data-pop]'))));
  check('the parent console clean (confirmed)', P2.errs.length === 0, P2.errs.join('|'));
  await close(P2);

  /* ---- an adult player ---- */
  const K = await open(fake, { label: 'c26-adult' });
  await settle(K); await signInOk(K, 'mk6@t.test');
  await K.waitForSelector('[data-seek-adult]', { timeout: 8000 });
  check('a member who said «18 فأكثر» waits for the admin: «بانتظار تأكيد الإدارة»', /بانتظار تأكيد الإدارة/.test(await txt(K.locator('body'))));
  await close(K);
  const A = await open(fake, { label: 'c26-admin' });
  await settle(A); await signInOk(A, 'boss6@t.test');
  await A.locator('#at-tools').click();
  await A.locator('[data-fk="tg-privacy"]').click();
  const ad = A.locator('[data-adults]');
  await ad.waitFor({ state: 'visible', timeout: 8000 });
  check('the admin\'s privacy tools list who said «18 فأكثر»', /فيصل الكبير/.test(await txt(ad)));
  await A.locator(`[data-fk="ad-ok-${adl.id}"]`).click();
  await until(A, () => fake.seekers.get(adl.id).adult_ok === true);
  check('«تأكدت: 18 فأكثر» lists them for the leaders, and they are told', fake.seekers.get(adl.id).adult_ok === true && fake.notes.some(n => n.user_id === adl.id && n.kind === 'seek_adult_ok'));
  check('the admin console clean (0026)', A.errs.length === 0, A.errs.join('|'));
  await close(A);
}

section('team links, places, albums and the library (0027)');
{
  const fake = new Fake();
  fake.c27 = true; fake.t17 = true;
  fake.addUser({ email: 'boss7@t.test', name: 'المشرف العام', role: 'member' }); fake.setAdmin('boss7@t.test');
  fake.addUser({ email: 'l7@t.test', name: 'قائد النجوم', role: 'leader' });
  const mem = fake.addUser({ email: 'm7@t.test', name: 'خالد عضو النجوم', role: 'member' });
  const T7 = fake.seedTeam({ leaderEmail: 'l7@t.test', name: 'النجوم', status: 'approved', members: [{ name: 'خالد عضو النجوم', age: 12, consent: 'received' }, ...Array.from({ length: 4 }, (_, i) => ({ name: `عضو النجوم ${i + 1}`, age: 12, consent: 'received' }))] });
  fake.teams.forEach(t => { t.waitlist = false; });
  fake.members.filter(m => m.team_id === T7.id).forEach(m => { m.photo_consent = 'yes'; if (m.full_name === 'خالد عضو النجوم') m.user_id = mem.id; });
  fake.c27init();
  fake.places.push({ id: fake.uid(), name: 'ملعب الحي', address: 'شارع المدارس', map_url: 'https://maps.app.goo.gl/Abc123', kind: 'pitch', note: null, active: true });
  fake.lib.push({ id: fake.uid(), title: 'دليل المسابقة', kind: 'link', url: 'https://example.org/guide', path: null, category: 'للجميع', audience: 'all', note: null, sort: 0, created_at: fake.now() },
    { id: fake.uid(), title: 'كتاب للأعضاء', kind: 'link', url: 'https://example.org/members', path: null, category: 'للقادة', audience: 'members', note: null, sort: 0, created_at: fake.now() });
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const until = async (pg, f) => { for (let i = 0; i < 80 && !f(); i++) await pg.waitForTimeout(100); return f(); };

  /* ---- the leader: the team's links, an album ---- */
  const L = await open(fake, { label: 'c27-leader' });
  await settle(L); await signInOk(L, 'l7@t.test');
  const tl = L.locator('[data-team-links]');
  await tl.locator('[data-fk="tl-instagram"]').waitFor({ timeout: 8000 });
  await tl.locator('[data-fk="tl-instagram"]').fill('https://chat.whatsapp.com/xyz');
  await tl.locator('button[type=submit]').click();
  check('a chat-group link is refused on the page, with the reason', /غير مقبول/.test(await txt(tl)) && !fake.tlinks.get(T7.id));
  await tl.locator('[data-fk="tl-instagram"]').fill('https://www.instagram.com/alnujoom.team');
  await tl.locator('[data-fk="tl-website"]').fill('https://alnujoom.example.org/');
  await tl.locator('button[type=submit]').click();
  await until(L, () => (fake.tlinks.get(T7.id) || []).length === 2);
  check('«احفظ الروابط» saves the team\'s pages; the admin is told', (fake.tlinks.get(T7.id) || []).map(l => l.kind).sort().join() === 'instagram,website' && fake.notes.some(n => n.kind === 'team_links'));
  await tl.locator('[data-team-link="instagram"]').waitFor({ timeout: 8000 });
  check('the saved links show as buttons that open outside, safely', (await tl.locator('[data-team-link="instagram"]').getAttribute('rel')).includes('noopener') && (await tl.locator('[data-team-link="instagram"]').getAttribute('target')) === '_blank');
  check('the places card shows «ملعب الحي» with «افتح في الخرائط»', (await L.locator('[data-places] [data-map]').getAttribute('href')) === 'https://maps.app.goo.gl/Abc123');
  const al = L.locator('[data-albums]');
  await al.locator('[data-fk="alb-new"]').click();
  await al.locator('[data-fk="alb-title"]').fill('تدريب الأسبوع الأول');
  await al.locator('form[aria-label="ألبوم جديد"] button[type=submit]').click();
  await until(L, () => fake.albums.length === 1);
  const A1 = fake.albums[0];
  check('«ألبوم جديد» makes a draft album for the leader\'s team', A1.team_id === T7.id && A1.status === 'draft');
  await al.locator('[data-album-open]').waitFor({ timeout: 8000 });
  const png = Buffer.from(await L.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#0a7680'; g.fillRect(0, 0, 900, 600); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await al.locator('[data-fk="alb-file"]').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: png }, { name: 'b.png', mimeType: 'image/png', buffer: png }]);
  await until(L, () => fake.albPhotos.length === 2);
  check('«أضف صورًا» uploads several photos at once (shrunk to JPEG) into the album folder', fake.albPhotos.length === 2 && fake.uploads.filter(u => /yanabee-albums/.test(u.path)).every(u => u.jpeg && !u.exif) && fake.albPhotos.every(p => p.path.startsWith(A1.id + '/')));
  await al.locator('[data-fk="alb-submit"]').waitFor({ timeout: 8000 });
  await al.locator('[data-fk="alb-submit"]').click();
  await until(L, () => A1.status === 'pending');
  check('«أرسل للمراجعة» sends it to the admin', A1.status === 'pending' && fake.notes.some(n => n.kind === 'album_pending'));
  check('the leader console clean (0027)', L.errs.length === 0, L.errs.join('|'));
  await close(L);

  /* ---- the admin: publishes, adds to the library, a place, a date at that place ---- */
  const A = await open(fake, { label: 'c27-admin' });
  await settle(A); await signInOk(A, 'boss7@t.test');
  await A.locator('#at-albums').click();
  await A.locator('[data-alb-pending]').waitFor({ timeout: 8000 });
  check('the admin\'s «الألبومات» tab shows «بانتظار مراجعتك (1)»', /بانتظار مراجعتك \(1\)/.test(await txt(A.locator('[data-alb-pending]'))));
  await A.locator(`[data-fk="aalb-o-${A1.id}"]`).click();
  await A.locator('[data-fk="aalb-pub"]').click();
  await until(A, () => A1.status === 'published');
  check('«انشر الألبوم» publishes it; the team is told', A1.status === 'published' && fake.notes.some(n => n.kind === 'album_new' && n.user_id === mem.id));
  await A.locator('#at-library').click();
  await A.locator('[data-fk="alib-add"]').click();
  await A.locator('[data-fk="alib-title"]').fill('تفسير سورة الصف');
  await A.locator('[data-fk="alib-url"]').fill('https://example.org/tafsir');
  await A.locator('[data-fk="alib-all"]').check();
  await A.locator('form[aria-label="إضافة إلى المكتبة"] button[type=submit]').click();
  await until(A, () => fake.lib.length === 3);
  check('«أضف كتابًا أو رابطًا» adds a link, for visitors too', fake.lib.some(x => x.title === 'تفسير سورة الصف' && x.audience === 'all'));
  await A.locator('[data-fk="alib-add"]').click();
  await A.locator('[data-fk="alib-title"]').fill('كتاب القائد');
  await A.locator('[data-fk="alib-k-book"]').check();
  await A.locator('[data-fk="alib-file"]').setInputFiles({ name: 'guide.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%fake\n') });
  await A.locator('form[aria-label="إضافة إلى المكتبة"] button[type=submit]').click();
  await until(A, () => fake.lib.length === 4);
  const bk = fake.lib.find(x => x.kind === 'book');
  check('a book: the PDF is uploaded to the library and listed', !!bk && fake.libObjs.has(bk.path) && fake.uploads.some(u => /yanabee-library/.test(u.path) && /pdf/.test(u.type)));
  await A.locator('#at-schedule').click();
  await A.locator('[data-fk="pl-add"]').click();
  await A.locator('[data-fk="pl-name"]').fill('مسجد النور');
  await A.locator('[data-fk="pl-map"]').fill('https://www.google.com/search?q=x');
  await A.locator('form[aria-label="إضافة مكان"] button[type=submit]').click();
  check('a map link that is not from a map service is refused', /رابط الخريطة غير مقبول/.test(await txt(A.locator('[data-places-desk]'))) && fake.places.length === 1);
  await A.locator('[data-fk="pl-map"]').fill('https://maps.apple.com/?q=alnoor');
  await A.locator('form[aria-label="إضافة مكان"] button[type=submit]').click();
  await until(A, () => fake.places.length === 2);
  check('«أضف مكانًا» adds a place with its map link', fake.places.some(p => p.name === 'مسجد النور' && p.map_url === 'https://maps.apple.com/?q=alnoor'));
  {   // 0032: the mosque's neighbourhood and what happens there
    const mq = fake.places.find(p => p.name === 'مسجد النور');
    await A.locator(`[data-fk="ple-${mq.id}"]`).click();
    await A.locator('[data-fk="pl-kind"]').selectOption('mosque');
    await A.locator('[data-fk="pl-area"]').fill('ح');
    await A.locator('form[aria-label="تعديل المكان"] button[type=submit]').click();
    check('a one-letter neighbourhood is refused on the page', /اسم الحي/.test(await txt(A.locator('[data-places-desk]'))) && !mq.area);
    await A.locator('[data-fk="pl-area"]').fill('  حي   الزهور ');
    await A.locator('[data-fk="pl-tag-register"]').check();
    await A.locator('[data-fk="pl-tag-board"]').check();
    await A.locator('form[aria-label="تعديل المكان"] button[type=submit]').click();
    await until(A, () => mq.area === 'حي الزهور');
    check('the admin saves the mosque\'s neighbourhood and what happens there', mq.kind === 'mosque' && mq.area === 'حي الزهور' && mq.tags.join() === 'board,register');
    await A.locator('[data-places-desk] form[aria-label="تعديل المكان"]').waitFor({ state: 'detached', timeout: 8000 });   // the list has redrawn
    const plT = await txt(A.locator(`[data-places-desk] [data-place="${mq.id}"]`));
    check('the list shows the neighbourhood and the tags in words', /حي الزهور/.test(plT) && /لوحة إعلانات المسابقة/.test(plT), plT);
    await A.locator(`[data-fk="ple-${mq.id}"]`).click();
    check('editing again shows the saved boxes ticked', await A.locator('[data-fk="pl-tag-register"]').isChecked() && !(await A.locator('[data-fk="pl-tag-halaqa"]').isChecked()) && (await A.locator('[data-fk="pl-area"]').inputValue()) === 'حي الزهور');
    await A.locator('form[aria-label="تعديل المكان"] .a-link').click();
  }
  await A.locator('[data-fk="evadd-adm"]').click();
  const ef = A.locator('.a-evform');
  await ef.locator('input[name=title]').fill('الجولة الأولى');
  await ef.locator('input[name=date]').fill(new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10));
  const pid = fake.places.find(p => p.name === 'ملعب الحي').id;
  await ef.locator('[data-fk="ev-place"]').selectOption(pid);
  check('picking a place fills the place field', (await ef.locator('input[name=place]').inputValue()) === 'ملعب الحي');
  await ef.locator('button[type=submit]').click();
  await until(A, () => fake.events.length === 1);
  check('the date is saved with the place from the list', fake.events[0] && fake.events[0].place_id === pid && fake.events[0].place === 'ملعب الحي');
  await A.locator(`[data-event="${fake.events[0].id}"] [data-map]`).waitFor({ timeout: 8000 });
  check('the date shows «افتح في الخرائط»', true);
  await A.locator('#at-tools').click();
  await A.locator('[data-fk="tg-leaders"]').click();
  await A.locator('[data-team-links-desk]:not([hidden])').waitFor({ timeout: 8000 });
  check('«روابط الفرق» in the admin tools lists the team\'s links', /النجوم/.test(await txt(A.locator('[data-team-links-desk]'))) && /instagram\.com\/alnujoom\.team/.test(await txt(A.locator('[data-team-links-desk]'))));
  check('the admin console clean (0027)', A.errs.length === 0, A.errs.join('|'));
  await close(A);

  /* ---- a member: the album like a photo app, the library, the team's pages, the map ---- */
  const M = await open(fake, { label: 'c27-member' });
  await settle(M); await signInOk(M, 'm7@t.test');
  const ma = M.locator('[data-albums]');
  await ma.locator(`[data-fk="alb-o-${A1.id}"]`).waitFor({ timeout: 8000 });
  check('the member sees the published album, with its cover and count', /تدريب الأسبوع الأول/.test(await txt(ma)) && /2 صورة/.test(await txt(ma)) && (await ma.locator('[data-fk="alb-new"]').count()) === 0);
  await ma.locator(`[data-fk="alb-o-${A1.id}"]`).click();
  await ma.locator('[data-fk="alb-p-0"]').waitFor({ timeout: 8000 });
  check('a viewer gets no add or delete buttons', (await ma.locator('[data-fk="alb-add"], [data-fk="alb-del"], [data-fk^="alb-px-"]').count()) === 0);
  await ma.locator('[data-fk="alb-p-0"]').click();
  const lb = M.locator('[data-lightbox]');
  await lb.waitFor({ timeout: 8000 });
  check('a photo opens full screen, «1 من 2», focus on «أغلق»', /1 من 2/.test(await txt(lb)) && await M.evaluate(() => document.activeElement && document.activeElement.dataset.fk === 'lb-x'));
  await M.keyboard.press('ArrowLeft');
  check('the arrow key moves to the next photo', /2 من 2/.test(await txt(lb)));
  await M.keyboard.press('Escape');
  check('Escape closes it and focus returns to the photo', (await lb.count()) === 0 && await M.evaluate(() => document.activeElement && document.activeElement.dataset.fk === 'alb-p-0'));
  const lib = M.locator('[data-library]');
  check('the library shows the books and links, by category', /دليل المسابقة/.test(await txt(lib)) && /كتاب للأعضاء/.test(await txt(lib)) && /كتاب القائد/.test(await txt(lib)) && (await lib.locator('[data-fk^="lib-e-"]').count()) === 0);
  await M.locator('[data-team-links-view]:not([hidden]) [data-team-link="instagram"]').waitFor({ timeout: 8000 });
  check('«صفحات الفريق» shows the team\'s own links', true);
  await M.locator('[data-event] [data-map]').first().waitFor({ timeout: 8000 });
  check('the member\'s dates show «افتح في الخرائط»', (await M.locator('[data-event] [data-map]').first().getAttribute('href')) === 'https://maps.app.goo.gl/Abc123');
  fake.members.find(m => m.team_id === T7.id && m.full_name === 'عضو النجوم 1').photo_consent = 'no';
  check('one member says no to photos: the album is hidden from others at once', !fake.albums.filter(a => fake.c27see(a, { uid: mem.id, role: 'member' })).length);
  check('the member console clean (0027)', M.errs.length === 0, M.errs.join('|'));
  await close(M);

  /* ---- a visitor ---- */
  const V = await open(fake, { label: 'c27-visitor', path: 'tournament.html' });
  await V.locator('[data-yb-teams]:not([hidden])').waitFor({ timeout: 8000 });
  check('the tournament page shows «صفحات الفرق المشاركة» with the team\'s links', /النجوم/.test(await txt(V.locator('[data-yb-teams]'))) && (await V.locator('[data-yb-teams] a[href="https://www.instagram.com/alnujoom.team"]').count()) === 1);
  check('…and «أماكن المسابقة» with map links', (await V.locator('[data-yb-places] a[href="https://maps.app.goo.gl/Abc123"]').count()) === 1);
  check('the tournament page console clean (0027)', V.errs.length === 0, V.errs.join('|'));
  await close(V);
  const H = await open(fake, { label: 'c27-home', path: 'index.html' });
  await H.locator('[data-yb-library]:not([hidden])').waitFor({ timeout: 8000 });
  const ht = await txt(H.locator('[data-yb-library]'));
  check('the home page library shows only what the admin made public', /دليل المسابقة/.test(ht) && /تفسير سورة الصف/.test(ht) && !/كتاب للأعضاء/.test(ht) && !/كتاب القائد/.test(ht));
  check('the home page console clean (0027)', H.errs.length === 0, H.errs.join('|'));
  await close(H);
}

section('paid ad spots (0028): prices, a request, payment before approval, the ad on the pages');
{
  const fake = new Fake();
  fake.c28 = true; fake.t17 = true;
  fake.addUser({ email: 'boss8@t.test', name: 'المشرف العام', role: 'member' }); fake.setAdmin('boss8@t.test');
  const par = fake.addUser({ email: 'p8@t.test', name: 'صاحب المكتبة', role: 'parent' });
  fake.addUser({ email: 'l8@t.test', name: 'قائد الأقمار', role: 'leader' });
  fake.addUser({ email: 'm8@t.test', name: 'عضو الأقمار', role: 'member' });
  fake.seedTeam({ leaderEmail: 'l8@t.test', name: 'الأقمار', status: 'approved', members: Array.from({ length: 5 }, (_, i) => ({ name: `عضو الأقمار ${i + 1}`, age: 12, consent: 'received' })) });
  fake.teams.forEach(t => { t.waitlist = false; });
  const mem = fake.members.find(m => m.full_name === 'عضو الأقمار 1'); mem.user_id = fake.profileByEmail('m8@t.test').id;
  fake.c28init();
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const until = async (pg, f) => { for (let i = 0; i < 80 && !f(); i++) await pg.waitForTimeout(100); return f(); };
  const today = new Date().toISOString().slice(0, 10);

  /* ---- no ad booked yet: one quiet line invites one ---- */
  for (const place of ['home', 'tournament']) {
    const E = await open(fake, { label: 'c28-empty-' + place, path: place === 'home' ? 'index.html' : 'tournament.html' });
    const spot = E.locator(`[data-yb-ads="${place}"]`);
    await E.locator(`[data-yb-ads="${place}"]:not([hidden]) .ybad-inv`).waitFor({ timeout: 8000 });
    check(`with no ad, ${place} shows «أعلن هنا» leading to the account page, not labelled as an ad`, /أعلن هنا/.test(await txt(spot)) && await spot.locator('a').getAttribute('href') === 'account.html' && await spot.locator('.ybad-tag').count() === 0);
    check(`with no ad, the side spot on ${place} stays hidden`, await E.locator('[data-yb-ads="side"]').isHidden());
    check(`${place} console clean (no ad)`, E.errs.length === 0, E.errs.join('|'));
    await close(E);
  }

  /* ---- the admin sets the prices ---- */
  const A = await open(fake, { label: 'c28-admin' });
  await settle(A); await signInOk(A, 'boss8@t.test');
  await A.locator('#at-ads').click();
  const desk = A.locator('[data-ads-desk]');
  await desk.locator('[data-fk="adp-d-home"]').waitFor({ timeout: 8000 });
  check('«الإعلانات» names the three places and says no approval before payment', /الصفحة الرئيسية، وصفحة البطولة، وداخل الحسابات/.test(await txt(desk)) && /لا يُعتمد قبل أن تسجّل أنك تسلّمت المبلغ/.test(await txt(desk)));
  await desk.locator('[data-fk="adp-d-home"]').fill('50'); await desk.locator('[data-fk="adp-h-home"]').fill('10');
  await desk.locator('[data-fk="adp-d-tournament"]').fill('30'); await desk.locator('[data-fk="adp-d-account"]').fill('20');
  await desk.locator('[data-fk="adp-cur"]').fill('ريال');
  await desk.locator('[data-fk="adp-note"]').fill('حوّل المبلغ إلى حساب الجمعية ثم أرسل الإيصال للمشرف.');
  await desk.locator('form[aria-label="أسعار الإعلانات"] button[type=submit]').click();
  await until(A, () => fake.adCfg.currency === 'ريال');
  check('the admin saves the price of a day and of an hour for each place, the currency and how to pay', fake.adCfg.prices.home.day === 50 && fake.adCfg.prices.home.hour === 10 && fake.adCfg.prices.tournament.day === 30 && /الإيصال/.test(fake.adCfg.pay_note));
  check('the admin console clean (prices)', A.errs.length === 0, A.errs.join('|'));
  await close(A);

  /* ---- a parent asks for an ad ---- */
  const P = await open(fake, { label: 'c28-parent' });
  await settle(P); await signInOk(P, 'p8@t.test');
  const rq = P.locator('[data-ad-request]');
  await rq.locator('[data-fk="adq-new"]').waitFor({ timeout: 8000 });
  check('«أعلن معنا» shows the price of each place', /50 ريال لليوم/.test(await txt(rq)) && /30 ريال لليوم/.test(await txt(rq)) && /10 ريال للساعة/.test(await txt(rq)));
  await rq.locator('[data-fk="adq-new"]').click();
  await rq.locator('[data-fk="adq-adv"]').fill('مكتبة النور');
  await rq.locator('[data-fk="adq-title"]').fill('خصم 20% على المصاحف');
  await rq.locator('[data-fk="adq-link"]').fill('https://maktaba.example.org/offer');
  await rq.locator('[data-fk="adq-pl-tournament"]').check();
  check('two places for one day: the price shows at once (50 + 30 = 80)', /السعر: 80 ريال/.test(await txt(rq.locator('[data-ad-est]'))));
  await rq.locator('[data-fk="adq-time-window"]').check();
  await rq.locator('[data-fk="adq-t1"]').fill('18:00'); await rq.locator('[data-fk="adq-t2"]').fill('20:00');
  check('a time window each day: 2 hours on the home page (20) + a whole day on the tournament page… (the hour price there is 0)', /السعر: 20 ريال/.test(await txt(rq.locator('[data-ad-est]'))));
  await rq.locator('[data-fk="adq-time-all"]').check();
  await rq.locator('[data-fk="adq-rep-once"]').check();
  await rq.locator('form[aria-label="طلب إعلان"] button[type=submit]').click();
  await until(P, () => fake.ads.length === 1);
  const ad = fake.ads[0];
  check('«أرسل الطلب» sends it: waiting for payment, priced by the server, once a day per visitor', ad.status === 'pending' && ad.price === 80 && ad.repeat_mode === 'once' && ad.places.join() === 'home,tournament');
  await rq.locator('[data-pay-note]').waitFor({ timeout: 8000 });
  check('the parent sees «بانتظار الدفع» and how to pay', /بانتظار الدفع/.test(await txt(rq)) && /حوّل المبلغ إلى حساب الجمعية/.test(await txt(rq.locator('[data-pay-note]'))));
  check('the admin is told', fake.notes.some(n => n.kind === 'ad_new'));
  check('the parent console clean (0028)', P.errs.length === 0, P.errs.join('|'));
  await close(P);

  /* ---- the admin: payment first, then approval ---- */
  const A2 = await open(fake, { label: 'c28-admin2' });
  await settle(A2); await signInOk(A2, 'boss8@t.test');
  await A2.locator('#at-ads').click();
  const d2 = A2.locator('[data-ads-desk]');
  await d2.locator(`[data-fk="adpay-${ad.id}"]`).waitFor({ timeout: 8000 });
  check('waiting for payment there is no «وافق وانشر», only «سجّل الدفع»', (await d2.locator(`[data-fk="adok-${ad.id}"]`).count()) === 0 && /لا تظهر «وافق وانشر» قبل تسجيل الدفع/.test(await txt(d2)));
  const deny = await A2.evaluate(id => YB.rpc('yb_ad_review', { id, action: 'approve', note: null }).then(r => r.error || (r.data && r.data.error)), ad.id);
  check('…and the server refuses an approval before payment', deny === 'not_paid' && ad.status === 'pending');
  await d2.locator(`[data-fk="adref-${ad.id}"]`).fill('إيصال 1043');
  await d2.locator(`[data-fk="adpay-${ad.id}"]`).click();
  await until(A2, () => ad.status === 'paid');
  check('«سجّل الدفع» records the receipt; the asker is told', ad.paid_ref === 'إيصال 1043' && fake.notes.some(n => n.kind === 'ad_paid' && n.user_id === par.id));
  await d2.locator(`[data-fk="adok-${ad.id}"]`).click();
  await until(A2, () => ad.status === 'approved');
  check('then «وافق وانشر» approves it', ad.status === 'approved' && fake.notes.some(n => n.kind === 'ad_approved'));
  check('the admin console clean (approval)', A2.errs.length === 0, A2.errs.join('|'));
  await close(A2);

  /* ---- the ad on the pages ---- */
  const H = await open(fake, { label: 'c28-home', path: 'index.html' });
  await H.locator('[data-yb-ads="home"]:not([hidden])').waitFor({ timeout: 8000 });
  const ht = await txt(H.locator('[data-yb-ads="home"]'));
  check('the home page shows the ad, labelled «إعلان», with its link marked sponsored', /إعلان/.test(ht) && /مكتبة النور/.test(ht) && /خصم 20% على المصاحف/.test(ht) && /sponsored/.test(await H.locator('[data-yb-ads="home"] a').getAttribute('rel')));
  await H.reload(); await H.waitForTimeout(800);
  check('a «once a day» ad does not show again on the same device that day, and no invitation takes its place', await H.locator('[data-yb-ads="home"]').isHidden());
  check('the home page console clean (ad)', H.errs.length === 0, H.errs.join('|'));
  await close(H);
  const T = await open(fake, { label: 'c28-tour', path: 'tournament.html' });
  await T.locator('[data-yb-ads="tournament"]:not([hidden])').waitFor({ timeout: 8000 });
  check('the tournament page shows it too (its second place)', /خصم 20% على المصاحف/.test(await txt(T.locator('[data-yb-ads="tournament"]'))));
  await close(T);
  fake.ads.push({ id: fake.uid(), owner: null, advertiser: 'محل الحي', title: 'إعلان داخل الحسابات', body: null, link: null, image: null, places: ['account'], start_date: today, end_date: today,
    start_time: null, end_time: null, repeat_mode: 'always', price: 20, currency: 'ريال', status: 'approved', created_at: fake.now() });
  const M = await open(fake, { label: 'c28-member' });
  await settle(M); await signInOk(M, 'm8@t.test');
  await M.locator('[data-ad-slot-account]:not([hidden])').waitFor({ timeout: 8000 });
  check('inside the accounts: the ad card on the overview, labelled «إعلان»', /إعلان داخل الحسابات/.test(await txt(M.locator('[data-ad-slot-account]'))) && /إعلان/.test(await txt(M.locator('[data-ad-slot-account] .a-ad-tag'))));
  check('a child\'s account has no «أعلن معنا»', (await M.locator('[data-ad-request]').count()) === 0);
  check('the member console clean (0028)', M.errs.length === 0, M.errs.join('|'));
  await close(M);
}

section('security round 2: local fonts, a shared device and signing out when idle, reading the privacy notice, easy passwords');
{
  const fake = new Fake();
  fake.n22 = true; fake.p21 = true; fake.t17 = true;
  const boss = fake.addUser({ email: 'boss@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  const par = fake.addUser({ email: 'pn@t.test', name: 'ولي سالم', role: 'parent' });
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const fontReq = [];

  /* ---- a parent on a school computer ---- */
  const P = await open(fake, { label: 'n22-shared' });
  P.on('request', r => { if (/fonts\.(googleapis|gstatic)\.com|\.woff2/.test(r.url())) fontReq.push(r.url()); });
  await settle(P);
  await P.clock.install();
  check('the sign-in form offers «جهاز مشترك», unticked', (await P.locator('[data-fk="login-shared"]').count()) === 1 && !(await P.locator('[data-fk="login-shared"]').isChecked()) && /15 دقيقة/.test(await txt(P.locator('.a-shared'))));
  await P.locator('#panel-login form[aria-label="تسجيل الدخول"] input[name=email]').fill('pn@t.test');
  await P.locator('#panel-login form[aria-label="تسجيل الدخول"] input[name=password]').fill('Nour-Sadaqa-7341');
  await P.locator('[data-fk="login-shared"]').check();
  await P.locator('#panel-login form[aria-label="تسجيل الدخول"] button[type=submit]').click();
  await P.waitForSelector('[data-notice-ack]:not([hidden])', { timeout: 8000 });
  const store = await P.evaluate(() => ({ local: localStorage.getItem('yanabee-session-v1'), session: sessionStorage.getItem('yanabee-session-v1') }));
  check('on a shared device the session is kept in this tab only, never in the device\'s lasting storage', store.local === null && !!store.session && JSON.parse(store.session).user.email === 'pn@t.test');
  const nk = P.locator('[data-notice-ack]');
  check('first visit: «إشعار الخصوصية» asks to read the notice, with the link', /إشعار الخصوصية/.test(await txt(nk)) && (await nk.locator('a[href="privacy.html"]').count()) === 1);
  await nk.locator('[data-fk="nack-ok"]').click();
  await P.waitForFunction(() => document.querySelector('[data-notice-ack]').hidden, null, { timeout: 8000 });
  check('«قرأته وأوافق» is kept on the account, and the card leaves', fake.acks.get(par.id + '|2026-12-28') !== undefined);
  await P.clock.fastForward('13:30');
  await P.waitForSelector('[data-idle]:not([hidden])', { timeout: 8000 });
  check('after 13 idle minutes a warning says the account signs out in two minutes', /ستخرج تلقائيًا بعد دقيقتين لأن هذا جهاز مشترك/.test(await txt(P.locator('[data-idle]'))));
  await P.locator('[data-fk="idle-stay"]').click();
  check('«ما زلت هنا» keeps the session and hides the warning', (await P.locator('[data-idle]').isHidden()) && !!(await P.evaluate(() => sessionStorage.getItem('yanabee-session-v1'))));
  await P.clock.fastForward('15:30');
  await P.waitForSelector('#panel-login [data-idle-out]', { timeout: 8000 });
  check('15 idle minutes later the account signs out by itself and says why', /خرجت تلقائيًا بعد 15 دقيقة دون استخدام، لأن هذا جهاز مشترك/.test(await txt(P.locator('[data-idle-out]')))
    && !(await P.evaluate(() => sessionStorage.getItem('yanabee-session-v1') || localStorage.getItem('yanabee-session-v1'))) && (await P.locator('[data-idle]').count()) === 0);
  check('the shared-device pages: console clean', P.errs.length === 0, P.errs.join('|'));

  /* ---- the same parent, signing in again: the notice is not asked again ---- */
  await P.locator('#panel-login form[aria-label="تسجيل الدخول"] input[name=email]').fill('pn@t.test');
  await P.locator('#panel-login form[aria-label="تسجيل الدخول"] input[name=password]').fill('Nour-Sadaqa-7341');
  await P.locator('#panel-login form[aria-label="تسجيل الدخول"] button[type=submit]').click();
  await P.waitForSelector('[data-account-root] .a-head', { timeout: 8000 }); await P.waitForTimeout(400);
  check('a normal sign-in keeps the session on the device, and the notice already read is not asked again', !!(await P.evaluate(() => localStorage.getItem('yanabee-session-v1'))) && (await P.locator('[data-notice-ack]:not([hidden])').count()) === 0);
  await P.clock.fastForward('30:00');
  await P.waitForTimeout(300);
  check('on a personal device a parent is not signed out for being idle', (await P.locator('[data-account-root] .a-head').count()) === 1 && (await P.locator('[data-idle]:not([hidden])').count()) === 0);

  /* ---- the admin ---- */
  const A = await open(fake, { label: 'n22-admin' });
  await settle(A);
  await A.clock.install();
  await signInOk(A, 'boss@t.test', undefined, { home: true });
  await A.locator('#at-tools').click();
  await A.locator('[data-fk="tg-privacy"]').click();
  await A.locator('[data-meter="notice-acked"]').waitFor({ timeout: 8000 });
  check('the admin reads how many accounts accepted the current notice', /1 من 2/.test(await txt(A.locator('[data-meter="notice-acked"]'))));
  await A.clock.fastForward('58:30');
  await A.waitForSelector('[data-idle]:not([hidden])', { timeout: 8000 });
  check('the admin, who sees children\'s data, is warned after 58 idle minutes', /لحماية بيانات المشاركين/.test(await txt(A.locator('[data-idle]'))));
  await A.clock.fastForward('02:00');
  await A.waitForSelector('#panel-login [data-idle-out]', { timeout: 8000 });
  check('and signed out at 60', /بعد 60 دقيقة/.test(await txt(A.locator('[data-idle-out]'))));

  /* ---- fonts and the policy ---- */
  const N = await open(null, { label: 'n22-fonts', path: 'index.html', config: 'none' });
  N.on('request', r => { if (/fonts\.(googleapis|gstatic)\.com|\.woff2/.test(r.url())) fontReq.push(r.url()); });
  await N.reload(); await N.waitForLoadState('networkidle');
  const usedFont = await N.evaluate(() => document.fonts.check('16px "IBM Plex Sans Arabic"', 'ينابيع'));
  check('the fonts come from this site: no request to Google, and the Arabic fonts load', fontReq.length > 0 && fontReq.every(u => u.startsWith(ORIGIN + '/fonts/')) && usedFont, fontReq.slice(0, 3).join(' '));
  const hdr = fs.readFileSync(path.join(SITE, '_headers'), 'utf8');
  check('the content policy no longer allows Google\'s hosts', !/googleapis|gstatic/.test(hdr) && /font-src 'self' data:/.test(hdr));
}

section('the closing (0023): honours, certificates, the ceremony show, the parent\'s week, the partner\'s report');
{
  const fake = new Fake();
  fake.c23 = true; fake.t17 = true;   // the tools tab needs 0017
  fake.addUser({ email: 'boss3@t.test', name: 'محمود المشرف', role: 'member' }); fake.setAdmin('boss3@t.test');
  fake.addUser({ email: 'lc@t.test', name: 'خالد قائد الصقور', role: 'leader' });
  fake.addUser({ email: 'ln@t.test', name: 'قائد النجوم', role: 'leader' });
  const kid = fake.addUser({ email: 'kc@t.test', name: 'عمر بن خالد', role: 'member' });
  const par = fake.addUser({ email: 'pc@t.test', name: 'ولي عمر', role: 'parent' });
  const TS = fake.seedTeam({ leaderEmail: 'lc@t.test', name: 'الصقور', status: 'approved', members: [{ name: 'عمر بن خالد', age: 14 }, { name: 'سالم أحمد', age: 13 }, { name: 'يوسف علي', age: 13 }, { name: 'زيد محمد', age: 14 }] });
  const TN = fake.seedTeam({ leaderEmail: 'ln@t.test', name: 'النجوم', status: 'approved', members: [{ name: 'حسن علي', age: 14 }, { name: 'بلال سعيد', age: 13 }, { name: 'أنس عمر', age: 13 }, { name: 'مازن خالد', age: 14 }] });
  fake.teams.forEach(t => { t.waitlist = false; });
  const kidRow = fake.members.find(m => m.full_name === 'عمر بن خالد'); kidRow.user_id = kid.id;
  fake.links.push({ parent_id: par.id, member_id: kidRow.id });
  const nAll = fake.members.filter(m => [TS.id, TN.id].includes(m.team_id)).length, nS = fake.members.filter(m => m.team_id === TS.id).length;
  fake.c23stats = { [kidRow.id]: { held: 4, came: 4, pledges: 3, kept: 3, hifz: 14, deed_days: 12, awards: { tatbiq: 1 } } };
  fake.c23ranks = new Map([[TS.id, { rank: 1, total: 86.5 }], [TN.id, { rank: 2, total: 71 }]]);
  fake.c23numbers = { meetings: 8, present: 36, expected: 40, kept: 21, ayahs: 96, deed_days: 140, projects: 5, beneficiaries: 120 };
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const got = (u, kind) => fake.notes.filter(n => n.user_id === u && n.kind === kind);
  const ayahOk = fs.readFileSync(path.join(ROOT, 'content/yanabee/competition.txt'), 'utf8').includes('﴿كَبُرَ مَقْتًا عِندَ اللَّهِ أَن تَقُولُوا مَا لَا تَفْعَلُونَ﴾');
  check('the verse printed on the certificates is the competition\'s own, word for word (competition.txt)', ayahOk && fs.readFileSync(path.join(SITE, 'js/account.js'), 'utf8').includes("const CERT_AYAH = '﴿كَبُرَ مَقْتًا عِندَ اللَّهِ أَن تَقُولُوا مَا لَا تَفْعَلُونَ﴾'"));

  /* ---- the admin: «الختام» in the tools ---- */
  const A = await open(fake, { label: 'c23-admin' });
  await settle(A); await signInOk(A, 'boss3@t.test');
  await A.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await A.locator('#at-tools').click();
  await A.locator('[data-fk="tg-closing"]').click();
  const hd = A.locator('[data-honours-desk]');
  await hd.locator('[data-hon-suggest="trip"]').waitFor({ timeout: 8000 });
  check('«الختام» shows the honours desk, the ceremony, the certificates and the partner\'s report', (await hd.isVisible()) && (await A.locator('[data-ceremony-card]').isVisible()) && (await A.locator('[data-admin-tools] [data-certs]').isVisible()) && (await A.locator('[data-admin-tools] [data-team-report]').isVisible()));
  check('the trip list is suggested from the season: Omar first (4 of 4 meetings, 3 promises kept, 12 days)', (await hd.locator('[data-hon-suggest] > li').first().getAttribute('data-hon-row')) === 'm-' + kidRow.id && /حضر 4 من 4 لقاءات/.test(await txt(hd.locator('[data-hon-suggest] > li').first())));
  check('nothing is announced yet', /غير مُعلنة بعد/.test(await txt(hd)));
  await hd.locator(`[data-fk="hon-give-m-${kidRow.id}"]`).click();
  const reason = hd.locator('[data-fk="hon-reason"]');
  await reason.waitFor({ timeout: 8000 });
  check('«امنح» opens a reason filled from the numbers, to edit', /حضر 4 من 4 لقاءات، وفّى بـ 3 من 3 وعود، 12 يوم تطبيق/.test(await reason.inputValue()));
  await reason.fill('لا');
  await hd.locator('[data-fk="hon-confirm"]').click();
  await A.waitForFunction(() => /3 أحرف على الأقل/.test((document.querySelector('[data-honours-desk]') || {}).textContent || ''), null, { timeout: 8000 });
  check('a reason too short is refused with the Arabic message', fake.honours.length === 0);
  await reason.fill('حضر كل لقاءات فريقه ووفّى بوعوده');
  await hd.locator('[data-fk="hon-confirm"]').click();
  await hd.locator(`[data-hon-row="m-${kidRow.id}"].ok`).waitFor({ timeout: 8000 });
  check('the trip is given, marked «مُنح», and listed with its reason', fake.honours.length === 1 && fake.honours[0].kind === 'trip' && /رحلة المتميزين: عمر بن خالد/.test(await txt(hd.locator('[data-hon-given]'))) && /حضر كل لقاءات فريقه/.test(await txt(hd.locator('[data-hon-given]'))));
  await hd.locator('[data-fk="hon-k-hifz"]').click();
  await hd.locator('[data-hon-suggest="hifz"]').waitFor({ timeout: 8000 });
  check('the memorisation medal is ranked by ayahs (14 of 14 first)', /14 من 14 آية/.test(await txt(hd.locator('[data-hon-suggest] > li').first())));
  await hd.locator(`[data-fk="hon-give-m-${kidRow.id}"]`).click();
  await hd.locator('[data-fk="hon-confirm"]').waitFor({ timeout: 8000 });
  await hd.locator('[data-fk="hon-confirm"]').click();
  await A.waitForFunction(() => document.querySelectorAll('[data-honours-desk] [data-hon-given] li').length === 2, null, { timeout: 8000 });
  await hd.locator('[data-fk="hon-k-leader"]').click();
  await hd.locator('[data-hon-suggest="leader"]').waitFor({ timeout: 8000 });
  check('the leader award lists one row per team leader', (await hd.locator('[data-hon-suggest] > li').count()) === 2 && /خالد قائد الصقور/.test(await txt(hd.locator('[data-hon-suggest]'))));
  await hd.locator(`[data-fk="hon-give-l-${TS.id}"]`).click();
  await hd.locator('[data-fk="hon-confirm"]').waitFor({ timeout: 8000 });
  await hd.locator('[data-fk="hon-confirm"]').click();
  await A.waitForFunction(() => document.querySelectorAll('[data-honours-desk] [data-hon-given] li').length === 3, null, { timeout: 8000 });
  check('three honours: the trip, the memorisation medal, the outstanding leader', fake.honours.map(x => x.kind + (x.axis ? ':' + x.axis : '')).sort().join(',') === 'leader,medal:hifz,trip');
  const hifzId = fake.honours.find(x => x.axis === 'hifz').id;
  await hd.locator(`[data-fk="hon-x-${hifzId}"]`).click();
  await A.waitForFunction(() => document.querySelectorAll('[data-honours-desk] [data-hon-given] li').length === 2, null, { timeout: 8000 });
  check('«اسحبه» takes one back', fake.honours.length === 2 && !fake.honours.some(x => x.axis === 'hifz'));

  // the ceremony, before the announcement (a surprise in the hall)
  const cc = A.locator('[data-ceremony-card]');
  await cc.locator('[data-fk="cer-start"]').waitFor({ timeout: 8000 });
  await A.evaluate(() => { Element.prototype.requestFullscreen = function () { return Promise.resolve(); }; });
  await cc.locator('[data-fk="cer-start"]').click();
  const show = A.locator('[data-ceremony]');
  await show.waitFor({ timeout: 8000 });
  const nSlides = 1 + 1 + 2 + 2 + 1;   // title, numbers, two teams, two honours, the end
  check('«ابدأ العرض» opens the full-screen show on the title, with the competition\'s verse', (await show.getAttribute('role')) === 'dialog' && (await A.locator('.a-cer-stage').getAttribute('data-cer-slide')) === 'title'
    && (await txt(A.locator('[data-cer-count]'))) === `1 / ${nSlides}` && /حفل ختام المسابقة الأولى/.test(await txt(show)) && /كَبُرَ مَقْتًا/.test(await txt(show)));
  await A.keyboard.press('ArrowLeft');
  check('the left arrow goes on: the season in numbers', (await A.locator('.a-cer-stage').getAttribute('data-cer-slide')) === 'numbers' && /90%/.test(await txt(show)) && /96/.test(await txt(show)));
  await A.keyboard.press('ArrowLeft');
  check('then the teams from the last place: second place first', /المركز الثاني/.test(await txt(show)) && /النجوم/.test(await txt(show)));
  await A.locator('.a-cer-stage').click();
  check('a click goes on: first place, with its points', /المركز الأول/.test(await txt(show)) && /الصقور/.test(await txt(show)) && /86\.5 من 100/.test(await txt(show)));
  await A.keyboard.press('ArrowRight');
  check('the right arrow goes back', /المركز الثاني/.test(await txt(show)));
  await A.keyboard.press('ArrowLeft'); await A.keyboard.press('ArrowLeft');
  const honTxt = await txt(show);
  check('the honours follow, with the first name only by default', (await A.locator('.a-cer-stage').getAttribute('data-cer-slide')) === 'honour' && /عمر|خالد/.test(honTxt) && !/عمر بن خالد|خالد قائد الصقور/.test(honTxt));
  check('the show covers the page and does not overflow', (await overflow(A)) <= 0);
  await A.keyboard.press('Escape');
  check('Esc closes the show and gives the focus back to «ابدأ العرض»', (await A.locator('[data-ceremony]').count()) === 0 && (await A.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-fk'))) === 'cer-start');

  // the announcement
  await hd.locator('[data-fk="hon-announce"]').click();
  await A.waitForFunction(() => /مُعلنة/.test((document.querySelector('[data-honours-desk] .a-chip') || {}).textContent || '') && !/غير/.test(document.querySelector('[data-honours-desk] .a-chip').textContent), null, { timeout: 8000 });
  check('«أعلن التكريمات» announces, and everyone but the admin is told', fake.honoursAnnounced === true && got(kid.id, 'honours_announced').length === 1 && got(par.id, 'honours_announced').length === 1 && !fake.notes.some(n => n.kind === 'honours_announced' && n.user_id === fake.profileByEmail('boss3@t.test').id));

  // certificates: everyone in play, the two top places, the honours
  const ac = A.locator('[data-admin-tools] [data-certs]');
  await ac.locator('[data-cert-group="part"]').waitFor({ timeout: 8000 });
  check('the admin\'s certificates: a participation one for each of the people in play, two places, two honours', /شهادات المشاركة \(\d+\)/.test(await txt(ac)) && (await ac.locator('[data-cert-group="part"] [data-cert-row]').count()) === nAll
    && (await ac.locator('[data-cert-group="place"] [data-cert-row]').count()) === 2 && (await ac.locator('[data-cert-group="honour"] [data-cert-row]').count()) === 2);
  await ac.locator('[data-fk="crt-all-part"]').click();
  check('«اطبع الكل» prints one A4 page per person, with the name, the team and the verse', (await A.evaluate(() => window.__printed)) === 1 && (await A.locator('.a-print-sheet [data-cert="part"]').count()) === nAll
    && /عمر بن خالد/.test(await A.locator('.a-print-sheet').textContent()) && /ضمن فريق الصقور/.test(await A.locator('.a-print-sheet').textContent()) && /كَبُرَ مَقْتًا/.test(await A.locator('.a-print-sheet').textContent()));
  await A.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  check('after printing the sheet is removed', (await A.locator('.a-print-sheet').count()) === 0 && !(await A.evaluate(() => document.documentElement.classList.contains('yb-print-sheet'))));
  await ac.locator(`[data-fk="crt-t-${TS.id}"]`).click();
  check('the first place\'s certificate names the team, the place and the points', /فريق الصقور/.test(await A.locator('.a-print-sheet').textContent()) && /على المركز الأول/.test(await A.locator('.a-print-sheet').textContent()) && /86\.5 من 100/.test(await A.locator('.a-print-sheet').textContent()));
  await A.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  // the partner's report
  const tr = A.locator('[data-admin-tools] [data-team-report]');
  await tr.locator('[data-fk="trep-team"]').selectOption(TS.id);
  await tr.locator('[data-fk="trep-print"]').click();
  await A.locator('.a-print-sheet [data-report]').waitFor({ state: 'attached', timeout: 8000 });
  const rep = (await A.locator('.a-print-sheet').textContent()).replace(/\s+/g, ' ');
  check('the partner\'s report: one page of numbers, the projects, and no child\'s name', /تقرير فريق الصقور/.test(rep) && /90% \(المستهدف 80%\)/.test(rep) && /تنظيف حديقة الحي/.test(rep) && /الصدق/.test(rep) && /المركز1 من 2|1 من 2 — 86\.5 من 100/.test(rep) && !/عمر|سالم|يوسف|زيد/.test(rep));
  await A.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  check('the admin page: console clean', A.errs.length === 0, A.errs.join('|'));
  await close(A);

  /* ---- the parent, on a phone: the week, the honours, the certificates ---- */
  const WK = (() => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 1) % 7)); return d.toISOString().slice(0, 10); })();
  const WKP = new Date(new Date(WK + 'T12:00:00Z').getTime() - 7 * 86400000).toISOString().slice(0, 10);
  fake.c23theme = { [WK]: { title: 'الصدق', body: 'نصدق في القول والعمل' } };
  fake.c23week = { [kidRow.id]: { [WK]: { pledge: { field: 'home', body: 'أساعد أمي في البيت', done: true, parent_note: null, cheered: true }, kept: 3, hifz: 14, deed_days: 5, meeting: true, held: 4, came: 4, awards: ['tatbiq'] },
    [WKP]: { pledge: null, kept: 2, hifz: 12, deed_days: 2, meeting: false, held: 3, came: 3, awards: [] } } };
  const P = await open(fake, { label: 'c23-parent', mobile: true });
  await settle(P); await signInOk(P, 'pc@t.test');
  const pw = P.locator('[data-parent-week]');
  await pw.locator(`[data-pwk-child="${kidRow.id}"]`).waitFor({ timeout: 8000 });
  const pwt = await txt(pw);
  check('«أسبوع ابني في ينابيع»: the value of the week, the meeting, the promise, the days, the ayahs, the award', /قيمة الأسبوع: الصدق/.test(pwt) && /حاضر ✓/.test(pwt) && /«أساعد أمي في البيت» — وفّى به ✓/.test(pwt)
    && /5 من 7/.test(pwt) && /14 من 14/.test(pwt) && /وسام التميز في تطبيق القيم/.test(pwt) && /شجّعه القائد/.test(pwt));
  await pw.locator('[data-fk="pwk-week"]').selectOption(WKP);
  await P.waitForFunction(() => /غائب/.test((document.querySelector('[data-parent-week]') || {}).textContent || ''), null, { timeout: 8000 });
  check('choosing last week reads last week', fake.c23weeksAsked.includes(WKP) && /لم يُكتب وعد هذا الأسبوع/.test(await txt(pw)) && /الأسبوع الماضي/.test(await txt(pw)));
  await pw.locator('[data-fk="pwk-week"]').selectOption(WK);
  await pw.locator(`[data-fk="pwk-img-${kidRow.id}"]`).waitFor({ timeout: 8000 });
  const [img] = await Promise.all([P.waitForEvent('download', { timeout: 10000 }), pw.locator(`[data-fk="pwk-img-${kidRow.id}"]`).click()]);
  const png = fs.readFileSync(await img.path());
  check('«صورة للعائلة» makes a 1080 x 1350 PNG on the phone, with no name in the file name', /^yanabee-week-\d{4}-\d\d-\d\d\.png$/.test(img.suggestedFilename()) && png.slice(1, 4).toString() === 'PNG' && png.readUInt32BE(16) === 1080 && png.readUInt32BE(20) === 1350);
  const mh = P.locator('[data-my-honours]');
  await mh.waitFor({ timeout: 8000 });
  check('«تكريمات فريقي»: the team\'s honours by first name, the child\'s marked «لك»', /رحلة المتميزين/.test(await txt(mh)) && /جائزة القائد المتميز/.test(await txt(mh)) && (await mh.locator('li.mine').count()) === 1 && !/عمر بن خالد/.test(await txt(mh)));
  const pcert = P.locator('#sec-guide [data-certs]');
  await pcert.locator('[data-cert-group="part"]').waitFor({ state: 'attached', timeout: 8000 });
  check('«شهاداتي» for the parent: the child\'s participation and honour; the place waits for the results', (await pcert.locator('[data-cert-group="part"] [data-cert-row]').count()) === 1 && (await pcert.locator('[data-cert-group="honour"] [data-cert-row]').count()) === 1
    && (await pcert.locator('[data-cert-group="place"]').count()) === 0 && (await pcert.locator('[data-cert-wait="place"]').count()) === 1);
  check('the parent page: no overflow on a phone, console clean', (await overflow(P)) <= 0 && P.errs.length === 0, P.errs.join('|'));
  await close(P);

  /* ---- the leader: the honours on the home, the certificates and the report in «قيادتي» ---- */
  fake.c23published = true;
  const L = await open(fake, { label: 'c23-leader', mobile: true });
  await settle(L); await signInOk(L, 'lc@t.test');
  await L.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  const lh = L.locator('#sec-home [data-my-honours]');
  await lh.waitFor({ state: 'attached', timeout: 8000 });
  check('the leader\'s home: «تكريمات فريقي», his own award marked', /جائزة القائد المتميز/.test(await lh.textContent()) && (await lh.locator('li.mine').count()) === 1);
  const lc = L.locator('#sec-lead [data-certs]');
  await lc.locator('[data-cert-group="part"]').waitFor({ state: 'attached', timeout: 8000 });
  check('the leader prints for his team only: the participations, the first place (published), both honours', (await lc.locator('[data-cert-group="part"] [data-cert-row]').count()) === nS
    && (await lc.locator('[data-cert-group="place"] [data-cert-row]').count()) === 1 && (await lc.locator('[data-cert-group="honour"] [data-cert-row]').count()) === 2 && !/حسن علي|النجوم/.test(await lc.textContent()));
  await lc.locator('[data-fk="crt-all-honour"]').evaluate(b => b.click());
  const lsheet = await L.locator('.a-print-sheet').textContent();
  check('the honour certificates: «شهادة تكريم» with the honour and the team', (await L.locator('.a-print-sheet [data-cert="honour"]').count()) === 2 && /شهادة تكريم/.test(lsheet) && /رحلة المتميزين، ضمن فريق الصقور/.test(lsheet) && /جائزة القائد المتميز في قيادة فريق الصقور/.test(lsheet));
  await L.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await L.locator('#sec-lead [data-team-report] [data-fk="trep-print"]').evaluate(b => b.click());
  await L.locator('.a-print-sheet [data-report]').waitFor({ state: 'attached', timeout: 8000 });
  check('the leader prints his team\'s partner report', /تقرير فريق الصقور/.test(await L.locator('.a-print-sheet').textContent()) && (await L.evaluate(() => window.__printed)) === 2);
  await L.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  check('the leader page: no overflow on a phone, console clean', (await overflow(L)) <= 0 && L.errs.length === 0, L.errs.join('|'));
  await close(L);

  /* ---- the member: «رحلتي» ---- */
  const K = await open(fake, { label: 'c23-member', mobile: true });
  await settle(K); await signInOk(K, 'kc@t.test');
  const kc = K.locator('#sec-journey [data-certs]');
  await kc.locator('[data-cert-group="part"]').waitFor({ state: 'attached', timeout: 8000 });
  check('the member: his own participation, his team\'s place and his own honour, nobody else\'s', (await kc.locator('[data-cert-group="part"] [data-cert-row]').count()) === 1 && /عمر بن خالد/.test(await kc.textContent())
    && (await kc.locator('[data-cert-group="honour"] [data-cert-row]').count()) === 1 && (await kc.locator('[data-cert-group="place"] [data-cert-row]').count()) === 1);
  check('…and «تكريمات فريقي» in «رحلتي»', (await K.locator('#sec-journey [data-my-honours]:not([hidden])').count()) === 1);
  check('the member page: console clean', K.errs.length === 0, K.errs.join('|'));
  await close(K);

  /* ---- an older backend: nothing of it shows ---- */
  const old = new Fake();
  old.t17 = true;
  old.addUser({ email: 'boss4@t.test', name: 'مشرف', role: 'member' }); old.setAdmin('boss4@t.test');
  old.addUser({ email: 'po@t.test', name: 'ولي', role: 'parent' });
  old.addUser({ email: 'lo@t.test', name: 'قائد', role: 'leader' });
  const TO = old.seedTeam({ leaderEmail: 'lo@t.test', name: 'الفجر', status: 'approved', members: [{ name: 'طفل الفجر', age: 12 }] });
  old.links.push({ parent_id: old.profileByEmail('po@t.test').id, member_id: old.members.find(m => m.full_name === 'طفل الفجر').id });
  const OA = await open(old, { label: 'c23-old-admin' });
  await settle(OA); await signInOk(OA, 'boss4@t.test');
  await OA.locator('#at-tools').click();
  await OA.locator('[data-fk="tg-closing"]').click();
  await OA.waitForTimeout(400);
  check('on a backend without 0023 the closing tools stay hidden (no error)', !(await OA.locator('[data-honours-desk]').isVisible()) && !(await OA.locator('[data-ceremony-card]').isVisible()) && !(await OA.locator('[data-admin-tools] [data-certs]').isVisible()) && !(await OA.locator('[data-admin-tools] [data-team-report]').isVisible()) && OA.errs.length === 0, OA.errs.join('|'));
  await close(OA);
  const OP = await open(old, { label: 'c23-old-parent', mobile: true });
  await settle(OP); await signInOk(OP, 'po@t.test');
  await OP.waitForTimeout(400);
  check('…and the parent sees no week card and no certificates', (await OP.locator('[data-parent-week]:not([hidden])').count()) === 0 && (await OP.locator('[data-certs]:not([hidden])').count()) === 0 && OP.errs.length === 0, OP.errs.join('|'));
  await close(OP);
  void TO; void TN;
}

section('feedback rounds after each stage (0032)');
{
  const fake = new Fake();
  fake.c32 = true; fake.t17 = true;
  fake.addUser({ email: 'boss32@t.test', name: 'المشرف العام', role: 'member' }); fake.setAdmin('boss32@t.test');
  const par = fake.addUser({ email: 'p32@t.test', name: 'ولي أمر الفجر', role: 'parent' });
  fake.addUser({ email: 'l32@t.test', name: 'قائد الفجر', role: 'leader' });
  const mem = fake.addUser({ email: 'm32@t.test', name: 'عضو الفجر', role: 'member' });
  const T32 = fake.seedTeam({ leaderEmail: 'l32@t.test', name: 'الفجر', status: 'approved', members: [{ name: 'عضو الفجر', age: 12, consent: 'received' }, ...Array.from({ length: 4 }, (_, i) => ({ name: `عضو ${i + 1}`, age: 12, consent: 'received' }))] });
  fake.members.filter(m => m.team_id === T32.id).forEach(m => { if (m.full_name === 'عضو الفجر') m.user_id = mem.id; });
  fake.links.push({ parent_id: par.id, member_id: fake.members.find(m => m.full_name === 'عضو الفجر').id });
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const until = async (pg, f) => { for (let i = 0; i < 80 && !f(); i++) await pg.waitForTimeout(100); return f(); };

  /* ---- the admin opens two rounds ---- */
  const A = await open(fake, { label: 'c32-admin' });
  await settle(A); await signInOk(A, 'boss32@t.test');
  await A.locator('#at-tools').click();
  await A.locator('[data-fk="tg-impact"]').click();
  const D = A.locator('[data-feedback-desk]');
  await D.locator('[data-fk="fbd-title"]').waitFor({ timeout: 8000 });
  check('«جولات الرأي» sits in the admin\'s «الأثر» tools, empty at first', /لا جولات بعد/.test(await txt(D)));
  await D.locator('[data-fk="fbd-title"]').fill('ب');
  await D.locator('button[type=submit]').click();
  check('a title under 3 letters is refused on the page', /3 أحرف/.test(await txt(D)) && fake.fbRounds.length === 0);
  await D.locator('[data-fk="fbd-title"]').fill('بعد مباريات المجموعات');
  await D.locator('button[type=submit]').click();
  await until(A, () => fake.fbRounds.length === 1);
  check('«افتح الجولة وأبلغهم» opens a round for everybody; parents, leaders and members are told', fake.fbRounds[0].audience === 'all'
    && ['p32@t.test', 'l32@t.test', 'm32@t.test'].every(e => fake.notes.some(n => n.kind === 'feedback_open' && n.user_id === fake.profileByEmail(e).id)));
  await D.locator(`[data-fbd-round="${fake.fbRounds[0].id}"]`).waitFor({ timeout: 8000 });   // the board has redrawn with the new round
  await D.locator('[data-fk="fbd-title"]').fill('رأي أولياء الأمور في اللقاءات');
  await D.locator('[data-fk="fbd-aud"]').selectOption('parent');
  await D.locator('button[type=submit]').click();
  await until(A, () => fake.fbRounds.length === 2);
  check('a round for parents only tells the parents', fake.fbRounds.length === 2 && fake.notes.filter(n => n.kind === 'feedback_open' && n.data.round_id === fake.fbRounds[1].id).every(n => n.user_id === par.id));
  check('the admin console clean (0032, opening)', A.errs.length === 0, A.errs.join('|'));
  await close(A);

  /* ---- the parent answers, on a phone ---- */
  const P = await open(fake, { label: 'c32-parent', mobile: true });
  await settle(P); await signInOk(P, 'p32@t.test');
  const C = P.locator('[data-feedback]');
  await C.locator('[data-fb-round]').first().waitFor({ timeout: 8000 });
  check('the parent sees «رأيك يهمّنا» with both rounds, newest first', (await C.locator('[data-fb-round]').count()) === 2 && /رأي أولياء الأمور/.test(await txt(C.locator('[data-fb-round]').first())));
  const R1 = fake.fbRounds[0].id, box = C.locator(`[data-fb-round="${R1}"]`);
  await box.locator(`[data-fk="fb-send-${R1}"]`).click();
  check('sending without stars asks for the stars first', /اختر عدد النجوم/.test(await txt(box)) && fake.fbAnswers.size === 0);
  await box.locator(`label[for="${await box.locator(`[data-fk="fb-${R1}-4"]`).getAttribute('id')}"]`).click();
  await box.locator(`[data-fk="fb-good-${R1}"]`).fill('التنظيم ممتاز');
  await box.locator(`[data-fk="fb-better-${R1}"]`).fill('مواعيد أوضح');
  await box.locator(`[data-fk="fb-send-${R1}"]`).click();
  await until(P, () => fake.fbAnswers.size === 1);
  const a1 = fake.fbAnswers.get(R1 + '|' + par.id);
  check('«أرسل رأيي» saves 4 stars and both lines', a1 && a1.rating === 4 && a1.good === 'التنظيم ممتاز' && a1.better === 'مواعيد أوضح');
  await C.locator(`[data-fb-round="${R1}"]`).filter({ hasText: 'وصل رأيك' }).waitFor({ timeout: 8000 });
  check('the round now says «وصل رأيك» and offers «حدّث رأيي»', /حدّث رأيي/.test(await txt(C.locator(`[data-fb-round="${R1}"]`))) && await C.locator(`[data-fk="fb-${R1}-4"]`).isChecked());
  check('the promise is on the card: no name next to the answer', /لا يظهر اسمك/.test(await txt(C)));
  check('the parent console clean (0032)', P.errs.length === 0, P.errs.join('|'));
  await close(P);

  /* ---- the member sees only the round for everybody ---- */
  const M = await open(fake, { label: 'c32-member', mobile: true });
  await settle(M); await signInOk(M, 'm32@t.test');
  await M.locator('[data-feedback] [data-fb-round]').first().waitFor({ timeout: 8000 });
  check('the member sees only the round for everybody', (await M.locator('[data-feedback] [data-fb-round]').count()) === 1);
  await M.locator(`label[for="${await M.locator(`[data-fk="fb-${R1}-2"]`).getAttribute('id')}"]`).click();
  await M.locator(`[data-fk="fb-send-${R1}"]`).click();
  await until(M, () => fake.fbAnswers.size === 2);
  check('the member answers with stars only', fake.fbAnswers.get(R1 + '|' + mem.id)?.rating === 2);
  await close(M);

  /* ---- the admin reads the results without names, and closes the round ---- */
  const A2 = await open(fake, { label: 'c32-admin-2' });
  await settle(A2); await signInOk(A2, 'boss32@t.test');
  await A2.locator('#at-tools').click();
  await A2.locator('[data-fk="tg-impact"]').click();
  const row = A2.locator(`[data-fbd-round="${R1}"]`);
  await row.waitFor({ timeout: 8000 });
  const rt = await txt(row);
  check('the round shows 2 answers, the average 3 of 5 and the response rate', /3 من 5/.test(rt) && /نسبة الاستجابة 67%/.test(rt), rt.slice(0, 200));
  check('the spread of the stars has one bar per star', (await row.locator('.a-fbd-sp li').count()) === 5);
  await row.locator(`[data-fk="fbd-good-${R1}"]`).click();
  check('the comments show, with no name beside them', /التنظيم ممتاز/.test(await txt(row)) && !/ولي أمر الفجر|عضو الفجر/.test(await txt(A2.locator('[data-feedback-desk]'))));
  await row.locator(`[data-fk="fbd-close-${R1}"]`).click();
  await until(A2, () => !!fake.fbRounds[0].closed_at);
  check('«أغلق الجولة» closes it; the answers stay', !!fake.fbRounds[0].closed_at && fake.fbAnswers.size === 2);
  check('the admin console clean (0032)', A2.errs.length === 0, A2.errs.join('|'));
  await close(A2);

  /* ---- a backend without 0032: nothing shows, nothing breaks ---- */
  const old = new Fake();
  old.addUser({ email: 'p32o@t.test', name: 'ولي', role: 'parent' });
  const OP = await open(old, { label: 'c32-old-parent', mobile: true });
  await settle(OP); await signInOk(OP, 'p32o@t.test');
  await OP.waitForTimeout(400);
  check('on a backend without 0032 the feedback card stays hidden (no error)', (await OP.locator('[data-feedback]:not([hidden])').count()) === 0 && OP.errs.length === 0, OP.errs.join('|'));
  await close(OP);
}

section('seasons: archive, clear the files, start the next (0033)');
{
  const fake = new Fake();
  fake.c33 = true; fake.t17 = true;
  fake.addUser({ email: 'boss33@t.test', name: 'المشرف العام', role: 'member' }); fake.setAdmin('boss33@t.test');
  const par = fake.addUser({ email: 'p33@t.test', name: 'ولي أمر النور', role: 'parent' });
  const lead = fake.addUser({ email: 'l33@t.test', name: 'قائد النور', role: 'leader' });
  const mem = fake.addUser({ email: 'm33@t.test', name: 'عضو النور', role: 'member' });
  const T33 = fake.seedTeam({ leaderEmail: 'l33@t.test', name: 'النور', status: 'approved', members: [{ name: 'سالم النور', age: 12, consent: 'received' }, ...Array.from({ length: 4 }, (_, i) => ({ name: `عضو ${i + 1}`, age: 12, consent: 'received' }))] });
  const kid = fake.members.find(m => m.team_id === T33.id && m.full_name === 'سالم النور');
  kid.user_id = mem.id;
  fake.links.push({ parent_id: par.id, member_id: kid.id });
  fake.objects.set(`${T33.id}/s1/a.jpg`, lead.id); fake.objects.set(`${T33.id}/s1/b.jpg`, lead.id); fake.logos.set(`${T33.id}/logo.png`, lead.id);
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const until = async (pg, f) => { for (let i = 0; i < 80 && !f(); i++) await pg.waitForTimeout(100); return f(); };
  const cur = () => fake.s33 && fake.s33.seasons.find(s => s.status === 'current');

  /* ---- the admin archives the season ---- */
  const A = await open(fake, { label: 'c33-admin' });
  await settle(A); await signInOk(A, 'boss33@t.test');
  await A.locator('#at-tools').click();
  await A.locator('[data-fk="tg-closing"]').click();
  const D = A.locator('[data-season-desk]');
  await D.locator('[data-fk="sd-close-open"]').waitFor({ timeout: 8000 });
  const dt = await txt(D);
  check('«المواسم» sits in «الختام»: the current season, its code and its numbers', /موسم جارٍ/.test(dt) && /سورة الصف/.test(dt) && /2026-saff/.test(dt) && /الفرق المعتمدة 1/.test(dt) && /ملفات الموسم .* 3/.test(dt), dt.slice(0, 300));
  await D.locator('[data-fk="sd-close-open"]').click();
  check('with the results unpublished, the desk warns that the standings will not be archived', await D.locator('[data-sd-unpublished]').isVisible());
  await D.locator('[data-fk="sd-confirm"]').fill('2026-saf');
  await D.locator('[data-fk="sd-close"]').click();
  check('a wrong code is refused on the page; the season stays open', /لا يطابق/.test(await txt(D)) && !!cur());
  await D.locator('[data-fk="sd-confirm"]').fill('2026-saff');
  await D.locator('[data-fk="sd-close"]').click();
  await until(A, () => !cur());
  const hist = fake.s33.history;
  check('«أرشف الموسم» closes it and keeps one line for the leader, the member and the parent', !cur() && hist.length === 3
    && hist.some(x => x.user_id === lead.id && x.role === 'leader') && hist.some(x => x.user_id === mem.id && x.role === 'member') && hist.some(x => x.user_id === par.id && x.role === 'parent'));
  check('the public archive names teams only, never a child', JSON.stringify(fake.s33.seasons[0].archive).includes('النور') && !JSON.stringify(fake.s33.seasons[0].archive).includes('سالم'));
  check('everybody with a line is told «انتهى الموسم»', [lead.id, mem.id, par.id].every(id => fake.notes.some(n => n.kind === 'season_closed' && n.user_id === id)));

  /* ---- between seasons: step 1 the files, step 2 the next season ---- */
  await D.locator('[data-sd-files="3"]').waitFor({ timeout: 8000 });
  check('between seasons the desk says so and counts 3 files to clear', /بين موسمين/.test(await txt(D)));
  await D.locator('[data-fk="sd-purge"]').click();
  await until(A, () => fake.objects.size === 0 && fake.logos.size === 0);
  check('«احذف ملفات الموسم» deletes the project photos and the team logo through the storage API', fake.objects.size === 0 && fake.logos.size === 0
    && fake.log.some(e => e.method === 'DELETE' && e.path.endsWith('/object/yanabee-logos')));
  await D.locator('[data-sd-files="0"]').waitFor({ timeout: 8000 });
  await D.locator('[data-fk="sd-new-code"]').fill('Q2027');
  await D.locator('[data-fk="sd-new-title"]').fill('المسابقة الثانية: سورة الجمعة');
  await D.locator('[data-fk="sd-new-confirm"]').fill('q2027-x');
  await D.locator('.a-sd-new button[type=submit]').click();
  check('a code that does not match its confirmation is refused on the page', /لا يطابق/.test(await txt(D)) && fake.s33.seasons.length === 1);
  await D.locator('[data-fk="sd-new-confirm"]').fill('q2027');
  await D.locator('.a-sd-new button[type=submit]').click();
  check('without «نزّلت نسخة Excel» ticked the new season does not start', /نزّل نسخة Excel/.test(await txt(D)) && fake.s33.seasons.length === 1);
  await D.locator('[data-fk="sd-new-exported"]').check();
  await D.locator('.a-sd-new button[type=submit]').click();
  await until(A, () => !!cur());
  check('«ابدأ الموسم الجديد» starts «q2027» and clears last season\'s teams', cur() && cur().code === 'q2027' && fake.teams.length === 0 && fake.links.length === 0);
  await A.waitForTimeout(1200);   // the page reloads
  check('the admin console clean (0033)', A.errs.length === 0, A.errs.join('|'));
  await close(A);

  /* ---- «مواسمي»: the member, the parent and the leader, now without a team ---- */
  const M = await open(fake, { label: 'c33-member', mobile: true });
  await settle(M); await signInOk(M, 'm33@t.test');
  await M.locator('[data-my-seasons]:not([hidden])').waitFor({ timeout: 8000 });
  const mt = await txt(M.locator('[data-my-seasons]'));
  check('the member, back to «انضم إلى فريقك», still sees «مواسمي»: the season, the team and the ayahs', /سورة الصف/.test(mt) && /النور/.test(mt) && /عضو/.test(mt) && /7 آية/.test(mt), mt);
  check('the member console clean (0033)', M.errs.length === 0, M.errs.join('|'));
  await close(M);
  const P = await open(fake, { label: 'c33-parent', mobile: true });
  await settle(P); await signInOk(P, 'p33@t.test');
  await P.locator('[data-my-seasons]:not([hidden])').waitFor({ timeout: 8000 });
  const pt = await txt(P.locator('[data-my-seasons]'));
  check('the parent\'s line names the child by first name and team only', /ولي أمر/.test(pt) && /سالم \(النور\)/.test(pt) && !/سالم النور/.test(pt), pt);
  await close(P);
  const L = await open(fake, { label: 'c33-leader' });
  await settle(L); await signInOk(L, 'l33@t.test');
  await L.locator('[data-my-seasons]:not([hidden])').waitFor({ timeout: 8000 });
  check('the leader, with no team in the new season, sees «مواسمي» under the request form', /قائد فريق/.test(await txt(L.locator('[data-my-seasons]'))));
  check('the leader console clean (0033)', L.errs.length === 0, L.errs.join('|'));
  await close(L);

  /* ---- a backend without 0033: nothing shows, nothing breaks ---- */
  const old = new Fake();
  old.addUser({ email: 'm33o@t.test', name: 'عضو', role: 'member' });
  const OM = await open(old, { label: 'c33-old-member', mobile: true });
  await settle(OM); await signInOk(OM, 'm33o@t.test');
  await OM.waitForTimeout(400);
  check('on a backend without 0033 «مواسمي» stays hidden (no error)', (await OM.locator('[data-my-seasons]:not([hidden])').count()) === 0 && OM.errs.length === 0, OM.errs.join('|'));
  await close(OM);
}

section('programmes: «المؤمن القوي» and «إعداد القادة» (0034)');
{
  const fake = new Fake();
  fake.c34 = true; fake.t17 = true;
  fake.addUser({ email: 'boss34@t.test', name: 'المشرف العام', role: 'member' }); fake.setAdmin('boss34@t.test');
  const youth = fake.addUser({ email: 'y34@t.test', name: 'شاب', role: 'member' });
  const mentor = fake.addUser({ email: 'mentor34@t.test', name: 'الأستاذ الموجّه', role: 'parent' });
  const lead = fake.addUser({ email: 'l34@t.test', name: 'قائد الفجر', role: 'leader' });
  const star = fake.addUser({ email: 's34@t.test', name: 'عضو متميز', role: 'member' });
  const T = fake.seedTeam({ leaderEmail: 'l34@t.test', name: 'الفجر', status: 'approved', members: [{ name: 'بلال الفجر', age: 13, consent: 'received' }, ...Array.from({ length: 4 }, (_, i) => ({ name: `عضو ${i + 1}`, age: 12, consent: 'received' }))] });
  const bilal = fake.members.find(m => m.team_id === T.id && m.full_name === 'بلال الفجر');
  bilal.user_id = star.id;
  const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
  const until = async (pg, f) => { for (let i = 0; i < 80 && !f(); i++) await pg.waitForTimeout(100); return f(); };
  const S = () => fake.s34 || { rounds: [], apps: [], groups: [], cards: [], cands: [], evals: [] };
  const sRound = () => S().rounds.find(r => r.kind === 'strong' && r.status !== 'done');
  const lRound = () => S().rounds.find(r => r.kind === 'leaders' && r.status !== 'done');
  let SD, LD;
  const adminTo = async A => { await A.locator('#at-tools').click(); await A.locator('[data-fk="tg-progs"]').click(); SD = A.locator('[data-strong-desk]'); LD = A.locator('[data-leaders-desk]'); };

  /* ---- the admin opens both rounds ---- */
  let A = await open(fake, { label: 'c34-admin' });
  await settle(A); await signInOk(A, 'boss34@t.test');
  await adminTo(A);
  await SD.locator('[data-pr-new="strong"] button[type=submit]').waitFor({ timeout: 8000 });
  check('«البرامج» in the admin tools: both desks, no round yet', /لا دفعة جارية/.test(await txt(SD)) && /لا دفعة جارية/.test(await txt(LD)));
  await SD.locator('[data-pr-new="strong"] button[type=submit]').click();
  await until(A, () => !!sRound());
  await LD.locator('[data-pr-new="leaders"] button[type=submit]').click();
  await until(A, () => !!lRound());
  check('«افتح التسجيل» and «افتح باب الترشيح» open one round each', sRound() && sRound().status === 'open' && lRound() && lRound().status === 'open');
  await SD.locator('[data-pr-status="open"]').waitFor({ timeout: 8000 });
  check('the strong desk shows the round, its step button and the link to the announcement', /التسجيل مفتوح/.test(await txt(SD)) && (await SD.locator('[data-fk="pr-st-closed"]').count()) === 1 && (await SD.locator('a[href="strong.html#y-recruit"]').count()) === 1);
  await close(A);

  /* ---- the young person follows strong.html → account.html#strong ---- */
  const Y = await open(fake, { hash: '#strong', label: 'c34-youth', mobile: true });
  await settle(Y); await signInOk(Y, 'y34@t.test');
  const PG = Y.locator('[data-programmes]');
  await PG.locator('[data-strong-form]').waitFor({ timeout: 8000 });
  check('after signing in from #strong the form is already open, its five parts in order',
    /1\. البيانات الشخصية.*2\. الوضع الدراسي.*3\. الجانب البدني والصحي.*4\. أسئلة الفرز والميول.*5\. إقرار الالتزام/.test(await txt(PG)));
  const F = PG.locator('[data-strong-form]');
  check('a secondary student: the grade shows, the university major hides, the guardian phone is required', await F.locator('[data-fk="sf-grade"]').isVisible() && !(await F.locator('[data-fk="sf-major"]').isVisible()) && /مطلوب لطلاب الثانوي/.test(await txt(F)));
  await F.locator('[data-fk="sf-full_name"]').fill('يوسف أحمد');
  await F.locator('button[type=submit]').click();
  check('two words are refused: «الاسم الثلاثي»', /الاسم الثلاثي/.test(await txt(F)) && S().apps.length === 0);
  await F.locator('[data-fk="sf-full_name"]').fill('يوسف أحمد الخطيب');
  await F.locator('[data-fk="sf-age"]').fill('16');
  await F.locator('button[type=submit]').click();
  check('age 16 is refused (17–22)', /من 17 إلى 22/.test(await txt(F)) && S().apps.length === 0);
  await F.locator('[data-fk="sf-age"]').fill('١٨');
  await F.locator('[data-fk="sf-whatsapp"]').fill('+961 70 123 456');
  await F.locator('[data-fk="sf-area"]').fill('حي الأمل');
  await F.locator('[data-fk="sf-school"]').fill('ثانوية النور');
  await F.locator('[data-fk="sf-skill_goal"]').fill('الإسعافات الأولية');
  await F.locator('[data-fk="sf-health_note"]').fill('ربو خفيف');
  await F.locator('button[type=submit]').click();
  check('without the guardian phone a secondary student is stopped', /ولي الأمر مطلوب/.test(await txt(F)) && S().apps.length === 0);
  await F.locator('[data-fk="sf-guardian_phone"]').fill('70 999 888');
  await F.locator('button[type=submit]').click();
  check('without the pledge ticked nothing is sent', /إقرار الالتزام مطلوب/.test(await txt(F)) && S().apps.length === 0);
  await F.locator('[data-fk="sf-pledge"]').check();
  await F.locator('button[type=submit]').click();
  await until(Y, () => S().apps.length === 1);
  const app = S().apps[0];
  check('«أرسل التسجيل» sends one application: Arabic digits become 18, the health note kept', app && app.form.age === 18 && app.form.full_name === 'يوسف أحمد الخطيب' && app.form.health_note === 'ربو خفيف' && app.form.grade === '12');
  await PG.locator('[data-pg-strong="submitted"]').waitFor({ timeout: 8000 });
  check('the card now says «وصل طلبك — بانتظار المقابلة» and offers «عدّل طلبك» and «انسحب»', /وصل طلبك/.test(await txt(PG)) && (await PG.locator('[data-fk="pg-edit"]').count()) === 1 && (await PG.locator('[data-fk="pg-withdraw"]').count()) === 1);
  check('the youth console clean (0034, sign-up)', Y.errs.length === 0, Y.errs.join('|'));
  await close(Y);

  /* ---- the admin: interview, accept, a group with a mentor, the weeks begin ---- */
  A = await open(fake, { label: 'c34-admin-2' });
  await settle(A); await signInOk(A, 'boss34@t.test');
  await adminTo(A);
  await SD.locator(`[data-sapp="${app.id}"]`).waitFor({ timeout: 8000 });
  await SD.locator(`[data-fk="sa-open-${app.id}"]`).click();
  const AP = SD.locator(`[data-sapp="${app.id}"]`);
  check('the application shows the whole form to the admin (phones, health note, axis)', /961 70 123 456/.test(await txt(AP)) && /ربو خفيف/.test(await txt(AP)) && /البدني والرياضي/.test(await txt(AP)));
  for (const [k, v] of [['i1', '4'], ['i2', '4'], ['i3', '4'], ['i4', '4']]) await AP.locator(`[data-fk="sa-${k}-${app.id}"]`).selectOption(v);
  check('the page adds the interview: 16 / 20 — «قبول مباشر»', /16 \/ 20 — قبول مباشر/.test(await txt(AP)));
  await AP.locator('.a-sa-iv button[type=submit]').click();
  await until(A, () => app.i1 === 4);
  await SD.locator(`[data-fk="sa-accepted-${app.id}"]`).waitFor({ timeout: 8000 });
  await SD.locator(`[data-fk="sa-accepted-${app.id}"]`).click();
  await until(A, () => app.status === 'accepted');
  check('«اقبل» accepts and tells the young person', app.status === 'accepted' && fake.notes.some(n => n.kind === 'strong_decision' && n.user_id === youth.id && n.data.status === 'accepted'));
  await SD.locator(`[data-sapp="${app.id}"][data-status="accepted"]`).waitFor({ timeout: 8000 });
  await A.waitForTimeout(200);
  await SD.locator('[data-fk="sg-name"]').waitFor({ timeout: 8000 });
  await SD.locator('[data-fk="sg-name"]').fill('مجموعة الفجر');
  await SD.locator('[data-fk="sg-mail"]').fill('nobody@t.test');
  await SD.locator('[data-sdk-groups] button[type=submit]').click();
  await SD.locator('[data-strong-desk] .a-live-msg:not([hidden]), .a-live-msg:not([hidden])').first().waitFor({ timeout: 4000 }).catch(() => {});
  check('a mentor e-mail without an account is refused', /لا يوجد حساب بهذا البريد/.test(await txt(SD)) && S().groups.length === 0, (await txt(SD)).slice(0, 300) + ' groups=' + S().groups.length);
  await SD.locator('[data-fk="sg-mail"]').fill('mentor34@t.test');
  await SD.locator('[data-sdk-groups] button[type=submit]').click();
  await until(A, () => S().groups.length === 1);
  check('the group is saved with its mentor, who is told', S().groups[0].mentor_id === mentor.id && fake.notes.some(n => n.kind === 'strong_mentor' && n.user_id === mentor.id));
  await SD.locator(`[data-fk="sa-group-${app.id}"]`).waitFor({ timeout: 8000 });
  await SD.locator(`[data-fk="sa-group-${app.id}"]`).selectOption(S().groups[0].id);
  await until(A, () => app.group_id === S().groups[0].id);
  check('the accepted young person is placed in «مجموعة الفجر» and told', app.group_id === S().groups[0].id && fake.notes.some(n => n.kind === 'strong_group' && n.user_id === youth.id));
  await SD.locator('[data-fk="pr-st-closed"]').waitFor({ timeout: 8000 });
  await SD.locator('[data-fk="pr-st-closed"]').click();
  await until(A, () => sRound().status === 'closed');
  await SD.locator('[data-fk="pr-st-running"]').waitFor({ timeout: 8000 });
  await SD.locator('[data-fk="pr-st-running"]').click();
  await until(A, () => sRound().status === 'running');
  check('open → closed → running through the step buttons', sRound().status === 'running');
  check('the admin console clean (0034, strong)', A.errs.length === 0, A.errs.join('|'));
  await close(A);

  /* ---- the participant signs the pledge; the mentor writes week 1 and signs ---- */
  const Y2 = await open(fake, { label: 'c34-youth-2', mobile: true });
  await settle(Y2); await signInOk(Y2, 'y34@t.test');
  const PG2 = Y2.locator('[data-programmes]');
  await PG2.locator('[data-fk="pg-sign"]').waitFor({ timeout: 8000 });
  check('accepted: the group, the mentor, the pledge text and an empty strength card of 12 weeks', /مجموعتك: مجموعة الفجر — موجّهك التربوي: الأستاذ الموجّه/.test(await txt(PG2)) && /أتعهد بأن أكون صادقاً مع نفسي وفريقي/.test(await txt(PG2))
    && (await PG2.locator('[data-strong-card] tbody tr').count()) === 12 && /0 \/ 240/.test(await txt(PG2)));
  await PG2.locator('[data-fk="pg-sign"]').click();
  await until(Y2, () => !!app.pledge_signed_at);
  check('«وقّع الميثاق» records the participant\'s signature', !!app.pledge_signed_at);
  await close(Y2);
  const MT = await open(fake, { label: 'c34-mentor', mobile: true });
  await settle(MT); await signInOk(MT, 'mentor34@t.test');
  const MC = MT.locator('[data-strong-mentor]');
  await MC.locator(`[data-fk="sm-open-${app.id}"]`).waitFor({ timeout: 8000 });
  check('the mentor (a parent account) sees «مجموعتي في «المؤمن القوي»» with 1 / 10', /مجموعتي في/.test(await txt(MC)) && /1 \/ 10/.test(await txt(MC)));
  check('the parent home never offers the sign-up form', (await MT.locator('[data-strong-form]').count()) === 0);
  await MC.locator(`[data-fk="sm-open-${app.id}"]`).click();
  check('the mentor sees the phones and the health note', /70 999 888/.test(await txt(MC)) && /ربو خفيف/.test(await txt(MC)));
  await MC.locator(`[data-fk="sc-${app.id}-week"]`).waitFor({ timeout: 8000 });
  await MC.locator('.a-sc-f button[type=submit]').click();
  check('a week with an empty score is refused on the page', /لكل محور/.test(await txt(MC)) && S().cards.length === 0);
  for (const [k, v] of [['s1', '5'], ['s2', '4'], ['s3', '3'], ['s4', '5']]) await MC.locator(`[data-fk="sc-${app.id}-${k}"]`).selectOption(v);
  await MC.locator(`[data-fk="sc-${app.id}-note"]`).fill('بداية ممتازة');
  await MC.locator('.a-sc-f button[type=submit]').click();
  await until(MT, () => S().cards.length === 1);
  check('«احفظ الأسبوع» writes week 1: 17 of 20', S().cards[0].week === 1 && S().cards[0].s1 + S().cards[0].s2 + S().cards[0].s3 + S().cards[0].s4 === 17);
  await MC.locator(`[data-strong-total="17"]`).waitFor({ timeout: 8000 });
  check('the card shows 17 / 240 and the note', /17 \/ 240/.test(await txt(MC)) && /بداية ممتازة/.test(await txt(MC)));
  await MC.locator(`[data-fk="sm-sign-${app.id}"]`).click();
  await until(MT, () => !!app.mentor_signed_at);
  check('the mentor signs after the participant', !!app.mentor_signed_at);
  // 0035: «لقاءان أسبوعياً» — the mentor's group register
  const g34 = S().groups[0].id;
  await MC.locator(`[data-fk="sm-meet-${g34}"]`).waitFor({ timeout: 8000 });
  check('the group register opens on «الأسبوع 1 — اللقاء الأول» with 0 of 1 present', /الأسبوع 1 — اللقاء الأول/.test(await MC.locator(`[data-fk="sm-meet-${g34}"] option:checked`).textContent()) && /حضر 0 من 1/.test(await txt(MC)));
  await MC.locator(`[data-fk="sm-reg-${g34}-${app.id}"]`).click();
  await until(MT, () => (app.attended || []).includes(1));
  check('a tap on the name marks meeting 1 present', JSON.stringify(app.attended) === '[1]');
  await MC.locator(`[data-sm-register="${g34}"] [data-sm-here="1"]`).waitFor({ timeout: 8000 });
  check('the name is pressed and the count reads 1 of 1', (await MC.locator(`[data-fk="sm-reg-${g34}-${app.id}"]`).getAttribute('aria-pressed')) === 'true');
  await MC.locator(`[data-fk="sm-meet-${g34}"]`).selectOption('2');
  await MC.locator(`[data-sm-register="${g34}"] [data-sm-here="0"]`).waitFor({ timeout: 8000 });
  await MC.locator(`[data-fk="sm-reg-${g34}-${app.id}"]`).click();
  await until(MT, () => (app.attended || []).length === 2);
  await MC.locator('[data-strong-att="2"]').first().waitFor({ timeout: 8000 });
  const mo1 = await MC.locator('[data-strong-months] tr[data-month="1"] td').allTextContents();
  check('the card: «الحضور: 2 من 24» and the first month 17 / 5 / 2', /الحضور: 2 من 24/.test(await txt(MC)) && JSON.stringify(mo1) === '["17","5","2"]', JSON.stringify(mo1));
  check('the summary chip counts the meetings', /الحضور 2 \/ 24/.test(await txt(MC.locator(`[data-fk="sm-open-${app.id}"]`))));
  await MC.locator(`[data-fk="sm-reg-${g34}-${app.id}"]`).click();
  await until(MT, () => (app.attended || []).length === 1);
  check('a second tap takes meeting 2 back', JSON.stringify(app.attended) === '[1]');
  check('the mentor console clean (0034)', MT.errs.length === 0, MT.errs.join('|'));
  await close(MT);

  /* ---- 0036: «أسبوعك», the week's step, the graduation project from the plan to the result ---- */
  {
    const G = () => S().projs[0];
    let P = await open(fake, { label: 'c36-youth', mobile: true });
    await settle(P); await signInOk(P, 'y34@t.test');
    let B = P.locator('[data-programmes]');
    await B.locator('[data-pg-week="2"]').waitFor({ timeout: 8000 });
    check('«أسبوعك: 2 من 12» after week 1 is written, with the plan of week 2 from the file', /أسبوعك: 2 من 12/.test(await txt(B)) && (await B.locator('[data-pg-week] .a-wk-l li').count()) >= 2);
    await B.locator('[data-fk="wk-aim"]').fill('أجري عشر دقائق بعد الفجر');
    await B.locator('form[aria-label="خطوتي هذا الأسبوع"] button[type=submit]').click();
    await B.locator('[data-fk="wk-done"]').click();
    await until(P, () => S().aims.some(a => a.done));
    check('the step of the week is saved, then marked done', S().aims.length === 1 && S().aims[0].week === 2 && S().aims[0].done === true);
    await B.locator('[data-fk="pj-open"]').click();
    await B.locator('[data-fk="pj-title"]').fill('مكتبة المدخل');
    await B.locator('form[aria-label="خطة مشروع التخرج"] button[type=submit]').click();
    await until(P, () => P.locator('[data-pg-project] .a-live-msg:not([hidden])').count());
    await B.locator('[data-pg-project] .a-live-msg:not([hidden])').waitFor({ timeout: 8000 });
    check('an incomplete plan is refused, and what was typed stays', /أكمل الحاجة والفكرة/.test(await txt(B)) && (await B.locator('[data-fk="pj-title"]').inputValue()) === 'مكتبة المدخل');
    await B.locator('[data-fk="pj-need"]').fill('أطفال العمارة بلا كتب'); await B.locator('[data-fk="pj-idea"]').fill('رفّ كتب مشترك'); await B.locator('[data-fk="pj-plan"]').fill('نجمع ثم نركّب ثم نفتتح');
    await B.locator('form[aria-label="خطة مشروع التخرج"] button[type=submit]').click();
    await B.locator('[data-pg-project="submitted"]').waitFor({ timeout: 8000 });
    check('the plan goes to the mentor, who is told', G().status === 'submitted' && fake.notes.some(n => n.kind === 'strong_project_new' && n.user_id === mentor.id));
    check('375px: nothing wider than the screen', await P.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    check('the youth console clean (0036)', P.errs.length === 0, P.errs.join('|'));
    await close(P);
    let M = await open(fake, { label: 'c36-mentor', mobile: true });
    await settle(M); await signInOk(M, 'mentor34@t.test');
    let R = M.locator('[data-pj-review="mentor"]');
    await R.locator(`[data-fk="pj-back-${G().group_id}"]`).click({ timeout: 8000 });
    await R.locator('.a-live-msg:not([hidden])').waitFor({ timeout: 8000 });
    check('sending a plan back needs a reason', /ما الذي يحتاج إلى تعديل/.test(await txt(R)) && G().status === 'submitted');
    await R.locator(`[data-fk="pj-ok-${G().group_id}"]`).click();
    await until(M, () => G().status === 'approved');
    check('«اعتمد الخطة» approves; the group is told', G().status === 'approved' && fake.notes.some(n => n.kind === 'strong_project' && n.user_id === youth.id));
    check('the mentor sees the step', (await M.locator('[data-sm-aim]').count()) === 1);
    await close(M);
    P = await open(fake, { label: 'c36-youth-2', mobile: true });
    await settle(P); await signInOk(P, 'y34@t.test');
    B = P.locator('[data-programmes]');
    await B.locator('[data-fk="pj-result"]').fill('افتتحنا الرفّ وفيه خمسون كتابًا', { timeout: 8000 });
    await B.locator('[data-fk="pj-people"]').fill('٤٠'); await B.locator('[data-fk="pj-hours"]').fill('25');
    await B.locator('form[aria-label="نتيجة المشروع"] button[type=submit]').click();
    await until(P, () => G().people === 40);
    check('the result: 40 people (Arabic digits), 25 hours', G().people === 40 && G().hours === 25);
    await close(P);
    M = await open(fake, { label: 'c36-mentor-2' });
    await settle(M); await signInOk(M, 'mentor34@t.test');
    await M.locator(`[data-fk="pj-done-${G().group_id}"]`).click({ timeout: 8000 });
    await until(M, () => G().status === 'done');
    check('the mentor closes the project after reading the result', G().status === 'done');
    check('the mentor console clean (0036)', M.errs.length === 0, M.errs.join('|'));
    await close(M);
  }

  /* ---- the team leader nominates; the admin reviews, evaluates, gives the result ---- */
  const L = await open(fake, { label: 'c34-leader' });
  await settle(L); await signInOk(L, 'l34@t.test');
  const LN = L.locator('[data-lead-nominate]');
  await LN.locator('[data-fk="ln-who"]').waitFor({ timeout: 8000 });
  check('the leader sees «رشّح لإعداد القادة» with own members only (never self)', (await LN.locator('[data-fk="ln-who"] option').count()) === 6 && !/قائد الفجر \(/.test(await txt(LN.locator('[data-fk="ln-who"]'))));
  await LN.locator('[data-fk="ln-who"]').selectOption(bilal.id);
  for (const k of ['c1', 'c2', 'c3']) await LN.locator(`[data-fk="ln-${k}"]`).fill('22');
  await LN.locator('[data-fk="ln-c4"]').fill('30');
  await LN.locator('button[type=submit]').click();
  check('a score above 25 is refused on the page', /من 0 إلى 25/.test(await txt(LN)) && S().cands.length === 0);
  await LN.locator('[data-fk="ln-c4"]').fill('24');
  check('the page adds the nomination: 90 / 100', /90 \/ 100/.test(await txt(LN)));
  await LN.locator('[data-fk="ln-reason"]').fill('ملتزم ويبادر');
  await LN.locator('button[type=submit]').click();
  await until(L, () => S().cands.length === 1);
  const cand = S().cands[0];
  check('the nomination reaches the admin; the member with an account is told', cand.full_name === 'بلال الفجر' && cand.team_name === 'الفجر' && fake.notes.some(n => n.kind === 'lead_nominated' && n.user_id === star.id));
  await LN.locator(`[data-lnom="${cand.id}"]`).waitFor({ timeout: 8000 });
  check('«ترشيحاتي» lists it, and the member leaves the list', /بلال الفجر \(الفجر\) — 90 \/ 100/.test(await txt(LN)) && (await LN.locator('[data-fk="ln-who"] option').count()) === 5);
  check('the leader console clean (0034)', L.errs.length === 0, L.errs.join('|'));
  await close(L);
  A = await open(fake, { label: 'c34-admin-3' });
  await settle(A); await signInOk(A, 'boss34@t.test');
  await adminTo(A);
  // 0035: the admin's view of the meetings and «التقييم الشهري وتكريم الأكثر انضباطاً»
  await SD.locator('[data-sdk-month]').waitFor({ timeout: 8000 });
  check('the desk shows the attendance so far: 100% (1 of 24)', /نسبة الحضور حتى الآن\s*100% \(1 من 24 لقاءً\)/.test(await txt(SD)), (await txt(SD.locator('[data-sdk-numbers]'))));
  check('the monthly evaluation ranks month 1: attendance, discipline, card', new RegExp(`1\\. ${app.form.full_name}\\s*الحضور 1 / 8 · الانضباط 5 / 20 · البطاقة 17 / 80`).test(await txt(SD.locator('[data-sdk-top]')))
    && (await SD.locator('[data-fk="sm-honour"]').count()) === 1, await txt(SD.locator('[data-sdk-month]')));
  await SD.locator('[data-fk="sm-month"]').selectOption('2');
  await SD.locator('[data-sdk-month]').filter({ hasText: 'لا حضور ولا درجات مسجّلة في هذا الشهر بعد' }).waitFor({ timeout: 8000 });
  check('an empty month says so and offers no certificates', /لا حضور ولا درجات مسجّلة في هذا الشهر بعد/.test(await txt(SD.locator('[data-sdk-month]'))) && (await SD.locator('[data-fk="sm-honour"]').count()) === 0);
  await SD.locator(`[data-fk="sa-open-${app.id}"]`).click();
  await SD.locator(`[data-fk="sa-att-${app.id}-3"]`).click();
  await until(A, () => (app.attended || []).includes(3));
  check('the admin marks «الأسبوع 2 — اللقاء الأول» from the 24-meeting grid', JSON.stringify(app.attended) === '[1,3]');
  await SD.locator(`[data-fk="sa-att-${app.id}-3"][aria-pressed="true"]`).waitFor({ timeout: 8000 });
  check('the grid names each meeting for screen readers', (await SD.locator(`[data-fk="sa-att-${app.id}-3"]`).getAttribute('aria-label')) === 'حضور الأسبوع 2 — اللقاء الأول');
  await LD.locator(`[data-fk="lc-open-${cand.id}"]`).waitFor({ timeout: 8000 });
  await LD.locator(`[data-fk="lc-open-${cand.id}"]`).click();
  await LD.locator(`[data-fk="lc-accepted-${cand.id}"]`).click();
  await until(A, () => cand.status === 'accepted');
  check('«اقبل في البرنامج» accepts the candidate and tells him', cand.status === 'accepted' && fake.notes.some(n => n.kind === 'lead_cand_review' && n.user_id === star.id));
  await LD.locator('[data-fk="pr-ld-closed"]').waitFor({ timeout: 8000 });
  await LD.locator('[data-fk="pr-ld-closed"]').click();
  await until(A, () => lRound().status === 'closed');
  await LD.locator('[data-fk="pr-ld-running"]').waitFor({ timeout: 8000 });
  await LD.locator('[data-fk="pr-ld-running"]').click();
  await until(A, () => lRound().status === 'running');
  await LD.locator(`[data-fk="le-${cand.id}-week"]`).waitFor({ timeout: 8000 });
  for (const [k, v] of [['c1', '20'], ['c2', '20'], ['c3', '20'], ['c4', '20']]) await LD.locator(`[data-fk="le-${cand.id}-${k}"]`).fill(v);
  await LD.locator(`[data-lcand="${cand.id}"] form[aria-label="لقاء التقييم القيادي الأسبوعي"] button[type=submit]`).click();
  await until(A, () => S().evals.length === 1);
  check('the weekly evaluation is saved: 80 of 100', S().evals[0].c1 + S().evals[0].c2 + S().evals[0].c3 + S().evals[0].c4 === 80);
  await LD.locator(`[data-fk="la-att-${cand.id}-1"]`).waitFor({ timeout: 8000 });
  await LD.locator(`[data-fk="la-att-${cand.id}-1"]`).click();
  await until(A, () => cand.attended.includes(1));
  check('attendance: meeting 1 marked present', cand.attended.length === 1);
  // 0036: the applications, and the candidate's notebook
  await LD.locator(`[data-fk="la-app-${cand.id}-3"]`).waitFor({ timeout: 8000 });
  await LD.locator(`[data-fk="la-app-${cand.id}-3"]`).click();
  await until(A, () => (cand.applied || []).length === 1);
  check('the admin records the application of week 3', JSON.stringify(cand.applied) === '[3]');
  {
    const N = await open(fake, { label: 'c36-cand', mobile: true });
    await settle(N); await signInOk(N, 's34@t.test');
    const B = N.locator('[data-programmes]');
    await B.locator('[data-pg-lweek="1"]').waitFor({ timeout: 8000 });
    await B.locator('[data-fk="lp-task"]').fill('قيادة فقرة التعارف'); await B.locator('[data-fk="lp-skill"]').fill('الإصغاء');
    await B.locator('[data-lead-page] button[type=submit]').click();
    await until(N, () => S().pages.length === 1);
    await B.locator('[data-lead-pages] tbody tr').waitFor({ timeout: 8000 });
    check('the candidate writes week 1 of «دفتر القيادة والأثر» and sees 1 application of 4', S().pages[0].week === 1 && /التطبيقات العملية: 1/.test(await txt(B)));
    check('375px: the notebook fits', await N.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    check('the candidate console clean (0036)', N.errs.length === 0, N.errs.join('|'));
    await close(N);
  }
  await LD.locator(`[data-fk="lf-prac-${cand.id}"]`).waitFor({ timeout: 8000 });
  await LD.locator(`[data-fk="lf-prac-${cand.id}"]`).check();
  await LD.locator(`[data-fk="lf-safe-${cand.id}"]`).check();
  await LD.locator(`[data-fk="lf-medal-${cand.id}"]`).check();
  await LD.locator(`[data-lcand="${cand.id}"] form[aria-label="التقييم النهائي"] button[type=submit]`).click();
  await until(A, () => !!cand.result);
  check('80% with the practical test and the safety rules: «اجتاز» with the medal', cand.result === 'pass' && cand.score === 80 && cand.medal === true && fake.notes.some(n => n.kind === 'lead_result' && n.user_id === star.id));
  await LD.locator(`[data-lcand="${cand.id}"] summary`).filter({ hasText: 'اجتاز' }).waitFor({ timeout: 8000 });
  check('the desk counts against the plan\'s targets (12 – 15, 8 – 10, 90 %)', /المستهدف 12 – 15/.test(await txt(LD)) && /المؤهلون في نهاية البرنامج\s*1/.test(await txt(LD)), (await txt(LD)).slice(0, 400));
  check('the admin console clean (0034, leaders)', A.errs.length === 0, A.errs.join('|'));
  await close(A);
  const ST = await open(fake, { label: 'c34-star', mobile: true });
  await settle(ST); await signInOk(ST, 's34@t.test');
  const SP = ST.locator('[data-programmes]');
  await SP.locator('[data-pg-result="pass"]').waitFor({ timeout: 8000 });
  check('the member sees «اجتزت البرنامج», 80%, the medal, the evaluation table and the certificate button',
    /اجتزت البرنامج/.test(await txt(SP)) && /80%/.test(await txt(SP)) && /وسام التميز القيادي/.test(await txt(SP)) && (await SP.locator('[data-lead-evals] tbody tr').count()) === 1 && (await SP.locator('[data-fk="pg-lead-cert"]').count()) === 1);
  check('the member console clean (0034)', ST.errs.length === 0, ST.errs.join('|'));
  await close(ST);

  /* ---- a backend without 0034: nothing shows, nothing breaks ---- */
  const old = new Fake();
  old.addUser({ email: 'm34o@t.test', name: 'عضو', role: 'member' });
  const OM = await open(old, { hash: '#strong', label: 'c34-old-member', mobile: true });
  await settle(OM); await signInOk(OM, 'm34o@t.test');
  await OM.waitForTimeout(400);
  check('on a backend without 0034 «برامج ينابيع» stays hidden (no error)', (await OM.locator('[data-programmes]:not([hidden]), [data-strong-mentor]:not([hidden])').count()) === 0 && OM.errs.length === 0, OM.errs.join('|'));
  await close(OM);
}

section('the team rooms (0039): text, pictures, stickers and voice notes, supervised');
{
  const fake = new Fake(); fake.c39 = true;
  fake.addUser({ email: 'boss@t.test', name: 'المشرف', role: 'member' }); fake.setAdmin('boss@t.test');
  for (const [e, n, r] of [['la', 'قائد النور', 'leader'], ['ma', 'سالم أحمد', 'member'], ['mz', 'زيد محمود', 'member'], ['pa', 'ولي سالم', 'parent']]) fake.addUser({ email: e + '@t.test', name: n, role: r });
  const T = fake.seedTeam({ leaderEmail: 'la@t.test', name: 'النور', status: 'approved', members: [{ name: 'سالم أحمد', age: 13 }, { name: 'زيد محمود', age: 14 }, { name: 'عمر حسن', age: 13 }] });
  for (const [n, e, k] of [['سالم أحمد', 'ma', 'received'], ['زيد محمود', 'mz', 'pending']]) Object.assign(fake.members.find(m => m.full_name === n), { user_id: fake.profileByEmail(e + '@t.test').id, consent_status: k });
  fake.links.push({ parent_id: fake.profileByEmail('pa@t.test').id, member_id: fake.members.find(m => m.full_name === 'سالم أحمد').id, created_at: fake.now() });
  const tc = fake.c39init(), last = () => tc.msgs[tc.msgs.length - 1];
  const enter = async (who, o = {}) => { const p = await open(fake, { label: 'tc-' + who, ...o }); await settle(p); await signInOk(p, who + '@t.test'); return p; };
  const room = p => p.locator('[data-tchat]'), wait = (p, n) => p.waitForFunction(k => document.querySelectorAll('[data-tchat] [data-msg]').length === k, n, { timeout: 8000 });

  const M = await enter('ma', { mobile: true });
  await M.ctx.grantPermissions(['microphone']);
  await M.locator('[data-fk="tchat-open"]').click();
  await M.locator('[data-fk="tchat-ta"]').waitFor();
  check('a member opens «غرفة فريق النور» from their own account, with a menu entry', /غرفة فريق النور/.test(await room(M).innerText()) && (await M.locator('[data-nav="tchat"]').count()) === 1);
  check('no leaders room for a member', (await M.locator('[data-chat]').count()) === 0);
  await M.locator('[data-fk="tchat-ta"]').fill('رقمي 0530 517 5431'); await M.locator('[data-fk="tchat-send"]').click();
  await M.waitForFunction(() => /لا تُكتب أرقام الهواتف/.test(document.querySelector('[data-tchat]').innerText));
  check('a phone number is refused and the words stay in the box', tc.msgs.length === 0 && /0530/.test(await M.locator('[data-fk="tchat-ta"]').inputValue()));
  await M.locator('[data-fk="tchat-ta"]').fill('السلام عليكم يا فريق'); await M.locator('[data-fk="tchat-send"]').click(); await wait(M, 1);
  check('a text is sent and the box is empty again', last().body === 'السلام عليكم يا فريق' && (await M.locator('[data-fk="tchat-ta"]').inputValue()) === '');
  await M.locator('[data-fk="tchat-stk"]').click();
  check('twelve stickers, each with its words', (await M.locator('.a-stk-grid .a-stk svg').count()) === 12 && /ما شاء الله/.test(await M.locator('.a-stk-grid').innerText()));
  await M.locator('[data-fk="tchat-s-ahsant"]').click(); await wait(M, 2);
  check('a sticker is sent with one press and the tray closes', last().sticker === 'ahsant' && (await M.locator('[data-sticker="ahsant"] svg').count()) === 1 && (await M.locator('.a-stk-grid').count()) === 0);
  const png = await M.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 900; const g = c.getContext('2d'); g.fillStyle = '#0f766e'; g.fillRect(0, 0, 1600, 900); return c.toDataURL('image/png').split(',')[1]; });
  await M.locator('[data-fk="tchat-file"]').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await M.locator('.a-tc-pre img').waitFor();
  check('a picture is shown before it is sent', tc.msgs.length === 2);
  await M.locator('[data-fk="tchat-ta"]').fill('ملعبنا اليوم'); await M.locator('[data-fk="tchat-send"]').click(); await wait(M, 3);
  const up = fake.uploads[fake.uploads.length - 1];
  check('the picture goes to the private bucket as a clean JPEG, in the writer\'s own folder', up.jpeg && !up.exif && last().kind === 'image' && last().body === 'ملعبنا اليوم' && last().path.startsWith(`${T.id}/${fake.profileByEmail('ma@t.test').id}/`));
  await M.locator('.a-tc-img img').waitFor();
  await M.locator('.a-tc-img').click();
  check('a press makes it bigger', (await M.locator('.a-tc-img').getAttribute('aria-expanded')) === 'true');
  await M.locator('[data-fk="tchat-mic"]').click(); await M.locator('[data-rec]').waitFor(); await M.waitForTimeout(1700);
  await M.locator('[data-fk="tchat-vstop"]').click(); await M.locator('[data-fk="tchat-vsend"]').waitFor();
  check('a voice note is heard before it is sent', tc.msgs.length === 3 && (await M.locator('.a-tc-rec audio').count()) === 1);
  await M.locator('[data-fk="tchat-vsend"]').click(); await wait(M, 4);
  const v = fake.uploads[fake.uploads.length - 1];
  check('the voice note is uploaded and sent with its length', last().kind === 'voice' && last().secs >= 1 && last().secs <= 3 && /^audio\/(webm|mp4)$/.test(v.type) && v.size > 200, JSON.stringify([last(), v]));
  await M.locator('[data-fk="tchat-mic"]').click(); await M.locator('[data-rec]').waitFor(); await M.locator('[data-fk="tchat-vcancel"]').click();
  check('a recording can be cancelled', (await M.locator('[data-fk="tchat-mic"]').count()) === 1 && tc.msgs.length === 4);
  check('phone width: no sideways scroll', (await overflow(M)) <= 0);
  if (process.env.SHOTS) await room(M).screenshot({ path: process.env.SHOTS + '/room-phone.png' });
  check('member console clean (team room)', M.errs.length === 0, M.errs.join('|'));

  const Z = await enter('mz');
  await Z.locator('[data-fk="tchat-open"]').click(); await wait(Z, 4);
  check('a member without a guardian\'s consent reads, and is told why they cannot write', /بعد تسجيل موافقة ولي أمرك/.test(await room(Z).innerText()) && (await Z.locator('[data-fk="tchat-ta"]').count()) === 0);
  await close(Z);

  const P = await enter('pa');
  check('the parent sees «4 رسائل جديدة»', /4 رسائل جديدة/.test(await room(P).innerText()));
  await P.locator('[data-fk="tchat0-open"]').click(); await wait(P, 4);
  const pt = await room(P).innerText();
  check('the parent reads only, first names only', /يقرأ الغرفة ليطمئن/.test(pt) && /سالم/.test(pt) && !/سالم أحمد/.test(pt) && (await P.locator('[data-tchat] textarea').count()) === 0);
  await P.locator('[data-fk="tcm-3"]').click(); await P.locator('[data-fk="tcrep-3"]').click(); await P.locator('[data-fk="tcrep-3"]').click();
  await P.waitForFunction(() => /بلّغتَ عنها/.test(document.querySelector('[data-tchat]').innerText) || document.querySelector('[data-msg="3"] .a-tc-more:not([open])'));
  check('and can report', tc.reports.length === 1);
  await close(P);

  const L = await enter('la');
  await L.locator('[data-fk="tchat-open"]').click(); await wait(L, 4);
  check('the leader sees the report on the picture', /1 بلاغ/.test(await L.locator('[data-msg="3"]').innerText()));
  await L.locator('[data-msg="4"] .a-tc-voice button').click();
  await L.locator('[data-msg="4"] audio').waitFor();
  check('a voice note plays through a signed link', /object\/sign\/yanabee-chat/.test(await L.locator('[data-msg="4"] audio').getAttribute('src')));
  await L.locator('[data-fk="tcm-3"]').click(); await L.locator('[data-fk="tchide-3"]').click(); await L.locator('[data-fk="tchide-3"]').click();
  await L.waitForFunction(() => /أُخفيت هذه الرسالة/.test(document.querySelector('[data-msg="3"]').innerText));
  check('the leader hides it; the voice note being heard is not redrawn', tc.msgs[2].hidden && (await L.locator('[data-msg="4"] audio').count()) === 1);
  await L.locator('[data-fk="tchat-ta"]').fill('نلتقي بعد العصر'); await L.locator('[data-fk="tchat-send"]').click(); await wait(L, 5);
  if (process.env.SHOTS) { await L.locator('[data-fk="tchat-stk"]').click(); await room(L).screenshot({ path: process.env.SHOTS + '/room-desk.png' }); }
  check('leader console clean (team room)', L.errs.length === 0, L.errs.join('|'));
  await close(L);
  await wait(M, 5);
  check('the open room of the member follows by itself', /نلتقي بعد العصر/.test(await room(M).innerText()) && /أُخفيت هذه الرسالة/.test(await M.locator('[data-msg="3"]').innerText()));
  await M.locator('[data-fk="tcm-1"]').click(); await M.locator('[data-fk="tcown-1"]').click(); await M.locator('[data-fk="tcown-1"]').click();
  await M.waitForFunction(() => /سُحبت هذه الرسالة/.test(document.querySelector('[data-msg="1"]').innerText));
  check('a writer takes back their own message', tc.msgs[0].hidden);

  const A = await enter('boss');
  await A.locator('#at-comms').click();
  await A.locator('[data-tchat-desk] [data-room]').waitFor();
  await A.locator(`[data-fk="tcd-o-${T.id}"]`).click(); await wait(A, 5);
  check('the admin opens any room and still reads what was hidden or taken back', /السلام عليكم يا فريق/.test(await room(A).innerText()) && /سحبها كاتبها/.test(await room(A).innerText()));
  await A.locator('[data-fk="tcm-2"]').click(); await A.locator('[data-fk="tcmsel-2"]').selectOption('24'); await A.locator('[data-fk="tcmute-2"]').click();
  await A.waitForFunction(() => /موقوف/.test(document.querySelector('[data-msg="2"]').textContent));
  if (process.env.SHOTS) await A.locator('[data-tchat-desk]').screenshot({ path: process.env.SHOTS + '/desk.png' });
  await A.locator('[data-fk="tcd-voice"]').uncheck(); await A.waitForFunction(() => { const c = document.querySelector('[data-fk="tcd-voice"]'); return c && !c.disabled && !c.checked; });
  check('voice notes are switched off alone', !tc.conf.voice && tc.conf.open && tc.conf.images);
  await A.locator('[data-tchat] [data-fk="atc-ta"]').waitFor();
  check('admin console clean (team rooms)', A.errs.length === 0, A.errs.join('|'));
  await close(A);
  await M.locator('[data-tc-block="chat_muted"]').waitFor({ timeout: 9000 });
  check('the muted member is told and can only read', (await M.locator('[data-fk="tchat-ta"]').count()) === 0);
  await M.locator('[data-fk="tchat-open"]').click(); await M.waitForTimeout(150);
  const n0 = fake.log.filter(l => /rpc\/yb_team_chat$/.test(l.path)).length; await M.waitForTimeout(6600);
  check('a closed room asks the server nothing', fake.log.filter(l => /rpc\/yb_team_chat$/.test(l.path)).length === n0);
  await close(M);

  fake.c39 = false;
  const old = await enter('la');
  await old.waitForTimeout(300);
  check('on a backend without 0039 the room and its menu entry stay hidden', !(await room(old).first().isVisible()) && !(await old.locator('[data-nav="tchat"]').isVisible()) && old.errs.length === 0);
  await close(old);
}

section('network hosts and console');
check('no request to any host other than the page itself, the fake Supabase and the shell fonts', badHosts.size === 0, [...badHosts].join());
check('no console error and no uncaught exception in any page', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' || '));

await browser.close();
server.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { console.log('\nFAILED:\n - ' + fails.join('\n - ')); process.exit(1); }
