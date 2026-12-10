// Shared quiz renderer. Called via window.initQuiz(data) from quiz.html.
// data.json schema:
//   title, subtitle?, eyebrow, description, subject, storageKey,
//   pointsPerQ?(=100), katex?(=false), tip?, footer?,
//   sections: [{ id, no, title, qs: [question] }]
// question types: single | multi | sort | input | numeric | flashcard
(function () {

// テーマ変数（--bg 等）と reset は /styles/theme.css で定義。initQuiz が <link> で読み込む。
const CSS = `
body{font-family:"Outfit","Noto Sans JP",sans-serif;background:radial-gradient(1100px 600px at 80% -8%,rgba(70,214,196,.10),transparent 55%),radial-gradient(900px 500px at 5% 5%,rgba(246,179,82,.07),transparent 50%),var(--bg);color:var(--ink);line-height:1.6;padding-top:var(--bar-h);padding-bottom:80px}
.wrap{max-width:880px;margin:0 auto;padding:0 18px}
header{padding:46px 0 30px;border-bottom:1px solid var(--line);background:linear-gradient(180deg,var(--bg2),transparent)}
.eyebrow{font-size:.72rem;letter-spacing:.34em;text-transform:uppercase;color:var(--teal);font-weight:600;margin-bottom:10px}
h1{font-family:"Fraunces",serif;font-weight:600;font-size:clamp(2rem,6vw,3rem);line-height:1.04}
.sub{color:var(--muted);margin-top:12px;font-size:1rem;max-width:600px}
.scoreboard{position:sticky;top:var(--bar-h);z-index:50;background:rgba(10,22,38,.82);backdrop-filter:blur(12px);border-bottom:1px solid var(--line)}
.scoreboard .wrap{display:flex;align-items:center;gap:14px;padding:11px 18px;flex-wrap:wrap}
.scorenum{font-family:"JetBrains Mono",monospace;font-size:1.05rem;color:var(--teal);font-weight:500}
.scorelbl{color:var(--muted);font-size:.85rem}
.bar{flex:1;min-width:120px;height:7px;background:var(--card2);border-radius:99px;overflow:hidden}
.bar>i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--teal-d),var(--teal));border-radius:99px;transition:width .5s ease}
.resetbtn{font-family:inherit;font-size:.78rem;color:var(--muted);background:none;border:1px solid var(--line);border-radius:8px;padding:5px 11px;cursor:pointer;transition:.2s}
.resetbtn:hover{color:var(--ink);border-color:var(--teal-d)}
.scoreboard.in-head{position:static;background:none;backdrop-filter:none;border:none}
.scoreboard.in-head .wrap{max-width:none;margin:0;padding:0;flex-wrap:nowrap;gap:10px;justify-content:center}
.scoreboard.in-head .scorenum{font-size:.95rem;white-space:nowrap}
.scoreboard.in-head .scorelbl{white-space:nowrap}
.scoreboard.in-head .bar{max-width:360px}
.scoreboard.in-head .resetbtn{white-space:nowrap}
body.appshell-docked section{scroll-margin-top:calc(var(--bar-h) + 16px)}
body.appshell-docked .num-main{top:calc(var(--bar-h) + 16px)}
nav.toc{display:flex;gap:8px;flex-wrap:wrap;padding:22px 0 6px}
nav.toc a{font-size:.82rem;color:var(--muted);text-decoration:none;padding:7px 13px;border:1px solid var(--line);border-radius:99px;background:var(--card);transition:.2s;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
nav.toc a:hover{color:var(--ink);border-color:var(--teal-d);transform:translateY(-1px)}
section{margin-top:44px;scroll-margin-top:calc(var(--bar-h) + 64px)}
.sec-head{display:flex;align-items:baseline;gap:14px;margin-bottom:6px}
.sec-no{font-family:"JetBrains Mono",monospace;font-size:.9rem;color:var(--teal);letter-spacing:.05em}
.sec-head h2{font-family:"Fraunces",serif;font-weight:600;font-size:1.5rem}
.sec-score{margin-left:auto;font-family:"JetBrains Mono",monospace;font-size:.82rem;color:var(--muted);white-space:nowrap;align-self:center}
.q{background:var(--card);border:1px solid var(--line);border-radius:15px;padding:18px 18px 16px;margin-bottom:14px;transition:border-color .25s}
.q.correct{border-color:var(--teal-d)}
.q.wrong{border-color:var(--rose)}
.q-top{display:flex;gap:12px;align-items:flex-start}
.qn{font-family:"JetBrains Mono",monospace;font-size:.78rem;color:var(--teal);background:rgba(70,214,196,.1);border:1px solid var(--line);border-radius:7px;padding:3px 8px;flex-shrink:0;margin-top:2px;min-width:34px;text-align:center}
.q-body{flex:1;min-width:0;max-width:100%}
.prompt{font-size:1.02rem;margin-bottom:4px}
.opts{display:flex;flex-wrap:wrap;gap:8px;margin-top:11px}
.opt{font-family:inherit;font-size:.95rem;color:var(--ink);background:var(--card2);border:1px solid var(--line);border-radius:10px;padding:9px 14px;cursor:pointer;transition:.16s;text-align:left}
.opt:hover:not(:disabled){border-color:var(--teal-d);transform:translateY(-1px)}
.opt:disabled{cursor:default}
.opt.pick-correct{background:rgba(95,224,168,.16);border-color:var(--good);color:#cdfbe5}
.opt.pick-wrong{background:rgba(240,107,142,.14);border-color:var(--bad);color:#ffd6e1}
.opt.reveal{border-color:var(--good);color:#cdfbe5}
.opt .lab{font-family:"JetBrains Mono",monospace;color:var(--teal);margin-right:7px;font-size:.85rem}
.opt.multi-selected{background:rgba(70,214,196,.18);border-color:var(--teal-d)}
.multi-submit{margin-top:8px}
.sort-bank{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;padding:10px;background:var(--bg2);border:1px dashed var(--line);border-radius:10px;min-height:40px}
.sort-item{font-family:inherit;font-size:.88rem;color:var(--ink);background:var(--card2);border:1px solid var(--line);border-radius:8px;padding:7px 12px;cursor:pointer;transition:.16s}
.sort-item:hover{border-color:var(--teal-d)}
.sort-answer{display:flex;flex-direction:column;gap:4px;margin-top:8px}
.sort-answer .slot{font-size:.85rem;padding:6px 10px;background:var(--bg2);border:1px dashed var(--line);border-radius:8px;color:var(--muted);min-height:34px;cursor:pointer}
.sort-answer .slot.filled{color:var(--ink);border-color:var(--teal-d);background:rgba(70,214,196,.08)}
.inrow{display:flex;gap:8px;margin-top:11px;flex-wrap:wrap}
.inrow input{flex:1;min-width:180px;font-family:inherit;font-size:.98rem;color:var(--ink);background:var(--bg2);border:1px solid var(--line);border-radius:10px;padding:10px 13px;outline:none;transition:.2s}
.inrow input:focus{border-color:var(--teal-d)}
.inrow input.ok{border-color:var(--good);background:rgba(95,224,168,.08)}
.inrow input.ng{border-color:var(--bad);background:rgba(240,107,142,.07)}
.btn{font-family:inherit;font-size:.9rem;font-weight:500;color:var(--bg);background:var(--teal);border:none;border-radius:10px;padding:10px 16px;cursor:pointer;transition:.2s}
.btn:hover{background:#5fe6d6}
.btn.ghost{background:none;color:var(--muted);border:1px solid var(--line)}
.btn.ghost:hover{color:var(--ink);border-color:var(--teal-d)}
.fb{margin-top:10px;font-size:.9rem;display:none}
.fb.show{display:block}
.fb .verdict{font-weight:600}
.fb .verdict.g{color:var(--good)}
.fb .verdict.b{color:var(--bad)}
.note{color:var(--muted);margin-top:4px;font-size:.88rem}
.tip{background:var(--card);border:1px solid var(--line);border-left:3px solid var(--amber);border-radius:10px;padding:12px 15px;margin-bottom:18px;font-size:.9rem;color:var(--muted)}
.tip b{color:var(--amber)}
footer{margin-top:60px;padding-top:24px;border-top:1px solid var(--line);color:var(--dim);font-size:.82rem;text-align:center}
@media(max-width:560px){.q-top{flex-direction:column;gap:7px;align-items:stretch}}
/* PC: 幅を広げ、問題を2列に。計算問題は左=問題と図、右=答え欄・ヒント・解答 */
@media(min-width:1000px){
.wrap{max-width:1180px}
section{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:16px;align-items:start}
section>*{grid-column:1/-1}
section>.q{grid-column:auto;margin-bottom:16px}
section>.q.q-num,section>.q.q-fc,section>.q:has(.katex),section>.q:has(.num-svg){grid-column:1/-1}
.num-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:28px;align-items:start}
.num-side{min-width:0}
.num-main{min-width:0;position:sticky;top:calc(var(--bar-h) + 70px)}
}
.num-svg svg,.num-svg img{cursor:zoom-out}
.fig-small svg,.fig-small img{cursor:zoom-in;max-width:220px!important;max-height:170px;width:auto}
.q .prompt,.q .num-hint,.q .num-reveal,.q .fb,.q .opt{max-width:100%;overflow-x:auto}
.q.kb-cur{outline:2px solid var(--teal-d);outline-offset:2px}
.kb-help{display:none}
@media(hover:hover) and (pointer:fine) and (min-width:1000px){.kb-help{display:block;margin:0 0 14px;font-size:.82rem;color:var(--dim)}.kb-help kbd{font-family:"JetBrains Mono",monospace;font-size:.78rem;border:1px solid var(--line);border-radius:5px;padding:1px 6px;background:var(--card2);color:var(--ink)}}
.num-tag{display:inline-block;font-family:"JetBrains Mono",monospace;font-size:.72rem;color:var(--teal);background:rgba(70,214,196,.1);border:1px solid var(--line);border-radius:6px;padding:2px 8px;margin-bottom:8px}
.num-svg{margin:10px 0;overflow-x:auto}
.num-svg svg{max-width:100%;height:auto;display:block}.num-svg img{max-width:min(100%,520px)!important;height:auto;display:block;margin:0 auto}.num-svg .fig-small img,.num-svg.fig-small img{max-width:220px!important}
.num-part{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px}
.num-label{font-size:.9rem;color:var(--muted);min-width:1.5em}
.num-input{font-family:inherit;font-size:.98rem;color:var(--ink);background:var(--bg2);border:1px solid var(--line);border-radius:10px;padding:9px 12px;width:150px;outline:none;transition:.2s}
.num-input:focus{border-color:var(--teal-d)}
.num-input.ok{border-color:var(--good);background:rgba(95,224,168,.08)}
.num-input.ng{border-color:var(--bad);background:rgba(240,107,142,.07)}
.num-unit{font-size:.85rem;color:var(--muted);white-space:nowrap}
.num-fb{font-size:.85rem;font-weight:600}
.num-fb.g{color:var(--good)}
.num-fb.b{color:var(--bad)}
.num-actions{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}
.num-hint{background:var(--bg2);border-left:3px solid var(--amber);border-radius:0 8px 8px 0;padding:9px 13px;margin-top:10px;font-size:.86rem;color:var(--muted);white-space:pre-line;line-height:1.8}
.num-reveal{background:rgba(95,224,168,.06);border-left:3px solid var(--good);border-radius:0 8px 8px 0;padding:9px 13px;margin-top:8px;font-size:.86rem;color:#cdfbe5;line-height:1.85}
.fc{margin-top:11px;cursor:pointer;perspective:1400px;outline:none;-webkit-tap-highlight-color:transparent}
.fc-inner{display:grid;transition:transform .45s cubic-bezier(.2,.7,.2,1);transform-style:preserve-3d;-webkit-transform-style:preserve-3d}
.fc.flipped .fc-inner{transform:rotateY(180deg)}
.fc-face{grid-area:1/1;background:var(--card2);border:1px solid var(--line);border-radius:14px;padding:20px 18px;backface-visibility:hidden;-webkit-backface-visibility:hidden;transition:border-color .2s}
.fc-back-face{transform:rotateY(180deg)}
.fc:hover .fc-face,.fc:focus-visible .fc-face{border-color:var(--teal-d)}
@media (prefers-reduced-motion:reduce){.fc-inner{transition:none}}
.fc-tag{display:inline-block;font-family:"JetBrains Mono",monospace;font-size:.7rem;color:var(--teal);border:1px solid var(--line);border-radius:6px;padding:2px 7px;margin-bottom:10px}
.fc-front{font-size:1.15rem;font-weight:600;color:var(--ink);line-height:1.5}
.fc-hint{font-size:.8rem;color:var(--dim);margin-top:10px}
.fc-back{font-size:.98rem;color:var(--ink);line-height:1.85}
.fc-actions{display:flex;gap:8px;margin-top:12px}
.nx-bar{display:flex;flex-direction:column;align-items:stretch;gap:8px;margin:26px 0 8px}
.nx-btn{display:block;text-align:center;padding:14px 16px;border-radius:12px;background:var(--teal,#46d6c4);color:var(--on-accent,#04221e);font-weight:700;text-decoration:none;line-height:1.5}
.nx-btn:hover{filter:brightness(1.07)}
.nx-sub{text-align:center;font-size:.82rem;color:var(--muted);text-decoration:underline}
.nx-bottom{margin-top:40px}
.sq-built{margin-top:10px;font-size:1.05rem;font-weight:700;line-height:1.9;overflow-wrap:anywhere}
.sq-w{display:inline-block;padding:1px 9px;margin:0 2px;border-radius:8px;background:var(--card2);border:1px solid var(--line)}
.sq-w.ok{color:var(--good)}.sq-w.bad{color:var(--bad)}.sq-w.cur{color:var(--muted);font-weight:400}
.sq-step{margin-top:10px;font-size:.78rem;color:var(--muted)}
.sg-ans{margin-top:12px;padding:10px 14px;background:var(--card2);border:1px solid var(--line);border-radius:10px}
.sg-lab{font-size:.72rem;color:var(--muted);font-weight:700}
.sg-val{font-size:1.05rem;font-weight:700;margin-top:2px;overflow-wrap:anywhere}
.sg-ask{margin-top:12px;font-size:.9rem;color:var(--muted)}
.q.correct .fc-face{border-color:var(--teal-d);background:rgba(70,214,196,.06)}
.q.hash-highlight{outline:2px solid var(--teal);outline-offset:3px;transition:outline-color .6s}
.q-ref{margin:6px 0 2px;font-size:.82rem}
.q-ref a{color:var(--teal);text-decoration:none;font-weight:700}
.q-ref a:hover{text-decoration:underline}
`;

// Module-level state
let _data, _sections, _storageKey, _state = {};
const _seqOrder = {}; // 1語ずつ選ぶ問題の選択肢の並び(画面を開いている間だけ保つ)
const _fcFlipped = {}; // 単語帳の表裏。保存しない（再読み込みで必ず表に戻る）
// 略語の発音ボタン(data.speak が true のテストだけ。ブラウザの音声合成で読み上げる)
const SAY_WORD = {LAN:'lan',MAC:'mack',PON:'pon',SINET:'sy net',SIP:'sip',DoS:'doss',VoIP:'voyp',WEP:'wep',QAM:'kwam',WWW:'double u double u double u',FDDI:'F D D I',CATV:'C A T V'};
function sayText(abbr) {
  if (q_say_override(abbr)) return q_say_override(abbr);
  return abbr.split('/').map(p => /^[A-Z0-9]+$/.test(p) ? p.split('').join(' ') : p).join(', ');
}
function q_say_override(abbr) { return SAY_WORD[abbr] || ''; }
window.sayAbbr = function (abbr) {
  if (!window.speechSynthesis) { alert('このブラウザは音声読み上げに対応していません'); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(sayText(abbr));
  u.lang = 'en-US'; u.rate = 0.85;
  speechSynthesis.speak(u);
};
function speakBtn(q) {
  if (!_data.speak || typeof q.q !== 'string') return '';
  const m = q.q.match(/<b>([A-Za-z0-9\/]+)<\/b>/);
  if (!m) return '';
  return ` <button type="button" class="btn ghost" style="padding:2px 10px;font-size:.8rem;vertical-align:middle" title="発音を聞く" onclick="sayAbbr('${m[1]}')">🔊 発音</button>`;
}

function getQ(secId, key) {
  const sec = _sections.find(s => s.id === secId);
  if (!sec) return null;
  const qi = parseInt(key.slice(secId.length + 1));
  return sec.qs[qi];
}

function norm(s) {
  return String(s).replace(/[　\s]/g, '').toLowerCase().replace(/[，,。．.、]/g, '');
}
function matchInput(val, ans) {
  const n = norm(val);
  const list = Array.isArray(ans) ? ans : [ans];
  return list.some(a => { const na = norm(a); return na === n || n.includes(na) || na.includes(n); });
}
function labelChar(i) { return String.fromCharCode(65 + i) + '.'; }

function save() {
  localStorage.setItem(_storageKey, JSON.stringify(_state));
  if (window.progressSave) progressSave(_storageKey, _state);
}

function computeScore() {
  let done = 0, total = 0;
  _sections.forEach(sec => sec.qs.forEach((_, qi) => {
    total++;
    if (_state[`${sec.id}_${qi}`] === 1) done++;
  }));
  return { done, total };
}

// #q_<secId>_<index> 付きURLで開いたとき、その問までスクロールして一時的にハイライトする
function scrollToHash() {
  if (!location.hash) return;
  const el = document.getElementById(location.hash.slice(1));
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  el.classList.add('hash-highlight');
  setTimeout(() => el.classList.remove('hash-highlight'), 2200);
}

function updateScore() {
  const { done, total } = computeScore();
  document.getElementById('sNum').textContent = `${done} / ${total}`;
  document.getElementById('sBar').style.width = total ? `${done / total * 100}%` : '0%';
}

window.resetAll = function () {
  if (!confirm('進捗をリセットしますか？')) return;
  _state = {};
  localStorage.setItem(_storageKey, '{}');
  localStorage.setItem(_storageKey + '_reset', '1');
  if (window.progressSaveNow) progressSaveNow(_storageKey, {});
  location.reload();
};

function typeset(el) {
  if (window.renderMathInElement) {
    try {
      renderMathInElement(el, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false }
        ],
        throwOnError: false
      });
    } catch (e) {}
  }
}

