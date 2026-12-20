import { firebaseConfig } from './firebase-config.js';

const COLORS = ['#9ab8ff', '#c3a8f5', '#ffc28f', '#8fcfee', '#aab6c8', '#f2d58a', '#d6b9e3', '#d9bfa6'];
const V1 = ['#9ab8ff', '#ffa3b8', '#8fd8b4', '#ffc58f', '#c7aaff', '#8dd6e3', '#f7aedb', '#d9bfa6'];
// 예전에 만든 모임의 진한 색도 파스텔로 바꿔서 보여줘요
const OLD = ['#3366ee', '#e0364f', '#2e9e6b', '#e08a2c', '#8b5cf6', '#0ea5b7', '#ec4899', '#8d6e63'];
const pastel = c => { c = String(c).toLowerCase(); const i = Math.max(OLD.indexOf(c), V1.indexOf(c)); return i < 0 ? c : COLORS[i]; };
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
// 시간대: a=오전, p=오후, e=저녁
const SLOTS = [['a', '오전'], ['p', '오후'], ['e', '저녁']];
const SLOT_NAME = Object.fromEntries(SLOTS);
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const pad = n => String(n).padStart(2, '0');
const key = (y, m, d) => y + '-' + pad(m + 1) + '-' + pad(d);
const now = new Date();
const TODAY = key(now.getFullYear(), now.getMonth(), now.getDate());
const parse = k => { const [a, b, c] = k.split('-').map(Number); return new Date(a, b - 1, c); };
const label = k => { const t = parse(k); return (t.getMonth() + 1) + '월 ' + t.getDate() + '일 (' + DOW[t.getDay()] + ')'; };
const status = t => { $('status').textContent = t; };
const show = id => { for (const s of ['setup', 'start', 'lock', 'app']) $(s).hidden = s !== id; };

/* ---------- 모임 코드 / 비밀번호 ----------
   비밀번호 없는 모임:  #<코드>          → 저장 위치 rooms/<코드>
   비밀번호 모임:      #p-<코드>-<확인값> → 저장 위치 rooms/<sha256(코드:비밀번호)>
   비밀번호를 모르면 저장 위치를 알 수 없어서 내용을 볼 수 없어요. */
const OPEN_RE = /^[a-z0-9]{16,40}$/;
const LOCK_RE = /^p-([a-z0-9]{16,40})-([0-9a-f]{4})$/;
const hash = location.hash.slice(1);
const lockM = hash.match(LOCK_RE);
const code = lockM ? lockM[1] : OPEN_RE.test(hash) ? hash : null;
let room = null;

async function sha(text) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const checkOf = async (c, pw) => (await sha(c + ':check:' + pw)).slice(0, 4);
const roomOf = async (c, pw) => (await sha(c + ':' + pw)).slice(0, 40);
function newCode() {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789', a = new Uint8Array(20);
  crypto.getRandomValues(a);
  return [...a].map(x => abc[x % abc.length]).join('');
}
const ls = {
  get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} }
};
addEventListener('hashchange', () => location.reload());

/* ---------- 날짜 데이터 ----------
   저장 형식(dates 배열):  "2026-12-24" 종일 / "2026-12-24@a" 오전만 / "2026-12-24!" 안 됨
   화면 안에서는 Map(날짜 → 'all' | 'no' | 'ae' 같은 시간대 글자) */
