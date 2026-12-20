import { firebaseConfig } from './firebase-config.js';

const COLORS = ['#3366ee', '#e0364f', '#2e9e6b', '#e08a2c', '#8b5cf6', '#0ea5b7', '#ec4899', '#8d6e63'];
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const pad = n => String(n).padStart(2, '0');
const key = (y, m, d) => y + '-' + pad(m + 1) + '-' + pad(d);
const now = new Date();
const TODAY = key(now.getFullYear(), now.getMonth(), now.getDate());
const parse = k => { const [a, b, c] = k.split('-').map(Number); return new Date(a, b - 1, c); };
const label = k => { const t = parse(k); return (t.getMonth() + 1) + '월 ' + t.getDate() + '일 (' + DOW[t.getDay()] + ')'; };
const status = t => { $('status').textContent = t; };

/* ---------- 모임 코드 ---------- */
const ROOM_RE = /^[a-z0-9]{16,40}$/;
const room = location.hash.slice(1);
function newCode() {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789', a = new Uint8Array(20);
  crypto.getRandomValues(a);
  return [...a].map(x => abc[x % abc.length]).join('');
}
addEventListener('hashchange', () => location.reload());

/* ---------- 상태 ---------- */
let members = {};        // id -> {name,color,order,dates:Set}
const dirty = new Set(); // 아직 저장 안 된 변경이 있는 사람
let fb = null, loaded = false;
const st = { cur: null, y: now.getFullYear(), m: now.getMonth(), sel: TODAY, mode: null };
const LS = 'meetup-cur-' + room;
try { st.cur = localStorage.getItem(LS); } catch (_) {}
const remember = () => { try { localStorage.setItem(LS, st.cur || ''); } catch (_) {} };

const list = () => Object.entries(members).map(([id, v]) => ({ id, ...v }))
  .sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name));
const me = () => members[st.cur] ? { id: st.cur, ...members[st.cur] } : null;

/* ---------- 화면 그리기 ---------- */
function render() {
  const L = list();
  if (!members[st.cur]) st.cur = L[0]?.id || null;
  const m = me();
  document.documentElement.style.setProperty('--me', m ? m.color : '#888');
  $('meSw').style.background = m ? m.color : '#888';
  $('pickInfo').textContent = m ? m.name + ' · ' + m.dates.size + '일 선택' : '';
  $('chips').innerHTML = L.map(p => `<button class="chip" data-id="${esc(p.id)}" aria-pressed="${p.id === st.cur}"><i style="background:${esc(p.color)}"></i>${esc(p.name)}</button>`).join('')
    + '<button class="chip add" id="addBtn" aria-label="친구 추가">+</button>';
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
    const k = key(y, m, d), wd = (first + d - 1) % 7, on = L.filter(p => p.dates.has(k)), mine = !!(cur && cur.dates.has(k));
    const cls = ['d', wd === 0 ? 'sun' : wd === 6 ? 'sat' : '', k < TODAY ? 'past' : '', k === TODAY ? 'today' : '', mine ? 'mine' : '', N > 1 && on.length === N ? 'all' : '', k === st.sel ? 'focus' : ''].join(' ');
    h += `<button class="${cls}" data-k="${k}" aria-label="${label(k)}, ${on.length}명 가능" aria-pressed="${mine}"><b>${d}</b><span class="dots">${on.map(p => `<i style="background:${esc(p.color)}"></i>`).join('')}</span></button>`;
  }
  $('grid').innerHTML = h;
  $('help').textContent = cur ? cur.name + '님 기준으로 날짜를 눌러 가능 여부를 체크하세요.' : '먼저 위에서 친구를 추가해 주세요.';
}
function renderDetail() {
  const k = st.sel, L = list(), on = new Set(L.filter(p => p.dates.has(k)).map(p => p.id)), N = L.length;
  $('detail').innerHTML = `<div class="row between"><h3>${label(k)}</h3><span class="pill ${N && on.size === N ? 'full' : ''}">${on.size}/${N}명 가능</span></div><div class="who">${L.map(p => on.has(p.id) ? `<span class="y" style="--c:${esc(p.color)}">${esc(p.name)}</span>` : `<span class="n">${esc(p.name)} ✕</span>`).join('')}</div>`;
}
function renderBest() {
  const L = list(), N = L.length, cnt = {};
  L.forEach(p => p.dates.forEach(k => { if (k >= TODAY) (cnt[k] = cnt[k] || []).push(p); }));
  const top = Object.entries(cnt).sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1)).slice(0, 6);
  $('best').innerHTML = top.length ? top.map(([k, ps]) => `<li class="rank ${N > 1 && ps.length === N ? 'full' : ''}" data-k="${k}"><span class="dt">${label(k)}</span><span class="bar"><i style="width:${ps.length / N * 100}%"></i></span><span class="ct">${ps.length === N ? '모두 가능' : ps.length + '/' + N + '명'}</span><span class="nm">${ps.map(p => esc(p.name)).join(', ')}</span></li>`).join('')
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
  try { await fb.updateDoc(ref(id), { dates: [...members[id].dates].sort() }); status('저장됨'); }
  catch (e) { console.error(e); status('저장 실패 – 인터넷 연결을 확인해 주세요'); }
  busy[id] = 0;
  if (again[id]) { again[id] = 0; save(id); } else dirty.delete(id);
}
async function write(fn) {
  status('저장 중…');
  try { await fn(); status('저장됨'); } catch (e) { console.error(e); status('저장 실패 – 인터넷 연결을 확인해 주세요'); }
}