function renderAll() {
  const app = document.getElementById('app');
  const toc = document.getElementById('toc');
  toc.innerHTML = ''; app.innerHTML = '';
  // ページの一番上にも「ロードマップへ戻る」(2026-11-26 ユーザー指示)
  if (_data.roadmap) {
    const top = document.createElement('div');
    top.className = 'rm-top';
    top.innerHTML = `<a href="/roadmap.html?d=${_data.roadmap}" style="display:inline-block;margin:4px 0 10px;font-size:.85rem;color:var(--muted);text-decoration:none;border:1px solid var(--border,rgba(128,128,128,.4));border-radius:999px;padding:5px 14px">← ロードマップへ戻る</a>`;
    app.appendChild(top);
  }

  _sections.forEach(sec => {
    const a = document.createElement('a');
    a.href = `#${sec.id}`; a.textContent = `${sec.no} ${sec.title}`;
    toc.appendChild(a);

    const el = document.createElement('section');
    el.id = sec.id;
    let secDone = 0;
    sec.qs.forEach((_, qi) => { if (_state[`${sec.id}_${qi}`] === 1) secDone++; });
    el.innerHTML = `<div class="sec-head"><span class="sec-no">${sec.no}</span><h2>${sec.title}</h2><span class="sec-score" id="ss_${sec.id}">${secDone}/${sec.qs.length}</span></div>`;
    sec.qs.forEach((q, qi) => el.appendChild(buildQuestion(q, qi, `${sec.id}_${qi}`, sec.id)));
    app.appendChild(el);
  });

  updateScore();
  typeset(app);
  addNextButtons();
}