function decode(arr) {
  const map = new Map();
  for (const s of Array.isArray(arr) ? arr : []) {
    const m = /^(\d{4}-\d\d-\d\d)(?:@([ape])|(!))?$/.exec(s); if (!m) continue;
    const [, d, sl, no] = m, cur = map.get(d);
    if (no) map.set(d, 'no');
    else if (sl) { if (cur !== 'all') setSlots(map, d, (cur && cur !== 'no' ? cur : '') + sl); }
    else map.set(d, 'all');
  }
  return map;
}
function setSlots(map, d, s) {
  const v = SLOTS.map(([c]) => c).filter(c => s.includes(c)).join('');
  if (!v) map.delete(d); else map.set(d, v.length === 3 ? 'all' : v);
}
function encode(map) {
  const out = [];
  for (const [d, v] of map) {
    if (v === 'all') out.push(d);
    else if (v === 'no') out.push(d + '!');
    else for (const c of v) out.push(d + '@' + c);
  }
  return out.sort();
}
const slotsOf = v => v === 'all' ? 'ape' : v && v !== 'no' ? v : '';
const canAt = (p, d, c) => slotsOf(p.av.get(d)).includes(c);
const canAny = (p, d) => !!slotsOf(p.av.get(d));
const statusText = v => v === 'all' ? '종일 가능' : v === 'no' ? '안 돼요' : v ? [...v].map(c => SLOT_NAME[c]).join('·') : '미입력';

// 날짜별 요약: 가장 많이 되는 시간대와 그 인원
function summary(d, L) {
  let best = 0, bestSlots = [];
  for (const [c] of SLOTS) {
    const n = L.filter(p => canAt(p, d, c)).length;
    if (n > best) { best = n; bestSlots = [c]; } else if (n === best && n > 0) bestSlots.push(c);
  }
  const who = L.filter(p => bestSlots.length && canAt(p, d, bestSlots[0]));
  const nos = L.filter(p => p.av.get(d) === 'no');
  const when = bestSlots.length === 3 || !best ? '' : bestSlots.map(c => SLOT_NAME[c]).join('·');
  return { best, who, nos, when, any: L.filter(p => canAny(p, d)) };
}

/* ---------- 상태 ---------- */
let members = {};        // id -> {name,color,order,av:Map}
const dirty = new Set(); // 아직 저장 안 된 변경이 있는 사람
let fb = null, loaded = false;
const st = { cur: null, y: now.getFullYear(), m: now.getMonth(), sel: TODAY, mode: null, mark: 'yes' };
const CUR_KEY = 'meetup-cur-' + code;
st.cur = ls.get(CUR_KEY);
const remember = () => ls.set(CUR_KEY, st.cur || '');

const list = () => Object.entries(members).map(([id, v]) => ({ id, ...v }))
  .sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name));
const me = () => members[st.cur] ? { id: st.cur, ...members[st.cur] } : null;
const daysChosen = p => [...p.av.values()].filter(v => v !== 'no').length;

