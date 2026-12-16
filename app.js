'use strict';
/* ============================================================================
   반짝하루 · app.js  (초심플 1화면)
   - 아이 탭 2개 · 이번 주 별 게이지 · 오늘 할 일 큰 카드
   - Supabase family_state(chaewon-family) 행으로 가족 실시간 공유
   ========================================================================== */
(function () {

  /* ----------------------------------------------------------- 1. 설정 */
  const FAMILY = {
    supabaseUrl: 'https://exdhgwkudejynccxqdhm.supabase.co',
    supabaseAnonKey: 'sb_publishable_hjshLIBPkJb7Sqjjhw2FPw_44Mbr_95',
    familyId: 'chaewon-family'
  };
  const TABLE = '/rest/v1/family_state';
  const POLL_MS = 5000;
  const STATE_KEY = 'sparkle-lite-state';
  const PREFS_KEY = 'sparkle-lite-prefs';
  const DEFAULT_GOAL = 15;
  const DEFAULT_REWARD = '주말에 뽀삐의 재미난 비밀 동화 듣기! 🎧';
  const MAX_TITLE = 40;
  const DATA_VERSION = 5;

  /* ----------------------------------------------------------- 0. 보기 모드
     ?mode=kids : 아이들·가족 공유용 — ⚙️ 엄마 버튼·설정 시트 완전 숨김/차단
     ?mode=view : 읽기 전용 — kids와 같고 할 일 체크 클릭도 비활성화
     파라미터 없음 : 기존과 동일 (엄마 설정 가능) */
  function readMode() {
    try {
      const q = (typeof window !== 'undefined' && window.location && window.location.search) || '';
      if (!q) return '';
      if (typeof URLSearchParams !== 'undefined') {
        return String(new URLSearchParams(q).get('mode') || '').trim().toLowerCase();
      }
      const m = /[?&]mode=([^&#]*)/.exec(q);
      return m ? decodeURIComponent(m[1]).trim().toLowerCase() : '';
    } catch (e) { return ''; }
  }
  const MODE = readMode();
  const KIDS_MODE = MODE === 'kids';
  const VIEW_MODE = MODE === 'view';
  const LOCKED_MODE = KIDS_MODE || VIEW_MODE;

  /* 첫째 채원이(10살·딸) 먼저, 둘째 주원이(6살·아들) 다음 */
  const KIDS = [
    { id: 'chaewon', name: '채원이', age: '10살', emoji: '👧', tone: 3 },
    { id: 'juwon', name: '주원이', age: '6살', emoji: '👦', tone: 0 }
  ];
  const KID_BY = {};
  KIDS.forEach(function (k) { KID_BY[k.id] = k; });

  /* ------------------------------------------------- 요일(월~일) */
  const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const DAY_KO = { mon: '월', tue: '화', wed: '수', thu: '목', fri: '금', sat: '토', sun: '일' };
  const DAY_FULL = { mon: '월요일', tue: '화요일', wed: '수요일', thu: '목요일', fri: '금요일', sat: '토요일', sun: '일요일' };
  const ALL_DAYS = DAY_KEYS.slice();
  const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri'];
  const WEEKEND = ['sat', 'sun'];

  const DOW_FMT = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', weekday: 'short' });
  const DOW_MAP = { Mon: 'mon', Tue: 'tue', Wed: 'wed', Thu: 'thu', Fri: 'fri', Sat: 'sat', Sun: 'sun' };
  function todayDow() { return DOW_MAP[DOW_FMT.format(new Date())] || 'mon'; }

  /** 'all' · 'weekdays' · 'weekend' · ['mon','wed'] 등 여러 모양을 월~일 배열로 */
  function normalizeDays(v) {
    let list;
    if (Array.isArray(v)) list = v;
    else if (typeof v === 'string') {
      const s = v.trim().toLowerCase();
      if (s === 'all' || s === 'daily' || s === 'everyday') list = ALL_DAYS.slice();
      else if (s === 'weekdays' || s === 'weekday') list = WEEKDAYS.slice();
      else if (s === 'weekend') list = WEEKEND.slice();
      else list = s.split(/[^a-z]+/).filter(Boolean);
    } else list = ALL_DAYS.slice();
    const out = [];
    DAY_KEYS.forEach(function (d) { if (list.indexOf(d) >= 0) out.push(d); });
    return out.length ? out : ALL_DAYS.slice();
  }
  function sameDays(a, b) {
    return a.length === b.length && a.every(function (d, i) { return d === b[i]; });
  }
  /** '매일' · '평일 (월~금)' · '월·수·금' */
  function dayLabel(days) {
    const list = normalizeDays(days);
    if (sameDays(list, ALL_DAYS)) return '매일';
    if (sameDays(list, WEEKDAYS)) return '평일 (월~금)';
    if (sameDays(list, WEEKEND)) return '주말 (토·일)';
    return list.map(function (d) { return DAY_KO[d]; }).join('·');
  }
  function runsOn(task, dow) {
    return normalizeDays(task.days).indexOf(dow) >= 0;
  }

  /* 기본 할 일 · 요일별 (v5) */
  const DEFAULT_TASKS = {
    chaewon: [
      { id: 'chaewon-t1', title: '책가방 정리', days: ALL_DAYS },
      { id: 'chaewon-t2', title: '옷 정리', days: ALL_DAYS },
      { id: 'chaewon-t3', title: '양치하기', days: ALL_DAYS },
      { id: 'chaewon-t4', title: '책 한 권 읽기', days: ALL_DAYS },
      { id: 'chaewon-t5', title: '수학 프린트', days: WEEKDAYS },
      { id: 'chaewon-t6', title: '독해 숙제', days: WEEKDAYS },
      { id: 'chaewon-t7', title: '영어 단어 밀크티 1강', days: ['mon', 'wed', 'fri'] },
      { id: 'chaewon-t8', title: '과학 밀크티 1강 (4학년) + 문제집 (엄마랑)', days: ['mon', 'wed', 'fri'] },
      { id: 'chaewon-t9', title: '사회 밀크티 1강 (4학년) + 문제집 (엄마랑)', days: ['tue', 'thu'] }
    ],
    juwon: [
      { id: 'juwon-t1', title: '책가방 정리', days: ALL_DAYS },
      { id: 'juwon-t2', title: '옷 정리', days: ALL_DAYS },
      { id: 'juwon-t3', title: '양치하기', days: ALL_DAYS },
      { id: 'juwon-t4', title: '책 한 권 읽기', days: ALL_DAYS },
      { id: 'juwon-t5', title: '밀크티 하기', days: WEEKDAYS },
      { id: 'juwon-t6', title: '영어 손학습지', days: ['mon', 'wed'] },
      { id: 'juwon-t7', title: '한글 손학습지', days: ['tue', 'thu'] },
      { id: 'juwon-t8', title: '그림 그리기', days: ['fri'] }
    ]
  };

  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const OWN_KEYS = ['version', 'lite', 'people', 'tasks', 'checks', 'goal', 'reward', 'seeded'];
  /* 예전 앱의 기록(용돈·도장판·쪽지 등)은 지우지 않고 그대로 담아 둬요. */
  const LEGACY_KEYS = ['money', 'stamps', 'messages', 'encouragements', 'missionIndex', 'missionDays'];

  /* ----------------------------------------------------------- 2. 도우미 */
  const $ = function (sel) { return document.querySelector(sel); };

  function clean(v, max) {
    return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
  }
  function clampInt(v, min, max) {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n)) return min;
    return Math.min(max, Math.max(min, n));
  }
  function uid() {
    try { return crypto.randomUUID(); } catch (e) { /* 구형 사파리 */ }
    return 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function safeId(v) {
    return (typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v)) ? v : '';
  }

  /* 서울 기준 날짜 */
  const DAY_FMT = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
  const LABEL_FMT = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short' });
  const TIME_FMT = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit' });

  const dayKey = function (d) { return DAY_FMT.format(d || new Date()); };
  const dateLabel = function () { return LABEL_FMT.format(new Date()); };
  function timeLabel(ts) {
    try { return TIME_FMT.format(new Date(ts)); } catch (e) { return ''; }
  }
  function addDays(key, n) {
    const p = key.split('-').map(Number);
    const t = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
    return t.toISOString().slice(0, 10);
  }
  /** 월요일 시작 주 */
  function weekStart(dateKey) {
    const key = dateKey || dayKey();
    const p = key.split('-').map(Number);
    const t = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    const back = (t.getUTCDay() + 6) % 7;
    return addDays(key, -back);
  }
  function weekRange() {
    const s = weekStart();
    return { start: s, end: addDays(s, 6) };
  }

  /* ----------------------------------------------------------- 3. 상태 */
  function defaultTasks() {
    const tasks = { chaewon: [], juwon: [] };
    KIDS.forEach(function (k) {
      (DEFAULT_TASKS[k.id] || []).forEach(function (t) {
        tasks[k.id].push({ id: t.id, title: t.title, days: normalizeDays(t.days) });
      });
    });
    return tasks;
  }

  function seedState() {
    return {
      goal: DEFAULT_GOAL,
      reward: DEFAULT_REWARD,
      seeded: { chaewon: true, juwon: true },
      tasks: defaultTasks(),
      checks: {},
      extra: {}
    };
  }

  /** 서버/기기의 JSON을 화면용 상태로. v5보다 예전 데이터면 null(새 목록으로 다시 시작). */
  function parseState(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const isNew = Number(raw.version) >= DATA_VERSION;
    if (!isNew) return null;

    const tasks = { chaewon: [], juwon: [] };
    (Array.isArray(raw.tasks) ? raw.tasks : []).forEach(function (t) {
      if (!t || typeof t !== 'object') return;
      const kid = t.person;
      if (!tasks[kid]) return;
      const title = clean(t.title, MAX_TITLE);
      if (!title) return;
      const id = safeId(t.id) || uid();
      if (tasks[kid].some(function (x) { return x.id === id; })) return;
      tasks[kid].push({ id: id, title: title, days: normalizeDays(t.days) });
    });

    const seeded = { chaewon: true, juwon: true };
    if (raw.seeded && typeof raw.seeded === 'object') {
      KIDS.forEach(function (k) { seeded[k.id] = raw.seeded[k.id] !== false; });
    }

    const valid = {};
    KIDS.forEach(function (k) {
      tasks[k.id].forEach(function (t) { valid[t.id] = true; });
    });
    /* 할 일이 하나도 없는 아이는 기본 목록으로 */
    KIDS.forEach(function (k) {
      if (!tasks[k.id].length) {
        (DEFAULT_TASKS[k.id] || []).forEach(function (t) {
          tasks[k.id].push({ id: t.id, title: t.title, days: normalizeDays(t.days) });
          valid[t.id] = true;
        });
        seeded[k.id] = true;
      }
    });

    const range = weekRange();
    const checks = {};
    const src = (raw.checks && typeof raw.checks === 'object' && !Array.isArray(raw.checks)) ? raw.checks : {};
    Object.keys(src).forEach(function (date) {
      if (!DATE_RE.test(date) || date < range.start || date > range.end) return;
      const arr = Array.isArray(src[date]) ? src[date] : [];
      const list = [];
      arr.forEach(function (id) {
        if (typeof id === 'string' && valid[id] && list.indexOf(id) < 0) list.push(id);
      });
      if (list.length) checks[date] = list;
    });

    const extra = {};
    Object.keys(raw).forEach(function (key) {
      if (OWN_KEYS.indexOf(key) < 0) extra[key] = raw[key];
    });

    const g = Math.round(Number(raw.goal));
    return {
      goal: Number.isFinite(g) ? Math.min(99, Math.max(1, g)) : DEFAULT_GOAL,
      reward: clean(raw.reward, 80) || DEFAULT_REWARD,
      seeded: seeded,
      tasks: tasks,
      checks: checks,
      extra: extra
    };
  }

  /** 상태를 서버/기기 저장용 JSON으로. 예전 앱이 읽어도 깨지지 않는 모양을 함께 담아요. */
  function serialize() {
    const tasks = [];
    KIDS.forEach(function (k) {
      (state.tasks[k.id] || []).forEach(function (t) {
        tasks.push({
          id: t.id,
          person: k.id,
          kind: 'routine',
          title: t.title,
          detail: '',
          reward: 0,
          repeat: true,
          days: normalizeDays(t.days)
        });
      });
    });

    const range = weekRange();
    const checks = {};
    Object.keys(state.checks).forEach(function (date) {
      if (!DATE_RE.test(date) || date < range.start || date > range.end) return;
      const list = state.checks[date];
      if (Array.isArray(list) && list.length) checks[date] = list.slice();
    });

    const people = KIDS.map(function (k) {
      return { id: k.id, name: k.name, emoji: k.emoji, note: k.age, photo: '', tone: k.tone, role: 'kid' };
    }).concat([{ id: 'mom', name: '엄마', emoji: '🌷', note: '', photo: '', tone: 1, role: 'parent' }]);

    return Object.assign({}, state.extra, {
      version: DATA_VERSION,
      lite: 1,
      people: people,
      tasks: tasks,
      checks: checks,
      goal: state.goal,
      reward: state.reward,
      seeded: state.seeded
    });
  }

  function signature(st) {
    const checks = Object.keys(st.checks).sort().map(function (d) {
      return d + '=' + st.checks[d].slice().sort().join(',');
    });
    const extraKeys = Object.keys(st.extra || {}).sort().map(function (k) {
      return k + '=' + JSON.stringify(st.extra[k]);
    });
    return JSON.stringify({
      g: st.goal,
      r: st.reward,
      s: st.seeded,
      t: KIDS.map(function (k) {
        return st.tasks[k.id].map(function (t) { return t.id + '~' + t.title + '~' + normalizeDays(t.days).join(''); });
      }),
      c: checks,
      x: extraKeys
    });
  }
  /** 할 일·목표처럼 눈에 보이는 내용만 비교 (동기화 토스트용) */
  function contentSig(st) {
    return JSON.stringify({
      g: st.goal,
      r: st.reward,
      t: KIDS.map(function (k) {
        return st.tasks[k.id].map(function (t) { return t.id + '~' + t.title + '~' + normalizeDays(t.days).join(''); });
      })
    });
  }

  function legacyOf(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    LEGACY_KEYS.forEach(function (k) {
      if (!Object.prototype.hasOwnProperty.call(raw, k)) return;
      const v = raw[k];
      if (v === null || v === undefined) return;
      if (Array.isArray(v) && !v.length) return;
      out[k] = v;
    });
    return out;
  }

  function saveLocal(quiet) {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(serialize()));
      return true;
    } catch (e) {
      if (!quiet) toast('이 기기에 저장하지 못했어요 😢');
      return false;
    }
  }
  function loadLocal() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      return raw ? parseState(JSON.parse(raw)) : null;
    } catch (e) { return null; }
  }
  /** 구버전 캐시 원본 (예전 기록을 살려 두기 위해) */
  function loadLocalRaw() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
      return (p && typeof p === 'object') ? p : {};
    } catch (e) { return {}; }
  }
  function savePrefs() {
    prefs.v = DATA_VERSION;
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* 무시 */ }
  }

  let state = null;
  let prefs = loadPrefs();
  /* 예전 화면에서 고른 탭이 남아 있으면 한 번 초기화 (이제 채원이가 먼저) */
  if (prefs.v !== DATA_VERSION) {
    prefs = { v: DATA_VERSION };
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* 무시 */ }
  }
  let activeKid = KID_BY[prefs.activeKid] ? prefs.activeKid : KIDS[0].id;
  let sheetOpen = false;
  let resetArmed = false;
  let resetTimer = null;
  let lastLocalAt = 0;
  let lastAdoptToast = 0;
  let lastDay = dayKey();

  /* ----------------------------------------------------------- 4. 동기화 */
  const sync = {
    remoteAt: '',
    busy: false,
    status: 'connecting',
    lastOk: 0,
    lastError: '',
    poll: null,
    pushTimer: null
  };
  let needsInit = false;

  function authHeaders(extra) {
    const headers = {
      apikey: FAMILY.supabaseAnonKey,
      Authorization: 'Bearer ' + FAMILY.supabaseAnonKey,
      'Content-Type': 'application/json'
    };
    if (extra) Object.keys(extra).forEach(function (k) { headers[k] = extra[k]; });
    return headers;
  }

  async function api(path, init) {
    const res = await fetch(FAMILY.supabaseUrl + path, init);
    const body = await res.text();
    if (!res.ok) {
      let detail = body ? body.slice(0, 160) : '';
      try {
        const parsed = JSON.parse(body);
        detail = parsed.message || parsed.hint || parsed.details || detail;
      } catch (e) { /* JSON 아님 */ }
      throw new Error(detail || ('HTTP ' + res.status));
    }
    return body ? JSON.parse(body) : null;
  }

  const STATUS_TEXT = { live: '가족 공유 중', connecting: '연결 중…', offline: '기기에 저장 중' };

  function setStatus(status, err) {
    sync.status = status;
    if (status === 'live') { sync.lastOk = Date.now(); sync.lastError = ''; }
    if (err) sync.lastError = String((err && err.message) || err).slice(0, 120);
    paintSync();
  }

  function paintSync() {
    const badge = $('#syncBadge');
    const label = $('#syncText');
    if (!badge || !label) return;
    badge.dataset.state = sync.status;
    label.textContent = STATUS_TEXT[sync.status] || '';
    badge.title = '가족 공유 상태 · ' + (STATUS_TEXT[sync.status] || '');

    const note = $('#syncNote');
    if (note) {
      if (sync.status === 'live') {
        note.textContent = '☁ 가족 모두 같은 기록을 보고 있어요' + (sync.lastOk ? ' · ' + timeLabel(sync.lastOk) + ' 확인' : '');
      } else if (sync.status === 'offline') {
        note.textContent = '○ 서버에 연결하지 못했어요. 이 기기에 저장 중이에요.' + (sync.lastError ? ' (' + sync.lastError + ')' : '');
      } else {
        note.textContent = '가족 공유 상태를 확인하는 중…';
      }
    }
  }

  async function pull(opts) {
    const o = opts || {};
    if (sync.busy) return false;
    if (!o.force) {
      if (document.hidden) return false;
      if (sheetOpen) return false;
      const ae = document.activeElement;
      if (ae && /^(INPUT|TEXTAREA)$/.test(ae.tagName)) return false;
      if (Date.now() - lastLocalAt < 2200) return false;
    }
    sync.busy = true;
    try {
      const rows = await api(
        TABLE + '?id=eq.' + encodeURIComponent(FAMILY.familyId) + '&select=id,data,updated_at',
        { headers: authHeaders(), cache: 'no-store' }
      );
      setStatus('live');
      const row = Array.isArray(rows) ? rows[0] : null;
      if (!row || !row.updated_at) { needsInit = true; return true; }
      if (row.updated_at === sync.remoteAt) return true;
      const incoming = parseState(row.data);
      if (!incoming) {
        // 예전 구조: 새 구조로 시작하고, 예전 기록은 담아 둔 채로 올려요.
        if (Object.keys(state.extra).length === 0) state.extra = legacyOf(row.data);
        needsInit = true;
        return true;
      }

      sync.remoteAt = row.updated_at;
      if (signature(incoming) !== signature(state)) {
        const changed = contentSig(incoming) !== contentSig(state);
        state = incoming;
        saveLocal(true);
        render();
        if (changed && Date.now() - lastAdoptToast > 25000) {
          lastAdoptToast = Date.now();
          toast('☁ 엄마가 바꾼 내용을 받았어요');
        }
      }
      return true;
    } catch (err) {
      setStatus('offline', err);
      return false;
    } finally {
      sync.busy = false;
    }
  }

  async function push() {
    if (sync.busy) { schedulePush(900); return false; }
    try {
      const stamp = new Date().toISOString();
      const data = serialize();
      let rows = await api(TABLE + '?id=eq.' + encodeURIComponent(FAMILY.familyId), {
        method: 'PATCH',
        headers: authHeaders({ Prefer: 'return=representation' }),
        body: JSON.stringify({ data: data, updated_at: stamp })
      });
      if (!Array.isArray(rows) || !rows.length) {
        rows = await api(TABLE + '?on_conflict=id', {
          method: 'POST',
          headers: authHeaders({ Prefer: 'resolution=merge-duplicates,return=representation' }),
          body: JSON.stringify([{ id: FAMILY.familyId, data: data, updated_at: stamp }])
        });
      }
      const row = Array.isArray(rows) ? rows[0] : null;
      sync.remoteAt = (row && row.updated_at) || stamp;
      needsInit = false;
      setStatus('live');
      return true;
    } catch (err) {
      setStatus('offline', err);
      return false;
    }
  }

  function schedulePush(delay) {
    clearTimeout(sync.pushTimer);
    const wait = typeof delay === 'number' ? delay : 600;
    sync.pushTimer = setTimeout(function () { push(); }, wait);
  }

  function save(opts) {
    const o = opts || {};
    lastLocalAt = Date.now();
    saveLocal(true);
    schedulePush(o.pushDelay);
  }

  async function tick() {
    const pulled = await pull();
    if (pulled && needsInit) await push();
  }

  function startSync() {
    setStatus('connecting');
    tick();
    clearInterval(sync.poll);
    sync.poll = setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) { lastLocalAt = 0; tick(); }
    });
    window.addEventListener('online', function () { lastLocalAt = 0; tick(); });
    window.addEventListener('offline', function () { setStatus('offline'); });
  }

  /* ----------------------------------------------------------- 5. 화면 */
  function taskKidMap() {
    const map = {};
    KIDS.forEach(function (k) {
      (state.tasks[k.id] || []).forEach(function (t) { map[t.id] = k.id; });
    });
    return map;
  }

  function weekStars() {
    const map = taskKidMap();
    const range = weekRange();
    const out = { juwon: 0, chaewon: 0, total: 0 };
    Object.keys(state.checks).forEach(function (d) {
      if (d < range.start || d > range.end) return;
      (state.checks[d] || []).forEach(function (id) {
        const kid = map[id];
        if (kid) out[kid] += 1;
      });
    });
    out.total = out.juwon + out.chaewon;
    return out;
  }

  function renderKidTabs() {
    document.querySelectorAll('.kid-tab').forEach(function (btn) {
      const on = btn.dataset.kid === activeKid;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function renderStars() {
    const total = weekStars().total;
    const goal = state.goal;
    const now = $('#starNow');
    const goalEl = $('#starGoal');
    if (now) now.textContent = String(total);
    if (goalEl) goalEl.textContent = String(goal);

    const pct = Math.max(0, Math.min(100, Math.round((total / goal) * 100)));
    const fill = $('#barFill');
    if (fill) fill.style.width = pct + '%';
    const bar = $('#starBar');
    if (bar) {
      bar.setAttribute('aria-valuemax', String(goal));
      bar.setAttribute('aria-valuenow', String(Math.min(total, goal)));
    }

    const left = goal - total;
    const hint = $('#starHint');
    if (hint) hint.textContent = left > 0 ? (left + '개 더 모으면 선물이 와요!') : '우와, 목표를 다 채웠어요! 🎉';

    const goalText = $('#goalText');
    if (goalText) goalText.textContent = '🎁 ' + state.reward;

    const banner = $('#goalBanner');
    const bannerText = $('#goalBannerText');
    if (banner) banner.hidden = left > 0;
    if (bannerText) bannerText.textContent = state.reward;
  }

  function renderTasks() {
    const kid = KID_BY[activeKid];
    const title = $('#tasksTitle');
    if (title) title.textContent = kid.name + ' 오늘 할 일';
    const dateEl = $('#tasksDate');
    if (dateEl) dateEl.textContent = dateLabel();

    const host = $('#taskList');
    if (!host) return;
    host.textContent = '';
    const today = dayKey();
    const done = state.checks[today] || [];
    const all = state.tasks[kid.id] || [];
    const dow = todayDow();
    /* 오늘 요일에 해당하는 할 일만 보여 줘요 */
    const list = all.filter(function (t) { return runsOn(t, dow); });

    list.forEach(function (t) {
      const isDone = done.indexOf(t.id) >= 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'task' + (isDone ? ' done' : '') + (VIEW_MODE ? ' readonly' : '');
      btn.dataset.id = t.id;
      btn.setAttribute('aria-pressed', isDone ? 'true' : 'false');
      if (VIEW_MODE) {
        /* ?mode=view : 완전 읽기 전용 — 클릭해도 아무 변화 없음 */
        btn.disabled = true;
        btn.setAttribute('aria-disabled', 'true');
        btn.setAttribute('aria-label', t.title + (isDone ? ' · 완료' : ''));
      } else {
        btn.setAttribute('aria-label', t.title + (isDone ? ' · 완료' : ' · 누르면 완료'));
      }

      const tick = document.createElement('span');
      tick.className = 'tick';
      tick.setAttribute('aria-hidden', 'true');
      tick.textContent = '✓';

      const label = document.createElement('span');
      label.className = 'task-title';
      label.textContent = t.title;

      btn.appendChild(tick);
      btn.appendChild(label);
      if (!VIEW_MODE) btn.addEventListener('click', function () { onTaskClick(btn, t.id); });
      host.appendChild(btn);
    });

    const empty = $('#taskEmpty');
    if (empty) {
      empty.hidden = list.length > 0;
      empty.textContent = all.length ? '오늘(' + DAY_FULL[dow] + ')은 할 일이 없어요 🌷' : '엄마가 할 일을 준비 중이에요 🌷';
    }
  }

  function pulseStar() {
    const el = $('#starNow');
    if (!el) return;
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('pulse');
    setTimeout(function () { el.classList.remove('pulse'); }, 500);
  }

  function onTaskClick(btn, id) {
    if (VIEW_MODE) return;
    const today = dayKey();
    let list = state.checks[today];
    if (!Array.isArray(list)) { list = []; state.checks[today] = list; }
    const i = list.indexOf(id);
    const adding = i < 0;
    const before = weekStars().total;
    const rect = btn.getBoundingClientRect();

    if (adding) list.push(id);
    else list.splice(i, 1);
    if (!list.length) delete state.checks[today];

    save();
    render();

    if (adding) {
      const after = weekStars().total;
      burst(rect.left + rect.width / 2, rect.top + Math.min(rect.height / 2, 40), ['⭐', '✨', '🌟', '💛'], 9);
      pulseStar();
      if (after >= state.goal && before < state.goal) {
        setTimeout(function () {
          celebrate();
          toast('🎉 목표 달성! ' + state.reward);
        }, 240);
      }
    }
  }

  /* ----------------------------------------------------------- 6. 효과 */
  function burst(x, y, chars, count) {
    const layer = $('#celebrate');
    if (!layer) return;
    for (let i = 0; i < count; i += 1) {
      const s = document.createElement('span');
      s.className = 'particle';
      s.textContent = chars[i % chars.length];
      const angle = (-90 + (Math.random() * 140 - 70)) * Math.PI / 180;
      const dist = 55 + Math.random() * 75;
      s.style.left = x + 'px';
      s.style.top = y + 'px';
      s.style.fontSize = (13 + Math.random() * 13).toFixed(1) + 'px';
      s.style.setProperty('--dx', (Math.cos(angle) * dist).toFixed(1) + 'px');
      s.style.setProperty('--dy', ((Math.sin(angle) * dist) - 40).toFixed(1) + 'px');
      s.style.setProperty('--rot', (Math.random() * 200 - 100).toFixed(1) + 'deg');
      s.style.animationDelay = (i * 22) + 'ms';
      layer.appendChild(s);
      (function (node, delay) {
        setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 1200 + delay);
      })(s, i * 22);
    }
  }

  function celebrate() {
    const w = window.innerWidth;
    const y = 90;
    for (let i = 0; i < 26; i += 1) {
      burst((w * (0.1 + Math.random() * 0.8)), y + Math.random() * 60, ['🎉', '⭐', '✨', '💖', '🌟'], 1);
    }
  }

  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast');
    const textEl = $('#toastText');
    if (!el || !textEl) return;
    textEl.textContent = msg;
    el.hidden = false;
    requestAnimationFrame(function () { el.classList.add('show'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { el.hidden = true; }, 240);
    }, 2200);
  }

  /* ----------------------------------------------------------- 7. 엄마 설정 */
  function pruneEmptyTasks() {
    let removed = false;
    KIDS.forEach(function (k) {
      const keep = [];
      (state.tasks[k.id] || []).forEach(function (t) {
        const title = clean(t.title, MAX_TITLE);
        if (!title) { removed = true; return; }
        if (title !== t.title) t.title = title;
        keep.push(t);
      });
      state.tasks[k.id] = keep;
    });
    if (removed) save();
    return removed;
  }

  function setGoal(v) {
    state.goal = clampInt(v, 1, 99) || DEFAULT_GOAL;
    const now = $('#goalNow');
    if (now) now.textContent = String(state.goal);
    save();
    renderStars();
  }

  function disarmReset() {
    resetArmed = false;
    clearTimeout(resetTimer);
    const btn = $('#resetBtn');
    if (btn) {
      btn.classList.remove('armed');
      btn.textContent = '이번 주 별 초기화';
    }
  }

  function renderSheet() {
    const goalNow = $('#goalNow');
    if (goalNow) goalNow.textContent = String(state.goal);
    const reward = $('#rewardInput');
    if (reward && document.activeElement !== reward) reward.value = state.reward;

    const host = $('#editGroups');
    if (!host) return;
    host.textContent = '';

    KIDS.forEach(function (k) {
      const group = document.createElement('div');
      group.className = 'edit-group';

      const head = document.createElement('div');
      head.className = 'edit-group-head';
      const em = document.createElement('span');
      em.className = 'g-emoji';
      em.setAttribute('aria-hidden', 'true');
      em.textContent = k.emoji;
      const nm = document.createElement('span');
      nm.textContent = k.name + ' (' + k.age + ')';
      head.appendChild(em);
      head.appendChild(nm);
      const todayCount = document.createElement('span');
      todayCount.className = 'g-today';
      todayCount.textContent = '오늘 ' + DAY_FULL[todayDow()] + ' ' + (state.tasks[k.id] || []).filter(function (t) { return runsOn(t, todayDow()); }).length + '개';
      head.appendChild(todayCount);
      group.appendChild(head);

      const rows = document.createElement('div');
      rows.className = 'edit-rows';

      (state.tasks[k.id] || []).forEach(function (t) {
        const wrap = document.createElement('div');
        wrap.className = 'edit-item';

        const row = document.createElement('div');
        row.className = 'edit-row';

        const input = document.createElement('input');
        input.type = 'text';
        input.value = t.title;
        input.maxLength = MAX_TITLE;
        input.dataset.id = t.id;
        input.placeholder = '할 일을 적어 주세요';
        input.setAttribute('aria-label', k.name + ' 할 일');
        input.addEventListener('input', function () {
          t.title = input.value;
          renderTasks();
          save({ pushDelay: 1200 });
        });
        input.addEventListener('blur', function () {
          t.title = clean(t.title, MAX_TITLE);
          input.value = t.title;
          renderTasks();
        });

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'del-btn';
        del.textContent = '✕';
        del.setAttribute('aria-label', (t.title || '할 일') + ' 지우기');
        del.addEventListener('click', function () {
          state.tasks[k.id] = state.tasks[k.id].filter(function (x) { return x.id !== t.id; });
          save();
          renderSheet();
          renderTasks();
          toast('할 일을 지웠어요');
        });

        row.appendChild(input);
        row.appendChild(del);

        /* 요일 고르기 · 월~일 조그만 버튼 */
        const dayRow = document.createElement('div');
        dayRow.className = 'day-row';
        dayRow.setAttribute('role', 'group');
        dayRow.setAttribute('aria-label', (t.title || '할 일') + ' 하는 요일');
        DAY_KEYS.forEach(function (dk) {
          const chip = document.createElement('button');
          chip.type = 'button';
          const on = normalizeDays(t.days).indexOf(dk) >= 0;
          chip.className = 'day-chip' + (on ? ' on' : '');
          chip.textContent = DAY_KO[dk];
          chip.setAttribute('aria-pressed', on ? 'true' : 'false');
          chip.addEventListener('click', function () {
            let list = normalizeDays(t.days);
            const i = list.indexOf(dk);
            if (i >= 0) {
              if (list.length === 1) { toast('요일은 하루는 남겨 둬요 🌷'); return; }
              list.splice(i, 1);
            } else {
              list.push(dk);
            }
            t.days = DAY_KEYS.filter(function (d) { return list.indexOf(d) >= 0; });
            save();
            const label = wrap.querySelector('.day-sum');
            if (label) label.textContent = dayLabel(t.days);
            DAY_KEYS.forEach(function (d2, idx) {
              const btns = dayRow.querySelectorAll('.day-chip');
              const b = btns[idx];
              if (!b) return;
              const yes = t.days.indexOf(d2) >= 0;
              b.className = 'day-chip' + (yes ? ' on' : '');
              b.setAttribute('aria-pressed', yes ? 'true' : 'false');
            });
            const cnt = head.querySelector('.g-today');
            if (cnt) cnt.textContent = '오늘 ' + DAY_FULL[todayDow()] + ' ' + (state.tasks[k.id] || []).filter(function (x) { return runsOn(x, todayDow()); }).length + '개';
            renderTasks();
          });
          dayRow.appendChild(chip);
        });

        const sum = document.createElement('span');
        sum.className = 'day-sum';
        sum.textContent = dayLabel(t.days);
        dayRow.appendChild(sum);

        wrap.appendChild(row);
        wrap.appendChild(dayRow);
        rows.appendChild(wrap);
      });

      group.appendChild(rows);

      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'add-btn';
      add.textContent = '+ ' + k.name + ' 할 일 추가';
      add.addEventListener('click', function () {
        const fresh = { id: uid(), title: '', days: ALL_DAYS.slice() };
        state.tasks[k.id].push(fresh);
        save();
        renderSheet();
        const target = host.querySelector('input[data-id="' + fresh.id + '"]');
        if (target) target.focus();
      });
      group.appendChild(add);

      host.appendChild(group);
    });
  }

  function openSheet() {
    if (LOCKED_MODE) return; /* ?mode=kids · ?mode=view : 설정 시트 절대 안 열림 */
    if (sheetOpen) return;
    sheetOpen = true;
    renderSheet();
    const sheet = $('#sheet');
    const scrim = $('#scrim');
    if (sheet) sheet.hidden = false;
    if (scrim) scrim.hidden = false;
    requestAnimationFrame(function () {
      if (sheet) sheet.classList.add('show');
      if (scrim) scrim.classList.add('show');
      const closeBtn = $('#sheetClose');
      if (closeBtn) closeBtn.focus({ preventScroll: true });
    });
    document.body.classList.add('sheet-open');
    $('#momBtn').setAttribute('aria-expanded', 'true');
  }

  function closeSheet() {
    if (!sheetOpen) return;
    pruneEmptyTasks();
    sheetOpen = false;
    disarmReset();
    const sheet = $('#sheet');
    const scrim = $('#scrim');
    if (sheet) sheet.classList.remove('show');
    if (scrim) scrim.classList.remove('show');
    document.body.classList.remove('sheet-open');
    $('#momBtn').setAttribute('aria-expanded', 'false');
    setTimeout(function () {
      if (sheetOpen) return;
      if (sheet) sheet.hidden = true;
      if (scrim) scrim.hidden = true;
    }, 300);
    save();
    render();
  }

  /* ----------------------------------------------------------- 8. 연결 · 시작 */
  function render() {
    renderKidTabs();
    renderStars();
    renderTasks();
    if (sheetOpen) renderSheet();
    paintSync();
  }

  function bindEvents() {
    document.querySelectorAll('.kid-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const kid = btn.dataset.kid;
        if (!KID_BY[kid] || kid === activeKid) return;
        activeKid = kid;
        prefs.activeKid = kid;
        savePrefs();
        renderKidTabs();
        renderTasks();
      });
    });

    const momBtn = $('#momBtn');
    if (momBtn && !LOCKED_MODE) momBtn.addEventListener('click', openSheet);
    const sheetClose = $('#sheetClose');
    if (sheetClose) sheetClose.addEventListener('click', closeSheet);
    const scrim = $('#scrim');
    if (scrim) scrim.addEventListener('click', closeSheet);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && sheetOpen) closeSheet();
    });

    const minus = $('#goalMinus');
    if (minus) minus.addEventListener('click', function () { setGoal(state.goal - 1); });
    const plus = $('#goalPlus');
    if (plus) plus.addEventListener('click', function () { setGoal(state.goal + 1); });

    const reward = $('#rewardInput');
    if (reward) {
      reward.addEventListener('input', function () {
        state.reward = reward.value;
        save({ pushDelay: 1200 });
        renderStars();
      });
      reward.addEventListener('blur', function () {
        state.reward = clean(reward.value, 80) || DEFAULT_REWARD;
        reward.value = state.reward;
        save();
        renderStars();
      });
    }

    const resetBtn = $('#resetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        if (!resetArmed) {
          resetArmed = true;
          resetBtn.classList.add('armed');
          resetBtn.textContent = '한 번 더 누르면 0개로 돌아가요';
          clearTimeout(resetTimer);
          resetTimer = setTimeout(disarmReset, 4500);
          return;
        }
        disarmReset();
        const range = weekRange();
        Object.keys(state.checks).forEach(function (d) {
          if (d >= range.start && d <= range.end) delete state.checks[d];
        });
        save();
        render();
        toast('이번 주 별을 0개로 되돌렸어요');
      });
    }
  }

  function checkDay() {
    const today = dayKey();
    if (today !== lastDay) {
      lastDay = today;
      render();
    }
  }

  function applyMode() {
    if (!LOCKED_MODE) return;
    document.body.classList.add(KIDS_MODE ? 'mode-kids' : 'mode-view');
    const momBtn = $('#momBtn');
    if (momBtn) {
      momBtn.hidden = true;
      momBtn.style.display = 'none';
      momBtn.setAttribute('aria-hidden', 'true');
      momBtn.tabIndex = -1;
    }
    const sheet = $('#sheet');
    const scrim = $('#scrim');
    if (sheet) sheet.hidden = true;
    if (scrim) scrim.hidden = true;
    const hint = document.querySelector('.tap-hint');
    if (hint && VIEW_MODE) hint.hidden = true;
  }

  function boot() {
    applyMode();
    const local = loadLocal();
    if (local) {
      state = local;
    } else {
      /* 처음이거나 구버전(v4 이하) 캐시 → 새 나이·새 할 일 목록으로 깔끔히 교체 */
      state = seedState();
      const stale = loadLocalRaw();
      if (stale) state.extra = legacyOf(stale);
      saveLocal(true);
    }
    bindEvents();
    render();
    startSync();
    setInterval(checkDay, 30000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

})();