/* ---------- 클릭 ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('button,li.rank'); if (!t) return;
  if (t.id === 'newRoom') { location.hash = newCode(); return; }
  if (t.id === 'shareBtn') {
    navigator.clipboard.writeText(location.href).then(() => status('링크를 복사했어요. 카톡에 붙여넣어 보내세요!'), () => status('복사가 안 됐어요. 주소창의 링크를 직접 복사해 주세요.'));
    return;
  }
  if (t.matches('.chip[data-id]')) { st.cur = t.dataset.id; st.mode = null; remember(); render(); return; }
  if (t.id === 'addBtn') { st.mode = 'add'; renderTools(); return; }
  if (t.id === 'renBtn') { st.mode = 'rename'; renderTools(); return; }
  if (t.id === 'rmBtn') { st.mode = 'remove'; renderTools(); return; }
  if (t.id === 'cancel') { st.mode = null; renderTools(); return; }
  if (t.id === 'rmYes') { const id = st.cur; delete members[id]; st.mode = null; st.cur = null; render(); write(() => fb.deleteDoc(ref(id))); return; }
  if (t.id === 'prev' || t.id === 'next') { const d = new Date(st.y, st.m + (t.id === 'next' ? 1 : -1), 1); st.y = d.getFullYear(); st.m = d.getMonth(); renderCal(); return; }
  if (t.matches('li.rank')) { const d = parse(t.dataset.k); st.y = d.getFullYear(); st.m = d.getMonth(); st.sel = t.dataset.k; renderCal(); renderDetail(); $('mon').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (t.matches('.d')) {
    const k = t.dataset.k, m = me(); st.sel = k;
    if (m && loaded) { const s = members[m.id].dates; s.has(k) ? s.delete(k) : s.add(k); dirty.add(m.id); queueSave(m.id); }
    render();
  }
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const v = $('nameIn').value.trim().slice(0, 12); if (!v) return;
  if (st.mode === 'add') {
    const L = list(), used = new Set(L.map(p => p.color));
    const color = COLORS.find(c => !used.has(c)) || COLORS[L.length % COLORS.length];
    const order = Math.max(0, ...L.map(p => p.order || 0)) + 1;
    const r = fb.doc(fb.collection(fb.db, 'rooms', room, 'members'));
    members[r.id] = { name: v, color, order, dates: new Set() }; st.cur = r.id; st.mode = null; remember(); render();
    write(() => fb.setDoc(r, { name: v, color, order, dates: [] }));
  } else if (st.mode === 'rename') {
    const id = st.cur; members[id].name = v; st.mode = null; render();
    write(() => fb.updateDoc(ref(id), { name: v }));
  }
});
addEventListener('keydown', e => { if (e.key === 'Escape' && st.mode) { st.mode = null; renderTools(); } });

/* ---------- 시작 ---------- */
(async () => {
  if (!firebaseConfig.projectId) { $('setup').hidden = false; return; }
  if (!ROOM_RE.test(room)) { $('start').hidden = false; return; }
  $('app').hidden = false; $('shareBtn').hidden = false;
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
        color: /^#[0-9a-f]{6}$/i.test(v.color) ? v.color : '#888888',
        order: Number(v.order) || 0,
        dates: dirty.has(d.id) && members[d.id] ? members[d.id].dates
          : new Set(Array.isArray(v.dates) ? v.dates.filter(x => /^\d{4}-\d\d-\d\d$/.test(x)) : [])
      };
    });
    members = next;
    if (!loaded) { loaded = true; status(snap.empty ? '새 모임이에요! + 를 눌러 친구들을 추가하세요.' : ''); }
    if (st.mode !== 'add' && st.mode !== 'rename') render();
  }, e => { clearTimeout(timer); console.error(e); status('불러오지 못했어요. Firebase 설정을 확인해 주세요.'); });
})();