// ---- 「次に進む」ボタン: data.roadmap のステップ順から作る ----
let _rmSteps = null;
function stepKey(href) {
  const m = String(href || '').match(/[?&]d=([^&#]+)#?(.*)$/);
  return m ? { d: decodeURIComponent(m[1]), h: m[2] || '' } : null;
}
function nextBox(from, rmHref) {
  const nx = _rmSteps[from + 1];
  const div = document.createElement('div');
  div.className = 'nx-bar';
  if (nx) {
    div.innerHTML = `<a class="nx-btn" href="${nx.href || rmHref}">次に進む: ${nx.label}${nx.minutes ? `(約${nx.minutes}分)` : ''} →</a><a class="nx-sub" href="${rmHref}">ロードマップへ</a>`;
  } else {
    div.innerHTML = `<a class="nx-btn" href="${rmHref}">ロードマップへ戻る →</a>`;
  }
  return div;
}
function addNextButtons() {
  if (!_data.roadmap || !_rmSteps) return;
  document.querySelectorAll('.nx-bar').forEach(e => e.remove());
  const cur = new URLSearchParams(location.search).get('d');
  const rmHref = '/roadmap.html?d=' + _data.roadmap;
  const mine = [];
  _rmSteps.forEach((s, i) => { const k = stepKey(s.href); if (k && k.d === cur) mine.push({ i, h: k.h }); });
  // セクションごとのステップ(#r1 など)は、そのセクションの終わりに
  mine.filter(m => m.h).forEach(m => {
    const sec = document.getElementById(m.h);
    if (sec && sec.tagName === 'SECTION') sec.appendChild(nextBox(m.i, rmHref));
  });
  // テスト全体のステップ、または最後は、ページの一番下に
  const whole = mine.filter(m => !m.h);
  const last = whole.length ? whole[0].i : (mine.length ? mine[mine.length - 1].i : -2);
  const app = document.getElementById('app');
  const lastSec = app.lastElementChild;
  if (lastSec && lastSec.querySelector(':scope > .nx-bar')) return; // 最後のセクションに既にある
  const box = nextBox(last, rmHref);
  box.classList.add('nx-bottom');
  app.appendChild(box);
}
function loadRoadmapForNext() {
  if (!_data.roadmap) return;
  fetch('/' + _data.roadmap).then(r => r.json()).then(j => { _rmSteps = j.steps || []; addNextButtons(); }).catch(() => {});
}

// 選択問題のヒント(答える前だけ。ボタンで開閉)。数値・入力問題は別の仕組み
function hintBox(q, unanswered) {
  if (!q.hint || !unanswered) return '';
  return `<div class="num-actions"><button class="btn ghost" onclick="var h=this.parentNode.nextElementSibling;h.hidden=!h.hidden">💡 ヒント</button></div><div class="num-hint" hidden>${q.hint}</div>`;
}

function buildQuestion(q, qi, key, secId) {
  const div = document.createElement('div');
  div.className = 'q' + (q.type === 'numeric' ? ' q-num' : '') + (q.type === 'flashcard' ? ' q-fc' : '') + (_state[key] === 1 ? ' correct' : _state[key] === -1 ? ' wrong' : '');
  div.id = `q_${key}`;

  const isNum = q.type === 'numeric';
  let inner = `<div class="q-top"><span class="qn">Q${qi + 1}</span><div class="q-body">${isNum ? '<div class="num-cols"><div class="num-main">' : ''}${q.q != null ? `<div class="prompt">${q.q}${speakBtn(q)}</div>` : ''}${q.ref ? `<div class="q-ref">${q.ref}</div>` : ''}${(!isNum && q.svg) ? `<div class="num-svg">${q.svg}</div>` : ''}`;

  if (q.type === 'single') {
    inner += `<div class="opts">`;
    q.opts.forEach((o, oi) => {
      let cls = 'opt';
      if (_state[key] !== undefined) {
        if (o === q.ans) cls += ' reveal';
        if (_state[key + '_pick'] === o && o !== q.ans) cls += ' pick-wrong';
        if (_state[key + '_pick'] === o && o === q.ans) cls += ' pick-correct';
      }
      const dis = _state[key] !== undefined ? 'disabled' : '';
      inner += `<button class="${cls}" ${dis} onclick="pickSingle('${key}','${secId}',${oi})"><span class="lab">${labelChar(oi)}</span>${o}</button>`;
    });
    inner += `</div>`;
    inner += hintBox(q, _state[key] === undefined);

  } else if (q.type === 'multi') {
    inner += `<div class="opts">`;
    q.opts.forEach((o, oi) => {
      let cls = 'opt';
      const sel = _state[key + '_sel'] && _state[key + '_sel'].includes(o);
      if (sel) cls += ' multi-selected';
      if (_state[key] !== undefined) {
        if (q.ans.includes(o)) cls += ' reveal';
        if (sel && !q.ans.includes(o)) cls += ' pick-wrong';
        if (sel && q.ans.includes(o)) cls += ' pick-correct';
      }
      const dis = _state[key] !== undefined ? 'disabled' : '';
      inner += `<button class="${cls}" ${dis} onclick="toggleMulti('${key}','${secId}',${oi})"><span class="lab">${labelChar(oi)}</span>${o}</button>`;
    });
    inner += `</div>`;
    inner += hintBox(q, _state[key] === undefined);
    if (_state[key] === undefined) {
      inner += `<div class="multi-submit"><button class="btn" onclick="submitMulti('${key}','${secId}')">採点</button></div>`;
    }

  } else if (q.type === 'sort') {
    const placed = _state[key + '_placed'] || [];
    inner += `<div class="sort-bank">`;
    q.items.forEach((item, ii) => {
      if (placed.includes(item)) return;
      inner += `<button class="sort-item" onclick="placeSortItem('${key}','${secId}',${ii})">${item}</button>`;
    });
    inner += `</div><div class="sort-answer">`;
    q.items.forEach((_, ii) => {
      const f = placed[ii] || '';
      inner += `<div class="slot${f ? ' filled' : ''}" onclick="removeSortItem('${key}','${secId}',${ii})">${ii + 1}. ${f || 'ここをタップして削除'}</div>`;
    });
    inner += `</div>`;
    if (placed.length === q.items.length && _state[key] === undefined) {
      inner += `<div class="multi-submit"><button class="btn" onclick="submitSort('${key}','${secId}')">採点</button></div>`;
    }

  } else if (q.type === 'input') {
    const val = _state[key + '_val'] || '';
    const inputCls = _state[key] === 1 ? 'ok' : _state[key] === -1 ? 'ng' : '';
    const dis = _state[key] !== undefined ? 'disabled' : '';
    inner += `<div class="inrow">
      <input id="inp_${key}" type="text" value="${val.replace(/"/g, '&quot;')}" ${dis} class="${inputCls}" placeholder="答えを入力"
        onkeydown="if(event.key==='Enter')submitInput('${key}','${secId}')">
      ${_state[key] === undefined ? `<button class="btn" onclick="submitInput('${key}','${secId}')">採点</button>` : ''}
      ${_state[key] !== undefined && _state[key] !== 1 ? `<button class="btn ghost" onclick="revealInput('${key}','${secId}')">答えを見る</button>` : ''}
    </div>`;
    if (q.hint && _state[key] === undefined) {
      inner += `<div class="note" style="margin-top:6px">💡 ヒント: ${q.hint}</div>`;
    }

  } else if (q.type === 'numeric') {
    const parts = Array.isArray(q.parts) ? q.parts : [];
    if (q.tag) inner += `<div class="num-tag">${q.tag}</div>`;
    if (q.svg) inner += `<div class="num-svg">${q.svg}</div>`;
    inner += `</div><div class="num-side">`;
    parts.forEach((pt, pi) => {
      const pk = key + '_p' + pi;
      const st = _state[pk];
      const cls = st === 1 ? 'ok' : st === -1 ? 'ng' : '';
      const dis = st === 1 ? 'disabled' : '';
      inner += `<div class="num-part">
        ${pt.label ? `<span class="num-label">${pt.label}</span>` : ''}
        <input class="num-input ${cls}" id="ni_${pk}" inputmode="decimal" ${dis} placeholder="答え"
          onkeydown="if(event.key==='Enter')numCheck('${key}','${secId}',${pi})">
        ${pt.unit ? `<span class="num-unit">${pt.unit}</span>` : ''}
        ${st === 1 ? '' : `<button class="btn" onclick="numCheck('${key}','${secId}',${pi})">確認</button>`}
        <span class="num-fb ${st === 1 ? 'g' : st === -1 ? 'b' : ''}" id="nf_${pk}">${st === 1 ? '✓ 正解' : st === -1 ? '✗ もう一度' : ''}</span>
      </div>`;
    });
    if (q.hint || q.reveal) {
      inner += `<div class="num-actions">`;
      if (q.hint) inner += `<button class="btn ghost" onclick="numHint('${key}')">💡 ヒント</button>`;
      if (q.reveal) inner += `<button class="btn ghost" onclick="numReveal('${key}','${secId}')">📖 解答を見る</button>`;
      inner += `</div>`;
    }
    inner += `</div></div>`; // num-side と num-cols を閉じる。ヒント・解答は全幅で下に出す
    if (q.hint) inner += `<div class="num-hint" id="nh_${key}" hidden>${q.hint}</div>`;
    if (q.reveal) {
      const rv = Array.isArray(q.reveal) ? q.reveal : [q.reveal];
      inner += `<div class="num-reveal" id="nr_${key}" ${_state[key + '_revealed'] ? '' : 'hidden'}>${rv.map(s => `<div>${s}</div>`).join('')}</div>`;
    }

  } else if (q.type === 'flashcard') {
    const known = _state[key] === 1;
    const flipped = !!_fcFlipped[key];
    const tag = q.tag ? `<div class="fc-tag">${q.tag}</div>` : '';
    inner += `<div class="fc${flipped ? ' flipped' : ''}" id="fc_${key}" role="button" tabindex="0" aria-pressed="${flipped}" aria-label="カードを裏返す" onclick="fcFlip('${key}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();fcFlip('${key}')}">
      <div class="fc-inner">
        <div class="fc-face fc-front-face">${tag}<div class="fc-front">${q.front}</div><div class="fc-hint">タップで裏返す</div></div>
        <div class="fc-face fc-back-face">${tag}<div class="fc-back">${q.back}</div><div class="fc-hint">タップで表に戻す</div></div>
      </div>
    </div>`;
    inner += `<div class="fc-actions">
      <button class="btn ${known ? '' : 'ghost'}" onclick="fcMark('${key}','${secId}',1)">${known ? '✓ 覚えた' : '覚えた'}</button>
      <button class="btn ${known ? 'ghost' : ''}" onclick="fcMark('${key}','${secId}',0)">まだ</button>
    </div>`;
  }

  if (q.type === 'seq') {
    const total = q.parts.length;
    const step = _state[key + '_si'] || 0;
    const wr = String(_state[key + '_sw'] || '');
    let built = '';
    for (let i = 0; i < Math.min(step, total); i++) {
      built += `<span class="sq-w ${wr[i] === '1' ? 'bad' : 'ok'}">${q.parts[i].ans}</span> `;
    }
    if (step < total) built += `<span class="sq-w cur">＿＿＿</span>`;
    inner += `<div class="sq-built">${built}</div>`;
    if (step < total) {
      const part = q.parts[step];
      if (!_seqOrder[key + '_' + step]) {
        const idx = part.opts.map((_, i) => i);
        for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
        _seqOrder[key + '_' + step] = idx;
      }
      inner += `<div class="sq-step">${step + 1}語目 / ${total}語</div><div class="opts">`;
      _seqOrder[key + '_' + step].forEach((oi, k) => {
        inner += `<button class="opt" onclick="seqPick('${key}','${secId}',${oi})"><span class="lab">${labelChar(k)}</span>${part.opts[oi]}</button>`;
      });
      inner += `</div>`;
    }
  }

  if (q.type === 'seq' && _state[key] !== undefined) {
    const ok = _state[key] === 1;
    inner += `<div class="fb show"><span class="verdict ${ok ? 'g' : 'b'}">${ok ? '✓ 正解' : '✗ 不正解(赤い語を間違えた。正しい綴りを紙に書き直す)'}</span>${q.note ? `<div class="note">${q.note}</div>` : ''}</div>`;
  }

  if (q.type === 'selfgrade') {
    const shown = !!_state[key + '_shown'] || _state[key] !== undefined;
    if (!shown) {
      inner += hintBox(q, true);
      inner += `<div class="fc-actions"><button class="btn" onclick="sgShow('${key}','${secId}')">書いた → 答えを見る</button></div>`;
    } else {
      inner += `<div class="sg-ans"><div class="sg-lab">正解</div><div class="sg-val">${q.answer}</div></div>`;
      if (_state[key] === undefined) {
        inner += q.check
          ? `<div class="sg-ask">自分で解いて、答えと合ってた?</div><div class="fc-actions"><button class="btn" onclick="sgMark('${key}','${secId}',1)">☑ できました</button><button class="btn ghost" onclick="sgMark('${key}','${secId}',-1)">☐ まだ(解き直す)</button></div>`
          : `<div class="sg-ask">自分の答えは、綴りまで1文字も違わず合っていた?</div><div class="fc-actions"><button class="btn" onclick="sgMark('${key}','${secId}',1)">○ 合ってた</button><button class="btn ghost" onclick="sgMark('${key}','${secId}',-1)">× 違った</button></div>`;
      }
    }
  }

  if (q.type !== 'numeric' && q.type !== 'flashcard' && q.type !== 'selfgrade' && q.type !== 'seq') {
    const fbShow = _state[key] !== undefined ? 'show' : '';
    const ok = _state[key] === 1;
    inner += `<div class="fb ${fbShow}"><span class="verdict ${ok ? 'g' : 'b'}">${ok ? '✓ 正解' : '✗ 不正解'}</span>${q.note ? `<div class="note">${q.note}</div>` : ''}</div>`;
  }
  if (q.type === 'selfgrade' && _state[key] !== undefined) {
    const ok = _state[key] === 1;
    inner += `<div class="fb show"><span class="verdict ${ok ? 'g' : 'b'}">${q.check ? (ok ? '☑ できました' : '☐ まだ(解説を読んで、もう一度解く)') : (ok ? '✓ 合ってた' : '✗ 違った(正しい綴りを紙にもう一度書く)')}</span>${q.note ? `<div class="note">${q.note}</div>` : ''}</div>`;
  }
  inner += `</div></div>`;
  div.innerHTML = inner;
  return div;
}

function refreshQ(key, secId) {
  const sec = _sections.find(s => s.id === secId);
  if (!sec) return;
  const qi = parseInt(key.slice(secId.length + 1));
  const old = document.getElementById('q_' + key);
  if (!old) return;
  const newCard = buildQuestion(sec.qs[qi], qi, key, secId);
  old.replaceWith(newCard);
  typeset(newCard);
  let done = 0;
  sec.qs.forEach((_, i) => { if (_state[`${secId}_${i}`] === 1) done++; });
  const ss = document.getElementById('ss_' + secId);
  if (ss) ss.textContent = `${done}/${sec.qs.length}`;
  updateScore();
}

function award(key) {
  if (_data.noPoints) return; // ランダム抽出の模試など、周回でポイントを稼がれたくないテスト用
  if (window.addPoints) addPoints(_data.pointsPerQ || 100, _storageKey, key, true, _data.subject);
}

window.pickSingle = function (key, secId, oi) {
  const q = getQ(secId, key); if (!q || _state[key] !== undefined) return;
  const chosen = q.opts[oi];
  if (chosen === q.ans) award(key);
  _state[key] = chosen === q.ans ? 1 : -1;
  _state[key + '_pick'] = chosen;
  save(); refreshQ(key, secId);
};

window.toggleMulti = function (key, secId, oi) {
  const q = getQ(secId, key); if (!q || _state[key] !== undefined) return;
  const opt = q.opts[oi];
  if (!_state[key + '_sel']) _state[key + '_sel'] = [];
  const idx = _state[key + '_sel'].indexOf(opt);
  if (idx > -1) _state[key + '_sel'].splice(idx, 1);
  else _state[key + '_sel'].push(opt);
  save(); refreshQ(key, secId);
};

window.submitMulti = function (key, secId) {
  const q = getQ(secId, key); if (!q || _state[key] !== undefined) return;
  const sel = _state[key + '_sel'] || [];
  const correct = sel.length === q.ans.length && q.ans.every(a => sel.includes(a));
  if (correct) award(key);
  _state[key] = correct ? 1 : -1;
  save(); refreshQ(key, secId);
};

window.placeSortItem = function (key, secId, ii) {
  const q = getQ(secId, key); if (!q || _state[key] !== undefined) return;
  const item = q.items[ii];
  if (!_state[key + '_placed']) _state[key + '_placed'] = [];
  if (_state[key + '_placed'].includes(item)) return;
  _state[key + '_placed'].push(item);
  save(); refreshQ(key, secId);
};

window.removeSortItem = function (key, secId, idx) {
  if (_state[key] !== undefined || !_state[key + '_placed']) return;
  _state[key + '_placed'].splice(idx, 1);
  save(); refreshQ(key, secId);
};

window.submitSort = function (key, secId) {
  const q = getQ(secId, key); if (!q || _state[key] !== undefined) return;
  const placed = _state[key + '_placed'] || [];
  // norm() で比較（語群と正解の大文字小文字・句読点の揺れを吸収）
  const correct = placed.length === q.ans.length && q.ans.every((a, i) => norm(placed[i] || '') === norm(a));
  if (correct) award(key);
  _state[key] = correct ? 1 : -1;
  save(); refreshQ(key, secId);
};

window.submitInput = function (key, secId) {
  const q = getQ(secId, key); if (!q || _state[key] !== undefined) return;
  const val = (document.getElementById('inp_' + key) || {}).value || '';
  _state[key + '_val'] = val.trim();
  const correct = matchInput(val, q.ans);
  if (correct) award(key);
  _state[key] = correct ? 1 : -1;
  save(); refreshQ(key, secId);
};

window.revealInput = function (key, secId) {
  const q = getQ(secId, key); if (!q) return;
  _state[key + '_val'] = Array.isArray(q.ans) ? q.ans[0] : q.ans;
  _state[key] = -1;
  save(); refreshQ(key, secId);
};

window.numCheck = function (key, secId, pi) {
  const q = getQ(secId, key); if (!q) return;
  const part = (q.parts || [])[pi]; if (!part) return;
  const pk = key + '_p' + pi;
  if (_state[pk] === 1) return; // 正解済みはロック
  const inp = document.getElementById('ni_' + pk);
  let v = parseFloat(String((inp || {}).value || '').replace(/[,，\s]/g, ''));
  if (isNaN(v)) { if (inp) inp.classList.add('ng'); return; }
  if (part.mult) v = v * part.mult;
  const diff = Math.abs(v - part.ans);
  const scale = Math.max(1, Math.abs(part.ans));
  let ok;
  if (typeof part.abs === 'number') ok = diff <= Math.max(part.abs, 1e-9 * scale);
  else if (typeof part.tol === 'number') ok = diff <= Math.max(part.tol * Math.abs(part.ans), 1e-9 * scale);
  else if (part.angle) ok = diff <= 2;
  else ok = diff <= 0.02 * Math.abs(part.ans);
  _state[pk] = ok ? 1 : -1;
  if (ok && window.addPoints) {
    addPoints(_data.pointsPerPart || _data.pointsPerQ || 100, _storageKey, pk, true, _data.subject);
  }
  const parts = q.parts || [];
  const allOk = parts.length > 0 && parts.every((_, i) => _state[key + '_p' + i] === 1);
  const anyNg = parts.some((_, i) => _state[key + '_p' + i] === -1);
  if (allOk) _state[key] = 1;
  else if (anyNg) _state[key] = -1;
  else delete _state[key];
  save(); refreshQ(key, secId);
};

window.numHint = function (key) {
  const el = document.getElementById('nh_' + key);
  if (el) el.hidden = !el.hidden;
};

window.numReveal = function (key, secId) {
  _state[key + '_revealed'] = 1;
  save(); refreshQ(key, secId);
};

window.seqPick = function (key, secId, oi) {
  const q = getQ(secId, key); if (!q || _state[key] !== undefined) return;
  const step = _state[key + '_si'] || 0; if (step >= q.parts.length) return;
  const bad = q.parts[step].opts[oi] !== q.parts[step].ans;
  _state[key + '_sw'] = String(_state[key + '_sw'] || '') + (bad ? '1' : '0');
  _state[key + '_si'] = step + 1;
  if (step + 1 >= q.parts.length) {
    const allOk = !/1/.test(_state[key + '_sw']);
    if (allOk) award(key);
    _state[key] = allOk ? 1 : -1;
  }
  save(); refreshQ(key, secId);
};
window.sgShow = function (key, secId) {
  _state[key + '_shown'] = 1; save(); refreshQ(key, secId);
};
window.sgMark = function (key, secId, val) {
  if (_state[key] !== undefined) return;
  if (val === 1) award(key);
  _state[key] = val; save(); refreshQ(key, secId);
};

window.fcFlip = function (key) {
  _fcFlipped[key] = !_fcFlipped[key];
  const el = document.getElementById('fc_' + key);
  if (el) {
    el.classList.toggle('flipped', _fcFlipped[key]);
    el.setAttribute('aria-pressed', String(_fcFlipped[key]));
  }
};

window.fcMark = function (key, secId, val) {
  if (val) _state[key] = 1;
  else delete _state[key];
  delete _state[key + '_shown']; // 旧仕様の「裏を見た」記録は使わない
  _fcFlipped[key] = false;       // 判定したら表に戻す（次の周回で答えが見えないように）
  save(); refreshQ(key, secId);
};

function addScript(src, onload) {
  const s = document.createElement('script');
  s.src = src;
  if (onload) s.onload = onload;
  document.body.appendChild(s);
}

// 選択肢が自前で番号を持つもの（① / (A) / A.）。並べ替えると番号と位置がずれる。
const SELF_NUMBERED = /^\s*(?:[①-⑳]|\(?[A-Ea-e]\)[.．]?\s|[A-Ea-e][.．]\s)/;
// 他の選択肢を参照するもの（「すべて」「上記」「AとBが正解」など）。並べ替え不可。
const CROSS_REF = /すべて|全て|上記|下記|いずれも|どれも|両方|該当なし|正しいものはない|と.{0,4}が正解|および.{0,4}が正解/;

// data.json を描画前に正規化する。
//   (1) ans が数値（0始まりの選択肢番号）で書かれていればテキストに直す
//   (2) 選択肢をシャッフルする（作問側が「正解を先頭」で書いても位置で当たらないように）
// 保存済みの回答は選択肢テキストで持っているので、並べ替えても復元は壊れない。
function prepareQuestions(data) {
  (data.sections || []).forEach(function (sec) {
    (sec.qs || []).forEach(function (q) {
      if (!Array.isArray(q.opts)) return;

      // (0) type 欠落の補完。opts があるのに type が無いと描画の分岐に入らず
      //     選択肢が1つも出ない（例: seigyogaku-vocab は全64問で欠落していた）
      if (q.type === undefined || q.type === null || q.type === '') {
        q.type = Array.isArray(q.ans) ? 'multi' : 'single';
      }

      // (1) 数値インデックス → テキスト（並べ替えより前に行う）
      if (typeof q.ans === 'number') {
        if (q.opts[q.ans] !== undefined) q.ans = q.opts[q.ans];
      } else if (Array.isArray(q.ans)) {
        q.ans = q.ans.map(function (a) {
          return (typeof a === 'number' && q.opts[a] !== undefined) ? q.opts[a] : a;
        });
      }

      // (2) シャッフル
      if (q.type !== 'single' && q.type !== 'multi') return;   // sort/input は対象外
      if (q.noShuffle) return;                                  // 明示的な除外
      if (q.opts.some(function (o) {
        return SELF_NUMBERED.test(String(o)) || CROSS_REF.test(String(o));
      })) return;

      for (let i = q.opts.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = q.opts[i]; q.opts[i] = q.opts[j]; q.opts[j] = t;
      }
    });
  });
}

// ---- PC: キーボード操作(スマホでは押されないだけなので判定は不要) ----
let _kbId = null, _kbBound = false;
function kbMark() {
  document.querySelectorAll('.q.kb-cur').forEach(e => { if (e.id !== _kbId) e.classList.remove('kb-cur'); });
  const el = _kbId && document.getElementById(_kbId);
  if (el) el.classList.add('kb-cur');
  return el || null;
}
function kbCurrent() {
  const el = kbMark();
  if (el) return el;
  const qs = Array.from(document.querySelectorAll('#app .q'));
  return qs.find(q => q.getBoundingClientRect().bottom > 150) || qs[0] || null;
}
function kbGo(dir) {
  const qs = Array.from(document.querySelectorAll('#app .q'));
  if (!qs.length) return;
  const cur = kbCurrent();
  const i = Math.max(0, Math.min(qs.length - 1, qs.indexOf(cur) + dir));
  _kbId = qs[i].id; kbMark();
  qs[i].scrollIntoView({ block: 'center', behavior: 'smooth' });
  const inp = qs[i].querySelector('.num-input:not(:disabled)');
  if (inp) inp.focus({ preventScroll: true });
}
function setupKeyboard() {
  if (_kbBound) return; _kbBound = true;
  // 図をクリックで小さく/大きく切り替え
  document.addEventListener('click', e => {
    const im = e.target.closest && e.target.closest('.num-svg svg,.num-svg img');
    if (im) (im.closest('figure') || im.closest('.num-svg')).classList.toggle('fig-small');
  });
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) {
      if (e.key === 'Escape') t.blur();
      return;
    }
    const k = e.key;
    if (k === 'j' || k === 'k') { e.preventDefault(); kbGo(k === 'j' ? 1 : -1); return; }
    const cur = kbCurrent();
    if (!cur) return;
    let btn = null;
    if (/^[1-9]$/.test(k)) btn = cur.querySelectorAll('.opt:not(:disabled)')[Number(k) - 1];
    else if (k === 'Enter' && tag !== 'BUTTON' && tag !== 'A') btn = cur.querySelector('.multi-submit .btn');
    else if (k === 'h') btn = cur.querySelector('[onclick^="numHint"]');
    else if (k === 'r') btn = cur.querySelector('[onclick^="numReveal"]');
    else if (k === 'f') btn = cur.querySelector('.fc');
    if (!btn) return;
    e.preventDefault();
    _kbId = cur.id;
    btn.click();
    setTimeout(kbMark, 0);
  });
}