/* ---------- 화면 그리기 ---------- */
function render() {
  const L = list();
  if (!members[st.cur]) st.cur = L[0]?.id || null;
  const m = me();
  document.documentElement.style.setProperty('--me', m ? m.color : '#c9c2d4');
  $('pickInfo').textContent = m ? m.name + ' · ' + daysChosen(m) + '일 가능' : '';
  $('chips').innerHTML = L.map(p => `<button class="chip" data-id="${esc(p.id)}" aria-pressed="${p.id === st.cur}"><i style="background:${esc(p.color)}"></i>${esc(p.name)}</button>`).join('')
    + '<button class="chip add" id="addBtn" aria-label="친구 추가">+</button>';
  for (const b of $('modeSeg').children) b.setAttribute('aria-pressed', b.dataset.mode === st.mark);
  renderTools(); renderCal(); renderDetail(); renderBest();
}
function renderTools() {
  const m = me(), t = $('tools');
  if (st.mode === 'add') t.innerHTML = `<form class="inline" id="f" style="width:100%"><input id="nameIn" maxlength="12" placeholder="친구 이름" autocomplete="off"><button class="ok">추가</button><button type="button" class="no" id="cancel">취소</button></form>`;
  else if (st.mode === 'rename' && m) t.innerHTML = `<form class="inline" id="f" style="width:100%"><input id="nameIn" maxlength="12" value="${esc(m.name)}" autocomplete="off"><button class="ok">바꾸기</button><button type="button" class="no" id="cancel">취소</button></form>`;
  else if (st.mode === 'remove' && m) t.innerHTML = `<span class="hint">${esc(m.name)}님과 입력한 날짜를 모두 뺄까요?</span><button class="danger" id="rmYes">빼기</button><button id="cancel">취소</button>`;
  else t.innerHTML = m ? `<button id="renBtn">✎ ${esc(m.name)} 이름 바꾸기</button><button class="danger" id="rmBtn">✕ 인원 빼기</button>` : '<span class="hint">+ 를 눌러 친구를 추가하세요.</span>';
  const inp = $('nameIn'); if (inp) { inp.focus(); inp.select(); }
}
function renderCal() {
  const { y, m } = st, first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate(), L = list(), N = L.length, cur = me();
  $('mon').textContent = y + '년 ' + (m + 1) + '월';
  let h = DOW.map(d => `<div class="dow">${d}</div>`).join('');
  for (let i = 0; i < first; i++) h += '<div></div>';
  for (let d = 1; d <= days; d++) {
    const k = key(y, m, d), wd = (first + d - 1) % 7, s = summary(k, L), v = cur && cur.av.get(k);
    const cls = ['d', wd === 0 ? 'sun' : wd === 6 ? 'sat' : '', k < TODAY ? 'past' : '', k === TODAY ? 'today' : '',
      v === 'all' ? 'mine' : v === 'no' ? 'no' : v ? 'part' : '', N > 1 && s.best === N ? 'all' : '', k === st.sel ? 'focus' : ''].join(' ');
    h += `<button class="${cls}" data-k="${k}" aria-label="${label(k)}, 나: ${statusText(v)}, ${s.any.length}명 가능"><b>${d}</b><span class="dots">${s.any.map(p => `<i style="background:${esc(p.color)}"></i>`).join('')}</span></button>`;
  }
  $('grid').innerHTML = h;
  $('help').textContent = !cur ? '먼저 위에서 친구를 추가해 주세요.'
    : st.mark === 'no' ? cur.name + '님이 안 되는 날을 눌러 ✕ 표시하세요.'
    : cur.name + '님이 되는 날을 누르세요. 시간대는 아래에서 고를 수 있어요.';
}
function renderDetail() {
  const k = st.sel, L = list(), N = L.length, s = summary(k, L), m = me(), v = m && m.av.get(k), sl = slotsOf(v);
  const pill = `${s.best}/${N}명 가능${s.when ? ' · ' + s.when : ''}`;
  let h = `<div class="row between"><h3>${label(k)}</h3><span class="pill ${N && s.best === N ? 'full' : ''}">${pill}</span></div>`;
  if (m) {
    h += `<div class="mylabel">${esc(m.name)}님은 이날…</div><div class="slots">`
      + `<button data-set="all" aria-pressed="${v === 'all'}">종일</button>`
      + SLOTS.map(([c, n]) => `<button data-slot="${c}" aria-pressed="${sl.includes(c)}">${n}</button>`).join('')
      + `<button class="nobtn" data-set="no" aria-pressed="${v === 'no'}">✕ 안 돼요</button></div>`;
  }
  h += '<div class="people">' + L.map(p => {
    const pv = p.av.get(k), c = pv === 'no' ? 'bad' : pv ? 'ok' : 'none';
    return `<div><span class="nm" style="--c:${esc(p.color)}">${esc(p.name)}</span><span class="${c}">${statusText(pv)}</span></div>`;
  }).join('') + '</div>';
  $('detail').innerHTML = h;
}
function renderBest() {
  const L = list(), N = L.length, dates = new Set();
  L.forEach(p => p.av.forEach((v, k) => { if (k >= TODAY && v !== 'no') dates.add(k); }));
  const top = [...dates].map(k => [k, summary(k, L)])
    .sort((a, b) => b[1].best - a[1].best || a[1].nos.length - b[1].nos.length || (a[0] < b[0] ? -1 : 1)).slice(0, 6);
  $('best').innerHTML = top.length ? top.map(([k, s]) => `<li class="rank ${N > 1 && s.best === N ? 'full' : ''}" data-k="${k}">`
    + `<span class="dt">${label(k)}${s.when ? ' · ' + s.when : ''}</span><span class="bar"><i style="width:${s.best / N * 100}%"></i></span>`
    + `<span class="ct">${s.best === N ? '모두 가능' : s.best + '/' + N + '명'}</span><span class="nm">${s.who.map(p => esc(p.name)).join(', ')}</span>`
    + (s.nos.length ? `<span class="nos">안 돼요: ${s.nos.map(p => esc(p.name)).join(', ')}</span>` : '') + '</li>').join('')
    : '<li class="empty">아직 입력된 날짜가 없어요. 달력에서 되는 날을 눌러보세요.</li>';
}

