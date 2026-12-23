/**
 * Embeddable booking-agent widget (vanilla JS, no dependencies).
 *
 * Usage on any website (white-label: each customer's own agent name,
 * business name, colours and logo come from their server config;
 * data-* attributes below override colours instantly per site):
 *   <script src="https://your-server/widget.js"
 *           data-endpoint="https://your-server/api/chat"
 *           data-agent-name="Mia" data-business-name="Bright Smile Dental"
 *           data-primary-color="#111111" data-accent-color="#d4af37"></script>
 *
 * Features: AI-disclosed greeting, clickable slot buttons, quick replies,
 * typing indicator, page-context awareness (sends the current path so the
 * agent knows which service page the visitor is on), WhatsApp fallback.
 */
(function () {
  var script = document.currentScript;
  var endpoint = (script && script.dataset.endpoint) || '/api/chat';
  var sessionId = null;
  var businessName = (script && script.dataset.businessName) || 'Booking assistant';
  var agentName = (script && script.dataset.agentName) || '';
  var primary = (script && script.dataset.primaryColor) || '#111111'; // black-white premium default
  var accent = (script && script.dataset.accentColor) || '#d4af37';
  var logoUrl = (script && script.dataset.logoUrl) || '';
  var voiceOn = false;
  var currentLang = 'en';

  var style = document.createElement('style');
  style.textContent = [
    '.fba-fab{position:fixed;right:18px;bottom:18px;z-index:9999;border:0;border-radius:999px;',
    'padding:12px 18px;background:' + primary + ';color:#fff;font:600 15px system-ui;cursor:pointer;',
    'box-shadow:0 8px 24px rgba(0,0,0,.25)}',
    '.fba-panel{position:fixed;right:18px;bottom:76px;z-index:9999;width:min(370px,92vw);',
    'height:min(540px,80vh);display:flex;flex-direction:column;background:#fff;color:#14201d;',
    'border-radius:16px;box-shadow:0 16px 48px rgba(0,0,0,.3);overflow:hidden;font:15px system-ui}',
    '.fba-head{background:' + primary + ';color:#fff;padding:14px 16px;font-weight:700}',
    '.fba-head small{display:block;font-weight:400;opacity:.85}',
    '.fba-list{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:8px}',
    '.fba-msg{max-width:88%;padding:9px 12px;border-radius:14px;white-space:pre-line;line-height:1.45;margin:0}',
    '.fba-msg.assistant{background:#eef4f2;align-self:flex-start}',
    '.fba-msg.user{background:' + primary + ';color:#fff;align-self:flex-end}',
    '.fba-typing span{display:inline-block;width:7px;height:7px;margin-right:3px;border-radius:50%;',
    'background:' + primary + ';opacity:.35;animation:fba-blink 1s infinite}',
    '.fba-typing span:nth-child(2){animation-delay:.2s}.fba-typing span:nth-child(3){animation-delay:.4s}',
    '@keyframes fba-blink{0%,100%{opacity:.25}50%{opacity:1}}',
    '.fba-quick{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 8px}',
    '.fba-quick button{border:1px solid ' + primary + ';color:' + primary + ';background:#fff;border-radius:999px;',
    'padding:6px 12px;cursor:pointer;font:13px system-ui;text-align:left}',
    '.fba-quick button.fba-slot{background:' + primary + ';color:#fff;font-weight:600}',
    '.fba-form{display:flex;gap:8px;padding:12px;border-top:1px solid #e3eae7}',
    '.fba-form input{flex:1;border:1px solid #cfdad6;border-radius:999px;padding:10px 14px;font:15px system-ui}',
    '.fba-form button{border:0;border-radius:999px;background:' + primary + ';color:#fff;padding:0 18px;cursor:pointer}',
    '.fba-voice{border:1px solid #111;background:#fff;color:#111;border-radius:999px;padding:0 12px;cursor:pointer}',
    '.fba-voice[aria-pressed="true"]{background:#111;color:#fff}',
    '.fba-head img{height:26px;width:26px;border-radius:50%;vertical-align:-7px;margin-right:8px;object-fit:cover}',
    '.fba-wa{display:block;text-align:center;padding:0 14px 12px;color:' + primary + ';font-size:13px}',
  ].join('');
  document.head.appendChild(style);

  var fab = document.createElement('button');
  fab.className = 'fba-fab';
  fab.textContent = '💬 Book / Ask';
  document.body.appendChild(fab);

  var panel = null;

  function openPanel() {
    if (panel) { panel.remove(); panel = null; return; }
    panel = document.createElement('section');
    panel.className = 'fba-panel';
    panel.innerHTML =
      '<div class="fba-head">' + (logoUrl ? '<img alt="" src="' + logoUrl.replace(/"/g,'') + '">' : '') +
      '<span class="fba-title">Booking assistant</span>' +
      '<small>AI assistant · team follows up</small></div>' +
      '<div class="fba-list"></div><div class="fba-quick"></div>' +
      '<form class="fba-form"><input placeholder="Ask anything…" maxlength="1000">' +
      '<button type="button" class="fba-voice fba-tts" aria-pressed="false" title="Voice replies on/off">🔊</button>' +
      '<button type="button" class="fba-voice fba-mic" title="Speak instead of typing">🎤</button>' +
      '<button type="submit">Send</button></form>' +
      '<a class="fba-wa" target="_blank" rel="noreferrer">Prefer a person? WhatsApp us</a>';
    document.body.appendChild(panel);

    var list = panel.querySelector('.fba-list');
    var quick = panel.querySelector('.fba-quick');
    var form = panel.querySelector('.form') || panel.querySelector('.fba-form');
    var input = form.querySelector('input');
    var wa = panel.querySelector('.fba-wa');

    function addMsg(role, text) {
      var p = document.createElement('p');
      p.className = 'fba-msg ' + role;
      p.textContent = text;
      list.appendChild(p);
      list.scrollTop = list.scrollHeight;
      return p;
    }

    function renderActions(data) {
      quick.innerHTML = '';
      // Clickable slot buttons first (the 2–3 real open times).
      (data.slots || []).forEach(function (slot) {
        var b = document.createElement('button');
        b.className = 'fba-slot';
        b.textContent = '🗓 ' + slot.label + (slot.staffName ? ' · ' + slot.staffName : '');
        b.onclick = function () { send(slot.label); };
        quick.appendChild(b);
      });
      (data.quickReplies || []).forEach(function (q) {
        if ((data.slots || []).some(function (s) { return s.label === q; })) return;
        var b = document.createElement('button');
        b.textContent = q;
        b.onclick = function () { send(q); };
        quick.appendChild(b);
      });
    }

    function applyData(data, typing) {
      sessionId = data.sessionId || sessionId;
      businessName = data.businessName || businessName;
      agentName = data.agentName || agentName;
      panel.querySelector('.fba-title').textContent =
        (agentName ? agentName + ' · ' : '') + businessName;
      if (typing) typing.textContent = data.reply || 'Sorry, please try WhatsApp.';
      if (data.whatsapp) wa.href = data.whatsapp;
      panel.dir = data.language === 'ar' ? 'rtl' : 'ltr';
      currentLang = data.language || currentLang;
      if (data.brand && data.brand.primaryColor && !(script && script.dataset.primaryColor)) {
        panel.querySelector('.fba-head').style.background = data.brand.primaryColor;
      }
      if (voiceOn && data.reply) speak(data.reply);
      renderActions(data);
      list.scrollTop = list.scrollHeight;
    }

    function post(message) {
      return fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: sessionId,
          message: message,
          currentPageUrl: window.location.pathname,
        }),
      }).then(function (r) { return r.json(); });
    }

    function send(text) {
      var message = (text || input.value).trim();
      if (!message) return;
      input.value = '';
      quick.innerHTML = '';
      addMsg('user', message);
      var typing = addMsg('assistant', '');
      typing.classList.add('fba-typing');
      typing.innerHTML = '<span></span><span></span><span></span>';
      post(message)
        .then(function (data) { typing.classList.remove('fba-typing'); applyData(data, typing); })
        .catch(function () {
          typing.classList.remove('fba-typing');
          typing.textContent = 'Connection hiccup — please use WhatsApp below.';
        });
    }

    // First call fetches the AI-disclosed greeting + quick replies.
    post('hello')
      .then(function (data) {
        sessionId = data.sessionId || sessionId;
        businessName = data.businessName || businessName;
        agentName = data.agentName || agentName;
        panel.querySelector('.fba-title').textContent =
          (agentName ? agentName + ' · ' : '') + businessName;
        addMsg('assistant', data.greeting || data.reply);
        if (data.whatsapp) wa.href = data.whatsapp;
        panel.dir = data.language === 'ar' ? 'rtl' : 'ltr';
        renderActions(data);
      })
      .catch(function () { addMsg('assistant', 'Hi! Ask me anything, or use WhatsApp below.'); });

    var LANG_TAGS = { en:'en-US', ur:'ur-PK', hi:'hi-IN', es:'es-ES', ru:'ru-RU', ar:'ar-SA' };
    function browserSpeak(text) {
      try {
        if (!window.speechSynthesis) return;
        window.speechSynthesis.cancel();
        // Prefer a natural/neural voice when the browser offers one.
        var voices = window.speechSynthesis.getVoices() || [];
        var lang = LANG_TAGS[currentLang] || 'en-US';
        var pick = voices.filter(function (v) { return v.lang === lang; })
          .sort(function (a, b) {
            var score = function (v) {
              return /natural|neural|aria|jenny|sonia|libby|samantha|zira/i.test(v.name) ? 0 : 1;
            };
            return score(a) - score(b);
          })[0];
        var u = new SpeechSynthesisUtterance(
          String(text).replace(/https?:\/\/\S+/g, '').replace(/[*_#•]/g, '').slice(0, 500));
        u.lang = lang;
        if (pick) u.voice = pick;
        u.rate = 0.96; u.pitch = 1.05;
        window.speechSynthesis.speak(u);
      } catch (e) { /* voice is optional; chat still works */ }
    }
    // Natural voice first (server /api/voice, Groq Orpheus when the
    // business configured a key); browser TTS fallback on any failure.
    function speak(text) {
      var voiceEndpoint = endpoint.replace(/\/api\/chat$/, '/api/voice');
      fetch(voiceEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: String(text).slice(0, 350) }),
      }).then(function (r) {
        if (!r.ok) throw new Error('voice unavailable');
        return r.blob();
      }).then(function (blob) {
        var audio = new Audio(URL.createObjectURL(blob));
        audio.play();
      }).catch(function () { browserSpeak(text); });
    }
    var ttsBtn = panel.querySelector('.fba-tts');
    ttsBtn.onclick = function () {
      voiceOn = !voiceOn;
      ttsBtn.setAttribute('aria-pressed', voiceOn ? 'true' : 'false');
      if (!voiceOn && window.speechSynthesis) window.speechSynthesis.cancel();
    };
    var micBtn = panel.querySelector('.fba-mic');
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { micBtn.style.display = 'none'; } // graceful fallback: typing only
    else micBtn.onclick = function () {
      try {
        var rec = new SR();
        rec.lang = LANG_TAGS[currentLang] || 'en-US';
        rec.onresult = function (ev) { input.value = ev.results[0][0].transcript; send(); };
        rec.onerror = function () { input.placeholder = 'Mic not available — please type'; };
        rec.start();
      } catch (e) { input.placeholder = 'Mic not available — please type'; }
    };
    form.onsubmit = function (e) { e.preventDefault(); send(); };
    input.focus();
  }

  fab.onclick = openPanel;
})();
