/* ==========================================================
   雾港证词 · 主流程
   ========================================================== */
(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const clamp = (v) => Math.max(0, Math.min(100, v));
  const SAVE_KEY = 'wg_save_v1';
  const SAVE_AT_KEY = 'wg_save_at';
  const VOICE_BY_NAME = { '老秦': 'qin', '苏芮': 'su', '阿岚': 'alan', '林栀': 'lin' };

  let S = null;
  let currentId = null;
  let busy = false;
  let skipTyping = null;
  let advanceResolve = null;
  let toastTimer = 0;
  let prologueToken = 0;
  let prologueActive = false;
  let autoPrologue = false;
  let autoTimer = 0;
  let demoMode = false;
  const AUTO_LINE_MS = 2400;

  const el = {};
  function cache() {
    ['title', 'game', 'bg', 'hours', 'dayNum', 'hud', 'sprite', 'spriteWrap', 'stats',
      'vTrust', 'bTrust', 'vGuilt', 'bGuilt', 'vAlert', 'bAlert', 'statNote',
      'dialogue', 'npcName', 'npcRole', 'text', 'controls', 'chips', 'say',
      'send', 'leave', 'present', 'hub', 'cards', 'objectives', 'btnFinale', 'btnSubmit',
      'ending', 'endingInner', 'modal', 'sheet', 'toasts', 'aiDot', 'btnSound', 'soundDot', 'btnHint', 'btnTutorial', 'btnSkip', 'btnAuto', 'btnDemo', 'stage', 'keyhint',
      'subGoal', 'statGoal', 'strategy', 'askHint'
    ].forEach(k => { el[k] = document.getElementById(k === 'hud' ? 'game' : k) || null; });
    el.hud = document.querySelector('.hud');
    el.clock = document.querySelector('.clock');
    el.nameplate = document.querySelector('.nameplate');
    el.ending = $('#ending');
    el.modal = $('#modal');
    el.sheet = $('#sheet');
  }

  /* ---------------- 状态 ---------------- */
  function freshState() {
    const npc = {};
    Object.keys(WG.NPCS).forEach(k => {
      const c = WG.NPCS[k];
      npc[k] = {
        trust: c.start.trust, guilt: c.start.guilt, alert: c.start.alert,
        met: false, memory: [], reflection: null, postTrace: []
      };
    });
    return {
      time: WG.CASE.hours,
      day: 1,
      dayPending: false,
      clueDay: {},
      npc,
      evidence: ['watch', 'bag'],
      clues: ['c1'],
      flags: {},
      shownEvidence: {},
      actionLog: [],
      ended: false,
      events: [],
      turn: 0,
      agentTrace: [],
      startedAt: Date.now(),
      finalAnswer: '',
      epilogue: '',
      tutorialSeen: false
    };
  }

  function save() {
    if (S && S.demo) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(S));
      localStorage.setItem(SAVE_AT_KEY, String(Date.now()));
    } catch (e) { /* ignore */ }
  }
  function readSave() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { return null; }
  }
  function hasSave() { return !!readSave(); }
  function hasPlayableSave() {
    const s = readSave();
    return !!s && !s.ended;
  }
  function saveTimeLabel() {
    try {
      const t = Number(localStorage.getItem(SAVE_AT_KEY));
      if (!t) return '保存时间未知';
      const d = new Date(t);
      const p = n => String(n).padStart(2, '0');
      return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ' + p(d.getHours()) + ':' + p(d.getMinutes());
    } catch (e) { return '保存时间未知'; }
  }

  /* ---------------- 结局成就 ---------------- */
  const ACHV_KEY = 'wg_achv_v1';
  function achvStore() {
    try { return JSON.parse(localStorage.getItem(ACHV_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function unlockAchv(key) {
    const got = achvStore();
    if (got[key]) return false;
    got[key] = Date.now();
    try { localStorage.setItem(ACHV_KEY, JSON.stringify(got)); } catch (e) { /* ignore */ }
    return true;
  }
  function achvKeys() { return Object.keys(WG.ENDINGS); }
  function achvLabel() {
    const got = achvStore();
    return achvKeys().filter(k => got[k]).length + ' / ' + achvKeys().length;
  }
  function syncTitleMenu() {
    const cont = $('#btnContinue');
    const load = $('#btnLoad');
    if (cont) cont.disabled = !hasPlayableSave();
    if (load) load.disabled = !hasSave();
  }

  /* ---------------- 关键对话标记 ---------------- */
  let keyHold = 0;
  function keyOn(label) {
    if (!el.keyhint) return;
    el.keyhint.querySelector('span').textContent = label || '可能影响结局';
    el.dialogue.classList.add('key');
    keyHold++;
  }
  function keyOff() {
    keyHold = Math.max(0, keyHold - 1);
    if (!keyHold && el.dialogue) el.dialogue.classList.remove('key');
  }

  /* ---------------- 视图切换 ---------------- */
  function showScreen(which) {
    el.title.classList.toggle('active', which === 'title');
    el.game.classList.toggle('active', which === 'game');
  }

  function setBg(img, cls) {
    el.bg.style.backgroundImage = img ? `url(${img})` : '';
    el.bg.className = 'bg' + (cls ? ' ' + cls : '');
  }

  function hud(show) { el.hud.classList.toggle('show', show); }

  function toast(msg, kind) {
    const t = document.createElement('div');
    t.className = 'toast' + (kind ? ' ' + kind : '');
    t.textContent = msg;
    el.toasts.appendChild(t);
    setTimeout(() => {
      t.style.transition = 'opacity .4s, transform .4s';
      t.style.opacity = '0';
      t.style.transform = 'translateY(-8px)';
      setTimeout(() => t.remove(), 420);
    }, 2600 + (++toastTimer % 3) * 200);
  }

  /* ---------------- 打字机 ---------------- */
  function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

  function typeLine(text, cls, voiceId) {
    return new Promise((resolve) => {
      const node = el.text;
      node.className = 'text' + (cls ? ' ' + cls : '') + ' typing';
      node.textContent = '';
      let i = 0, done = false;
      const finish = () => {
        if (done) return;
        done = true;
        node.textContent = text;
        node.classList.remove('typing');
        skipTyping = null;
        resolve();
      };
      skipTyping = finish;
      const step = () => {
        if (done) return;
        if (i >= text.length) { finish(); return; }
        const ch = text[i++];
        node.textContent = text.slice(0, i);
        if (voiceId && i % 2 === 0 && /[\u4e00-\u9fa5a-zA-Z0-9]/.test(ch)) WG.AUDIO.voice(voiceId);
        const pause = /[。！？…]/.test(ch) ? 120 : /[，、；：]/.test(ch) ? 55 : 0;
        setTimeout(step, 30 + pause);
      };
      setTimeout(step, 20);
    });
  }

  async function speak(text, opt) {
    opt = opt || {};
    let vid = null;
    if (opt.name) {
      el.nameplate.style.display = 'flex';
      el.npcName.textContent = opt.name;
      el.npcRole.textContent = opt.role || '';
      vid = VOICE_BY_NAME[opt.name] || null;
    } else {
      el.nameplate.style.display = 'none';
    }
    const ttsOn = !!(vid && WG.AUDIO.isVoiceEnabled() && !WG.AUDIO.isMuted() && WG.AUDIO.hasChineseVoice());
    const speech = ttsOn ? WG.AUDIO.speak(vid, text) : null;
    await typeLine(text, opt.cls || '', ttsOn ? null : vid);
    if (speech) await Promise.race([speech, wait(1800)]);
    if (opt.manual) {
      // 演示模式：自动推进，不需要玩家点击，保证「一键到底」
      if (demoMode) {
        const extra = Math.min(900 + text.length * 42, 3200);
        await wait(extra);
        return;
      }
      await waitAdvance();
      return;
    }
    await wait(Math.min(opt.hold || 260, 200));
  }

  function waitAdvanceOrAuto(ms) {
    if (demoMode) return wait(ms || 2400);
    return waitAdvance();
  }

  async function playLines(lines, opt) {
    opt = opt || {};
    for (const line of lines) {
      if (!line) continue;
      await speak(line, Object.assign({}, opt, { manual: true }));
    }
  }

  /* ---------------- 序章交互 ---------------- */
  function advance() {
    if (!advanceResolve) return;
    clearTimeout(autoTimer);
    const done = advanceResolve;
    advanceResolve = null;
    el.dialogue.classList.remove('await');
    done();
  }

  function setAuto(on) {
    autoPrologue = !!on;
    if (el.btnAuto) {
      el.btnAuto.classList.toggle('on', autoPrologue);
      el.btnAuto.textContent = autoPrologue ? '暂停' : '自动';
    }
    if (!autoPrologue) clearTimeout(autoTimer);
    else if (prologueActive && advanceResolve) {
      clearTimeout(autoTimer);
      autoTimer = setTimeout(() => { if (prologueActive) advance(); }, AUTO_LINE_MS);
    }
  }

  function waitAdvance() {
    return new Promise((resolve) => {
      advanceResolve = resolve;
      el.dialogue.classList.add('await');
    });
  }

  function prologueLine(text, cls) {
    el.nameplate.style.display = 'none';
    return typeLine(text, cls || 'narration', null).then(() => {
      if (!prologueActive) return;
      const p = waitAdvance();
      if (autoPrologue) {
        clearTimeout(autoTimer);
        autoTimer = setTimeout(() => { if (prologueActive) advance(); }, AUTO_LINE_MS);
      }
      return p;
    });
  }

  function showChapter(meta) {
    return new Promise((resolve) => {
      const box = document.createElement('div');
      box.className = 'chapter';
      box.innerHTML = '<p class="ck">' + meta.kicker + '</p><h3>' + meta.title + '</h3>';
      el.stage.appendChild(box);
      setTimeout(() => { box.remove(); resolve(); }, 2600);
    });
  }

  /* ---------------- 统计面板 ---------------- */
  function renderStats() {
    if (!currentId) return;
    const n = S.npc[currentId];
    el.vTrust.textContent = n.trust;
    el.vGuilt.textContent = n.guilt;
    el.vAlert.textContent = n.alert;
    el.bTrust.style.width = n.trust + '%';
    el.bGuilt.style.width = n.guilt + '%';
    el.bAlert.style.width = n.alert + '%';
    el.statNote.textContent = noteFor(currentId, n);
    if (el.statGoal) el.statGoal.textContent = goalProgress(currentId, n);
  }

  function noteFor(id, n) {
    if (n.alert >= 78) return '他快要谈不下去了。再逼一步，这场审讯就会结束。';
    if (id === 'qin' && n.guilt >= 70 && n.trust < 32) return '他的愧疚已经很重，但还没把你当自己人。再给一点信任，别急着逼。';
    if (id === 'qin' && n.guilt >= 70) return '他在隐瞒什么。愧疚正在压过他的谨慎。';
    if (id === 'qin' && n.trust < 26) return '他把你当成来套话的人。说软话，或者换个方式。';
    if (id === 'su' && n.trust >= 45) return '她开始把你当成一个可以谈条件的人。';
    if (id === 'su' && n.alert >= 70) return '她在计算这场对话的风险。';
    if (id === 'alan' && n.trust >= 50) return '他快要说了。别吓他。';
    if (id === 'alan' && n.alert >= 60) return '他缩回去了。先让他相信你。';
    return '用不同的方式说话，这些数字会变。';
  }

  /* 审讯室内的目标、策略与量化进度 */
  function subGoalFor(id) {
    const f = S.flags;
    if (id === 'qin') return f.qinKey ? '问出 23:47 之后 B 区发生了什么' : '让老秦交出 B 区钥匙';
    if (id === 'su') {
      if (f.suBox) return '确认铁箱的下落与名单';
      if (f.suLock) return '让她承认铁箱也是她推的';
      return '让苏芮承认 23:52 锁了 B-07';
    }
    if (f.alanBox) return '问清推箱人的去向';
    if (f.alanLamp) return '让他说出海里的铁箱';
    return '让阿岚交出雾灯工单';
  }

  function strategyFor(id) {
    const f = S.flags;
    if (id === 'qin') {
      if (f.qinKey) return '他已经松口——现在问那一晚的细节，别再逼他。';
      if (f.presentedWatch) return '老秦吃软不吃硬——先共情，再逼他面对改口供。';
      return '老秦吃软不吃硬——先共情，再出示怀表。';
    }
    if (id === 'su') {
      if (f.suLock) return '苏芮讲条件——让她相信你不是来抓她的。';
      if (f.powerSu) return '苏芮讲逻辑——把断电单和 23:52 摆在一起。';
      return '苏芮讲条件——先让她相信你不是来抓她的。';
    }
    if (f.alanBox) return '阿岚怕报复——向他保证不会有人知道是他说的。';
    if (f.alanLamp) return '阿岚怕事——别逼问，告诉他没人会怪他。';
    return '阿岚怕报复——先聊雾灯，把信任养起来。';
  }

  function goalProgress(id, n) {
    const f = S.flags;
    if (id === 'qin') {
      if (f.qinKey) return '钥匙已到手 · 下一步：找苏芮';
      if (n.guilt >= 70 && n.trust >= 32 && f.presentedWatch) return '门槛已满足——直接要他交钥匙。';
      const parts = [];
      parts.push('愧疚还差 ' + Math.max(0, 70 - n.guilt));
      parts.push('信任还差 ' + Math.max(0, 32 - n.trust));
      if (!f.presentedWatch) parts.push('还需出示怀表');
      return '距离交钥匙 · ' + parts.join(' · ');
    }
    if (id === 'su') {
      if (f.suBox) return '铁箱已承认 · 证词链闭合';
      if (f.suLock) return '已承认锁人 · 下一步：找阿岚问铁箱';
      if (!f.powerSu) {
        const gap = Math.max(0, 38 - n.trust);
        return gap ? '距离断电记录单 · 信任还差 ' + gap : '再问一次，她会把断电单交出来。';
      }
      const gap = Math.max(0, 40 - n.trust);
      return gap ? '距离承认锁人 · 信任还差 ' + gap : '门槛已满足——直接问她锁门的事。';
    }
    if (id === 'alan') {
      if (f.alanBox) return '已说出铁箱 · 去找苏芮对质';
      if (!f.alanLamp) {
        const gap = Math.max(0, 48 - n.trust);
        return gap ? '距离雾灯工单 · 信任还差 ' + gap : '他会把工单交给你。';
      }
      const gap = Math.max(0, 55 - n.trust);
      return gap ? '距离说出铁箱 · 信任还差 ' + gap : '门槛已满足——直接问他箱子。';
    }
    return '';
  }

  function flashStat(k, diff) {
    const box = document.querySelector('.stat[data-k="' + k + '"]');
    if (!box) return;
    box.classList.add('flash');
    let tag = box.querySelector('.delta');
    if (!tag) { tag = document.createElement('em'); tag.className = 'delta'; box.querySelector('.stat-head').appendChild(tag); }
    tag.textContent = (diff > 0 ? '+' : '') + diff;
    tag.style.opacity = '1';
    tag.style.transform = 'translateY(0)';
    setTimeout(() => { tag.style.opacity = '0'; tag.style.transform = 'translateY(-6px)'; }, 900);
    setTimeout(() => box.classList.remove('flash'), 700);
  }

  function applyDelta(id, d) {
    const n = S.npc[id];
    const before = { trust: n.trust, guilt: n.guilt, alert: n.alert };
    n.trust = clamp(n.trust + (d.t || 0));
    n.guilt = clamp(n.guilt + (d.g || 0));
    n.alert = clamp(n.alert + (d.a || 0));
    if (currentId === id) renderStats();
    if (currentId === id) {
      [['trust', 't'], ['guilt', 'g'], ['alert', 'a']].forEach(([k, key]) => {
        const diff = n[k] - before[k];
        if (diff) flashStat(k, diff);
      });
    }
  }

  /* ---------------- 证物 / 线索 ---------------- */
  function addEvidence(id) {
    if (!WG.EVIDENCE[id] || S.evidence.includes(id)) return;
    S.evidence.push(id);
    WG.AUDIO.evidence();
    toast('获得证物：' + WG.EVIDENCE[id].name);
  }
  function addClue(id) {
    if (!WG.CLUES[id] || S.clues.includes(id)) return;
    S.clues.push(id);
    S.clueDay = S.clueDay || {};
    S.clueDay[id] = S.day;
    logEvent('线索：' + WG.CLUES[id]);
    WG.AUDIO.clue();
    toast('线索：' + WG.CLUES[id], 'cyan');
  }

  function logEvent(text) {
    if (!S || !text) return;
    S.events = S.events || [];
    const last = S.events[S.events.length - 1];
    if (last && last.text === text) return;
    S.events.push({ d: S.day || 1, h: Math.ceil(S.time), text });
    if (S.events.length > 40) S.events.shift();
  }

  /* ---------------- HUD ---------------- */
  function dayOf(time) {
    if (time > 48) return 1;
    if (time > 24) return 2;
    return 3;
  }
  function updateHUD() {
    if (!S) return;
    const day = dayOf(S.time);
    el.hours.textContent = Math.ceil(S.time);
    if (el.dayNum) el.dayNum.textContent = day;
    el.aiDot.classList.toggle('on', WG.AI.ready());
    if (el.soundDot) el.soundDot.classList.toggle('on', !WG.AUDIO.isMuted());
  }

  function spend(h) {
    S.time = Math.max(0, S.time - h);
    updateHUD();
    const d = dayOf(S.time);
    if (d > (S.day || 1)) {
      S.day = d;
      S.dayPending = true;
    }
  }

  function dayTask(day) {
    const f = S.flags;
    if (day === 2) {
      if (!f.qinKey) {
        if (f.qinLeft) return '老秦已经离席。改用苏芮或阿岚的证词，绕过那把钥匙。';
        return '从老秦口中拿到 B 区钥匙。';
      }
      if (!f.suLock) return '让苏芮承认 23:52 的第二次刷卡，问出 B-07。';
      if (!f.alanBox) return '把阿岚的工单与雾灯时间对上，问出海里的铁箱。';
      if (!f.suBox) return '把阿岚的铁箱证词摆到苏芮面前，让她认下沉证。';
      return '证词链已经闭合，准备打开 B-07。';
    }
    if (day === 3) {
      if (!f.qinKey || !f.suLock || !f.alanBox || !f.suBox) {
        return '证词链还差一环。优先补齐钥匙、B-07、铁箱和推箱的人。';
      }
      return '在倒计时归零前进入 B-07，或提交证词，决定这份记录交给谁。';
    }
    return '';
  }

  function daySummary() {
    if (S.flags.qinKey && S.flags.suLock && S.flags.alanBox && S.flags.suBox) {
      return '证词链已经闭合：23:47 林栀进入 B 区，23:52 苏芮再次刷卡，随后断电；铁箱也认了，闸门是被人锁死的。';
    }
    if (S.flags.qinKey && S.flags.suLock) return '时间线已经闭合，但还有一件东西沉在海里。';
    const n = S.clues.length;
    if (n >= 4) return '线索已经能拼出大致时间线，但还缺一个能把它钉死的人。';
    if (n >= 1) return '线索彼此孤立，尚未连成一条完整的时间链。';
    return '目前没有可用的线索。继续问，或者换一种方式问。';
  }

  function witnessState(id) {
    const n = S.npc[id];
    if (!n || !n.met) return '尚未接触';
    if (id === 'qin' && S.flags.qinLeft) return '已离席';
    if (id === 'su' && S.flags.suBox) return '已完整交代';
    if (id === 'su' && S.flags.suLock) return '承认锁人';
    if (n.alert >= 75) return '高度戒备';
    if (id === 'qin' && n.guilt >= 70 && n.trust >= 32) return '接近松口';
    if (id === 'qin' && n.guilt >= 70) return '愧疚很重，仍在迟疑';
    if (n.guilt >= 70) return '接近松口';
    if (n.trust >= 55) return '愿意配合';
    return '仍在回避';
  }

  function showDayBreak(day) {
    return new Promise(resolve => {
      const cn = ['一', '二', '三'];
      const titles = { 2: '潮水退去', 3: '封港之前' };
      const used = WG.CASE.hours - Math.round(S.time);
      const left = Math.round(S.time);
      const dayLeft = Math.max(0, Math.min(24, S.time - (3 - S.day) * 24));
      const clues = S.clues.length ? S.clues.map(id => {
        const today = S.clueDay && S.clueDay[id] === S.day;
        return '<li class="' + (today ? 'today' : '') + '">' +
          '<span>' + WG.CLUES[id] + '</span>' + (today ? '<em>今日</em>' : '') +
          '</li>';
      }).join('') : '<li class="empty">尚未建立有效线索。</li>';
      const wits = Object.keys(WG.NPCS).map(id => {
        const n = S.npc[id], c = WG.NPCS[id];
        return '<div class="day-wit">' +
          '<span class="dw-name">' + c.name + '</span>' +
          '<span class="dw-state">' + witnessState(id) + '</span>' +
          '<span class="dw-nums">信任 ' + n.trust + ' · 愧疚 ' + n.guilt + ' · 戒备 ' + n.alert + '</span>' +
          '</div>';
      }).join('');

      openModal(
        '<div class="day-top">' +
          '<div>' +
            '<div class="day-kicker">CASE WG-11-17 · 线索分析</div>' +
            '<div class="day-title">第' + cn[day - 1] + '日 · ' + titles[day] + '</div>' +
          '</div>' +
          '<div class="day-num">DAY ' + String(day).padStart(2, '0') + '</div>' +
        '</div>' +
        '<div class="day-meta"><span>已用 ' + used + ' 小时</span><span>本日剩 ' + Math.ceil(dayLeft) + ' 小时</span><span>总剩 ' + left + ' 小时</span><span>线索 ' + S.clues.length + ' 条</span></div>' +
        '<p class="day-summary">' + daySummary() + '</p>' +
        '<div class="day-grid">' +
          '<section class="day-col"><h4>线索分析</h4><ul class="day-clues">' + clues + '</ul></section>' +
          '<section class="day-col"><h4>证人状态</h4><div class="day-wits">' + wits + '</div></section>' +
        '</div>' +
        '<div class="day-task"><div class="dt-label">当日任务</div><div class="dt-text">' + dayTask(day) + '</div></div>' +
        '<div class="day-actions"><button id="btnNextDay">进入第' + cn[day - 1] + '日</button></div>',
        'day-mode'
      );
      const btn = el.sheet.querySelector('#btnNextDay');
      if (btn) btn.addEventListener('click', () => { closeModal(true); resolve(); });
    });
  }

  async function maybeDayBreak() {
    if (!S.dayPending) return;
    await showDayBreak(S.day);
    logEvent('进入第 ' + S.day + ' 日：' + dayTask(S.day));
    S.dayPending = false;
    save();
  }

  async function settleAfterAction(left) {
    if (S.time <= 0) { busy = false; return ending('fog'); }
    await maybeDayBreak();
    busy = false;
    if (left) return goHub();
    if (currentId) {
      renderStats();
      renderChips(currentId);
      renderGuidance(currentId);
    }
    setControls(true);
  }

  /* ---------------- 立绘 / 布局 ---------------- */
  function showSprite(id) {
    const meta = WG.NPCS[id];
    el.sprite.style.setProperty('--pos', meta.pos);
    el.spriteWrap.classList.add('show');
    el.sprite.style.animation = 'none';
    void el.sprite.offsetWidth;
    el.sprite.style.animation = '';
  }
  function hideSprite() { el.spriteWrap.classList.remove('show'); }

  function setControls(on) {
    el.controls.classList.toggle('show', !!on);
    el.say.disabled = !on;
    el.send.disabled = !on;
    if (on) el.say.focus({ preventScroll: true });
  }

  /* ---------------- 标题 / 开始 ---------------- */
  function bind() {
    $('#btnStart').addEventListener('click', confirmNewGame);
    $('#btnContinue').addEventListener('click', () => loadGame());
    $('#btnLoad').addEventListener('click', showLoad);
    $('#btnAbout').addEventListener('click', () => showAbout());
    $('#btnSettings').addEventListener('click', showTitleSettings);
    if (el.btnDemo) el.btnDemo.addEventListener('click', startDemo);
    syncTitleMenu();

    $$('.hudnav button').forEach(b => {
      b.addEventListener('click', () => {
        const which = b.dataset.modal;
        if (which === 'notebook') showNotebook();
        if (which === 'evidence') showEvidence();
        if (which === 'settings') showSettings();
      });
    });

    el.btnSound.addEventListener('click', () => showSound());
    if (el.btnHint) el.btnHint.addEventListener('click', () => showHint());
    if (el.btnTutorial) el.btnTutorial.addEventListener('click', () => showTutorial());
    if (el.btnSkip) el.btnSkip.addEventListener('click', skipPrologue);
    if (el.btnAuto) el.btnAuto.addEventListener('click', () => setAuto(!autoPrologue));

    el.dialogue.addEventListener('click', (e) => {
      if (e.target.closest('.controls')) return;
      WG.AUDIO.cancelSpeech();
      if (skipTyping) { skipTyping(); return; }
      advance();
    });

    el.send.addEventListener('click', () => submit(el.say.value));
    el.present.addEventListener('click', () => { if (!busy) showEvidence(true); });
    el.say.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(el.say.value); }
    });
    el.leave.addEventListener('click', () => {
      if (busy) return;
      if (demoMode) { exitDemo(); return; }
      goHub();
    });

    el.btnFinale.addEventListener('click', () => startFinale());
    el.btnSubmit.addEventListener('click', () => confirmSubmit());

    el.modal.addEventListener('click', (e) => { if (e.target === el.modal) closeModal(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !el.modal.classList.contains('hidden')) closeModal();
      if (!advanceResolve) return;
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); advance(); }
    });

    window.addEventListener('beforeunload', () => { if (S && !S.ended) save(); });
  }

  function confirmNewGame() {
    if (!hasSave()) { newGame(); return; }
    openModal(
      '<button class="close">×</button>' +
      '<h3>新审讯</h3>' +
      '<p class="sub">NEW INTERROGATION · 覆盖存档</p>' +
      '<p>开始新的审讯会覆盖当前的自动存档。记录簿、证物与三名证人的状态都会重新开始。</p>' +
      '<div class="modal-actions">' +
        '<button id="ngCancel">取消</button>' +
        '<button id="ngOk" class="primary">覆盖并开始</button>' +
      '</div>'
    );
    $('#ngCancel').addEventListener('click', () => closeModal(true));
    $('#ngOk').addEventListener('click', () => { closeModal(true); newGame(); });
  }

  function newGame() {
    S = freshState();
    currentId = null;
    WG.AUDIO.start();
    WG.AUDIO.cancelSpeech();
    WG.AUDIO.setScene('title');
    showScreen('game');
    hud(false);
    el.hub.classList.remove('show');
    el.stats.classList.remove('show');
    el.dialogue.classList.add('show');
    hideSprite();
    el.bg.classList.remove('hub-mode', 'dim');
    el.bg.style.backgroundImage = 'url(cover.jpg)';
    playPrologue();
  }

  /* ---------------- 60 秒 AI NPC 演示 ---------------- */
  function demoPreset() {
    const s = freshState();
    s.demo = true;
    s.tutorialSeen = true;
    const q = s.npc.qin;
    q.met = true;
    q.trust = 48;
    q.guilt = 82;
    q.alert = 24;
    s.flags.presentedWatch = true;
    s.flags.askHintSeen = true;
    s.flags.chipHinted = true;
    s.shownEvidence = { 'qin:watch': true };
    return s;
  }

  function demoMark(step, state, text) {
    const li = document.querySelector('.demo-steps li[data-s="' + step + '"]');
    if (!li) return;
    li.classList.remove('on', 'ok', 'no');
    if (state) li.classList.add(state);
    const span = li.querySelector('span');
    if (span && text) span.textContent = text;
  }

  function buildDemoPanel() {
    const old = document.querySelector('.demo-panel');
    if (old) old.remove();
    const box = document.createElement('div');
    box.className = 'demo-panel';
    box.innerHTML =
      '<div class="demo-head">' +
        '<span class="demo-badge">AI NPC 演示</span>' +
        '<b>预设：老秦愧疚 82 / 信任 48 / 怀表已出示</b>' +
        '<button type="button" class="demo-close" id="demoExit">退出演示</button>' +
      '</div>' +
      '<ol class="demo-steps">' +
        '<li data-s="say" class="on"><i>1</i><div><b>记录员提问</b><span>钥匙可以给我吗？</span></div></li>' +
        '<li data-s="prop"><i>2</i><div><b>模型提出行动</b><span>等待提问…</span></div></li>' +
        '<li data-s="check"><i>3</i><div><b>规则层校验</b><span>等待提案…</span></div></li>' +
        '<li data-s="exec"><i>4</i><div><b>执行并写入存档</b><span>等待校验…</span></div></li>' +
      '</ol>' +
      '<div class="demo-foot">' +
        '<button type="button" id="demoRun" disabled>开场台词播放中…</button>' +
        '<button type="button" id="demoLog">看记录簿日志</button>' +
      '</div>';
    el.stage.appendChild(box);
    box.querySelector('#demoExit').addEventListener('click', exitDemo);
    box.querySelector('#demoRun').addEventListener('click', () => {
      if (busy || !currentId || box.dataset.running === '1') return;
      box.dataset.running = '1';
      const btn = box.querySelector('#demoRun');
      btn.disabled = true;
      btn.textContent = '演示中，自动推进…';
      submit('钥匙可以给我吗？');
    });
    box.querySelector('#demoLog').addEventListener('click', () => showNotebook('act'));
  }

  async function startDemo() {
    if (demoMode) return;
    busy = false;
    WG.AUDIO.cancelSpeech();
    demoMode = true;
    S = demoPreset();
    currentId = null;
    busy = false;
    showScreen('game');
    hud(true);
    WG.AUDIO.start();
    WG.AUDIO.setScene('room');
    el.hub.classList.remove('show');
    el.stats.classList.add('show');
    el.dialogue.classList.add('show');
    el.bg.classList.remove('hub-mode', 'dim');
    el.bg.style.backgroundImage = '';
    hideSprite();
    buildDemoPanel();
    await enter('qin');
    if (!demoMode) return;
    if (el.stage) el.stage.scrollTop = 0;
    const runBtn = document.querySelector('#demoRun');
    if (runBtn) {
      runBtn.disabled = false;
      runBtn.textContent = '一键发送这一句';
    }
    demoMark('say', 'on', '钥匙可以给我吗？');
    if (el.say) {
      el.say.value = '钥匙可以给我吗？';
      el.say.classList.add('demo-flash');
      setTimeout(() => el.say.classList.remove('demo-flash'), 2400);
    }
  }

  function exitDemo() {
    demoMode = false;
    S = null;
    currentId = null;
    busy = false;
    WG.AUDIO.cancelSpeech();
    WG.AUDIO.setScene('title');
    const panel = document.querySelector('.demo-panel');
    if (panel) panel.remove();
    el.dialogue.classList.remove('show');
    el.stats.classList.remove('show');
    el.hub.classList.remove('show');
    hideSprite();
    setControls(false);
    hud(false);
    setBg('cover.jpg');
    showScreen('title');
    syncTitleMenu();
  }

  async function playPrologue() {
    const token = ++prologueToken;
    prologueActive = true;
    setAuto(false);
    el.btnSkip.classList.add('show');
    if (el.btnAuto) el.btnAuto.classList.add('show');
    busy = true;
    setControls(false);
    el.nameplate.style.display = 'none';
    await wait(600);
    if (token !== prologueToken) return;

    for (const scene of WG.PROLOGUE_SCENES) {
      setBg(scene.bg, scene.audio === 'room' ? 'scene' : '');
      WG.AUDIO.setScene(scene.audio || 'title');
      await showChapter(scene.chapter);
      if (token !== prologueToken) return;
      if (scene.slug) {
        await prologueLine(scene.slug, 'slug');
        if (token !== prologueToken) return;
      }
      for (const line of scene.lines) {
        await prologueLine(line, 'narration');
        if (token !== prologueToken) return;
      }
    }

    await prologueLine('（你在登记表的「事由」一栏停了一下。）', 'narration');
    if (token !== prologueToken) return;
    await prologueLine('记录员守则第一条：证词不会自己出现，它只会从人的裂缝里漏出来。', 'narration');
    if (token !== prologueToken) return;

    prologueActive = false;
    clearTimeout(autoTimer);
    setAuto(false);
    el.btnSkip.classList.remove('show');
    if (el.btnAuto) el.btnAuto.classList.remove('show');
    busy = false;
    setBg('');
    goHub();
  }

  /* 跳过前情后的案情简报：不丢核心信息 */
  function showBriefing() {
    return new Promise((resolve) => {
      const box = document.createElement('div');
      box.className = 'briefing';
      box.innerHTML =
        '<div class="brief-card">' +
          '<p class="brief-kicker">CASE BRIEF · 结案前 72 小时</p>' +
          '<h3>你要找的人叫林栀</h3>' +
          '<ul>' +
            '<li>她是市档案馆研究员，三天前在 B 区失踪。</li>' +
            '<li>发布会还有 72 小时。找不到她，这案子就会被定成事故。</li>' +
            '<li>老秦、苏芮、阿岚——三个人都在隐瞒同一晚的事。</li>' +
            '<li>你的工作：在结案前，把证词从他们嘴里一点点取出来。</li>' +
          '</ul>' +
          '<button type="button" class="brief-go">进入审讯</button>' +
        '</div>';
      el.stage.appendChild(box);
      box.addEventListener('click', () => { box.remove(); resolve(); });
    });
  }

  async function skipPrologue() {
    if (!prologueActive) return;
    prologueActive = false;
    prologueToken++;
    clearTimeout(autoTimer);
    setAuto(false);
    el.btnSkip.classList.remove('show');
    if (el.btnAuto) el.btnAuto.classList.remove('show');
    if (skipTyping) { const finish = skipTyping; skipTyping = null; finish(); }
    if (advanceResolve) {
      const done = advanceResolve;
      advanceResolve = null;
      el.dialogue.classList.remove('await');
      done();
    }
    el.controls.classList.remove('show', 'choice');
    el.stage.querySelectorAll('.chapter').forEach(n => n.remove());
    busy = true;
    await showBriefing();
    busy = false;
    setBg('');
    goHub();
  }

  function loadGame() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return newGame();
      S = JSON.parse(raw);
      if (!S || !S.npc) return newGame();
      S.day = Math.max(S.day || 1, dayOf(S.time));
      S.clueDay = S.clueDay || {};
      S.shownEvidence = S.shownEvidence || {};
      S.actionLog = S.actionLog || [];
      if (typeof S.dayPending !== 'boolean') S.dayPending = false;
      S.turn = S.turn || 0;
      S.agentTrace = S.agentTrace || [];
      Object.keys(S.npc).forEach(id => {
        S.npc[id].reflection = S.npc[id].reflection || null;
        S.npc[id].postTrace = S.npc[id].postTrace || [];
        WG.MEMORY.normalize(S.npc[id]);
      });
      WG.AUDIO.start();
      showScreen('game');
      hud(true);
      updateHUD();
      goHub();
      if (S.dayPending) maybeDayBreak();
      toast('已恢复上次的审讯进度', 'cyan');
    } catch (e) { newGame(); }
  }

  /* ---------------- 枢纽 ---------------- */
  function goHub() {
    prologueActive = false;
    clearTimeout(autoTimer);
    setAuto(false);
    if (el.btnSkip) el.btnSkip.classList.remove('show');
    if (el.btnAuto) el.btnAuto.classList.remove('show');
    currentId = null;
    busy = false;
    WG.AUDIO.cancelSpeech();
    WG.AUDIO.setScene('hub');
    el.dialogue.classList.remove('show');
    el.stats.classList.remove('show');
    setControls(false);
    if (el.chips) el.chips.innerHTML = '';
    el.hub.classList.add('show');
    hideSprite();
    setBg('cover.jpg', 'hub-mode');
    hud(true);
    renderHub();
    updateHUD();
    save();
    if (!S.tutorialSeen) {
      S.tutorialSeen = true;
      save();
      let seen = false;
      try { seen = localStorage.getItem('wg_tuto_seen_v1') === '1'; } catch (e) { /* ignore */ }
      if (!seen) {
        try { localStorage.setItem('wg_tuto_seen_v1', '1'); } catch (e) { /* ignore */ }
        setTimeout(showTutorial, 500);
      }
    }
  }

  function renderHub() {
    const f = S.flags;
    el.cards.innerHTML = '';
    Object.keys(WG.NPCS).forEach(id => {
      const c = WG.NPCS[id], n = S.npc[id];
      const card = document.createElement('button');
      card.className = 'card';
      card.style.setProperty('--cardpos', c.cardPos);
      let state = '还愿意见你。';
      if (id === 'qin') state = f.qinKey ? '钥匙已经在你手里。' : (f.qinLeft ? '他被你吓走过一次。' : (n.met ? '他知道的比说出来的多。' : '登记桌上放着一块停摆的表。'));
      if (id === 'su') state = f.suBox ? '她把铁箱也认了。' : (f.suLock ? '她承认了。' : (n.met ? '她只给你二十分钟。' : '她把手套摘下来，放在桌上。'));
      if (id === 'alan') state = f.alanBox ? '他说出了那个箱子。' : (n.met ? '他在码头上修了一夜灯。' : '他一直在搓裤缝。');
      card.innerHTML =
        '<div class="card-img"></div>' +
        '<div class="card-body">' +
        '<div class="card-name">' + c.name + '</div>' +
        '<div class="card-role">' + c.role + '</div>' +
        '<div class="mini">' +
        '<span><i style="width:' + n.trust + '%"></i></span>' +
        '<span class="mid"><i style="width:' + n.guilt + '%"></i></span>' +
        '<span class="hi"><i style="width:' + n.alert + '%"></i></span>' +
        '</div>' +
        '<div class="card-state">' + state + '</div>' +
        '</div>';
      card.addEventListener('click', () => enter(id));
      el.cards.appendChild(card);
    });

    el.objectives.innerHTML = WG.OBJECTIVES.map(o => {
      const done = !!f[o.id];
      return '<div class="obj' + (done ? ' done' : '') + '">' + o.text + '</div>';
    }).join('');

    el.btnFinale.classList.toggle('hidden', !(f.qinKey && f.suLock));

    const kicker = document.getElementById('hubKicker');
    if (kicker) kicker.textContent = '距结案 · 第 ' + S.day + ' 日 · 剩 ' + Math.ceil(S.time) + ' 小时';

    const note = document.getElementById('finaleNote');
    if (note) {
      const missing = [];
      if (!f.alanBox) missing.push('沉在海里的那件东西');
      if (!f.suBox) missing.push('推它下去的人');
      const show = !!(f.qinKey && f.suLock && missing.length);
      note.classList.toggle('hidden', !show);
      note.textContent = show
        ? '证据链还差：' + missing.join('、') + '。现在去 B-07，记录会不完整。'
        : '';
    }
  }

  /* ---------------- 进入审讯 ---------------- */
  async function enter(id) {
    if (busy) return;
    currentId = id;
    const c = WG.NPCS[id], n = S.npc[id];
    WG.AUDIO.cancelSpeech();
    WG.AUDIO.setScene('room');
    el.hub.classList.remove('show');
    setBg('', 'scene');
    el.bg.style.backgroundImage = '';
    hud(true);
    el.dialogue.classList.add('show');
    el.stats.classList.add('show');
    showSprite(id);
    renderStats();
    updateHUD();
    renderChips(id);
    renderGuidance(id);
    el.text.textContent = '';
    setControls(false);
    busy = true;

    if (!n.met) {
      n.met = true;
      logEvent('第一次审讯：' + c.name);
      await wait(350);
      await playLines(c.open, { name: c.name, role: c.role, hold: 420 });
    } else {
      const back = {
        qin: ['（他没有起身，只是把茶杯往边上挪了挪。）', '又是你。问吧。'],
        su: ['（她看了一眼腕表。）你还有话？'],
        alan: ['（他站起来又坐下，最后把帽子扣在桌上。）']
      }[id];
      await playLines(back, { name: c.name, role: c.role, hold: 380 });
    }

    if (id === 'su' && S.flags.suLock && S.flags.alanBox && !S.flags.suBox) {
      S.flags.suBox = true;
      addClue('c10');
      logEvent('苏芮承认铁箱是她推下海的');
      toast('苏芮承认了铁箱', 'cyan');
      await playLines([
        '（你把阿岚的工单和那几句证词摆到她面前。）',
        '（她看了很久，没有立刻否认。）',
        '……箱子是我推的。',
        '里面是档案室留的副本：名单、夜班排班表、闸门检修记录。',
        '我没搜她。我以为锁一晚上，她就赶不上发布会了。',
        '我以为只要它沉下去，这件事就能到此为止。'
      ], { name: c.name, role: c.role, hold: 420 });
      renderChips(id);
      renderGuidance(id);
      save();
    }

    busy = false;
    setControls(true);
    save();
  }

  /* ---------------- 左侧问句提示 ---------------- */
  function renderGuidance(id) {
    if (el.subGoal) {
      const b = el.subGoal.querySelector('b');
      if (b) b.textContent = subGoalFor(id);
      el.subGoal.classList.remove('hidden');
    }
    if (el.strategy) el.strategy.textContent = strategyFor(id);
    if (el.askHint) el.askHint.classList.toggle('hidden', !!S.flags.askHintSeen);
  }

  function renderChips(id) {
    const f = S.flags;
    let chips = [];

    if (id === 'qin') {
      if (f.qinKey) {
        chips = ['B 区现在还能进吗？', '苏芮那晚来过吗？', '谢谢你，秦叔。'];
      } else if (f.presentedWatch) {
        chips = ['表停在 23:47。你改过口供，对吗？', '我不会为难你，只想知道她去了哪。', '苏芮那晚来过吗？'];
      } else {
        chips = ['你的表为什么停在 23:47？', '林栀那晚来过吗？', '我不会为难你，只想知道她去了哪。'];
      }
    } else if (id === 'su') {
      if (f.suLock) {
        chips = ['你锁门的时候，她说了什么？', '那份保密协议，是谁让你签的？', '谢谢你肯说。'];
      } else if (f.powerSu) {
        chips = ['断电单是你签的。23:52 你回了 B 区，对吗？', '我不是来抓你的。告诉我 B-07。', '你锁门的时候，她说了什么？'];
      } else {
        chips = ['林栀是你带出来的，对吗？', '我不是来抓你的。我只想知道她最后去了哪。', '断电那四十分钟，你在哪里？'];
      }
    } else {
      if (f.alanBox) {
        chips = ['推箱子的人，往哪个方向走了？', '那把黑伞，你还记得什么？', '谢谢你，阿岚。'];
      } else if (f.alanLamp) {
        chips = ['工单对上了。你看见的那个箱子，是什么样子？', '没人会怪你。你看见什么，就说什么。', '黑伞，断了一根伞骨——你记得吗？'];
      } else {
        chips = ['你那晚在修哪盏灯？', '别怕，我只想找到林栀。', '你的工单能给我看看吗？'];
      }
    }

    el.chips.innerHTML = '';
    const firstTime = !S.flags.chipHinted;
    el.chips.classList.toggle('new', firstTime);
    chips.forEach((text, i) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.type = 'button';
      b.textContent = text;
      if (firstTime && i === 0) {
        const tip = document.createElement('em');
        tip.className = 'try';
        tip.textContent = '点我试试';
        b.appendChild(tip);
      }
      b.addEventListener('click', () => submit(text));
      el.chips.appendChild(b);
    });
  }

  /* ---------------- 提交发言 ---------------- */
  async function submit(raw) {
    if (busy || !currentId) return;
    const text = (raw || '').trim();
    if (!text) return;
    if (!S.flags.askHintSeen) {
      S.flags.askHintSeen = true;
      if (el.askHint) el.askHint.classList.add('hidden');
    }
    if (!S.flags.chipHinted) {
      S.flags.chipHinted = true;
      if (el.chips) {
        el.chips.classList.remove('new');
        el.chips.querySelectorAll('.try').forEach(x => x.remove());
      }
    }
    const id = currentId;
    const c = WG.NPCS[id];
    busy = true;
    S.turn = (S.turn || 0) + 1;
    setControls(false);
    el.say.value = '';

    // 有模型时由模型实时生成；模型不可用时走本地演示台词，保证仍可通关
    let playerDone = false;
    let latest = '';
    const pending = WG.BRAIN.respondStream(id, text, S, (partial) => {
      latest = partial;
      if (!playerDone) return;
      el.npcName.textContent = c.name;
      el.npcRole.textContent = c.role || '';
      el.text.className = 'text';
      el.text.textContent = partial;
    }).catch((e) => {
      console.warn(e);
      return { lines: [], d: { t: 0, g: 0, a: 0 }, source: 'error' };
    });

    const slowTimer = setTimeout(() => {
      if (!latest) toast('模型响应较慢，仍在等待……', 'alert');
    }, 12000);

    // 玩家发言
    await speak(text, { name: '沈砚', role: '证词科记录员', cls: 'record', hold: 160 });
    playerDone = true;
    if (latest) {
      el.text.className = 'text';
      el.text.textContent = latest;
    } else {
      el.text.className = 'text narration thinking';
      el.text.textContent = '（他正在斟酌……）';
    }

    const resp = await pending;
    clearTimeout(slowTimer);

    if (demoMode) {
      const act = resp.action;
      if (act && act.type && act.type !== 'none') {
        demoMark('prop', 'ok', '提案：' + (act.label || act.type) + '（' + act.type + '）');
      } else {
        demoMark('prop', 'no', '本轮未提案 → 规则兜底');
      }
    }

    if (resp.source === 'offline' && !S.flags.offlineNotice) {
      S.flags.offlineNotice = true;
      toast('未接入模型，已启用本地演示模式', 'alert');
    }

    if (resp.source === 'error') {
      el.nameplate.style.display = 'none';
      el.text.className = 'text narration';
      el.text.textContent = '（记录终端没有收到回应。请检查模型连接。）';
      await waitAdvanceOrAuto(2600);
      toast('AI 未响应，请检查模型设置', 'alert');
      busy = false;
      setControls(true);
      return;
    }

    applyDelta(id, resp.d || {});
    const a = resp.analysis || WG.BRAIN.analyze(text, id);
    WG.MEMORY.remember(id, resp.memo || memoFor(a, text),
      { topic: (a.topics && a.topics[0]) || '', zone: 'public', confidence: 0.55, detail: 1 }, S);
    (resp.revealed || []).forEach(f => {
      WG.MEMORY.remember(id, f.text,
        { topic: f.topic, zone: f.zone, confidence: f.cred || 0.8, detail: 0.9 }, S);
    });

    const d = resp.d || {};
    const significant = Math.abs(d.t || 0) + Math.abs(d.g || 0) + Math.abs(d.a || 0) >= 6;
    if (significant) keyOn('这句话可能影响结局');

    if (resp.source === 'llm' && latest) {
      el.npcName.textContent = c.name;
      el.npcRole.textContent = c.role || '';
      el.text.className = 'text';
      el.text.textContent = resp.lines[0] || latest;
      await wait(140);
      const vid = VOICE_BY_NAME[c.name];
      if (vid && WG.AUDIO.isVoiceEnabled() && !WG.AUDIO.isMuted()) WG.AUDIO.speak(vid, latest);
      await waitAdvanceOrAuto(2600);
    } else {
      await playLines(resp.lines && resp.lines.length ? resp.lines : ['（他没有说话。）'],
        { name: c.name, role: c.role, hold: 160 });
    }

    const beforeFlags = Object.assign({}, S.flags);
    const proposed = resp.action && resp.action.type && resp.action.type !== 'none'
      ? WG.BRAIN.validateAction(id, resp.action.type, S)
      : null;

    if (demoMode && proposed) {
      demoMark('check', proposed.ok ? 'ok' : 'no', proposed.ok
        ? '通过：愧疚 ' + S.npc[id].guilt + ' ≥ 70 · 信任 ' + S.npc[id].trust + ' ≥ 32 · 怀表已出示'
        : '驳回：' + (proposed.reason || '条件不足'));
    }

    spend(2);

    const left = await runRules(id);

    if (proposed) {
      const executed = !!(proposed.ok && S.flags[proposed.effect] && !beforeFlags[proposed.effect]);
      pushActionLog({
        npc: id, npcName: c.name, type: proposed.type, label: proposed.label,
        ok: proposed.ok, reason: proposed.ok ? '' : proposed.reason,
        executed, fallback: false
      });
      if (demoMode) {
        demoMark('say', 'ok', '钥匙可以给我吗？');
        demoMark('exec', executed ? 'ok' : 'no', executed
          ? '已执行：qinKey = true，B 区钥匙进入证物栏'
          : '未执行：' + (proposed.ok ? '门槛状态未变化' : '校验未通过'));
      }
    } else {
      Object.keys(ACTION_FLAGS).forEach(k => {
        if (S.flags[k] && !beforeFlags[k]) {
          pushActionLog({
            npc: id, npcName: c.name, type: '', label: ACTION_FLAGS[k],
            ok: true, reason: '', executed: true, fallback: true
          });
          if (demoMode) {
            demoMark('say', 'ok', '钥匙可以给我吗？');
            demoMark('prop', 'ok', '提案：' + ACTION_FLAGS[k] + '（规则层补全）');
            demoMark('check', 'ok', '通过：门槛已满足，规则层直接放行');
            demoMark('exec', 'ok', '已执行（规则兜底）：' + ACTION_FLAGS[k]);
          }
        }
      });
    }
    if (significant) keyOff();
    save();
    return settleAfterAction(left);
  }

  function memoFor(a, text) {
    const map = {
      watch: '记录员提到了那块停摆的怀表',
      key: '记录员问起了库房钥匙',
      night: '记录员追问了那晚的时间',
      box: '记录员问起了海里的箱子',
      power: '记录员提到了那晚的断电',
      cam: '记录员追问了监控和门禁',
      brother: '记录员提到了家人和保密协议',
      tide: '记录员提到了潮汐计划',
      lin: '记录员问起了林栀',
      umbrella: '记录员提到了那把断骨的伞',
      su: '记录员问起了苏芮',
      alan: '记录员问起了阿岚',
      why: '记录员问起了动机'
    };
    const k = a.topics && a.topics[0];
    if (k === 'saw') return '记录员问我看见了什么';
    if (k === 'where') return '记录员问我在哪儿';
    if (k === 'who') return '记录员问还有谁在场';
    if (k && map[k]) return map[k];
    if (a.tactic === 'empathy') return '记录员试着理解我';
    if (a.tactic === 'pressure') return '记录员在逼我';
    if (a.tactic === 'accuse') return '记录员怀疑是我';
    if (a.tactic === 'silence') return '记录员一言不发地看着我';
    return '记录员问了一些无关紧要的话';
  }

  /* ---------------- 出示证物 ---------------- */
  const REPEAT_LINE = {
    qin: '（他把东西推回来。）这玩意儿，你已经给我看过了。',
    su: '（她没有再碰它。）同一件东西，说第二遍不会变成新的。',
    alan: '（他往后缩了缩。）我、我刚才说过了……'
  };

  /* 行动代号 → 实际解锁的标记，用于核对 NPC 决策是否真的执行 */
  const ACTION_FLAGS = {
    qinKey: '老秦交出 B 区钥匙',
    suPowerGiven: '苏芮交出断电记录单',
    suLock: '苏芮承认 B-07',
    suBox: '苏芮承认铁箱',
    alanLamp: '阿岚交出雾灯工单',
    alanBox: '阿岚说出海里的铁箱'
  };

  function pushActionLog(e) {
    S.actionLog = S.actionLog || [];
    S.actionLog.push(Object.assign({
      turn: S.turn, day: S.day, time: Math.round(S.time)
    }, e));
    if (S.actionLog.length > 12) S.actionLog.shift();
  }

  async function present(evId) {
    if (busy || !currentId || !WG.EVIDENCE[evId]) return;
    const id = currentId, c = WG.NPCS[id];
    const evKey = id + ':' + evId;
    const repeated = !!(S.shownEvidence && S.shownEvidence[evKey]);
    closeModal();
    busy = true;
    setControls(false);
    el.say.value = '';

    await speak('（你把' + WG.EVIDENCE[evId].name + '放在桌上，推了过去。）',
      { name: '沈砚', role: '证词科记录员', cls: 'record', hold: 200 });

    if (repeated) {
      await playLines([REPEAT_LINE[id] || '（他看了一眼，没有说话。）'],
        { name: c.name, role: c.role, hold: 420 });
      busy = false;
      setControls(true);
      return;
    }
    S.shownEvidence[evKey] = true;

    if (evId === 'watch' && id === 'qin') S.flags.presentedWatch = true;
    if (evId === 'power' && id === 'su') S.flags.powerSu = true;
    if (evId === 'log' && id === 'su') addClue('c4');

    const resp = WG.BRAIN.present(id, evId, S);
    const d = resp.d || {};
    const significant = Math.abs(d.t || 0) + Math.abs(d.g || 0) + Math.abs(d.a || 0) >= 4;
    if (significant) keyOn('这件证物可能影响结局');
    applyDelta(id, d);
    await playLines(resp.lines, { name: c.name, role: c.role, hold: 420 });

    spend(1);

    const left = await runRules(id);
    if (significant) keyOff();
    save();
    return settleAfterAction(left);
  }

  /* ---------------- NPC 自主规则 ---------------- */
  async function runRules(id) {
    const n = S.npc[id], f = S.flags;
    const c = WG.NPCS[id];
    const opt = { name: c.name, role: c.role, hold: 420 };
    let ruleKey = false;
    const markRule = () => {
      if (ruleKey) return;
      ruleKey = true;
      keyOn('证词出现关键变化');
    };
    const endRule = () => { if (ruleKey) keyOff(); };

    if (id === 'qin') {
      if (!f.qinKey && n.guilt >= 70 && n.trust >= 32 && f.presentedWatch) {
        markRule();
        f.qinKey = true;
        addEvidence('key');
        addEvidence('log');
        addClue('c2');
        addClue('c3');
        logEvent('老秦交出 B 区钥匙，承认 23:47 看见林栀');
        n.trust = clamp(n.trust + 10);
        renderStats();
        await playLines([
          '（他把手伸进裤腰，摸出一枚黄铜钥匙，放在桌上。）',
          '十一点四十七，我看见林丫头进了 B 区。',
          '她后头还跟着一个人。我没看清脸。',
          '可我看见了伞。黑伞，伞骨断了一根。',
          '我这表，就是那时候撞在门框上停的。',
          '我改了口供。我……我怕事。',
          '他们塞给我一个信封。没有落款，只盖着档案馆的收文章。',
          '钥匙你拿去吧。要是她还在里头，你快点儿。'
        ], opt);
        toast('B 区钥匙已到手', 'cyan');
      } else if (!f.qinKey && n.trust < 20 && !f.qinLeft) {
        markRule();
        f.qinLeft = true;
        logEvent('老秦离席（-4 小时）');
        spend(4);
        n.trust = 30; n.alert = 40;
        renderStats();
        WG.AUDIO.thud();
        await playLines([
          '（他把椅子往后一推，站了起来。）',
          '我啥也不知道。你们找别人问去吧。',
          '（门被带上，走廊里只剩下脚步声。）'
        ], opt);
        toast('老秦离开了审讯室（-4 小时）', 'alert');
        endRule();
        return true;
      }
    }

    if (id === 'su') {
      if (!f.suPowerGiven && n.trust >= 38) {
        markRule();
        f.suPowerGiven = true;
        addEvidence('power');
        await playLines([
          '（她翻开包，抽出一张打印纸，推到你面前。）',
          '供电局的报修回单。你自己看。',
          '我不是想帮你。我只是不想让人以为，那天黑是我弄的。'
        ], opt);
      }
      if (!f.suLock && n.trust >= 40 && f.powerSu) {
        markRule();
        f.suLock = true;
        logEvent('苏芮承认 23:52 二次刷卡与 B-07');
        addClue('c5');
        addClue('c6');
        addEvidence('log');
        await playLines([
          '（她闭上眼，很久。）',
          '我把她锁在 B-07 了。',
          '她回 B 区，是为了拿闸门检修记录——没有它，名单只是一张纸。',
          '她要把原件交给记者。我拦不住她。',
          '他们锁死闸门，是怕夜里赶工被查。',
          '上面让我处理掉她。电话那头只说了一句：处理干净。',
          '我下不了手，只想让她错过今晚。',
          '原件上有七名伤者，官方一个都没写。我弟弟也在里面。',
          '他少了一条腿。他们私下给钱，让我签保密协议——他的假腿、康复、房租，都靠那笔钱。',
          '签协议的不只我一个。我要是开口，他们就说我收了封口费。',
          '电是我拉的。',
          '我第一次刷卡，是跟着她进来的。',
          '23:52，我刷卡出来。B-07 的门一关上就落锁，里面没有把手。',
          '库房里有消防水箱。我想，她至少能喝到水。',
          '第二天一早，雾还没散。我没敢回去。'
        ], opt);
        toast('苏芮承认了：林栀在 B-07', 'cyan');
      }
      if (!f.suTear && n.alert >= 80 && !f.suLock) {
        markRule();
        f.suTear = true;
        let torn = null;
        if (S.evidence.includes('bag')) torn = 'bag';
        else if (S.evidence.includes('lamp')) torn = 'lamp';
        if (torn) S.evidence = S.evidence.filter(e => e !== torn);
        logEvent(torn ? '苏芮毁掉了一件证物（-2 小时）' : '苏芮中止了对话（-2 小时）');
        n.alert = 60;
        spend(2);
        renderStats();
        WG.AUDIO.thud();
        await playLines([
          '（她忽然伸手，把桌上的东西扫到地上。）',
          torn ? '这张纸，不该留在这儿。' : '今天就到这儿吧。我没什么好说的了。',
          '（她站起来，整理好围巾。）'
        ], opt);
        toast(torn ? '苏芮毁掉了一件证物（-2 小时）' : '苏芮中止了对话（-2 小时）', 'alert');
      }
      if (!f.suNda && n.trust >= 62) {
        markRule();
        f.suNda = true;
        logEvent('苏芮交出了保密协议');
        addClue('c9');
        addEvidence('nda');
        await playLines([
          '（她把一张复印纸推过来，指尖压在签名上。）',
          '你想看就看吧。反正它已经跟了我一年了。'
        ], opt);
      }
    }

    if (id === 'alan') {
      if (!f.alanLamp && n.trust >= 48) {
        markRule();
        f.alanLamp = true;
        logEvent('阿岚交出了雾灯维修工单');
        addEvidence('lamp');
        await playLines([
          '（他犹豫了一下，从包里摸出一张皱巴巴的单子。）',
          '这是我的工单。你看，二十二点十分到一点二十，我一直在桩子上。'
        ], opt);
      }
      if (!f.alanBox && n.trust >= 55) {
        markRule();
        f.alanBox = true;
        logEvent('阿岚说出海里的铁箱');
        addClue('c7');
        addClue('c8');
        await playLines([
          '（他忽然把头埋得很低。）',
          '那个箱子……我看见了。',
          '有个人把它推下海。很慢，像怕吵醒谁。',
          '我没看清脸。就看见一把伞，黑的，伞骨断了一根。'
        ], opt);
        toast('阿岚说出了海里的铁箱', 'cyan');
      }
    }
    if (f.qinKey && f.suLock && !f.finaleLogged) {
      f.finaleLogged = true;
      logEvent('终局解锁：可以提交证词报告');
    }
    endRule();
    return false;
  }

  /* ---------------- 弹层 ---------------- */
  function openModal(html, cls) {
    el.sheet.className = 'sheet' + (cls ? ' ' + cls : '');
    el.sheet.innerHTML = html;
    el.modal.classList.remove('hidden');
    const close = el.sheet.querySelector('.close');
    if (close) close.addEventListener('click', closeModal);
  }
  function closeModal(force) {
    if (!force && (el.sheet.querySelector('#finalInput') || el.sheet.classList.contains('day-mode'))) return;
    el.modal.classList.add('hidden');
  }

  function offlineHint() {
    const f = S.flags;
    if (!S.npc.qin.met) return '先从老秦开始。问他 23:47 在门房看见了什么，或直接出示怀表。';
    if (!f.qinKey && !f.qinLeft) {
      if (!f.presentedWatch) return '老秦对怀表很敏感。在证物里出示怀表，再问他表为什么停在 23:47。';
      return '老秦还在硬撑。试着共情他的处境，或问他改口供的事。';
    }
    if (!f.suLock) {
      if (f.qinLeft) return '老秦已经离席。改用苏芮：先问她 23:52 为什么又刷了一次卡。';
      return '去找苏芮，问她 23:52 的第二次刷卡，以及那份断电记录单。';
    }
    if (!f.alanBox) return '时间线还差阿岚。去码头找他，把信任养到 55，他自己会开口。';
    if (!f.suBox) return '阿岚的证词还能再钉一颗钉子：回苏芮那里，问她那晚在码头上搬过什么。';
    if (S.clues.length >= 5) return '证词链已经闭合。回枢纽去 B-07，或提交证词报告。';
    return '继续补齐线索：分别问三个人 23:47、23:49、23:52 在哪里。';
  }

  const TUTORIAL = [
    {
      ch: '01',
      kicker: 'CHAPTER I · 三个数字',
      title: '先读懂他身上的三个数字',
      lede: '证人由 AI 实时扮演。他听得懂你的问法，也记得你之前说过什么。',
      quote: '「审讯不是把话问出来，是把人问到愿意说。」',
      items: [
        ['信任', '他愿不愿意继续谈。共情、耐心、承认他的难处会让它上升；指责和威胁会让它掉。'],
        ['愧疚', '他心里那件没说出口的事有多重。愧疚越高，越容易在关键问题上失守。'],
        ['戒备', '他在计算风险。超过 70，他会起身、毁证，甚至中止这场审讯。']
      ],
      note: '每次数字变化，面板上会飘出 +n / -n。看到它，就说明这句话走对了或走错了。'
    },
    {
      ch: '02',
      kicker: 'CHAPTER II · 引导四步',
      title: '用一句话，把他推到正确的位置',
      lede: '左侧是三条问句提示，可以直接点，也可以按自己的说法写。不管用哪种，回答都由模型现场生成——没有标准答案。新手最常犯的错，是一上来就问「你干了什么」。先给退路，再问事实，最后亮出证据。',
      quote: '「先让他觉得安全，再让他觉得瞒不住。」',
      items: [
        ['① 问具体事实', '时间、地点、看见了谁。不要问「你知道什么」，要问「23:47 你在哪」。'],
        ['② 先共情再追问', '「我不会为难你」「你也不容易」——共情会抬高信任，压低戒备。'],
        ['③ 出示证物', '把怀表、断电单、工单推过去。证物比追问更容易击穿沉默。'],
        ['④ 指出矛盾', '把他的说法和时间线对上：「表停在 23:47，你却说没出过门。」']
      ],
      note: '每句话都会消耗 2 小时。说错话不只是浪费时间，还会让对方关上门。'
    },
    {
      ch: '03',
      kicker: 'CHAPTER III · 三把钥匙',
      title: '三个人，三种打开方式',
      lede: '他们有各自的裂缝。用同一种方式问三个人，只会得到三句「我不知道」。',
      quote: '「老秦怕丢饭碗，苏芮怕弟弟被这件事再伤一次，阿岚怕被报复。」',
      items: [
        ['老秦 · 愧疚', '他怕丢饭碗。开口先共情一句别让他警惕，然后出示怀表，愧疚一上来他就会交钥匙。'],
        ['苏芮 · 信任', '别指控她。先谈她弟弟和那份协议，把信任推到 40，再出示断电记录单。'],
        ['阿岚 · 信任', '他胆子小。先聊雾灯和工单，把信任养到 55，他自己会开口。']
      ],
      note: '每个人承认一次之后，都可能还有第二次。松口不是台词效果：模型提出交钥匙或交证物，规则层核对门槛后才会真的发生；记录簿第六节能看到每一次校验。'
    },
    {
      ch: '04',
      kicker: 'CHAPTER IV · 代价',
      title: '七十二小时，和一场会结束的审讯',
      lede: '时间是你唯一补不回来的东西。每一次开口、每一次出示，都会让它变少。',
      quote: '「记录员守则第二条：你记录的是别人，消耗的是自己。」',
      items: [
        ['发言 · 2 小时', '无论对方答不答，时间都会走。'],
        ['出示证物 · 1 小时', '证物用对了，能省下很多次追问。'],
        ['离席与毁证', '老秦被逼急会离席 −4 小时；苏芮戒备过高会毁掉一件证物 −2 小时。'],
        ['随时可查', '左侧问句只是提示，随时可以改成自己的说法；记录簿会记下关键进展；右上「提示」会让 AI 给出下一步。']
      ],
      note: '你的目标只有一个：在结案前找到林栀。三天结束、或者提前提交报告，都会抵达结局。'
    }
  ];

  let tutoPage = 0;

  function showTutorial() {
    if (!S || S.ended) return;
    tutoPage = 0;
    paintTutorial(0);
  }

  function paintTutorial(dir) {
    const p = TUTORIAL[tutoPage];
    const last = tutoPage === TUTORIAL.length - 1;
    const flip = dir ? (dir > 0 ? ' flip-next' : ' flip-prev') : '';
    const folio = String(tutoPage + 1).padStart(2, '0') + ' / ' +
      String(TUTORIAL.length).padStart(2, '0');
    openModal(
      '<button class="close" aria-label="关闭教程">×</button>' +
      '<div class="book' + flip + '">' +
        '<div class="book-coverhead"><span>雾港市档案馆 · ARCHIVE 07</span><b>证人审讯手册</b></div>' +
        '<div class="book-spine"></div>' +
        '<div class="book-page left">' +
          '<p class="bp-kicker">FIELD NOTES · 雾港市档案馆</p>' +
          '<div class="bp-chapter">' + p.ch + '</div>' +
          '<p class="bp-kicker2">' + p.kicker + '</p>' +
          '<h3>' + p.title + '</h3>' +
          '<p class="bp-lede">' + p.lede + '</p>' +
          '<p class="bp-quote">' + p.quote + '</p>' +
          '<div class="bp-stamp">内部<br>培训</div>' +
          '<button class="book-turn prev" id="bookPrev" aria-label="上一页" title="上一页"' +
            (tutoPage === 0 ? ' disabled' : '') + '>‹</button>' +
        '</div>' +
        '<div class="book-page right">' +
          '<div class="bp-items">' + p.items.map(([t, d]) =>
            '<div class="bp-item"><b>' + t + '</b><span>' + d + '</span></div>').join('') +
          '</div>' +
          '<p class="bp-note">' + p.note + '</p>' +
          (last
            ? '<button class="book-start" id="bookNext">开始审讯<span>→</span></button>'
            : '<button class="book-turn next" id="bookNext" aria-label="下一页" title="下一页">›</button>') +
        '</div>' +
        '<span class="book-folio">' + folio + '</span>' +
        '<div class="book-stack"></div>' +
      '</div>',
      'book-mode'
    );
    $('#bookPrev').addEventListener('click', () => {
      if (tutoPage > 0) { tutoPage--; paintTutorial(-1); }
    });
    $('#bookNext').addEventListener('click', () => {
      if (tutoPage < TUTORIAL.length - 1) { tutoPage++; paintTutorial(1); }
      else closeModal(true);
    });
  }

  function showHint() {
    if (!S || S.ended) return;
    const local = offlineHint();
    openModal(
      '<button class="close">×</button>' +
      '<div class="hint-kicker">GUIDANCE · 下一步</div>' +
      '<h3>不知道该问什么？</h3>' +
      '<div class="hint-local">' + local + '</div>' +
      '<div class="hint-ai" id="hintAi">AI 正在根据当前记录分析……</div>' +
      '<p class="hint-tip">提示只基于你已掌握的线索，不会直接说出结局。</p>',
      'hint-mode'
    );
    WG.BRAIN.hint(S, local).then(text => {
      const node = document.getElementById('hintAi');
      if (!node) return;
      node.textContent = text || 'AI 暂时没有回应，先按上面的本地建议行动。';
      node.classList.toggle('fallback', !text);
    });
  }

  function showNotebook(focus) {
    const f = S.flags;
    const hoursLeft = Math.max(0, Math.round(S.time));

    const objs = WG.OBJECTIVES.map(o => {
      const done = !!f[o.id];
      return '<div class="nb-check' + (done ? ' done' : '') + '">' +
        '<span class="nb-box">' + (done ? '✓' : '') + '</span>' +
        '<span class="nb-ct">' + o.text + '</span>' +
        '<span class="nb-cs">' + (done ? '已办' : '未办') + '</span>' +
        '</div>';
    }).join('');

    const clues = S.clues.length
      ? S.clues.map((id, i) =>
          '<li><i>' + String(i + 1).padStart(2, '0') + '</i>' + WG.CLUES[id] + '</li>').join('')
      : '<li class="nb-empty">（还没有记下任何线索。去问他们。）</li>';

    const wits = Object.keys(WG.NPCS).map(id => {
      const c = WG.NPCS[id];
      const n = S.npc[id];
      const mems = WG.MEMORY.preview(id, S);
      const mem = mems.length
        ? mems.slice(-3).map(x => '<li>' + x + '</li>').join('')
        : '<li>（还没有交谈记录）</li>';
      return '<div class="nb-wit">' +
        '<div class="nb-wit-h">' +
          '<b>' + c.name + '</b>' +
          '<span>' + c.role + '</span>' +
          '<i class="' + (n.met ? 'on' : '') + '">' + (n.met ? '已接触' : '未接触') + '</i>' +
        '</div>' +
        '<div class="nb-wit-s">信任 <b>' + n.trust + '</b><s>/</s> 愧疚 <b>' + n.guilt + '</b><s>/</s> 戒备 <b>' + n.alert + '</b></div>' +
        '<ul class="nb-mem">' + mem + '</ul>' +
      '</div>';
    }).join('');

    const profiles = Object.keys(WG.NPCS).map(id => {
      const c = WG.NPCS[id];
      return '<div class="nb-prof">' +
        '<div class="nb-prof-h"><b>' + c.name + '</b><span>' + c.role + '</span></div>' +
        '<p><em>习惯</em>' + c.habit + '</p>' +
        '<p><em>可疑</em>' + c.suspect + '</p>' +
      '</div>';
    }).join('');

    const evs = S.evidence.length
      ? S.evidence.map((id, i) =>
          '<span class="nb-ev"><i>' + (i + 1) + '</i>' + WG.EVIDENCE[id].name + '</span>').join('')
      : '<span class="nb-empty">（无）</span>';

    const events = (S.events || []).slice(-4).reverse().map(e =>
      '<li><i>第' + e.d + '日 · 剩' + e.h + 'h</i>' + e.text + '</li>').join('')
      || '<li class="nb-empty">（还没有关键记录）</li>';

    const run = '<div class="nb-run"><span>雾港市档案馆 · 证词科</span><span>WG-11-17</span></div>';

    const acts = (S.actionLog || []).slice(-6).reverse().map(x => {
      const state = x.fallback
        ? '规则兜底 · 已执行'
        : (x.ok
          ? (x.executed ? '校验通过 · 已执行' : '校验通过 · 待执行')
          : '校验驳回 · ' + (x.reason || '条件不足'));
      return '<li class="nb-act ' + (x.executed ? 'ok' : (x.ok ? 'wait' : 'no')) + '">' +
        '<i>' + x.npcName + '</i>' +
        '<b>' + (x.label || x.type) + '</b>' +
        '<span>' + state + '</span>' +
        '</li>';
    }).join('') || '<li class="nb-empty">（还没有行为决策记录）</li>';

    const sect = (num, id, title, en, inner) =>
      '<section class="nb-sec" id="sec-' + id + '">' +
        '<h4><em>' + num + '</em>' + title + '<span>' + en + '</span></h4>' +
        inner +
      '</section>';

    const secOv =
      '<section class="nb-sec nb-first" id="sec-ov">' +
        '<header class="nb-head">' +
          '<div class="nb-org">雾港市档案馆 · 证词科</div>' +
          '<h3 class="nb-title">证词记录簿</h3>' +
          '<div class="nb-stamp">在查</div>' +
          '<div class="nb-no">卷宗 WG-11-17 ｜ 存档正本</div>' +
        '</header>' +
        '<div class="nb-meta">' +
          '<div><span>案由</span><b>外港码头失踪案</b></div>' +
          '<div><span>记录员</span><b>沈砚</b></div>' +
          '<div><span>距结案</span><b>' + hoursLeft + ' 小时</b></div>' +
        '</div>' +
        '<div class="nb-sum">' + WG.CASE.tagline + '</div>' +
        '<div class="nb-goal">主目标 · 在结案前找到林栀，并让证词无法被压下</div>' +
        '<h4><em>一</em>待办事项<span>CHECKLIST</span></h4>' +
        '<div class="nb-checks">' + objs + '</div>' +
        '<h4 class="nb-gap"><em>二</em>关键记录<span>LOG</span></h4>' +
        '<ul class="nb-events">' + events + '</ul>' +
      '</section>';

    const tabs = [
      ['ov', '总览', 0],
      ['clues', '线索', S.clues.length],
      ['prof', '人物', 0],
      ['wit', '证人', 0],
      ['act', '行为', (S.actionLog || []).length],
      ['ev', '证物', S.evidence.length]
    ].map((t, i) =>
      '<button type="button" data-t="' + t[0] + '"' + (i === 0 ? ' class="on"' : '') + '>' +
        t[1] + (t[2] ? '<i>' + t[2] + '</i>' : '') +
      '</button>').join('');

    openModal(
      '<button class="close nb-close">×</button>' +
      '<div class="nb-board">' +
        '<div class="nb-clip"><span></span></div>' +
        '<nav class="nb-tabs" id="nbTabs">' + tabs + '</nav>' +
        '<div class="nb-paper">' +
          '<div class="nb-scroll" id="nbScroll">' +
            run +
            secOv +
            sect('三', 'clues', '线索登记', 'CLUES', '<ol class="nb-lines">' + clues + '</ol>') +
            sect('四', 'prof', '人物侧写', 'PROFILES', profiles) +
            sect('五', 'wit', '证人记忆', 'WITNESSES', wits) +
            sect('六', 'act', 'AI 行为校验', 'AGENT LOG',
              '<ul class="nb-acts">' + acts + '</ul>' +
              '<div class="nb-sum">模型提出行动，规则层核对门槛后执行；未提案时由规则兜底，并在此标注。</div>') +
            sect('七', 'ev', '随附证物', 'EXHIBITS',
              '<div class="nb-evs">' + evs + '</div>' +
              '<div class="nb-sum">备注：证物随卷附送，出示前须在记录簿登记。</div>' +
              '<div class="nb-sign"><span>记录员签名：<b>沈砚</b></span><span>11 月 17 日</span></div>') +
          '</div>' +
        '</div>' +
      '</div>',
      'nb-mode'
    );

    const scroller = el.sheet.querySelector('#nbScroll');
    const tabBtns = Array.from(el.sheet.querySelectorAll('#nbTabs button'));
    const secs = tabBtns.map(b => el.sheet.querySelector('#sec-' + b.dataset.t));
    let ticking = 0;

    function syncTab() {
      const y = scroller.scrollTop + 20;
      let idx = 0;
      secs.forEach((s, i) => { if (s && s.offsetTop <= y) idx = i; });
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) idx = secs.length - 1;
      tabBtns.forEach((b, i) => b.classList.toggle('on', i === idx));
    }

    scroller.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = requestAnimationFrame(() => { ticking = 0; syncTab(); });
    });

    tabBtns.forEach((b, i) => {
      b.addEventListener('click', () => {
        const target = secs[i];
        if (!target) return;
        tabBtns.forEach(x => x.classList.remove('on'));
        b.classList.add('on');
        scroller.scrollTo({ top: Math.max(0, target.offsetTop - 6), behavior: 'smooth' });
      });
    });

    syncTab();

    if (focus) {
      const i = tabBtns.findIndex(b => b.dataset.t === focus);
      if (i >= 0 && secs[i]) {
        scroller.scrollTop = Math.max(0, secs[i].offsetTop - 6);
        tabBtns.forEach((b, j) => b.classList.toggle('on', j === i));
      }
    }
  }

  function showEvidence(presentMode) {
    const inTrial = !!currentId;
    const list = S.evidence.map((id, i) => {
      const e = WG.EVIDENCE[id];
      return '<div class="pocket">' +
        '<div class="slip">' +
          '<div class="slip-body">' +
            '<div class="slip-photo"><img src="' + e.img + '" alt=""></div>' +
            '<div class="slip-text">' +
              '<div class="slip-no">EXHIBIT ' + String(i + 1).padStart(2, '0') + '</div>' +
              '<div class="slip-name">' + e.name + '</div>' +
              '<div class="slip-desc">' + e.desc + '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="pocket-front">' +
          (inTrial ? '<button class="ev-btn" data-ev="' + id + '">出示</button>' : '') +
        '</div>' +
      '</div>';
    }).join('') || '<p>你手里还没有证物。</p>';

    openModal(
      '<button class="close">×</button>' +
      '<h3>证物</h3>' +
      '<p class="sub">' + (inTrial ? '选择一件，放在桌上。审讯会消耗 1 小时。' : '回到审讯室后才能出示。') + '</p>' +
      '<div class="pocket-list">' + list + '</div>',
      'ev-mode'
    );

    if (inTrial) {
      el.sheet.querySelectorAll('button[data-ev]').forEach(b => {
        b.addEventListener('click', () => present(b.dataset.ev));
      });
    }
  }

  function showSound() {
    WG.AUDIO.start();
    const muted = WG.AUDIO.isMuted();
    const tts = WG.AUDIO.isVoiceEnabled();
    const zh = WG.AUDIO.hasChineseVoice();
    openModal(
      '<button class="close">×</button>' +
      '<h3>声音</h3>' +
      '<p class="sub">全部由浏览器实时合成，不加载任何音频文件</p>' +
      '<div class="entry"><div class="et">环境音与音效</div>' +
      '<div class="ed">雨、港口底噪、雾号、线索提示音。当前：' + (muted ? '关闭' : '开启') + '。</div>' +
      '<button id="tgMaster">' + (muted ? '开启' : '关闭') + '</button></div>' +
      '<div class="entry"><div class="et">角色朗读</div>' +
      '<div class="ed">用系统中文语音读出证人的台词：老秦低哑、苏芮平稳、阿岚偏快。' +
      (zh ? '' : ' 未检测到中文语音包，将只保留每个角色不同的气声。') + '</div>' +
      '<button id="tgTts"' + (zh ? '' : ' disabled') + '>' + (tts ? '关闭朗读' : '开启朗读') + '</button></div>' +
      '<p style="margin-top:18px;color:#8ea5a9;font-size:12.5px;letter-spacing:.04em">朗读时点击画面可跳过当前这句。角色气声始终随打字机播放。</p>'
    );
    $('#tgMaster').addEventListener('click', () => {
      WG.AUDIO.toggle();
      updateHUD();
      showSound();
    });
    $('#tgTts').addEventListener('click', () => {
      const on = WG.AUDIO.setVoiceEnabled(!WG.AUDIO.isVoiceEnabled());
      if (on) WG.AUDIO.speak('qin', '问吧。我这把老骨头，熬不了几个通宵。');
      showSound();
    });
  }

  function engineLabel() {
    if (!WG.AI.ready()) return '本地演示模式';
    return WG.AI.status().proxyUp ? '大模型（本地代理）' : '大模型（直连）';
  }

  async function showSettings() {
    await WG.AI.checkProxy();
    const cfg = WG.AI.cfg;
    const st = WG.AI.status();
    const modeText = st.serverKey
      ? '大模型（本地代理 · 服务端密钥）'
      : (cfg.key ? '大模型（本地代理 · 浏览器密钥）' : '未接入模型');
    const proxyText = st.proxyUp
      ? (st.serverKey
        ? '本地代理已连接，密钥来自 config.json 或环境变量，下面的 BASE / KEY 会被忽略。'
        : '本地代理已连接。密钥可填在下方，经本机转发到上游，不再受浏览器 CORS 限制。')
      : '未检测到本地代理。请改用 python server.py 启动；直连上游可能被 CORS 拦截。';
    openModal(
      '<button class="close">×</button>' +
      '<h3>AI 设置</h3>' +
      '<p class="sub">通过本地代理接入任意 OpenAI 兼容接口。密钥可放服务端，也可只存在本机浏览器。</p>' +
      '<div class="entry" style="margin-bottom:22px">' +
      '<div class="et">当前引擎：' + modeText + '</div>' +
      '<div class="ed">' + proxyText + '</div>' +
      '</div>' +
      '<div class="field"><label>BASE URL</label><input id="cfgBase" value="' + cfg.base + '"></div>' +
      '<div class="field"><label>API KEY</label><input id="cfgKey" type="password" value="' + cfg.key + '" placeholder="sk-..."></div>' +
      '<div class="field"><label>MODEL</label><input id="cfgModel" value="' + cfg.model + '"></div>' +
      '<div class="field"><small>启动：python server.py ｜ 密钥也可写入 config.json（已加入 .gitignore）<br>' +
      '魔搭：https://api-inference.modelscope.cn/v1 ｜ DeepSeek：https://api.deepseek.com/v1</small></div>' +
      '<div class="modal-actions">' +
      '<button id="aiClear">清空本机密钥</button>' +
      '<button id="aiTest">测试连接</button>' +
      '<button id="aiSave" class="primary">保存</button>' +
      '</div>'
    );

    $('#aiClear').addEventListener('click', () => {
      WG.AI.save({ key: '' });
      updateHUD();
      toast('已清除密钥，将走本地演示台词', 'alert');
      showSettings();
    });
    $('#aiTest').addEventListener('click', async () => {
      const btn = $('#aiTest');
      btn.textContent = '连接中…'; btn.disabled = true;
      WG.AI.save({ base: $('#cfgBase').value.trim(), key: $('#cfgKey').value.trim(), model: $('#cfgModel').value.trim() });
      try {
        const r = await WG.AI.chat([{ role: 'user', content: '只回复两个字：在。' }], 0.2, 12);
        toast('连接成功：' + (r || '').slice(0, 12), 'cyan');
      } catch (e) {
        toast('连接失败：' + e.message.slice(0, 48), 'alert');
      }
      btn.textContent = '测试连接'; btn.disabled = false;
    });
    $('#aiSave').addEventListener('click', () => {
      WG.AI.save({ base: $('#cfgBase').value.trim(), key: $('#cfgKey').value.trim(), model: $('#cfgModel').value.trim() });
      updateHUD();
      toast(WG.AI.ready() ? '已启用大模型 NPC' : '未接入模型，NPC 不会作答', WG.AI.ready() ? 'cyan' : 'alert');
      closeModal();
    });
  }

  function showAchievements() {
    const got = achvStore();
    const keys = achvKeys();
    const count = keys.filter(k => got[k]).length;
    const rows = keys.map(k => {
      const end = WG.ENDINGS[k] || {};
      const a = end.achv || { grade: '?', note: '' };
      const on = !!got[k];
      return '<div class="achv-row' + (on ? ' on' : '') + '">' +
        '<span class="medal">' + (on ? a.grade : '?') + '</span>' +
        '<div class="info"><b>' + (end.title || '未解锁') + '</b>' +
        '<span>' + (on ? a.note : '达成这个结局后解锁。') + '</span></div>' +
        '<i>' + (on ? '已达成' : '未达成') + '</i>' +
      '</div>';
    }).join('');
    openModal(
      '<button class="close">×</button>' +
      '<h3>结局成就</h3>' +
      '<p class="sub">ENDING COLLECTION · ' + count + ' / ' + keys.length + '</p>' +
      '<div class="achv-list">' + rows + '</div>' +
      '<p class="achv-tip">' + (count === keys.length
        ? '四个结局全部收集。雾港的每一场雾，你都走完了。'
        : '结局进度会保存在本机浏览器里。换一个选择，也许会看到另一场雾。') + '</p>'
    );
  }

  function showLoad() {
    const s = readSave();
    if (!s) {
      openModal(
        '<button class="close">×</button>' +
        '<h3>加载审讯</h3>' +
        '<p class="sub">LOCAL ARCHIVE</p>' +
        '<p>没有可加载的审讯记录。开始一次新的审讯吧。</p>' +
        '<div class="modal-actions"><button id="loadNew" class="primary">新审讯</button></div>'
      );
      $('#loadNew').addEventListener('click', () => { closeModal(true); confirmNewGame(); });
      return;
    }
    const met = Object.keys(s.npc || {}).filter(k => s.npc[k].met).length;
    const ended = !!s.ended;
    openModal(
      '<button class="close">×</button>' +
      '<h3>加载审讯</h3>' +
      '<p class="sub">LOCAL ARCHIVE · 自动存档</p>' +
      '<div class="entry">' +
        '<div class="et">' + (ended ? '已结案' : '审讯中') + ' · ' + saveTimeLabel() + '</div>' +
        '<div class="ed">剩余 ' + Math.round(s.time || 0) + ' 小时 ｜ 线索 ' + (s.clues || []).length +
          ' / ' + Object.keys(WG.CLUES).length + ' ｜ 证物 ' + (s.evidence || []).length + ' 件 ｜ 证人 ' + met + ' / 3 已接触</div>' +
        '<div class="ed">' + (ended ? '这份记录已经结束，无法继续审讯。' : '加载后回到档案馆 B 区的枢纽。') + '</div>' +
      '</div>' +
      '<div class="modal-actions">' +
        '<button id="loadCancel">取消</button>' +
        (ended ? '<button id="loadNew" class="primary">新审讯</button>'
               : '<button id="loadGo" class="primary">加载</button>') +
      '</div>'
    );
    $('#loadCancel').addEventListener('click', () => closeModal(true));
    if (ended) $('#loadNew').addEventListener('click', () => { closeModal(true); confirmNewGame(); });
    else $('#loadGo').addEventListener('click', () => { closeModal(true); loadGame(); });
  }

  function showTitleSettings() {
    const muted = WG.AUDIO.isMuted();
    const voice = WG.AUDIO.isVoiceEnabled();
    openModal(
      '<button class="close">×</button>' +
      '<h3>设置</h3>' +
      '<p class="sub">SETTINGS · 仅保存在本机</p>' +
      '<div class="entry"><div class="et">声音与朗读</div>' +
      '<div class="ed">环境音' + (muted ? '关闭' : '开启') + '，角色朗读' + (voice ? '开启' : '关闭') + '。</div>' +
      '<button id="setSound">调整</button></div>' +
      '<div class="entry"><div class="et">AI 引擎</div>' +
      '<div class="ed">当前：' + engineLabel() + '。</div>' +
      '<button id="setAi">调整</button></div>' +
      '<div class="entry"><div class="et">结局成就</div>' +
      '<div class="ed">已收集 ' + achvLabel() + ' 个结局。</div>' +
      '<button id="setAchv">查看</button></div>'
    );
    $('#setSound').addEventListener('click', showSound);
    $('#setAi').addEventListener('click', showSettings);
    $('#setAchv').addEventListener('click', showAchievements);
  }

  function showAbout() {
    openModal(
      '<button class="close">×</button>' +
      '<h3>关于《雾港证词》</h3>' +
      '<p class="sub">AI NPC 驱动的审讯视觉小说 · 原型 v0.1</p>' +
      '<p>近未来海港城市「雾港」。十天前海堤决口，官方说六人死亡、无人受伤；林栀手里的原件却有六名死者、七名伤者，闸门还是被人从内侧锁死的。三天后市府就要召开结案发布会。市警察局档案馆证词科的记录员沈砚，在警力被事故占满的当口被临时推上审讯席。失踪的是他的大学师姐林栀——只有七十二小时和三间没有窗的审讯室。</p>' +
      '<h4>你可以做什么</h4>' +
      '<ul>' +
      '<li><b>自由输入</b>：没有选项树。你想问什么，就打什么。</li>' +
      '<li><b>出示证物</b>：把怀表、断电单、门禁日志放在桌上，看他们怎么反应。</li>' +
      '<li><b>观察状态</b>：信任、愧疚、戒备会实时改变。他们只在特定状态下松口。</li>' +
      '<li><b>承担后果</b>：NPC 会自己行动——离席、毁证、或者主动开口。</li>' +
      '</ul>' +
      '<h4>AI 是怎么参与的</h4>' +
      '<p>NPC 不是“什么都能聊”的聊天机器人，而是带着秘密、被规则约束的证人。</p>' +
      '<h5>三 Agent 流水线</h5>' +
      '<p class="tech-flow">检索 Agent　→　生成 Agent　→　校验 Agent</p>' +
      '<ol class="tech-list">' +
      '<li><b>检索 Agent</b>：把玩家的问题拆成话题，逐条检查知识图——这个证人是否知道、信任/愧疚/戒备是否够、证物是否已出示。只把本轮允许说的节点交给模型；未解锁的秘密不进入提示词。</li>' +
      '<li><b>生成 Agent</b>：模型只根据允许的事实和记忆组织台词，负责语气、停顿、谎话和动作，不负责补设定；同时提出本轮行动——交钥匙、交证物、承认关键事实。</li>' +
      '<li><b>校验 Agent</b>：硬秘密（黑伞、B-07、铁箱、伤者名单）连“什么黑伞？”这种否认式复述都会被拦下；软线索允许自然否认。流式输出边生成边守，越界立即替换为角色化的安全台词；校验失败时，数值变化也回退到离线规则。行动同样要过门槛校验，不通过只保留对话。</li>' +
      '</ol>' +
      '<h5>行为闭环</h5>' +
      '<p>台词里的松口不是装饰。模型每轮提出一个行动，规则层重新核对信任、愧疚、前置证物与是否已经发生：通过才真正发放钥匙或证物、解锁或锁死分支；驳回则记录原因，不推进剧情。记录簿第六节「AI 行为校验」会列出每次提案、校验结果与是否执行。</p>' +
      '<h5>记忆代谢</h5>' +
      '<p>每段记忆有话题、分区、置信度、细节等级和回合数。他反复转述同一件事，会越来越确信，细节却越来越少；久远的记忆只剩大概。秘密按分区保存，未解锁的分区不会进入提示词。</p>' +
      '<blockquote class="tech-quote">第一次：「23:47，林栀进了 B 区，她叫我秦叔。」<br>第三次：「23:47，林栀进了 B 区……她好像叫了我一声。」<br>更久之后：「那晚林栀来过。」</blockquote>' +
      '<p>记录簿显示的是玩家听到过的版本，不是 NPC 脑内的衰减版本；旧存档里的字符串记忆会在读档时自动归一化。</p>' +
      '<h5>后台反思</h5>' +
      '<p>每轮结束后先写入一条本地反思，保证下一轮立刻可用；后台再让模型生成更贴角色的版本，6 秒超时，含秘密关键词就丢弃。下一轮提示词会带上这条「内心余波」。</p>' +
      '<p class="tech-note">没有密钥时，离线大脑接管；所有剧情、问法和结局仍然可玩。每轮的检索/校验记录保存在 <code>agentTrace</code>，可在控制台查看。</p>' +
      '<p style="margin-top:18px;color:#8ea5a9">按 Esc 关闭。建议横屏、戴耳机。</p>'
    );
  }

  /* ---------------- 终局 ---------------- */
  async function startFinale() {
    if (busy) return;
    busy = true;
    WG.AUDIO.setScene('ending');
    el.hub.classList.remove('show');
    el.dialogue.classList.add('show');
    setControls(false);
    if (el.chips) el.chips.innerHTML = '';
    el.stats.classList.remove('show');
    hideSprite();
    el.bg.classList.add('dim');
    hud(false);
    el.nameplate.style.display = 'none';

    await playLines([
      '你带着钥匙去了 B 区。走廊尽头的门牌写着 B-07，漆掉了一半。',
      '锁孔里全是锈。钥匙转了两圈才咬住。',
      '门开的时候，先出来的是灰。',
      '然后是她的声音：「……沈砚？」',
      '（她眯起眼睛确认了一会儿，才把肩膀松下来。）'
    ], { cls: 'narration', hold: 520 });

    const opt = { name: '林栀', role: '失踪者 · 28', hold: 420 };
    await playLines([
      '（她靠着墙坐起来，把外套裹紧了一点。）',
      '名单在我内衬里。别弄湿。',
      '（她看了看你手里的记录簿。）',
      '你记录了所有人。那你自己的证词呢？'
    ], opt);

    openFinalQuestion();
  }

  function openFinalQuestion() {
    openModal(
      '<h3>最后一份证词</h3>' +
      '<p class="sub">林栀在等你回答。你可以自己写，也可以直接选一句。</p>' +
      '<p style="font-family:var(--serif);font-size:17px;line-height:2;color:#e4eeeb">「三天里你记录了所有人的话。现在轮到你——<br>失踪前一晚，我给你打过两个电话。<br>你为什么不接？」</p>' +
      '<div class="field" style="margin-top:18px">' +
      '<textarea id="finalInput" placeholder="写下来。或者只说一句。" maxlength="120"></textarea>' +
      '<small>你的回答会被交给林栀，也会写进结局。</small>' +
      '</div>' +
      '<div class="final-presets">' +
      '<button data-say="我来晚了。但我把他们的证词都带出来了。">我来晚了。但我把他们的证词都带出来了。</button>' +
      '<button data-say="我本可以更早开门。这句话我会写进报告。">我本可以更早开门。这句话我会写进报告。</button>' +
      '<button data-say="我需要一个答案，但不是用另一个谎言去换。">我需要一个答案，但不是用另一个谎言去换。</button>' +
      '</div>' +
      '<div class="modal-actions"><button id="finalGo" class="primary">记录并结束</button></div>'
    );
    const input = $('#finalInput');
    if (input) setTimeout(() => input.focus(), 120);
    const finish = async (say) => {
      const text = (say || (input ? input.value : '')).trim();
      if (!text) { if (input) input.focus(); return; }
      const btn = $('#finalGo');
      if (btn) { btn.disabled = true; btn.textContent = '记录中…'; }
      S.finalAnswer = text;
      S.epilogue = await WG.BRAIN.finalAnswer(text, S);
      closeModal(true);
      const key = (S.flags.qinKey && S.flags.suLock && S.flags.alanBox && S.flags.suBox) ? 'dawn' : 'late';
      ending(key);
    };
    if ($('#finalGo')) $('#finalGo').addEventListener('click', () => finish());
    document.querySelectorAll('.final-presets button').forEach(b => {
      b.addEventListener('click', () => finish(b.dataset.say));
    });
  }

  /* ---------------- 提交报告 ---------------- */
  function confirmSubmit() {
    const f = S.flags;
    const missing = [];
    if (!f.qinKey) missing.push('B 区钥匙');
    if (!f.suLock) missing.push('林栀被锁的位置');
    if (!f.alanBox) missing.push('海里的铁箱');
    if (!f.suBox) missing.push('推箱的人');
    const ready = !missing.length;
    openModal(
      '<h3>提交证词报告</h3>' +
      '<p class="sub">结案后无法继续审讯。</p>' +
      '<p>目前掌握 ' + S.clues.length + ' 条线索、' + S.evidence.length + ' 件证物。</p>' +
      (ready
        ? '<p style="color:#e9b276;letter-spacing:.06em">证据链已经闭合。确定不亲自去 B-07 看一眼？</p>'
        : '<p style="color:#d07468;letter-spacing:.06em">证词链还缺：<b>' + missing.join('、') + '</b>。现在提交，只能得到不完整的结局。</p>') +
      '<div class="modal-actions">' +
      '<button id="closeM">继续审讯</button>' +
      '<button id="doSubmit" class="primary">提交</button>' +
      '</div>'
    );
    $('#closeM').addEventListener('click', closeModal);
    $('#doSubmit').addEventListener('click', () => { closeModal(); ending('report'); });
  }

  /* ---------------- 结局 ---------------- */
  function ending(key, epilogue) {
    if (S.ended && key !== 'report') return;
    S.ended = true;
    keyHold = 0;
    el.dialogue.classList.remove('key');
    save();
    el.hub.classList.remove('show');
    el.dialogue.classList.remove('show');
    el.stats.classList.remove('show');
    hud(false);
    hideSprite();
    WG.AUDIO.cancelSpeech();
    WG.AUDIO.setScene('ending');
    WG.AUDIO.clue();
    const e = WG.ENDINGS[key] || WG.ENDINGS.fog;
    const hoursLeft = Math.max(0, Math.round(S.time));
    const f = S.flags;
    let body = e.body.slice();
    if (key === 'fog') {
      if (f.suLock) {
        body = e.bodyKnown.slice();
        body[0] = f.qinKey
          ? '第七十二个小时结束的时候，你手里已经有了钥匙，也知道她在 B-07。'
          : '第七十二个小时结束的时候，你知道她在 B-07，钥匙却还挂在老秦腰上。';
      } else if (f.qinKey) {
        body = e.bodyKeyOnly.slice();
      }
    } else if (key === 'report' && (f.qinKey || f.suLock)) {
      body = e.bodyKnown.slice();
      body[1] = (f.qinKey && f.suLock)
        ? '钥匙在你口袋里，B-07 的门牌号写在最后一页。'
        : (f.suLock
          ? '你知道 B-07 这个门牌号，却没有能打开它的钥匙。'
          : '钥匙在你口袋里，可你始终没问出那扇门。');
    }
    if (key === 'late' && !f.suBox) {
      body.splice(body.length - 1, 0, '三号泊位底下的铁箱，始终没有人去打捞。');
    }

    const isNew = unlockAchv(key);
    const got = achvStore();
    const keys = achvKeys();
    const count = keys.filter(k => got[k]).length;
    const cells = keys.map(k => {
      const end = WG.ENDINGS[k] || {};
      const a = end.achv || { grade: '?' };
      const on = !!got[k];
      return '<div class="achv-cell' + (on ? ' on' : '') + '">' +
        '<i>' + (on ? a.grade : '?') + '</i>' +
        '<span>' + (on ? end.title : '未解锁') + '</span>' +
        '</div>';
    }).join('');
    const achvBlock =
      '<div class="achv-block">' +
        '<div class="achv-top"><span>结局成就</span><b>' + count + ' / ' + keys.length + '</b></div>' +
        '<div class="achv-grid">' + cells + '</div>' +
        (isNew ? '<p class="achv-new">◈ 新成就解锁 · ' + e.title + '</p>' : '') +
      '</div>';

    let finalBlock = '';
    if (S.finalAnswer) {
      finalBlock =
        '<div class="entry" style="margin:26px 0 8px;border-color:rgba(233,178,118,.28)">' +
        '<div class="et">你的证词</div>' +
        '<div class="ed">「' + esc(S.finalAnswer) + '」</div>' +
        '</div>' +
        '<div class="entry" style="border-color:rgba(127,210,210,.25)">' +
        '<div class="et">林栀</div>' +
        '<div class="ed">' + esc(S.epilogue).replace(/\n/g, '<br>') + '</div>' +
        '</div>';
    }

    el.endingInner.innerHTML =
      '<p class="ending-kicker">CASE CLOSED · ' + (key === 'fog' ? '72 小时耗尽' : '结案日') + '</p>' +
      '<h2 class="ending-title">' + e.title + '</h2>' +
      '<p class="ending-grade">' + e.grade + '</p>' +
      '<div class="ending-body">' + body.map(p => '<p>' + p + '</p>').join('') + '</div>' +
      finalBlock +
      '<div class="ending-stats">' +
      '<div><span>剩余时间</span><b>' + hoursLeft + ' h</b></div>' +
      '<div><span>线索</span><b>' + S.clues.length + ' / ' + Object.keys(WG.CLUES).length + '</b></div>' +
      '<div><span>证物</span><b>' + S.evidence.length + '</b></div>' +
      '<div><span>引擎</span><b style="font-size:15px">' + (WG.AI.ready() ? 'LLM' : '本地演示') + '</b></div>' +
      '</div>' +
      achvBlock +
      '<div class="ending-actions">' +
      '<button class="btn-primary" id="againBtn">再来一次</button>' +
      '<button class="btn-ghost" id="titleBtn">返回标题</button>' +
      '</div>';

    el.ending.classList.remove('hidden');
    el.ending.scrollTop = 0;
    if (isNew) toast('结局成就解锁：' + e.title, 'cyan');

    $('#againBtn').addEventListener('click', () => {
      el.ending.classList.add('hidden');
      newGame();
    });
    $('#titleBtn').addEventListener('click', () => {
      el.ending.classList.add('hidden');
      busy = false;
      currentId = null;
      S = null;
      setControls(false);
      if (el.chips) el.chips.innerHTML = '';
      el.dialogue.classList.remove('show');
      el.stats.classList.remove('show');
      el.hub.classList.remove('show');
      hideSprite();
      hud(false);
      WG.AUDIO.setScene('title');
      showScreen('title');
      syncTitleMenu();
    });
  }

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------------- 启动 ---------------- */
  cache();
  bind();
  updateHUD();

  WG.UI = { toast: (m, k) => { if (el.toasts) toast(m, k); } };

  // 便于调试
  WG.debug = () => ({ S, currentId, ready: WG.AI.ready() });
})();