/* ---------- 저장 (한 사람당 한 번에 하나씩) ---------- */
const timers = {}, busy = {}, again = {};
const ref = id => fb.doc(fb.db, 'rooms', room, 'members', id);
function queueSave(id) { clearTimeout(timers[id]); timers[id] = setTimeout(() => save(id), 500); }
async function save(id) {
  if (!members[id]) return;
  if (busy[id]) { again[id] = 1; return; }
  busy[id] = 1; status('저장 중…');
  try { await fb.updateDoc(ref(id), { dates: encode(members[id].av) }); status('저장됨'); }
  catch (e) { console.error(e); status('저장 실패 – 인터넷 연결을 확인해 주세요'); }
  busy[id] = 0;
  if (again[id]) { again[id] = 0; save(id); } else dirty.delete(id);
}
async function write(fn) {
  status('저장 중…');
  try { await fn(); status('저장됨'); } catch (e) { console.error(e); status('저장 실패 – 인터넷 연결을 확인해 주세요'); }
}
// 지금 선택된 사람의 날짜 상태 바꾸기
function change(k, fn) {
  const m = me(); if (!m || !loaded) return;
  const av = members[m.id].av; fn(av, av.get(k));
  dirty.add(m.id); queueSave(m.id); render();
}

/* ---------- 클릭 ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('button,li.rank'); if (!t) return;
  if (t.id === 'shareBtn') {
    const msg = lockM ? '링크를 복사했어요. 비밀번호는 따로 알려주세요!' : '링크를 복사했어요. 카톡에 붙여넣어 보내세요!';
    navigator.clipboard.writeText(location.href).then(() => status(msg), () => status('복사가 안 됐어요. 주소창의 링크를 직접 복사해 주세요.'));
    return;
  }
  if (t.dataset.mode) { st.mark = t.dataset.mode; render(); return; }
  if (t.matches('.chip[data-id]')) { st.cur = t.dataset.id; st.mode = null; remember(); render(); return; }
  if (t.id === 'addBtn') { st.mode = 'add'; renderTools(); return; }
  if (t.id === 'renBtn') { st.mode = 'rename'; renderTools(); return; }
  if (t.id === 'rmBtn') { st.mode = 'remove'; renderTools(); return; }
  if (t.id === 'cancel') { st.mode = null; renderTools(); return; }
  if (t.id === 'rmYes') { const id = st.cur; delete members[id]; st.mode = null; st.cur = null; render(); write(() => fb.deleteDoc(ref(id))); return; }
  if (t.id === 'prev' || t.id === 'next') { const d = new Date(st.y, st.m + (t.id === 'next' ? 1 : -1), 1); st.y = d.getFullYear(); st.m = d.getMonth(); renderCal(); return; }
  if (t.matches('li.rank')) { const d = parse(t.dataset.k); st.y = d.getFullYear(); st.m = d.getMonth(); st.sel = t.dataset.k; renderCal(); renderDetail(); $('mon').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (t.dataset.set) { const want = t.dataset.set; change(st.sel, (av, v) => v === want ? av.delete(st.sel) : av.set(st.sel, want)); return; }
  if (t.dataset.slot) { const c = t.dataset.slot; change(st.sel, (av, v) => { const s = slotsOf(v); setSlots(av, st.sel, s.includes(c) ? s.replace(c, '') : s + c); }); return; }
  if (t.matches('.d')) {
    const k = t.dataset.k; st.sel = k;
    if (!me() || !loaded) { render(); return; }
    if (st.mark === 'no') change(k, (av, v) => v === 'no' ? av.delete(k) : av.set(k, 'no'));
    else change(k, (av, v) => v && v !== 'no' ? av.delete(k) : av.set(k, 'all'));
  }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.id === 'newForm') {
    const pw = $('newPw').value.trim(), c = newCode();
    if (pw) { ls.set('meetup-pw-' + c, pw); location.hash = 'p-' + c + '-' + await checkOf(c, pw); }
    else location.hash = c;
    return;
  }
  if (e.target.id === 'lockForm') {
    const pw = $('pwIn').value;
    if (await checkOf(code, pw) === lockM[2]) { ls.set('meetup-pw-' + code, pw); room = await roomOf(code, pw); $('pwErr').hidden = true; startApp(); }
    else { $('pwErr').hidden = false; $('pwIn').select(); }
    return;
  }
  const v = $('nameIn').value.trim().slice(0, 12); if (!v) return;
  if (st.mode === 'add') {
    const L = list(), used = new Set(L.map(p => p.color));
    const color = COLORS.find(c => !used.has(c)) || COLORS[L.length % COLORS.length];
    const order = Math.max(0, ...L.map(p => p.order || 0)) + 1;
    const r = fb.doc(fb.collection(fb.db, 'rooms', room, 'members'));
    members[r.id] = { name: v, color, order, av: new Map() }; st.cur = r.id; st.mode = null; remember(); render();
    write(() => fb.setDoc(r, { name: v, color, order, dates: [] }));
  } else if (st.mode === 'rename') {
    const id = st.cur; members[id].name = v; st.mode = null; render();
    write(() => fb.updateDoc(ref(id), { name: v }));
  }
});
addEventListener('keydown', e => { if (e.key === 'Escape' && st.mode) { st.mode = null; renderTools(); } });

/* ---------- 시작 ---------- */
async function startApp() {
  show('app'); $('shareBtn').hidden = false;
  if (lockM) $('foot').textContent = '🔒 비밀번호가 걸린 모임이에요. 링크와 비밀번호를 둘 다 아는 사람만 볼 수 있어요.';
  status('불러오는 중…'); render();
  const V = '11.0.2', base = `https://www.gstatic.com/firebasejs/${V}/`;
  const [{ initializeApp }, fs] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-firestore.js')]);
  fb = { ...fs, db: fs.getFirestore(initializeApp(firebaseConfig)) };
  const timer = setTimeout(() => status(loaded ? '' : '연결이 느려요… 인터넷을 확인해 주세요'), 10000);
  fb.onSnapshot(fb.collection(fb.db, 'rooms', room, 'members'), snap => {
    clearTimeout(timer);
    const next = {};
    snap.docs.forEach(d => {
      const v = d.data() || {};
      next[d.id] = {
        name: String(v.name || '?'),
        color: /^#[0-9a-f]{6}$/i.test(v.color) ? pastel(v.color) : '#c9c2d4',
        order: Number(v.order) || 0,
        av: dirty.has(d.id) && members[d.id] ? members[d.id].av : decode(v.dates)
      };
    });
    members = next;
    if (!loaded) { loaded = true; status(snap.empty ? '새 모임이에요! + 를 눌러 친구들을 추가하세요.' : ''); }
    if (st.mode !== 'add' && st.mode !== 'rename') render();
  }, e => { clearTimeout(timer); console.error(e); status('불러오지 못했어요. 잠시 뒤 새로고침해 주세요.'); });
}

(async () => {
  if (!firebaseConfig.projectId) { show('setup'); return; }
  if (!code) { show('start'); return; }
  if (!lockM) { room = code; startApp(); return; }
  const saved = ls.get('meetup-pw-' + code);
  if (saved != null && await checkOf(code, saved) === lockM[2]) { room = await roomOf(code, saved); startApp(); }
  else { show('lock'); $('pwIn').focus(); }
})();
