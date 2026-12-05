/*
  RVbbit Hole 演讲页（滚动）
  - 普通的长滚动页面：有些章节会"停住"，内容随滚动进度出现；其他章节进入视野时内容依次出现
  - 快捷键：T 计时器，F 全屏，M 声音，Esc 关闭药效面板
  - 网址加 #6 直接跳到第 6 章（排练用）
  - 06 章点药之后，整个页面跟着"吃药"：心跳越来越快、幻听越来越响、画面抖动/模糊/扭曲
*/
(function () {
  'use strict';

  var BASE = '../images_videos/game/rvbbit_hole/';

  // 每段视频只播精华片段（秒）。想换片段，只改这里
  var CLIPS = {
    stimulant: { src: 'clip_stimulant.mp4', start: 0, end: 15 },
    sedative: { src: 'clip_sedative.mp4', start: 0, end: 12 },
    hallucinogen: { src: 'clip_hallucinogen.mp4', start: 0, end: 18 },
    mix: { start: 0, end: 30 }
  };

  var DRUGS = {
    stimulant: {
      kind: 'STIMULANT', img: 'pill_acceltra.webp',
      lines: ['A loud heartbeat.', 'A shaking world.', 'Bolder words.', 'Faster steps, even faster cursor.'],
      quote: '"Looks like mints. Hits like a heartbeat."'
    },
    sedative: {
      kind: 'SEDATIVE', img: 'pill_lullex.webp',
      lines: ['A muffled world.', 'A blurry view.', 'Fewer words.', 'Slower steps, even slower cursor.'],
      quote: '"The only one with a warning-colored label. It means it."'
    },
    hallucinogen: {
      kind: 'HALLUCI-<br>NOGEN', img: 'pill_prismol.webp',
      lines: ['A world too bright and twisted.', "Voices that aren't really there.", 'Words that make no sense.'],
      quote: '"Look at the arts. Aren\'t they pretty?"'
    }
  };

  var MAX_PILLS = 7;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  var body = document.body;
  var deck = $('#deck');
  var secs = $$('.sec');
  var bg = $('#bg');
  var idx = -1;

  var playCam = document.getElementById('playCam');

  /* ================= 声音 ================= */
  var actx = null, master = null, lowpass = null;
  // 默认开声音；浏览器要求先点一下页面（滚轮不算），第一次点击后才会响
  var soundOn = true;
  var snd = {};
  var SOUNDS = {
    amb: { file: 'amb_rv.mp3', loop: true },
    hall: { file: 'amb_hallucination_web.mp3', loop: true },
    heart: { file: 'sfx_heartbeat_web.mp3', loop: true },
    take: { file: 'sfx_take_pill.mp3' },
    open: { file: 'sfx_cabinet_open_web.mp3' },
    close: { file: 'sfx_cabinet_close.mp3' }
  };

  Object.keys(SOUNDS).forEach(function (k) {
    var a = new Audio(BASE + SOUNDS[k].file);
    a.loop = !!SOUNDS[k].loop;
    a.preload = k === 'hall' ? 'none' : 'auto';
    a.volume = 0;
    snd[k] = { el: a, target: 0, playing: false };
  });

  // 所有声音都经过一个低通滤波：镇静剂越多，世界越闷
  function initAudio() {
    if (actx) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      actx = new AC();
      lowpass = actx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 20000;
      master = actx.createGain();
      master.gain.value = soundOn ? 1 : 0;
      lowpass.connect(master);
      master.connect(actx.destination);
      Object.keys(snd).forEach(function (k) {
        actx.createMediaElementSource(snd[k].el).connect(lowpass);
      });
    } catch (e) { actx = null; }
  }

  function loopOn(k, vol) {
    var s = snd[k];
    s.target = vol;
    if (!s.playing) {
      s.playing = true;
      if (s.el.preload === 'none') s.el.preload = 'auto';
      var p = s.el.play();
      if (p && p.catch) p.catch(function () { s.playing = false; });
    }
  }
  function loopOff(k) { snd[k].target = 0; }

  function playOnce(k, vol) {
    if (!soundOn) return;
    var a = snd[k].el;
    snd[k].target = vol;
    a.volume = vol;
    try { a.currentTime = 0; } catch (e) { }
    var p = a.play();
    if (p && p.catch) p.catch(function () { });
  }

  function setSound(on) {
    soundOn = on;
    initAudio();
    if (actx && actx.state === 'suspended') actx.resume();
    if (master) master.gain.setTargetAtTime(on ? 1 : 0, actx.currentTime, .15);
    else Object.keys(snd).forEach(function (k) { snd[k].el.muted = !on; });
    $('#soundBtn').textContent = on ? 'sound on' : 'sound off';
    if (on && !out) loopOn('amb', .22);
    if (playCam) playCam.muted = !on;
  }

  // 第一次按键/点击时才能开声音（浏览器规定）
  var started = false;
  function firstGesture() {
    if (started) return;
    started = true;
    initAudio();
    if (soundOn) setSound(true);
    if (!t0) t0 = performance.now();
  }
  ['keydown', 'pointerdown'].forEach(function (ev) {
    window.addEventListener(ev, firstGesture, { capture: true });
  });

  $('#soundBtn').addEventListener('click', function (e) {
    e.stopPropagation();
    firstGesture();
    setSound(!soundOn);
  });
  $('#soundBtn').textContent = soundOn ? 'sound on' : 'sound off';

  /* ================= 药 ================= */
  var taken = [];
  var counts = { stimulant: 0, sedative: 0, hallucinogen: 0 };
  var firstAt = { stimulant: 0, sedative: 0, hallucinogen: 0 };
  var out = false;

  function takePill(kind) {
    firstGesture();
    if (taken.length < MAX_PILLS) {
      taken.push(kind);
      counts[kind]++;
      if (!firstAt[kind]) firstAt[kind] = performance.now();
    }
    playOnce('take', .9);
    openPanel(kind);
  }

  /* ---- 药效面板 ---- */
  var panel = $('#panel');
  var pv = $('#panelVideo');
  var clipNow = null;

  function playClip(video, clip) {
    video._clip = clip;
    try { video.currentTime = clip.start; } catch (e) { }
    var p = video.play();
    if (p && p.catch) p.catch(function () { });
  }
  function loopClip() {
    var c = this._clip;
    if (c && this.currentTime >= c.end) this.currentTime = c.start;
  }
  pv.addEventListener('timeupdate', loopClip);
  pv.addEventListener('ended', function () { if (this._clip) playClip(this, this._clip); });

  function openPanel(kind) {
    var d = DRUGS[kind];
    panel.setAttribute('data-kind', kind);
    $('#panelKind').innerHTML = d.kind; // 致幻剂太长，分两行
    $('#panelLines').innerHTML = d.lines.map(function (l) { return '<li>' + l + '</li>'; }).join('');
    $('#panelQuote').textContent = d.quote;
    var clip = CLIPS[kind];
    if (clipNow !== kind) {
      pv.src = BASE + clip.src;
      clipNow = kind;
    }
    playClip(pv, clip);
    panel.classList.add('open');
  }

  function closePanel() {
    if (!panel.classList.contains('open')) return false;
    panel.classList.remove('open');
    pv.pause();
    return true;
  }
  $('#panelClose').addEventListener('click', function (e) { e.stopPropagation(); closePanel(); });
  panel.addEventListener('click', function (e) { if (e.target === panel) closePanel(); });

  /* ---- 药品：按图片的不透明像素判断鼠标点中了哪一个 ---- */
  var stage = $('#drugStage');
  var pillEls = $$('.pill', stage).reverse(); // 上层的先判断
  pillEls.forEach(function (el) {
    function build() {
      try {
        var w = Math.round(el.naturalWidth / 4), h = Math.round(el.naturalHeight / 4);
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        var x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(el, 0, 0, w, h);
        el._alpha = { w: w, h: h, d: x.getImageData(0, 0, w, h).data };
      } catch (e) { el._alpha = null; }
    }
    if (el.complete && el.naturalWidth) build(); else el.addEventListener('load', build);
  });

  function pillAt(cx, cy) {
    for (var i = 0; i < pillEls.length; i++) {
      var el = pillEls[i], r = el.getBoundingClientRect();
      if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) continue;
      var a = el._alpha;
      if (!a) return el;
      var px = Math.floor((cx - r.left) / r.width * a.w), py = Math.floor((cy - r.top) / r.height * a.h);
      if (a.d[(py * a.w + px) * 4 + 3] > 40) return el;
    }
    return null;
  }

  var hovered = null;
  stage.addEventListener('mousemove', function (e) {
    var p = pillAt(e.clientX, e.clientY);
    if (p === hovered) return;
    if (hovered) hovered.classList.remove('hl');
    hovered = p;
    if (p) p.classList.add('hl');
    stage.style.cursor = p ? 'pointer' : '';
  });
  stage.addEventListener('mouseleave', function () {
    if (hovered) hovered.classList.remove('hl');
    hovered = null;
  });
  stage.addEventListener('click', function (e) {
    var p = pillAt(e.clientX, e.clientY);
    if (p) takePill(p.getAttribute('data-kind'));
  });

  /* ================= 章节 ================= */
  // 普通章节：进入视野时内容依次出现（data-step 越大越晚，data-delay 可单独指定秒数）
  function reveal(s) {
    if (s._shown) return;
    s._shown = true;
    s.classList.add('shown');
    $$('[data-step]', s).forEach(function (el) {
      var d = el.getAttribute('data-delay');
      var t = d != null ? parseFloat(d) : parseInt(el.getAttribute('data-step'), 10) * .55;
      el.style.transitionDelay = t + 's';
      el.classList.add('in');
      // 出场完以后去掉延迟，免得之后的悬停高亮也慢半拍
      setTimeout(function () { if (s._shown) el.style.transitionDelay = '0s'; }, t * 1000 + 1000);
    });
  }

  function unreveal(s) {
    s._shown = false;
    s.classList.remove('shown');
    $$('[data-step]', s).forEach(function (el) { el.style.transitionDelay = '0s'; el.classList.remove('in'); });
  }

  var io = new IntersectionObserver(function (es) {
    // team 这一页等它基本整屏进来再自动播放出场；其他章节露出 35% 就出现
    es.forEach(function (e) {
      var need = e.target.classList.contains('s-team') ? .75 : .35;
      if (e.isIntersecting && e.intersectionRatio >= need) reveal(e.target);
    });
  }, { threshold: [.35, .75] });
  secs.forEach(function (s) { if (!s.classList.contains('pin')) io.observe(s); });

  // 停住的章节：按滚动进度（0 到 1）控制内容
  var pins = secs.filter(function (s) { return s.classList.contains('pin'); });
  pins.forEach(function (s) { s._at = $$('[data-at]', s); s._p = -1; });

  var loopStamps = $$('.s-loop .stamp');
  var loopN = $('.s-loop .loop-n');

  var secRoomPin = $('.s-room');

  function updatePins() {
    var vh = innerHeight;
    pins.forEach(function (s) {
      var r = s.getBoundingClientRect();
      if (r.bottom < -vh || r.top > vh * 2) return; // 离得远的不用算
      var p = clamp(-r.top / Math.max(1, r.height - vh), 0, 1);
      if (s === secRoomPin) {
        // 入画进度：这一章从屏幕底部升到顶部，0 → 1（画面淡入、从近处拉远，不露出硬边）
        var e = clamp(1 - r.top / vh, 0, 1);
        if (e !== s._e) { s._e = e; s.style.setProperty('--e', e.toFixed(3)); }
        // 出画进度：停住结束后这一屏往上滚走，0 → 1（下缘同样羽化淡出）
        var x = clamp((vh - r.bottom) / vh, 0, 1);
        if (x !== s._x) { s._x = x; s.style.setProperty('--x', x.toFixed(3)); }
      }
      if (Math.abs(p - s._p) < .001) return;
      s._p = p;
      s.style.setProperty('--p', p.toFixed(4));
      s._at.forEach(function (el) { el.classList.toggle('in', p >= parseFloat(el.getAttribute('data-at'))); });

      if (s.classList.contains('s-wake')) s.classList.toggle('revealed', p > .12);
      if (s.classList.contains('s-loop')) {
        // 0 → 6：转一整圈，最后又回到 01
        var k = clamp((p - .06) / .76, 0, 1) * 6;
        s.style.setProperty('--k', k.toFixed(3));
        var cur = Math.round(k) % 6;
        if (cur !== s._cur) {
          s._cur = cur;
          loopStamps.forEach(function (el, j) { el.classList.toggle('cur', j === cur); });
          loopN.textContent = pad(cur + 1);
        }
      }
      if (s.classList.contains('s-congrats')) {
        var go = p > .03;
        if (go && !s.classList.contains('go')) {
          playOnce('open', .9);
          var stg = $('.stage', s);
          clearTimeout(s._shake);
          s._shake = setTimeout(function () {
            stg.classList.remove('shake'); void stg.offsetWidth; stg.classList.add('shake');
          }, 480);
        }
        s.classList.toggle('go', go);
      }
      if (s.classList.contains('s-test')) {
        // 停住后柱子自己长出来（不跟滚动走）；往回滚出这一章会收回去，下次再进来重新长
        s.classList.toggle('grow', p > .02);
      }
      if (s.classList.contains('s-out')) setPlay(out && p > .18);
      if (s.classList.contains('s-next')) {
        // 停住后自动播：两半大字滑进来，字是乱码，一个个解码成正确的字
        var nx = p > .02;
        if (nx !== s.classList.contains('go')) {
          s.classList.toggle('go', nx);
          $$('[data-decode]', s).forEach(function (el) {
            if (nx) decode(el, parseFloat(el.getAttribute('data-decode')) * 1000);
            else stopDecode(el);
          });
        }
      }
    });
  }

  // 当前章 = 屏幕正中间所在的那一章
  function updateActive() {
    var mid = innerHeight / 2;
    for (var i = 0; i < secs.length; i++) {
      var r = secs[i].getBoundingClientRect();
      if (r.top <= mid && r.bottom > mid) { setActive(i); return; }
    }
  }

  function onEnter(i) {
    var s = secs[i];
    if (s.classList.contains('s-mix')) {
      var mv = $('#mixVideo');
      if (!mv._bound) { mv._bound = true; mv.addEventListener('timeupdate', loopClip); }
      playClip(mv, CLIPS.mix);
    }
    if (s.classList.contains('s-out') && !out) passOut();
  }

  function onLeave(i) {
    var s = secs[i];
    if (s.classList.contains('s-drugs')) {
      if (closePanel()) playOnce('close', .8);
    }
    if (s.classList.contains('s-mix')) $('#mixVideo').pause();
  }

  function setActive(i) {
    if (i === idx) return;
    var prev = idx;
    if (prev >= 0) onLeave(prev);
    idx = i;
    $('#pager').textContent = pad(i + 1) + ' / ' + pad(secs.length);
    // 从昏迷页往回滚：先醒过来（药量保留，按 restart 才清空）
    if (out && !secs[i].classList.contains('s-out')) wakeUp(false);
    onEnter(i);
    secStart = performance.now();
  }

  var scrollQueued = false;
  // 06 药柜：进出画面时上下缘羽化（和 02 房间一样）
  var secDrugs = $('.s-drugs'), secCongrats = $('.s-congrats');
  function updateFeather() {
    var vh = innerHeight, r = secDrugs.getBoundingClientRect();
    if (r.bottom < -vh || r.top > vh * 2) return;
    var e = clamp(1 - r.top / vh, 0, 1), x = clamp(-r.top / vh, 0, 1);
    if (e !== secDrugs._e) { secDrugs._e = e; secDrugs.style.setProperty('--e', e.toFixed(3)); }
    if (x !== secDrugs._x) { secDrugs._x = x; secDrugs.style.setProperty('--x', x.toFixed(3)); }
  }

  // 柜子打开（CONGRATS）之后继续往下滚：自动快速跳进药柜画面，像"打开柜门"
  var lastY = window.scrollY, jumpUntil = 0;
  function autoJump() {
    var y = window.scrollY, down = y > lastY;
    lastY = y;
    if (!down || performance.now() < jumpUntil) return;
    if (!secCongrats.classList.contains('go')) return;
    var c = secCongrats.getBoundingClientRect(), d = secDrugs.getBoundingClientRect();
    // 05 刚开始往上滚走、06 还没到顶
    if (c.bottom < innerHeight - 2 && d.top > 2 && d.top < innerHeight) {
      jumpUntil = performance.now() + 1000;
      window.scrollTo({ top: y + d.top, behavior: 'smooth' });
    }
  }

  function onScroll() {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(function () { scrollQueued = false; checkPassOut(); updatePins(); updateFeather(); autoJump(); updateActive(); });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);

  /* ---- 昏迷后的游玩录像：三段一起播；左右两段要保持同步 ---- */
  var playBg = $('.s-out .play-bg'), playScr = $('#playScr'), playing = false, syncT = 0;
  function tryPlay(v) {
    var pr = v.play();
    if (pr && pr.catch) pr.catch(function () {
      // 浏览器不让带声音自动播：先静音播
      if (!v.muted) { v.muted = true; v.play().catch(function () { }); }
    });
  }
  function setPlay(on) {
    if (on === playing) return;
    playing = on;
    secOut.classList.toggle('vid', on);
    if (on) {
      if (playBg.preload === 'none') playBg.preload = 'auto';
      playCam.muted = !(soundOn && started);
      playScr.currentTime = playCam.currentTime;
      tryPlay(playBg); tryPlay(playCam); tryPlay(playScr);
      clearInterval(syncT);
      syncT = setInterval(syncPair, 400);
      cancelAnimationFrame(barR);
      drawBar();
    } else {
      clearInterval(syncT);
      cancelAnimationFrame(barR);
      [playBg, playCam, playScr].forEach(function (v) { v.pause(); });
    }
  }
  // 以左边（实拍）为准：录屏差太多就对齐；一边在缓冲时另一边等它
  function syncPair() {
    if (!playing) return;
    if (playCam.readyState < 3 && !playScr.paused) playScr.pause();
    else if (playCam.readyState >= 3 && !playCam.paused && playScr.paused) tryPlay(playScr);
    if (playScr.readyState < 3 && !playCam.paused) playCam.pause();
    else if (playScr.readyState >= 3 && playCam.paused) tryPlay(playCam);
    if (Math.abs(playScr.currentTime - playCam.currentTime) > .2) playScr.currentTime = playCam.currentTime;
  }

  // 进度条：一根条同时拖两段（两段时长一样、一一对应）
  var playBar = $('#playBar'), playTime = $('#playTime'), playDur = $('#playDur'), barR = 0, barDrag = false;
  function fmtTime(t) { t = Math.max(0, t || 0); return pad(Math.floor(t / 60)) + ':' + pad(Math.floor(t % 60)); }
  function paintBar() {
    var d = playCam.duration || 0, t = playCam.currentTime || 0;
    playBar.style.setProperty('--k', d ? clamp(t / d, 0, 1).toFixed(4) : 0);
    playTime.textContent = fmtTime(t);
    playDur.textContent = fmtTime(d);
  }
  function drawBar() {
    paintBar();
    if (playing) barR = requestAnimationFrame(drawBar);
  }
  function seekBar(e) {
    var d = playCam.duration;
    if (!d) return;
    var r = playBar.getBoundingClientRect();
    var t = clamp((e.clientX - r.left) / r.width, 0, 1) * d;
    playCam.currentTime = t;
    playScr.currentTime = t;
    paintBar();
  }
  playBar.addEventListener('pointerdown', function (e) {
    barDrag = true;
    playBar.classList.add('drag');
    try { playBar.setPointerCapture(e.pointerId); } catch (err) { }
    seekBar(e);
    e.preventDefault();
  });
  playBar.addEventListener('pointermove', function (e) { if (barDrag) seekBar(e); });
  function endBarDrag() { barDrag = false; playBar.classList.remove('drag'); }
  playBar.addEventListener('pointerup', endBarDrag);
  playBar.addEventListener('pointercancel', endBarDrag);
  playCam.addEventListener('loadedmetadata', paintBar);

  /* ---- 昏迷 / 重来 ---- */
  // 往下滚、昏迷页刚露头：一下子全黑（声音也一起断），跳到昏迷页，黑一会儿再慢慢出字
  var secOut = $('.s-out'), outTop = Infinity, outTimers = [];
  function checkPassOut() {
    var top = secOut.getBoundingClientRect().top, edge = innerHeight * .85;
    if (!out && outTop >= edge && top < edge) {
      passOut();
      window.scrollTo({ top: window.scrollY + top, behavior: 'instant' });
      top = 0;
    }
    outTop = top;
  }

  function passOut() {
    out = true;
    outTimers.forEach(clearTimeout);
    body.classList.add('blackout', 'cut');
    secOut.classList.remove('awake');
    loopOff('amb'); loopOff('heart'); loopOff('hall');
    outTimers = [
      setTimeout(function () { body.classList.remove('cut'); }, 1400),
      setTimeout(function () { secOut.classList.add('awake'); }, 1500)
    ];
  }

  function wakeUp(resetPills) {
    out = false;
    setPlay(false);
    outTimers.forEach(clearTimeout);
    body.classList.remove('blackout', 'cut');
    secOut.classList.remove('awake');
    if (resetPills) {
      taken = [];
      counts = { stimulant: 0, sedative: 0, hallucinogen: 0 };
      firstAt = { stimulant: 0, sedative: 0, hallucinogen: 0 };
    }
    if (soundOn) loopOn('amb', .22);
  }

  $('#restart').addEventListener('click', function (e) {
    e.stopPropagation();
    wakeUp(true);
    secs.forEach(function (s) { if (!s.classList.contains('pin')) unreveal(s); });
    idx = -1;
    window.scrollTo(0, 0);
  });

  /* ================= 键盘（滚动交给浏览器本身） ================= */
  window.addEventListener('keydown', function (e) {
    var k = e.key;
    if (k === 'Escape') { closePanel(); return; }
    if (k === 't' || k === 'T') { $('#hud').classList.toggle('on'); return; }
    if (k === 'm' || k === 'M') { setSound(!soundOn); return; }
    if (k === 'f' || k === 'F') {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
    }
  });

  /* ================= 04 物品：悬停哪个，背后浮出哪个大字 ================= */
  (function () {
    var sec = $('.s-items');
    $$('.item', sec).forEach(function (it) {
      it.addEventListener('mouseenter', function () {
        sec.setAttribute('data-hover', it.getAttribute('data-i'));
        sec.classList.add('touched');
      });
      it.addEventListener('mouseleave', function () { sec.removeAttribute('data-hover'); });
    });
  })();

  /* ================= 08 柱状图 ================= */
  (function () {
    var v1 = [10, 22, 35, 55, 77, 100], v2 = [25, 45, 65, 85, 110, 140];
    // 每根柱子歪的角度（度）：v01 往左倒，v02 往右倒，两根不会撞在一起
    var t1 = [-6, -2, -7, 1, -4, -3], t2 = [4, 7, 2, 6, -1, 5], tl = [-4, 3, -2, 5, -3, 2];
    var chart = $('#chart');
    v1.forEach(function (a, i) {
      var g = document.createElement('div');
      g.className = 'grp';
      g.innerHTML =
        '<i class="bar v1" style="--v:' + a + ';--tilt:' + t1[i] + 'deg"><span>' + a + '%</span></i>' +
        '<i class="bar v2" style="--v:' + v2[i] + ';--tilt:' + t2[i] + 'deg"><span>' + v2[i] + '%</span></i>' +
        '<label class="txt track" style="--lt:' + tl[i] + 'deg">' + (i + 1) + (i ? ' pills' : ' pill') + '</label>';
      chart.appendChild(g);
    });
  })();

  /* ================= 09 模块环 ================= */
  (function () {
    var mods = [
      ['*00 HR', 'var(--pink)'], ['*01 Project mgmt', '#f0a55a'], ['*02 Game design', 'var(--lilac)'],
      ['*03 Narrative', 'var(--green)'], ['*04 Art', 'var(--cream)'], ['*05 UI', 'var(--cream)'],
      ['*06 Audio', 'var(--cream)'], ['*07 Code', 'var(--lilac)'], ['*08 Build', 'var(--pink)'],
      ['*09 QA', 'var(--green)'], ['*10 Marketing', 'var(--lime)']
    ];
    // 每个模块是谁负责的：w1 = Dogzone，w2 = Zi，w3 = Rowena（不对的话改这里）
    // 一个模块可以有多个人负责
    var OWNER = {
      '*00 HR': ['w1', 'w3'], '*01 Project mgmt': ['w1', 'w3'], '*02 Game design': ['w1'], '*03 Narrative': ['w1'],
      '*04 Art': ['w1'], '*05 UI': ['w1'], '*06 Audio': ['w1'], '*07 Code': ['w2'], '*08 Build': ['w2'],
      '*09 QA': ['w1', 'w3'], '*10 Marketing': ['w3']
    };
    var box = $('#modules');
    var team = $('.team');
    // owners：要高亮的人（数组）；modEl：悬停的是某个模块时，只高亮这个模块
    function light(owners, modEl) {
      owners = owners || [];
      team.classList.toggle('hl', owners.length > 0);
      $$('.who', team).forEach(function (w) {
        w.classList.toggle('on', owners.some(function (o) { return w.classList.contains(o); }));
      });
      $$('span', box).forEach(function (sp) {
        sp.classList.toggle('on', modEl ? sp === modEl : sp._owners.indexOf(owners[0]) >= 0);
      });
    }
    $$('.who', team).forEach(function (w) {
      var o = ['w1', 'w2', 'w3'].filter(function (c) { return w.classList.contains(c); })[0];
      w.addEventListener('mouseenter', function () { light([o]); });
      w.addEventListener('mouseleave', function () { light(null); });
    });
    mods.forEach(function (m, i) {
      var s = document.createElement('span');
      s.className = 'txt';
      s.textContent = m[0];
      s._owners = OWNER[m[0]] || [];
      s.addEventListener('mouseenter', function () { light(s._owners, s); });
      s.addEventListener('mouseleave', function () { light(null); });
      var a = -100 + i * (360 / mods.length);
      s.style.setProperty('--a', a + 'deg');
      s.style.setProperty('--i', i);
      s.style.setProperty('--t', (((i * 37) % 50) - 25) + 'deg');
      s.style.color = m[1];
      box.appendChild(s);
    });
  })();

  /* ================= 鼠标：位置（-1 到 1），给视差和模块环用 ================= */
  var mouse = { nx: 0, ny: 0, mx: 0, my: 0, x: -1, y: -1, dist: 0 };
  window.addEventListener('mousemove', function (e) {
    mouse.nx = e.clientX / innerWidth * 2 - 1;
    mouse.ny = e.clientY / innerHeight * 2 - 1;
    if (mouse.x >= 0) mouse.dist += Math.hypot(e.clientX - mouse.x, e.clientY - mouse.y);
    mouse.x = e.clientX; mouse.y = e.clientY;
    while (mouse.dist > 16) { mouse.dist -= 16; spawnDust(mouse.x, mouse.y); }
  }, { passive: true });
  var secRoom = $('.s-room'), modBox = $('#modules');

  /* ================= 药渣：鼠标划过时飘出淡淡的碎屑和小药片 ================= */
  var dust = $('#dust'), dctx = dust.getContext('2d'), parts = [], dpr = 1;
  var DUST_COLORS = ['223,227,79', '240,80,95', '201,166,230', '239,233,207', '169,207,106'];
  function sizeDust() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    dust.width = innerWidth * dpr; dust.height = innerHeight * dpr;
  }
  sizeDust();
  window.addEventListener('resize', sizeDust);
  function spawnDust(x, y) {
    if (out || parts.length > 140) return;
    var pill = Math.random() < .18;
    parts.push({
      x: x + (Math.random() - .5) * 10, y: y + (Math.random() - .5) * 10,
      vx: (Math.random() - .5) * 30, vy: -8 - Math.random() * 26,
      rot: Math.random() * 6.28, vr: (Math.random() - .5) * 2,
      life: 0, max: 1.4 + Math.random() * 1.4,
      r: pill ? 0 : .8 + Math.random() * 1.8, pill: pill,
      c: DUST_COLORS[Math.floor(Math.random() * DUST_COLORS.length)]
    });
  }
  var dustDirty = false;
  function drawDust(dt) {
    if (!parts.length && !dustDirty) return;
    dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dctx.clearRect(0, 0, innerWidth, innerHeight);
    dustDirty = parts.length > 0;
    for (var i = parts.length - 1; i >= 0; i--) {
      var q = parts[i];
      q.life += dt;
      if (q.life >= q.max) { parts.splice(i, 1); continue; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= .98; q.rot += q.vr * dt;
      var a = Math.sin(Math.PI * q.life / q.max) * .45;
      dctx.fillStyle = 'rgba(' + q.c + ',' + a.toFixed(3) + ')';
      if (q.pill) {
        dctx.save(); dctx.translate(q.x, q.y); dctx.rotate(q.rot);
        dctx.beginPath(); dctx.roundRect(-4.5, -1.8, 9, 3.6, 1.8); dctx.fill();
        dctx.restore();
      } else {
        dctx.beginPath(); dctx.arc(q.x, q.y, q.r, 0, 6.283); dctx.fill();
      }
    }
  }

  /* ================= 05 木框：可以抓着左右甩，松手后自己晃回来 ================= */
  var board = $('.board');
  var sw = { a: 0, v: 0, drag: false, x0: 0, a0: 0, prev: 0 };
  board.addEventListener('pointerdown', function (e) {
    sw.drag = true; sw.x0 = e.clientX; sw.a0 = sw.a;
    board.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  board.addEventListener('pointermove', function (e) {
    if (sw.drag) sw.a = clamp(sw.a0 + (e.clientX - sw.x0) * .03, -22, 22);
  });
  function dropBoard() { sw.drag = false; }
  board.addEventListener('pointerup', dropBoard);
  board.addEventListener('pointercancel', dropBoard);
  function swingBoard(dt) {
    if (sw.drag) { sw.v = (sw.a - sw.prev) / Math.max(dt, .001); }
    else {
      if (Math.abs(sw.a) < .02 && Math.abs(sw.v) < .05) { if (sw.a) { sw.a = 0; sw.v = 0; board.style.rotate = ''; } sw.prev = 0; return; }
      sw.v += -sw.a * 38 * dt;
      sw.v *= Math.pow(.25, dt);
      sw.a += sw.v * dt;
    }
    sw.prev = sw.a;
    board.style.rotate = sw.a.toFixed(2) + 'deg';
  }

  /* ================= 乱码解码：先全是乱码，从左到右一个个定成正确的字 ================= */
  var GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ#%&*@$?!/<>=+0123456789';
  function stopDecode(el) {
    clearTimeout(el._decT);
    cancelAnimationFrame(el._decR);
    if (el._final != null) el.innerHTML = el._final;
  }
  function decode(el, delay) {
    if (el._final == null) {
      el._final = el.innerHTML;
      // 用 \n 记住换行，解码过程中换行位置不变
      el._plain = el.innerHTML.replace(/<br\s*\/?>/gi, '\n').replace(/&amp;/g, '&');
    }
    stopDecode(el);
    var src = el._plain, n = src.length, dur = 500 + n * 45;
    function render(done) {
      var out = '';
      for (var i = 0; i < n; i++) {
        var c = src[i];
        if (c === '\n') { out += '<br>'; continue; }
        out += (i < done || c === ' ') ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      }
      el.innerHTML = out;
    }
    render(0);
    el._decT = setTimeout(function () {
      var t0 = performance.now(), last = 0;
      (function step(now) {
        var k = clamp((now - t0) / dur, 0, 1);
        if (now - last > 50 || k >= 1) { last = now; render(Math.floor(k * n)); }
        if (k < 1) el._decR = requestAnimationFrame(step);
        else el.innerHTML = el._final;
      })(t0);
    }, delay);
  }

  /* ================= 幻觉：字母偶尔乱掉 ================= */
  var lastScramble = 0;
  function scramble() {
    var cands = $$('.txt', secs[idx]).filter(function (el) {
      return el.children.length === 0 && el.textContent.trim().length > 3 && el.offsetParent !== null;
    });
    if (!cands.length) return;
    var el = cands[Math.floor(Math.random() * cands.length)];
    if (el._orig != null) return;
    var o = el.textContent;
    el._orig = o;
    var arr = o.split('');
    for (var n = 0; n < 2 + counts.hallucinogen; n++) {
      var a = Math.floor(Math.random() * arr.length), b = Math.floor(Math.random() * arr.length);
      var tmp = arr[a]; arr[a] = arr[b]; arr[b] = tmp;
    }
    el.textContent = arr.join('');
    setTimeout(function () { el.textContent = el._orig; el._orig = null; }, 220 + 90 * counts.hallucinogen);
  }

  /* ================= 每帧：药效 + 声音 + 背景 ================= */
  var t0 = 0, secStart = performance.now();
  var lastTf = '';
  var lastFrame = performance.now(), beat = 0, lastFilter = '', lastHud = 0;

  function frame(now) {
    var dt = Math.min((now - lastFrame) / 1000, .1);
    lastFrame = now;
    var t = now / 1000;
    var S = out ? 0 : counts.stimulant, D = out ? 0 : counts.sedative, H = out ? 0 : counts.hallucinogen;

    // 心跳：吃得越多越快，而且随时间继续加快；镇静剂往回拉一点
    var rate = 1;
    if (S > 0) {
      var since = (now - firstAt.stimulant) / 1000;
      rate = clamp(1 + .22 * (S - 1) + Math.min(since * .006, .6) - .08 * D, .6, 2.4);
      loopOn('heart', clamp(.6 + .1 * S, 0, 1));
      snd.heart.el.playbackRate = rate;
    } else loopOff('heart');

    // 幻听：吃得越多越响，而且越来越响
    if (H > 0) {
      var sinceH = (now - firstAt.hallucinogen) / 1000;
      loopOn('hall', clamp(.35 + .15 * (H - 1) + sinceH * .004, 0, 1));
    } else loopOff('hall');

    // 声音音量平滑过渡
    Object.keys(snd).forEach(function (k) {
      var s = snd[k];
      if (!SOUNDS[k].loop) return;
      var v = s.el.volume + (s.target - s.el.volume) * Math.min(1, dt * 2);
      s.el.volume = clamp(v, 0, 1);
      if (s.target === 0 && s.el.volume < .01 && s.playing) { s.el.pause(); s.playing = false; }
    });

    // 闷：低通
    if (lowpass) lowpass.frequency.setTargetAtTime(D > 0 ? Math.max(700, 20000 / (1 + D * 2.6)) : 20000, actx.currentTime, .3);

    // 画面：抖动 + 心跳脉冲
    beat += dt * 6.28 * 1.15 * rate;
    var amp = Math.min(S * 1.2, 5);
    var jx = S ? (Math.random() - .5) * amp : 0, jy = S ? (Math.random() - .5) * amp : 0;
    var pulse = S ? Math.pow(Math.max(0, Math.sin(beat)), 8) * .006 * Math.min(S, 3) : 0;
    // 致幻剂：画面像在水里一样慢慢歪、慢慢被拉扯（只用变形，显卡合成，不卡；不变色）
    var hk = Math.min(H, 4);
    var tf = '';
    if (S || pulse) tf += 'translate(' + jx.toFixed(1) + 'px,' + jy.toFixed(1) + 'px) scale(' + (1 + pulse).toFixed(4) + ') ';
    if (H) {
      var skx = Math.sin(t * .55) * 1.1 * hk, sky = Math.sin(t * .37 + 1) * .6 * hk;
      var rot = Math.sin(t * .23 + 2) * .5 * hk;
      var sx = 1 + Math.sin(t * .8) * .012 * hk, sy = 1 + Math.sin(t * .8 + 2.4) * .012 * hk;
      tf += 'rotate(' + rot.toFixed(2) + 'deg) skew(' + skx.toFixed(2) + 'deg,' + sky.toFixed(2) + 'deg) scale(' + sx.toFixed(4) + ',' + sy.toFixed(4) + ')';
    }

    // 画面效果加在整页上，以屏幕中心为原点（不然长页面一歪，远处就飞出屏幕）
    var blur = Math.min(D * .45, 1.8);
    var f = blur ? 'blur(' + blur.toFixed(2) + 'px)' : '';
    if (tf || lastTf) {
      deck.style.transformOrigin = '50% ' + Math.round(window.scrollY + innerHeight / 2) + 'px';
      deck.style.transform = tf;
      lastTf = tf;
    }
    if (f !== lastFilter) { deck.style.filter = f; bg.style.filter = f; lastFilter = f; }
    // 背景跟着一起晃（幅度小一点）
    bg.style.transform = H ? 'scale(1.06) rotate(' + (Math.sin(t * .23 + 2) * .4 * hk).toFixed(2) + 'deg) skew(' + (Math.sin(t * .55) * .6 * hk).toFixed(2) + 'deg)' : '';

    deck.classList.toggle('fx-bold', S > 0);
    deck.style.setProperty('--fewer', (1 - Math.min(D * .2, .6)).toFixed(2));

    // 鼠标视差（平滑跟随）
    mouse.mx += (mouse.nx - mouse.mx) * Math.min(1, dt * 4);
    mouse.my += (mouse.ny - mouse.my) * Math.min(1, dt * 4);
    var act = idx >= 0 ? secs[idx] : null;
    if (act === secRoom) {
      secRoom.style.setProperty('--mx', mouse.mx.toFixed(3));
      secRoom.style.setProperty('--my', mouse.my.toFixed(3));
    }
    if (act && act.classList.contains('s-team')) modBox.style.setProperty('--spin', (mouse.mx * 28).toFixed(2) + 'deg');
    swingBoard(dt);
    drawDust(dt);

    // 幻觉：字母打乱
    if (H > 0 && now - lastScramble > 1600 / H) { lastScramble = now; scramble(); }

    // 计时器
    if (idx >= 0 && now - lastHud > 250) {
      lastHud = now;
      var el = t0 ? (now - t0) / 1000 : 0;
      var se = (now - secStart) / 1000;
      var target = parseInt(secs[idx].getAttribute('data-time') || '0', 10);
      var planned = 0;
      for (var i = 0; i < idx; i++) planned += parseInt(secs[i].getAttribute('data-time') || '0', 10);
      function mmss(x) { x = Math.max(0, Math.floor(x)); return Math.floor(x / 60) + ':' + pad(x % 60); }
      $('#hud').innerHTML =
        'total <b' + (el > 360 ? ' class="over"' : '') + '>' + mmss(el) + '</b> / 6:00<br>' +
        'this ' + '<b' + (se > target ? ' class="over"' : '') + '>' + mmss(se) + '</b> / ' + mmss(target) + '<br>' +
        'plan at ' + mmss(planned) + ' · ' + pad(idx + 1) + ' / ' + pad(secs.length);
    }

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* ================= 开始 ================= */
  // 排练用：网址后面加 #6 直接从第 6 章开始
  // 刷新时不要停在上次滚到的半截位置
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);
  var startAt = clamp((parseInt(location.hash.slice(1), 10) || 1) - 1, 0, secs.length - 1);
  if (startAt) secs[startAt].scrollIntoView();
  lastY = window.scrollY;
  updatePins();
  updateFeather();
  updateActive();
})();