window.initQuiz = function (data) {
  prepareQuestions(data);
  _data = data;
  _sections = data.sections;
  _storageKey = data.storageKey;
  loadRoadmapForNext();

  // Inject theme vars + fonts + CSS
  const themeLink = document.createElement('link');
  themeLink.rel = 'stylesheet';
  themeLink.href = '/styles/theme.css';
  document.head.appendChild(themeLink);

  const fontLink = document.createElement('link');
  fontLink.rel = 'stylesheet';
  fontLink.href = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Outfit:wght@400;500;600;700&family=Noto+Sans+JP:wght@400;500;700&family=JetBrains+Mono:wght@500&display=swap';
  document.head.appendChild(fontLink);

  if (data.katex) {
    const kl = document.createElement('link');
    kl.rel = 'stylesheet';
    kl.href = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css';
    document.head.appendChild(kl);
  }

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  // Build DOM
  document.title = data.title;
  document.body.innerHTML = `
    <div id="app-shell-bar"></div>
    <div class="scoreboard"><div class="wrap">
      <span class="scorenum" id="sNum">0 / 0</span>
      <span class="scorelbl">正解</span>
      <div class="bar"><i id="sBar"></i></div>
      <button class="resetbtn" onclick="resetAll()">リセット</button>
    </div></div>
    <header><div class="wrap">
      <div class="eyebrow">${data.eyebrow || ''}</div>
      <h1>${data.title}${data.subtitle ? `<br><span style="font-size:.55em;color:var(--teal)">${data.subtitle}</span>` : ''}</h1>
      <p class="sub">${data.description || ''}</p>
    </div></header>
    <div class="wrap">
      <nav class="toc" id="toc"></nav>
      ${data.tip ? `<div class="tip" style="margin-top:18px"><b>使い方：</b>${data.tip}</div>` : ''}
      <div class="kb-help">キーボード: <kbd>j</kbd>/<kbd>k</kbd> 次/前の問題 ・ <kbd>1</kbd>〜<kbd>9</kbd> 選択肢 ・ <kbd>Enter</kbd> 採点 ・ <kbd>h</kbd> ヒント ・ <kbd>r</kbd> 解答 ・ <kbd>f</kbd> カードを裏返す ・ <kbd>Esc</kbd> 入力欄を出る</div>
      <div id="app"></div>
      ${data.footer ? `<footer>${data.footer}</footer>` : ''}
    </div>
  `;

  // Load state
  try { _state = JSON.parse(localStorage.getItem(_storageKey) || '{}'); } catch (e) { _state = {}; }

  renderAll();
  scrollToHash();
  setupKeyboard();

  // Set up progress sync before progress.js loads
  window._quizSync = async function () {
    if (localStorage.getItem(_storageKey + '_reset')) {
      localStorage.removeItem(_storageKey + '_reset');
      return;
    }
    const s = await progressLoad(_storageKey);
    if (!s || !Object.keys(s).length) return;
    let chg = false;
    for (const k in s) { if (s[k] && !_state[k]) { _state[k] = s[k]; chg = true; } }
    if (chg) { save(); renderAll(); }
  };

  window.QUIZ_SUBJECT = data.subject;

  // 共通ヘッダー（← 武藤模試・アイコン・ポイント・☰）は app-shell。同じ試験の横断ナビも app-shell が出す
  // 読み込み順: supabase → api → nav → app-shell(mount) → points → progress
  addScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2', function () {
    addScript('/js/api.js', function () {
      addScript('/js/nav.js', function () {
        addScript('/js/app-shell.js', function () {
          if (window.appShell) {
            window.appShell.mount(document.getElementById('app-shell-bar'), { nav: window.APP_NAV });
            // PC幅では採点バーをヘッダーに統合（lesson の進捗バーと同じ）
            window.appShell.dock(document.querySelector('.scoreboard'));
          }
          addScript('/js/points.js', function () {
            addScript('/js/progress.js');
          });
        });
      });
    });
  });

  // Load KaTeX after render (re-typeset when ready)
  if (data.katex) {
    addScript('https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js', function () {
      addScript('https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js', function () {
        typeset(document.getElementById('app'));
        const tipEl = document.querySelector('.tip'); if (tipEl) typeset(tipEl); // 使い方の中の数式
        scrollToHash();
      });
    });
  }
};

})();
