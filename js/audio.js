/* ==========================================================
   雾港证词 · 环境音（WebAudio 实时合成，无音频文件）
   ========================================================== */
window.WG = window.WG || {};

WG.AUDIO = (function () {
  let ctx = null, master = null;
  let rainGain = null, rainFilter = null, hissGain = null, droneGain = null;
  let hornTimer = 0, started = false, scene = 'title';
  let muted = false;

  /* ---- 角色语音：气声 + 可选系统 TTS ---- */
  const VOICE_PROFILE = {
    qin: { base: 128, jitter: 12, type: 'sawtooth', dur: 0.06, vol: 0.020, lp: 780, pitch: 0.6, rate: 1.02 },
    su: { base: 238, jitter: 10, type: 'triangle', dur: 0.045, vol: 0.014, lp: 2600, pitch: 1.1, rate: 1.12 },
    alan: { base: 318, jitter: 28, type: 'sine', dur: 0.045, vol: 0.017, lp: 3200, pitch: 1.32, rate: 1.18 },
    lin: { base: 272, jitter: 8, type: 'sine', dur: 0.05, vol: 0.013, lp: 2600, pitch: 1.18, rate: 1.08 }
  };

  let voiceSetting = null;
  let voiceOn = false;
  let voiceAuto = true;
  try {
    voiceSetting = localStorage.getItem('wg_tts');
    voiceOn = voiceSetting === '1';
    voiceAuto = voiceSetting === null;
  } catch (e) { /* ignore */ }

  let voices = [];
  let pendingSpeech = null;

  function loadVoices() {
    try { voices = window.speechSynthesis.getVoices() || []; } catch (e) { voices = []; }
  }
  if ('speechSynthesis' in window) {
    loadVoices();
    try { window.speechSynthesis.addEventListener('voiceschanged', loadVoices); } catch (e) { /* ignore */ }
  }

  function zhVoices() {
    if (!voices.length) loadVoices();
    return voices.filter(function (v) {
      return /^zh|Chinese|中文|普通话/i.test((v.lang || '') + ' ' + (v.name || ''));
    });
  }

  function voiceFor(id) {
    const list = zhVoices();
    if (!list.length) return null;
    const order = { qin: 0, su: 1, alan: 2, lin: 1 };
    return list[(order[id] || 0) % list.length];
  }

  function cancelSpeech() {
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    if (pendingSpeech) {
      const done = pendingSpeech;
      pendingSpeech = null;
      done();
    }
  }

  function voiceActive() {
    return voiceOn || (voiceAuto && zhVoices().length > 0);
  }

  function speakText(id, text) {
    if (!voiceActive() || muted) return Promise.resolve();
    if (!('speechSynthesis' in window)) return Promise.resolve();
    const clean = String(text || '')
      .replace(/（[^）]*）/g, '')
      .replace(/[「」]/g, '')
      .trim();
    if (!clean) return Promise.resolve();
    const v = voiceFor(id);
    if (!v) return Promise.resolve();

    cancelSpeech();
    return new Promise(function (resolve) {
      const u = new SpeechSynthesisUtterance(clean);
      const p = VOICE_PROFILE[id] || VOICE_PROFILE.su;
      u.voice = v;
      u.lang = v.lang || 'zh-CN';
      u.pitch = p.pitch;
      u.rate = p.rate;
      u.volume = 0.9;

      let settled = false;
      const done = function () {
        if (settled) return;
        settled = true;
        if (pendingSpeech === done) pendingSpeech = null;
        resolve();
      };
      pendingSpeech = done;
      u.onend = done;
      u.onerror = done;
      try { window.speechSynthesis.speak(u); } catch (e) { done(); }
      setTimeout(done, Math.min(12000, 1400 + clean.length * 280));
    });
  }

  try { muted = localStorage.getItem('wg_sound_muted') === '1'; } catch (e) { /* ignore */ }

  const scenes = {
    title: { rain: 0.085, freq: 1800, drone: 0.14 },
    hub: { rain: 0.06, freq: 1200, drone: 0.18 },
    room: { rain: 0.032, freq: 650, drone: 0.23 },
    ending: { rain: 0.02, freq: 480, drone: 0.1 }
  };

  function noiseBuffer(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = Math.max(-1, Math.min(1, last * 3.4));
    }
    return buf;
  }

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();

    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);

    // 雨：低频噪声 + 低通
    const rain = ctx.createBufferSource();
    rain.buffer = noiseBuffer(4);
    rain.loop = true;
    rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'lowpass';
    rainFilter.frequency.value = 1400;
    rainFilter.Q.value = 0.5;
    rainGain = ctx.createGain();
    rainGain.gain.value = 0.085;
    rain.connect(rainFilter).connect(rainGain).connect(master);
    rain.start();

    // 雨丝：高频噪声层
    const hiss = ctx.createBufferSource();
    hiss.buffer = noiseBuffer(3);
    hiss.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    hissGain = ctx.createGain();
    hissGain.gain.value = 0.015;
    hiss.connect(hp).connect(hissGain).connect(master);
    hiss.start();

    // 底噪长音：三个低音正弦 + 缓慢滤波
    droneGain = ctx.createGain();
    droneGain.gain.value = 0.14;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    droneGain.connect(lp).connect(master);
    [[55, 0.5], [82.5, 0.3], [110, 0.14]].forEach(function (pair) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = pair[0];
      const g = ctx.createGain();
      g.gain.value = pair[1];
      o.connect(g).connect(droneGain);
      o.start();
    });
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.045;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 90;
    lfo.connect(lfoGain).connect(lp.frequency);
    lfo.start();

    started = true;
    setScene(scene);
    scheduleHorn();
  }

  function setScene(name) {
    scene = name;
    const cfg = scenes[name] || scenes.room;
    if (!ctx) return;
    const t = ctx.currentTime;
    rainGain.gain.cancelScheduledValues(t);
    rainGain.gain.linearRampToValueAtTime(cfg.rain, t + 1.4);
    rainFilter.frequency.cancelScheduledValues(t);
    rainFilter.frequency.linearRampToValueAtTime(cfg.freq, t + 1.4);
    droneGain.gain.cancelScheduledValues(t);
    droneGain.gain.linearRampToValueAtTime(cfg.drone, t + 1.4);
  }

  function horn() {
    if (!ctx || !started || muted) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(104, t);
    o.frequency.linearRampToValueAtTime(87, t + 3.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.9);
    g.gain.linearRampToValueAtTime(0, t + 3.8);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    o.connect(g).connect(lp).connect(master);
    o.start(t);
    o.stop(t + 4);
  }

  function scheduleHorn() {
    clearTimeout(hornTimer);
    hornTimer = setTimeout(function () {
      if (scene !== 'ending' && scene !== 'title') horn();
      scheduleHorn();
    }, 17000 + Math.random() * 21000);
  }

  function tone(freq, dur, vol, type) {
    if (!ctx || !started || muted) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  function voiceBlip(id) {
    if (!ctx || !started || muted) return;
    const p = VOICE_PROFILE[id];
    if (!p) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = p.type;
    o.frequency.value = p.base + (Math.random() * 2 - 1) * p.jitter;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = p.lp;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(p.vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + p.dur);
    o.connect(f).connect(g).connect(master);
    o.start(t);
    o.stop(t + p.dur + 0.02);
  }

  return {
    start: function () {
      init();
      if (ctx && ctx.state === 'suspended') ctx.resume();
    },
    setScene: setScene,
    voice: voiceBlip,
    speak: speakText,
    cancelSpeech: cancelSpeech,
    setVoiceEnabled: function (on) {
      voiceOn = !!on;
      voiceAuto = false;
      try { localStorage.setItem('wg_tts', voiceOn ? '1' : '0'); } catch (e) { /* ignore */ }
      if (!voiceOn) cancelSpeech();
      return voiceOn;
    },
    isVoiceEnabled: voiceActive,
    hasChineseVoice: function () { return zhVoices().length > 0; },
    tick: function () { tone(880 + Math.random() * 420, 0.035, 0.011, 'triangle'); },
    clue: function () {
      tone(660, 0.5, 0.045, 'sine');
      setTimeout(function () { tone(990, 0.7, 0.032, 'sine'); }, 95);
    },
    evidence: function () {
      tone(520, 0.45, 0.045, 'sine');
      setTimeout(function () { tone(780, 0.6, 0.03, 'sine'); }, 110);
    },
    thud: function () {
      if (!ctx || !started || muted) return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(92, t);
      o.frequency.exponentialRampToValueAtTime(46, t + 0.32);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.4);
    },
    toggle: function () {
      muted = !muted;
      try { localStorage.setItem('wg_sound_muted', muted ? '1' : '0'); } catch (e) { /* ignore */ }
      if (ctx && master) {
        const t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.linearRampToValueAtTime(muted ? 0 : 0.55, t + 0.35);
      }
      return muted;
    },
    isMuted: function () { return muted; },
    isReady: function () { return started; }
  };
})();
