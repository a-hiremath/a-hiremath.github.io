(() => {
  'use strict';

  const PUZZLES = window.CROSSWORD_PUZZLES || [];
  if (!PUZZLES.length) return;

  const PLAYER_COLORS = ['#e63946', '#10b981', '#8b5cf6', '#f97316', '#06b6d4', '#ec4899'];
  const COLOR_SET = new Set(PLAYER_COLORS);
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const MQTT_BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
  ];

  // ==================== DOM REFS ====================
  const $ = (id) => document.getElementById(id);
  const dom = {
    puzzleByline: $('puzzleByline'),
    puzzleSwitcher: $('puzzleSwitcher'),
    playerChips: $('playerChips'),
    coopBtn: $('coopBtn'),
    coopBtnLabel: $('coopBtnLabel'),
    progressFill: $('progressFill'),
    progressText: $('progressText'),
    timerBtn: $('timerBtn'),
    timerDisplay: $('timerDisplay'),
    timerIconPause: $('timerIconPause'),
    timerIconPlay: $('timerIconPlay'),
    pencilBtn: $('pencilBtn'),
    mobilePencilBtn: $('mobilePencilBtn'),
    autocheckBtn: $('autocheckBtn'),
    undoBtn: $('undoBtn'),
    soundBtn: $('soundBtn'),
    soundOnIcon: $('soundOnIcon'),
    soundOffIcon: $('soundOffIcon'),
    themeBtn: $('themeBtn'),
    themeMoonIcon: $('themeMoonIcon'),
    themeSunIcon: $('themeSunIcon'),
    settingsBtn: $('settingsBtn'),
    mobileToolsBtn: $('mobileToolsBtn'),
    clueBar: $('clueBar'),
    clueBarMain: $('clueBarMain'),
    prevClueBtn: $('prevClueBtn'),
    nextClueBtn: $('nextClueBtn'),
    activeClueNum: $('activeClueNum'),
    activeClueText: $('activeClueText'),
    activeClueLen: $('activeClueLen'),
    mobileCluesBtn: $('mobileCluesBtn'),
    gridContainer: $('gridContainer'),
    pauseOverlay: $('pauseOverlay'),
    pauseSummary: $('pauseSummary'),
    resumeBtn: $('resumeBtn'),
    mobileKeyboard: $('mobileKeyboard'),
    kbFlipBtn: $('kbFlipBtn'),
    cluesCol: $('cluesCol'),
    closeCluesDrawerBtn: $('closeCluesDrawerBtn'),
    acrossList: $('acrossList'),
    downList: $('downList'),
    acrossCount: $('acrossCount'),
    downCount: $('downCount'),
    mobileAcrossCount: $('mobileAcrossCount'),
    mobileDownCount: $('mobileDownCount'),
    // Mobile tools sheet
    mobileToolsSheet: $('mobileToolsSheet'),
    sheetPuzzleTitle: $('sheetPuzzleTitle'),
    sheetPuzzleMeta: $('sheetPuzzleMeta'),
    sheetAutocheck: $('sheetAutocheck'),
    sheetDark: $('sheetDark'),
    sheetSound: $('sheetSound'),
    sheetSkipFilled: $('sheetSkipFilled'),
    sheetJumpNext: $('sheetJumpNext'),
    sheetSnapshotBtn: $('sheetSnapshotBtn'),
    // Co-op modal
    coopModal: $('coopModal'),
    playerNameInput: $('playerNameInput'),
    colorSwatches: $('colorSwatches'),
    coopDisconnectedView: $('coopDisconnectedView'),
    coopConnectedView: $('coopConnectedView'),
    createRoomBtn: $('createRoomBtn'),
    joinCodeInput: $('joinCodeInput'),
    joinRoomBtn: $('joinRoomBtn'),
    shareSnapshotBtn: $('shareSnapshotBtn'),
    roomCodeDisplay: $('roomCodeDisplay'),
    roomStatusPill: $('roomStatusPill'),
    copyInviteBtn: $('copyInviteBtn'),
    nativeShareBtn: $('nativeShareBtn'),
    roomPlayersList: $('roomPlayersList'),
    leaveRoomBtn: $('leaveRoomBtn'),
    coopStatusMsg: $('coopStatusMsg'),
    // Victory modal
    victoryModal: $('victoryModal'),
    victoryStar: $('victoryStar'),
    victoryEyebrow: $('victoryEyebrow'),
    victoryTitle: $('victoryTitle'),
    victorySub: $('victorySub'),
    victoryTime: $('victoryTime'),
    victoryAssists: $('victoryAssists'),
    victorySquares: $('victorySquares'),
    victoryNote: $('victoryNote'),
    shareResultBtn: $('shareResultBtn'),
    playNextPuzzleBtn: $('playNextPuzzleBtn'),
    // Almost modal
    almostModal: $('almostModal'),
    almostCheckBtn: $('almostCheckBtn'),
    // Settings modal
    settingsModal: $('settingsModal'),
    optSkipFilled: $('optSkipFilled'),
    optJumpNext: $('optJumpNext'),
    optSound: $('optSound'),
    optDark: $('optDark'),
    optForceKb: $('optForceKb'),
    // Misc
    toast: $('toast'),
    confettiCanvas: $('confettiCanvas'),
  };

  // ==================== TINY ZERO-DEP MQTT 3.1.1 OVER WEBSOCKET ====================
  class MiniMqtt {
    constructor(url, clientId) {
      this.url = url;
      this.clientId = clientId;
      this.ws = null;
      this.buf = new Uint8Array(0);
      this.pingTimer = null;
      this.pktId = 1;
      this.onConnect = null;
      this.onMessage = null;
      this.onClose = null;
    }

    static encodeLen(len) {
      const out = [];
      do {
        let b = len % 128;
        len = Math.floor(len / 128);
        if (len > 0) b |= 128;
        out.push(b);
      } while (len > 0);
      return out;
    }

    static encodeStr(str) {
      const b = new TextEncoder().encode(str);
      return new Uint8Array([(b.length >> 8) & 255, b.length & 255, ...b]);
    }

    connect() {
      return new Promise((resolve, reject) => {
        let settled = false;
        const fail = (err) => {
          if (!settled) { settled = true; reject(err); }
        };
        const timer = setTimeout(() => {
          try { this.ws?.close(); } catch (_) {}
          fail(new Error('timeout'));
        }, 4500);

        const ws = new WebSocket(this.url, ['mqtt']);
        ws.binaryType = 'arraybuffer';
        this.ws = ws;

        ws.onopen = () => {
          const cid = MiniMqtt.encodeStr(this.clientId);
          const vh = new Uint8Array([0, 4, 77, 81, 84, 84, 4, 2, 0, 45]); // MQTT 3.1.1 clean, keepalive 45s
          const bodyLen = vh.length + cid.length;
          const rem = MiniMqtt.encodeLen(bodyLen);
          const pkt = new Uint8Array(1 + rem.length + bodyLen);
          pkt[0] = 0x10;
          pkt.set(rem, 1);
          pkt.set(vh, 1 + rem.length);
          pkt.set(cid, 1 + rem.length + vh.length);
          ws.send(pkt);
        };

        ws.onmessage = (ev) => {
          const chunk = new Uint8Array(ev.data);
          const merged = new Uint8Array(this.buf.length + chunk.length);
          merged.set(this.buf);
          merged.set(chunk, this.buf.length);
          this.buf = merged;
          this._drain((connackOk) => {
            clearTimeout(timer);
            if (!settled) {
              settled = true;
              if (connackOk) {
                this.pingTimer = setInterval(() => {
                  if (this.ws?.readyState === 1) this.ws.send(new Uint8Array([0xc0, 0x00]));
                }, 25000);
                if (this.onConnect) this.onConnect();
                resolve();
              } else {
                reject(new Error('connack_refused'));
              }
            }
          });
        };

        ws.onerror = () => { clearTimeout(timer); fail(new Error('ws_error')); };
        ws.onclose = () => {
          clearTimeout(timer);
          clearInterval(this.pingTimer);
          if (!settled) fail(new Error('ws_closed'));
          else if (this.onClose) this.onClose();
        };
      });
    }

    _drain(onConnack) {
      while (this.buf.length >= 2) {
        let mult = 1, remLen = 0, pos = 1, byte = 0;
        do {
          if (pos >= this.buf.length) return;
          byte = this.buf[pos++];
          remLen += (byte & 127) * mult;
          mult *= 128;
        } while ((byte & 128) !== 0);
        const total = pos + remLen;
        if (this.buf.length < total) return;

        const pkt = this.buf.subarray(0, total);
        this.buf = this.buf.subarray(total);
        const type = pkt[0] >> 4;
        if (type === 2) {
          onConnack(pkt[3] === 0);
        } else if (type === 3) {
          const qos = (pkt[0] >> 1) & 3;
          const tLen = (pkt[pos] << 8) | pkt[pos + 1];
          const tStart = pos + 2;
          const topic = new TextDecoder().decode(pkt.subarray(tStart, tStart + tLen));
          const pStart = tStart + tLen + (qos > 0 ? 2 : 0);
          const payload = new TextDecoder().decode(pkt.subarray(pStart, total));
          if (this.onMessage) this.onMessage(topic, payload);
        }
      }
    }

    subscribe(topic) {
      if (this.ws?.readyState !== 1) return;
      const id = this.pktId = (this.pktId % 65530) + 1;
      const t = MiniMqtt.encodeStr(topic);
      const bodyLen = 2 + t.length + 1;
      const rem = MiniMqtt.encodeLen(bodyLen);
      const pkt = new Uint8Array(1 + rem.length + bodyLen);
      let o = 0;
      pkt[o++] = 0x82;
      pkt.set(rem, o); o += rem.length;
      pkt[o++] = (id >> 8) & 255; pkt[o++] = id & 255;
      pkt.set(t, o); o += t.length;
      pkt[o++] = 0; // QoS 0
      this.ws.send(pkt);
    }

    publish(topic, text) {
      if (this.ws?.readyState !== 1) return;
      const t = MiniMqtt.encodeStr(topic);
      const p = new TextEncoder().encode(text);
      const bodyLen = t.length + p.length;
      const rem = MiniMqtt.encodeLen(bodyLen);
      const pkt = new Uint8Array(1 + rem.length + bodyLen);
      let o = 0;
      pkt[o++] = 0x30; // PUBLISH QoS 0
      pkt.set(rem, o); o += rem.length;
      pkt.set(t, o); o += t.length;
      pkt.set(p, o);
      this.ws.send(pkt);
    }

    close() {
      clearInterval(this.pingTimer);
      this.onClose = null;
      try { this.ws?.close(); } catch (_) {}
      this.ws = null;
    }
  }

  // ==================== PREFS ====================
  const defaultPrefs = {
    skipFilled: true,
    jumpNext: true,
    sound: true,
    dark: false,
    forceKb: false,
    playerName: '',
    playerColor: PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)],
  };

  let prefs = { ...defaultPrefs };
  try {
    const saved = JSON.parse(localStorage.getItem('nyt_xword_prefs_v1') || '{}');
    prefs = { ...defaultPrefs, ...saved };
    if (!COLOR_SET.has(prefs.playerColor)) prefs.playerColor = PLAYER_COLORS[0];
  } catch (_) {}

  function savePrefs() {
    try { localStorage.setItem('nyt_xword_prefs_v1', JSON.stringify(prefs)); } catch (_) {}
  }

  // ==================== WEB AUDIO SFX ====================
  let audioCtx = null;
  function getAudio() {
    if (!prefs.sound) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, dur, type = 'sine', vol = 0.04, delay = 0) {
    const ctx = getAudio();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  const sfx = {
    tap() { playTone(520, 0.03, 'triangle', 0.026); },
    erase() { playTone(320, 0.034, 'triangle', 0.022); },
    flip() { playTone(660, 0.028, 'sine', 0.02); },
    wrong() { playTone(185, 0.12, 'sawtooth', 0.028); },
    wordDone() {
      playTone(587.33, 0.08, 'sine', 0.034, 0);
      playTone(880, 0.12, 'sine', 0.034, 0.06);
    },
    win() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        playTone(f, 0.28, 'triangle', 0.06, i * 0.085);
      });
    },
  };

  // ==================== INDEX PUZZLE ====================
  function indexPuzzle(raw) {
    const rows = raw.rows;
    const cols = raw.cols;
    const black = Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => raw.grid[r][c] === '.')
    );
    const solution = Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => (raw.grid[r][c] === '.' ? '' : raw.grid[r][c]))
    );
    const circledSet = new Set((raw.circled || []).map(([r, c]) => `${r},${c}`));
    const circled = Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => circledSet.has(`${r},${c}`))
    );

    const cellNum = Array.from({ length: rows }, () => Array(cols).fill(null));
    const wordMap = { across: {}, down: {} };
    const cellWords = Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => ({ across: null, down: null }))
    );

    let num = 0;
    let totalWhite = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (black[r][c]) continue;
        totalWhite++;
        const startsA = (c === 0 || black[r][c - 1]) && c + 1 < cols && !black[r][c + 1];
        const startsD = (r === 0 || black[r - 1][c]) && r + 1 < rows && !black[r + 1][c];
        if (startsA || startsD) {
          num++;
          cellNum[r][c] = num;
          if (startsA) {
            const cells = [];
            for (let cc = c; cc < cols && !black[r][cc]; cc++) {
              cells.push({ r, c: cc });
              cellWords[r][cc].across = num;
            }
            wordMap.across[num] = cells;
          }
          if (startsD) {
            const cells = [];
            for (let rr = r; rr < rows && !black[rr][c]; rr++) {
              cells.push({ r: rr, c });
              cellWords[rr][c].down = num;
            }
            wordMap.down[num] = cells;
          }
        }
      }
    }

    const clueLookup = { across: {}, down: {} };
    for (const d of ['across', 'down']) {
      for (const item of raw.clues[d]) clueLookup[d][item.num] = item;
    }

    const clueOrder = {
      across: raw.clues.across.map((x) => x.num),
      down: raw.clues.down.map((x) => x.num),
    };

    let firstCell = { r: 0, c: 0 };
    outer: for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!black[r][c]) { firstCell = { r, c }; break outer; }
      }
    }

    // Compact label for phones ("Dec 21") while desktop shows "Mon, Dec 21"
    const compactDate = raw.shortDate.replace(/^[A-Za-z]+,\s*/, '');

    return {
      ...raw,
      compactDate,
      black,
      solution,
      circled,
      cellNum,
      wordMap,
      cellWords,
      clueLookup,
      clueOrder,
      totalWhite,
      firstCell,
    };
  }

  const INDEXED = PUZZLES.map(indexPuzzle);

  // ==================== APP STATE ====================
  let curIndex = 0;
  let P = INDEXED[0];
  let board = [];
  let boardLoaded = false; // prevents overwriting saved state on initial load!
  let sel = { r: 0, c: 0, dir: 'across' };
  let pencilMode = false;
  let autocheck = false;
  let elapsed = 0;
  let timerRunning = false;
  let paused = false;
  let solved = false;
  let assists = 0;
  let almostAlerted = false;
  let undoStack = [];
  let timerHandle = null;
  let cellEls = [];
  let clueEls = { across: {}, down: {} };
  let lastOwnScrollKey = '';

  // ==================== LIVE CO-OP STATE (MQTT OVER WSS MESH) ====================
  const coop = {
    client: null,
    roomCode: null,
    topic: null,
    myId: 'u' + Math.random().toString(36).slice(2, 10),
    peers: new Map(), // id -> { id, name, color, puzzleId, r, c, dir, lastSeen }
    connected: false,
    reconnecting: false,
    cursorTimer: null,
    hbTimer: null,
    reconnectTimer: null,
    gen: 0,
  };

  function storageKey(id) {
    return coop.roomCode ? `nyt_xword_room_${coop.roomCode}_${id}` : `nyt_xword_state_v2_${id}`;
  }

  function makeEmptyCell() {
    return { letter: '', pencil: false, checked: false, revealed: false, wrong: false, ts: 0, by: '' };
  }

  function makeEmptyBoard(puz) {
    return Array.from({ length: puz.rows }, () =>
      Array.from({ length: puz.cols }, makeEmptyCell)
    );
  }

  function sanitizeCell(raw) {
    if (!raw || typeof raw !== 'object') return makeEmptyCell();
    const l = typeof raw.letter === 'string' ? raw.letter.toUpperCase().slice(0, 1) : '';
    return {
      letter: /^[A-Z]$/.test(l) ? l : '',
      pencil: Boolean(raw.pencil),
      checked: Boolean(raw.checked),
      revealed: Boolean(raw.revealed),
      wrong: Boolean(raw.wrong),
      ts: Number(raw.ts) || 0,
      by: typeof raw.by === 'string' ? raw.by.slice(0, 16) : '',
    };
  }

  function loadPuzzleState(puz) {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey(puz.id)) || 'null');
      if (raw && Array.isArray(raw.board) && raw.board.length === puz.rows && raw.board[0]?.length === puz.cols) {
        const cleanBoard = raw.board.map((row) => row.map(sanitizeCell));
        const s = raw.sel || { r: puz.firstCell.r, c: puz.firstCell.c, dir: 'across' };
        const validSel = (s.r >= 0 && s.r < puz.rows && s.c >= 0 && s.c < puz.cols && !puz.black[s.r][s.c])
          ? { r: s.r, c: s.c, dir: s.dir === 'down' ? 'down' : 'across' }
          : { r: puz.firstCell.r, c: puz.firstCell.c, dir: 'across' };
        return {
          board: cleanBoard,
          elapsed: Number(raw.elapsed) || 0,
          solved: Boolean(raw.solved),
          assists: Number(raw.assists) || 0,
          autocheck: Boolean(raw.autocheck),
          sel: validSel,
        };
      }
    } catch (_) {}
    return {
      board: makeEmptyBoard(puz),
      elapsed: 0,
      solved: false,
      assists: 0,
      autocheck: false,
      sel: { r: puz.firstCell.r, c: puz.firstCell.c, dir: 'across' },
    };
  }

  function saveState() {
    if (!boardLoaded || !board.length) return;
    try {
      localStorage.setItem(storageKey(P.id), JSON.stringify({
        board, elapsed, solved, assists, autocheck, sel,
      }));
    } catch (_) {}
  }

  function isPuzzleSolvedSaved(id) {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey(id)) || 'null');
      return Boolean(raw && raw.solved);
    } catch (_) { return false; }
  }

  // ==================== TOAST ====================
  let toastTimer = null;
  function showToast(msg, ms = 2200) {
    dom.toast.textContent = msg;
    dom.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dom.toast.classList.remove('show'), ms);
  }

  // ==================== TIMER ====================
  function formatTime(secs) {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function updateTimerUI() {
    dom.timerDisplay.textContent = formatTime(elapsed);
    dom.timerBtn.classList.toggle('paused', paused);
    dom.timerIconPause.classList.toggle('hidden', !timerRunning || paused);
    dom.timerIconPlay.classList.toggle('hidden', timerRunning && !paused);
  }

  function startTimer() {
    if (solved || paused || timerRunning) return;
    timerRunning = true;
    clearInterval(timerHandle);
    timerHandle = setInterval(() => {
      if (!paused && !solved && !document.hidden) {
        elapsed++;
        updateTimerUI();
        if (elapsed % 5 === 0) saveState();
      }
    }, 1000);
    updateTimerUI();
  }

  function stopTimer() {
    timerRunning = false;
    clearInterval(timerHandle);
    timerHandle = null;
    updateTimerUI();
  }

  function setPaused(val) {
    if (solved && val) return;
    paused = val;
    dom.pauseOverlay.classList.toggle('hidden', !paused);
    if (paused) {
      const { filled } = getProgressStats();
      dom.pauseSummary.textContent = `${Math.round((filled / P.totalWhite) * 100)}% filled · ${formatTime(elapsed)} elapsed`;
      stopTimer();
    } else {
      startTimer();
    }
    updateTimerUI();
  }

  // ==================== RENDERING ====================
  function renderSwitcher() {
    dom.puzzleSwitcher.innerHTML = '';
    INDEXED.forEach((puz, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'puzzle-tab' + (idx === curIndex ? ' active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', idx === curIndex ? 'true' : 'false');
      const done = idx === curIndex ? solved : isPuzzleSolvedSaved(puz.id);
      const dayPrefix = puz.shortDate.replace(puz.compactDate, '');
      btn.innerHTML = `<span class="tab-day">${escapeHtml(dayPrefix)}</span>${escapeHtml(puz.compactDate)}${done ? ' <span class="solved-star">★</span>' : ''}`;
      btn.addEventListener('click', () => {
        if (idx === curIndex) return;
        switchPuzzle(idx, true);
      });
      dom.puzzleSwitcher.appendChild(btn);
    });
  }

  function buildGridDOM() {
    dom.gridContainer.innerHTML = '';
    dom.gridContainer.style.setProperty('--cols', P.cols);
    dom.gridContainer.style.setProperty('--rows', P.rows);
    dom.gridContainer.parentElement.style.setProperty('--aspect', (P.cols / P.rows).toFixed(4));

    cellEls = Array.from({ length: P.rows }, () => Array(P.cols).fill(null));
    const frag = document.createDocumentFragment();

    for (let r = 0; r < P.rows; r++) {
      for (let c = 0; c < P.cols; c++) {
        const el = document.createElement('div');
        el.className = 'cell';
        el.dataset.r = r;
        el.dataset.c = c;
        el.setAttribute('role', 'gridcell');

        if (P.black[r][c]) {
          el.classList.add('black');
        } else {
          if (P.circled[r][c]) el.classList.add('circled');
          if (P.cellNum[r][c]) {
            const numSpan = document.createElement('span');
            numSpan.className = 'cell-num';
            numSpan.textContent = P.cellNum[r][c];
            el.appendChild(numSpan);
          }
          const letterSpan = document.createElement('span');
          letterSpan.className = 'cell-letter';
          el.appendChild(letterSpan);

          const slash = document.createElement('span');
          slash.className = 'wrong-slash';
          el.appendChild(slash);
        }
        cellEls[r][c] = el;
        frag.appendChild(el);
      }
    }
    dom.gridContainer.appendChild(frag);
  }

  function buildClueListsDOM() {
    clueEls = { across: {}, down: {} };
    for (const dir of ['across', 'down']) {
      const listEl = dir === 'across' ? dom.acrossList : dom.downList;
      listEl.innerHTML = '';
      const frag = document.createDocumentFragment();
      for (const item of P.clues[dir]) {
        const li = document.createElement('li');
        li.className = 'clue-item';
        li.dataset.dir = dir;
        li.dataset.num = item.num;

        const numSpan = document.createElement('span');
        numSpan.className = 'clue-num';
        numSpan.textContent = item.num;

        const wrap = document.createElement('span');
        wrap.className = 'clue-text-wrap';

        const txtSpan = document.createElement('span');
        txtSpan.className = 'clue-text';
        txtSpan.textContent = item.clue;

        const prevSpan = document.createElement('span');
        prevSpan.className = 'clue-preview';

        wrap.appendChild(txtSpan);
        wrap.appendChild(prevSpan);
        li.appendChild(numSpan);
        li.appendChild(wrap);

        li.addEventListener('click', () => {
          selectClue(dir, item.num, true);
          closeCluesDrawer();
        });
        clueEls[dir][item.num] = li;
        frag.appendChild(li);
      }
      listEl.appendChild(frag);
    }
  }

  function getActiveWordNum(r = sel.r, c = sel.c, dir = sel.dir) {
    const w = P.cellWords[r]?.[c];
    if (!w) return null;
    return w[dir] ?? w[dir === 'across' ? 'down' : 'across'];
  }

  function getActiveWordCells() {
    const w = P.cellWords[sel.r]?.[sel.c];
    if (!w) return [];
    const actualDir = w[sel.dir] ? sel.dir : (sel.dir === 'across' ? 'down' : 'across');
    const num = w[actualDir];
    return num ? (P.wordMap[actualDir][num] || []) : [];
  }

  function getProgressStats() {
    let filled = 0, correct = 0;
    for (let r = 0; r < P.rows; r++) {
      for (let c = 0; c < P.cols; c++) {
        if (P.black[r][c]) continue;
        const ch = board[r][c].letter;
        if (ch) {
          filled++;
          if (ch === P.solution[r][c]) correct++;
        }
      }
    }
    return { filled, correct };
  }

  function renderCell(r, c) {
    if (P.black[r]?.[c] || !cellEls[r]?.[c]) return;
    const el = cellEls[r][c];
    const st = board[r][c];
    el.querySelector('.cell-letter').textContent = st.letter || '';
    el.classList.toggle('pencil', Boolean(st.letter && st.pencil));
    el.classList.toggle('checked-ok', Boolean(st.checked && !st.revealed));
    el.classList.toggle('revealed', Boolean(st.revealed));
    el.classList.toggle('wrong', Boolean(st.wrong && st.letter));
  }

  function renderAllCells() {
    for (let r = 0; r < P.rows; r++) {
      for (let c = 0; c < P.cols; c++) renderCell(r, c);
    }
  }

  function renderSelectionAndClues() {
    const wObj = P.cellWords[sel.r]?.[sel.c];
    if (!wObj) return;
    if (!wObj[sel.dir]) sel.dir = sel.dir === 'across' ? 'down' : 'across';

    const activeNum = wObj[sel.dir];
    const otherDir = sel.dir === 'across' ? 'down' : 'across';
    const crossNum = wObj[otherDir];
    const activeWord = new Set((P.wordMap[sel.dir][activeNum] || []).map((p) => `${p.r},${p.c}`));

    // Remote peer cursors (bounds-checked & puzzle-checked!)
    const peerAt = new Map();
    const peerWordAt = new Map();
    for (const p of coop.peers.values()) {
      if (p.puzzleId !== P.id) continue;
      if (p.r == null || p.c == null || p.r < 0 || p.r >= P.rows || p.c < 0 || p.c >= P.cols) continue;
      if (P.black[p.r][p.c]) continue;
      peerAt.set(`${p.r},${p.c}`, p);
      const pwDir = p.dir === 'down' ? 'down' : 'across';
      const pwNum = P.cellWords[p.r][p.c][pwDir];
      if (pwNum && P.wordMap[pwDir][pwNum]) {
        for (const pos of P.wordMap[pwDir][pwNum]) peerWordAt.set(`${pos.r},${pos.c}`, p.color);
      }
    }

    for (let r = 0; r < P.rows; r++) {
      for (let c = 0; c < P.cols; c++) {
        if (P.black[r][c]) continue;
        const el = cellEls[r][c];
        const key = `${r},${c}`;
        const isAct = r === sel.r && c === sel.c;
        el.classList.toggle('active', isAct);
        el.classList.toggle('in-word', !isAct && activeWord.has(key));

        const pwCol = peerWordAt.get(key);
        if (pwCol && !isAct) {
          el.classList.add('peer-word');
          el.style.setProperty('--peer-word-color', pwCol);
        } else {
          el.classList.remove('peer-word');
          el.style.removeProperty('--peer-word-color');
        }

        let ring = el.querySelector('.cell-peer-ring');
        let tag = el.querySelector('.cell-peer-tag');
        const peer = peerAt.get(key);
        if (peer) {
          if (!ring) { ring = document.createElement('span'); ring.className = 'cell-peer-ring'; el.appendChild(ring); }
          if (!tag) { tag = document.createElement('span'); tag.className = 'cell-peer-tag'; el.appendChild(tag); }
          ring.style.setProperty('--peer-color', peer.color);
          tag.style.setProperty('--peer-color', peer.color);
          tag.textContent = (peer.name || 'P').slice(0, 2).toUpperCase();
        } else {
          if (ring) ring.remove();
          if (tag) tag.remove();
        }
      }
    }

    // Active clue banner
    const clueObj = P.clueLookup[sel.dir][activeNum];
    if (clueObj) {
      dom.activeClueNum.textContent = `${activeNum}${sel.dir === 'across' ? 'A' : 'D'}`;
      dom.activeClueText.textContent = clueObj.clue;
      dom.activeClueLen.textContent = `${clueObj.len}`;
    }
    dom.kbFlipBtn.textContent = sel.dir === 'across' ? '→' : '↓';

    // Only auto-scroll desktop clue list when YOUR OWN active clue changes
    const ownScrollKey = `${P.id}:${sel.dir}:${activeNum}`;
    const shouldScrollDesktop = ownScrollKey !== lastOwnScrollKey && window.innerWidth > 820;
    lastOwnScrollKey = ownScrollKey;

    for (const dir of ['across', 'down']) {
      let filledClues = 0;
      for (const num of P.clueOrder[dir]) {
        const li = clueEls[dir][num];
        const cells = P.wordMap[dir][num];
        const isFilled = cells.every((pos) => Boolean(board[pos.r][pos.c].letter));
        if (isFilled) filledClues++;
        const isActive = dir === sel.dir && num === activeNum;
        const isCross = dir === otherDir && num === crossNum;
        li.classList.toggle('active', isActive);
        li.classList.toggle('cross', isCross);
        li.classList.toggle('filled', isFilled);

        const prev = li.querySelector('.clue-preview');
        if (prev) {
          const hasAny = cells.some((pos) => board[pos.r][pos.c].letter);
          prev.textContent = hasAny ? cells.map((pos) => board[pos.r][pos.c].letter || '·').join('') : '';
        }

        if (isActive && shouldScrollDesktop) scrollClueIntoView(li);
      }
      const total = P.clueOrder[dir].length;
      if (dir === 'across') {
        dom.acrossCount.textContent = `${filledClues} / ${total}`;
        dom.mobileAcrossCount.textContent = `${filledClues}/${total}`;
      } else {
        dom.downCount.textContent = `${filledClues} / ${total}`;
        dom.mobileDownCount.textContent = `${filledClues}/${total}`;
      }
    }

    const { filled } = getProgressStats();
    const pct = Math.round((filled / P.totalWhite) * 100);
    dom.progressFill.style.width = `${pct}%`;
    dom.progressText.textContent = `${pct}%`;
    dom.sheetPuzzleTitle.textContent = P.date;
    dom.sheetPuzzleMeta.textContent = `By ${P.author} · Ed. ${P.editor} · ${pct}% filled`;
  }

  function scrollClueIntoView(li) {
    const list = li.parentElement;
    if (!list) return;
    const top = li.offsetTop - list.offsetTop;
    const bottom = top + li.offsetHeight;
    if (top < list.scrollTop + 12) {
      list.scrollTo({ top: Math.max(0, top - 16), behavior: 'smooth' });
    } else if (bottom > list.scrollTop + list.clientHeight - 12) {
      list.scrollTo({ top: bottom - list.clientHeight + 16, behavior: 'smooth' });
    }
  }

  // ==================== NAVIGATION & NYT CONTROLS ====================
  function selectCell(r, c, dir = sel.dir, toggleIfSame = false) {
    if (P.black[r]?.[c]) return;
    if (toggleIfSame && r === sel.r && c === sel.c) {
      flipDirection();
      return;
    }
    sel.r = r;
    sel.c = c;
    sel.dir = P.cellWords[r][c][dir] ? dir : (dir === 'across' ? 'down' : 'across');
    renderSelectionAndClues();
    broadcastCursor();
    saveState();
  }

  function flipDirection() {
    const other = sel.dir === 'across' ? 'down' : 'across';
    if (P.cellWords[sel.r][sel.c][other]) {
      sel.dir = other;
      sfx.flip();
      renderSelectionAndClues();
      broadcastCursor();
      saveState();
    }
  }

  function selectClue(dir, num, preferEmpty = true) {
    const cells = P.wordMap[dir][num];
    if (!cells || !cells.length) return;
    let target = cells[0];
    if (preferEmpty) {
      const empty = cells.find((pos) => !board[pos.r][pos.c].letter);
      if (empty) target = empty;
    }
    sel = { r: target.r, c: target.c, dir };
    renderSelectionAndClues();
    broadcastCursor();
    saveState();
  }

  function jumpClue(delta, onlyIncomplete = false) {
    const flat = [
      ...P.clueOrder.across.map((num) => ({ dir: 'across', num })),
      ...P.clueOrder.down.map((num) => ({ dir: 'down', num })),
    ];
    const curNum = getActiveWordNum();
    let idx = flat.findIndex((x) => x.dir === sel.dir && x.num === curNum);
    if (idx < 0) idx = 0;

    for (let step = 1; step <= flat.length; step++) {
      const cand = flat[(idx + delta * step + flat.length * 4) % flat.length];
      if (!onlyIncomplete) { selectClue(cand.dir, cand.num, true); return; }
      const cells = P.wordMap[cand.dir][cand.num];
      if (cells.some((pos) => !board[pos.r][pos.c].letter)) {
        selectClue(cand.dir, cand.num, true);
        return;
      }
    }
    const next = flat[(idx + delta + flat.length) % flat.length];
    selectClue(next.dir, next.num, false);
  }

  // Official NYT Arrow Key Rule: perpendicular arrow turns in place first; parallel arrow moves!
  function moveArrow(dr, dc) {
    const targetDir = dc !== 0 ? 'across' : 'down';
    if (sel.dir !== targetDir && P.cellWords[sel.r][sel.c][targetDir]) {
      sel.dir = targetDir;
      sfx.flip();
      renderSelectionAndClues();
      broadcastCursor();
      saveState();
      return;
    }
    let r = sel.r + dr;
    let c = sel.c + dc;
    while (r >= 0 && r < P.rows && c >= 0 && c < P.cols) {
      if (!P.black[r][c]) {
        selectCell(r, c, targetDir, false);
        return;
      }
      r += dr;
      c += dc;
    }
  }

  // Grouped undo stack with co-op safety check!
  function pushUndoGroup(entries) {
    if (!entries.length) return;
    undoStack.push({ entries, sel: { ...sel } });
    if (undoStack.length > 150) undoStack.shift();
  }

  function performUndo() {
    if (paused || solved) {
      if (solved) showToast('Puzzle already solved — Clear Puzzle to replay');
      return;
    }
    if (!undoStack.length) { showToast('Nothing to undo'); return; }
    const grp = undoStack.pop();
    const patches = [];
    const now = Date.now();
    for (const item of grp.entries) {
      const cur = board[item.r][item.c];
      // Skip if locked or overwritten by a partner since our edit
      if (cur.checked || cur.revealed) continue;
      if (item.afterTs && cur.ts && cur.ts !== item.afterTs) continue;
      board[item.r][item.c] = { ...item.prev, ts: now, by: coop.myId };
      renderCell(item.r, item.c);
      patches.push({ r: item.r, c: item.c, cell: board[item.r][item.c] });
    }
    if (!patches.length) {
      showToast('Edit locked or updated by partner');
      return;
    }
    sel = { ...grp.sel };
    if (patches.some((p) => !p.cell.letter)) almostAlerted = false;
    renderSelectionAndClues();
    broadcastCellPatch(patches);
    saveState();
    sfx.erase();
  }

  function handleLetter(rawChar) {
    if (paused || solved) return;
    const ch = rawChar.toUpperCase();
    if (!/^[A-Z]$/.test(ch)) return;

    startTimer();
    const { r, c } = sel;
    const cell = board[r][c];
    const wordCells = getActiveWordCells();
    const curPos = wordCells.findIndex((p) => p.r === r && p.c === c);

    const wasEmpty = !cell.letter;
    const wasOverwritingPencil = Boolean(cell.letter && cell.pencil && !pencilMode);
    const wordWasComplete = wordCells.every((p) => Boolean(board[p.r][p.c].letter));
    const isLocked = cell.checked || cell.revealed;

    if (!isLocked) {
      const prev = { ...cell };
      const ts = Date.now();
      cell.letter = ch;
      cell.pencil = pencilMode;
      cell.wrong = false;
      cell.ts = ts;
      cell.by = coop.myId;

      if (autocheck && !pencilMode) {
        if (ch === P.solution[r][c]) {
          cell.checked = true;
          cell.wrong = false;
          sfx.tap();
        } else {
          cell.wrong = true;
          assists++;
          sfx.wrong();
        }
      } else {
        sfx.tap();
      }
      pushUndoGroup([{ r, c, prev, afterTs: ts }]);
      if (navigator.vibrate) navigator.vibrate(5);

      renderCell(r, c);
      broadcastCellPatch([{ r, c, cell }]);
    } else {
      sfx.tap();
    }

    const wordNowComplete = wordCells.every((p) => Boolean(board[p.r][p.c].letter));
    if (!wordWasComplete && wordNowComplete && !solved) sfx.wordDone();

    // Exact NYT Advance Rule:
    // - Empty cell + skipFilled ON -> jump to next empty cell in word (wrapping earlier in word)
    // - Overwriting a pencilled word OR overwriting a pen letter -> step +1 to next unlocked square!
    let moved = false;
    if (wasEmpty && prefs.skipFilled) {
      for (let i = curPos + 1; i < wordCells.length; i++) {
        const p = wordCells[i];
        if (!board[p.r][p.c].letter) { sel.r = p.r; sel.c = p.c; moved = true; break; }
      }
      if (!moved) {
        for (let i = 0; i < curPos; i++) {
          const p = wordCells[i];
          if (!board[p.r][p.c].letter) { sel.r = p.r; sel.c = p.c; moved = true; break; }
        }
      }
    } else {
      for (let i = curPos + 1; i < wordCells.length; i++) {
        const p = wordCells[i];
        const st = board[p.r][p.c];
        if (!st.checked && !st.revealed) {
          if (wasOverwritingPencil || !prefs.skipFilled || !wasEmpty) {
            sel.r = p.r; sel.c = p.c; moved = true; break;
          }
        }
      }
    }

    if (!moved && wordNowComplete && prefs.jumpNext) {
      const { filled } = getProgressStats();
      if (filled < P.totalWhite) {
        jumpClue(1, true);
        checkCompletion();
        saveState();
        return;
      }
    }

    renderSelectionAndClues();
    broadcastCursor();
    checkCompletion();
    saveState();
  }

  function handleBackspace(isRepeat = false) {
    if (paused || solved) return;
    startTimer();
    const { r, c } = sel;
    const cell = board[r][c];
    const isLocked = cell.checked || cell.revealed;

    if (cell.letter && !isLocked) {
      const prev = { ...cell };
      const ts = Date.now();
      cell.letter = '';
      cell.pencil = false;
      cell.wrong = false;
      cell.ts = ts;
      cell.by = coop.myId;
      almostAlerted = false;
      pushUndoGroup([{ r, c, prev, afterTs: ts }]);
      sfx.erase();
      if (navigator.vibrate) navigator.vibrate(4);
      renderCell(r, c);
      renderSelectionAndClues();
      broadcastCellPatch([{ r, c, cell }]);
      saveState();
      return;
    }

    const wordCells = getActiveWordCells();
    const curPos = wordCells.findIndex((p) => p.r === r && p.c === c);
    let target = null;
    if (curPos > 0) {
      target = wordCells[curPos - 1];
    } else if (!isRepeat) {
      // Single tap at empty start of word steps back to previous clue; held Backspace stops cleanly!
      const flat = [
        ...P.clueOrder.across.map((num) => ({ dir: 'across', num })),
        ...P.clueOrder.down.map((num) => ({ dir: 'down', num })),
      ];
      const curNum = getActiveWordNum();
      const idx = flat.findIndex((x) => x.dir === sel.dir && x.num === curNum);
      if (idx > 0) {
        const prevClue = flat[idx - 1];
        sel.dir = prevClue.dir;
        const pCells = P.wordMap[prevClue.dir][prevClue.num];
        target = pCells[pCells.length - 1];
      }
    }

    if (target) {
      sel.r = target.r;
      sel.c = target.c;
      const prevCell = board[target.r][target.c];
      if (prevCell.letter && !prevCell.checked && !prevCell.revealed) {
        const prev = { ...prevCell };
        const ts = Date.now();
        prevCell.letter = '';
        prevCell.pencil = false;
        prevCell.wrong = false;
        prevCell.ts = ts;
        prevCell.by = coop.myId;
        almostAlerted = false;
        pushUndoGroup([{ r: target.r, c: target.c, prev, afterTs: ts }]);
        renderCell(target.r, target.c);
        broadcastCellPatch([{ r: target.r, c: target.c, cell: prevCell }]);
      }
      sfx.erase();
      renderSelectionAndClues();
      broadcastCursor();
      saveState();
    }
  }

  // ==================== CHECK / REVEAL / CLEAR ====================
  function getScopeCells(scope) {
    if (scope === 'square') return [{ r: sel.r, c: sel.c }];
    if (scope === 'word') return getActiveWordCells();
    const all = [];
    for (let r = 0; r < P.rows; r++) {
      for (let c = 0; c < P.cols; c++) {
        if (!P.black[r][c]) all.push({ r, c });
      }
    }
    return all;
  }

  function runCheck(scope) {
    if (paused || solved) return;
    const cells = getScopeCells(scope);
    const patches = [];
    let wrongCount = 0, okCount = 0;
    const ts = Date.now();
    for (const { r, c } of cells) {
      const cell = board[r][c];
      if (!cell.letter || cell.revealed) continue;
      if (cell.letter === P.solution[r][c]) {
        if (!cell.checked) {
          cell.checked = true;
          cell.pencil = false;
          cell.wrong = false;
          cell.ts = ts;
          cell.by = coop.myId;
          okCount++;
          patches.push({ r, c, cell });
        }
      } else {
        cell.wrong = true;
        cell.ts = ts;
        cell.by = coop.myId;
        wrongCount++;
        patches.push({ r, c, cell });
      }
      renderCell(r, c);
    }
    if (patches.length || wrongCount) assists++;
    if (patches.length) broadcastCellPatch(patches);
    saveState();

    if (wrongCount > 0) {
      sfx.wrong();
      showToast(`${wrongCount} square${wrongCount === 1 ? '' : 's'} marked wrong`);
    } else if (okCount > 0) {
      sfx.wordDone();
      showToast('Looks good so far!');
    } else {
      showToast('Nothing new to check');
    }
  }

  function runReveal(scope) {
    if (paused || solved) return;
    if (scope === 'puzzle' && !confirm('Reveal the entire puzzle?')) return;
    startTimer();
    const cells = getScopeCells(scope);
    const patches = [];
    const ts = Date.now();
    for (const { r, c } of cells) {
      const cell = board[r][c];
      if (cell.checked && cell.letter === P.solution[r][c]) continue;
      cell.letter = P.solution[r][c];
      cell.pencil = false;
      cell.checked = true;
      cell.revealed = true;
      cell.wrong = false;
      cell.ts = ts;
      cell.by = coop.myId;
      renderCell(r, c);
      patches.push({ r, c, cell });
    }
    if (patches.length) {
      assists += patches.length;
      broadcastCellPatch(patches);
    }
    renderSelectionAndClues();
    checkCompletion();
    saveState();
  }

  function runClear(scope) {
    if (paused) return;
    if (solved && scope !== 'puzzle') {
      showToast('Puzzle solved — use Clear All to replay');
      return;
    }
    if (scope === 'puzzle' && !confirm('Clear all squares in this puzzle?')) return;

    const cells = scope === 'incomplete' ? getScopeCells('puzzle') : getScopeCells(scope);
    const patches = [];
    const undoEntries = [];
    const ts = Date.now();

    for (const { r, c } of cells) {
      const cell = board[r][c];
      if (scope === 'incomplete') {
        if (!cell.letter || cell.checked || cell.revealed) continue;
        if (!cell.wrong && !cell.pencil) continue;
      }
      if (!cell.letter && !cell.checked && !cell.revealed && !cell.wrong) continue;
      undoEntries.push({ r, c, prev: { ...cell }, afterTs: ts });
      cell.letter = '';
      cell.pencil = false;
      cell.checked = false;
      cell.revealed = false;
      cell.wrong = false;
      cell.ts = ts;
      cell.by = coop.myId;
      renderCell(r, c);
      patches.push({ r, c, cell });
    }

    if (scope === 'puzzle') {
      solved = false;
      assists = 0;
      almostAlerted = false;
      undoStack = [];
      broadcastMeta({ type: 'clear_puzzle', puzzleId: P.id, ts });
    } else {
      if (undoEntries.length) pushUndoGroup(undoEntries);
      if (patches.length) almostAlerted = false;
      broadcastCellPatch(patches);
    }

    renderSelectionAndClues();
    renderSwitcher();
    saveState();
    const label = scope === 'puzzle' ? 'Puzzle cleared' : scope === 'incomplete' ? 'Cleared wrong & pencil squares' : 'Word cleared';
    showToast(label);
  }

  // ==================== COMPLETION & CONFETTI ====================
  function checkCompletion() {
    if (solved) return;
    const { filled, correct } = getProgressStats();
    if (filled < P.totalWhite) {
      almostAlerted = false;
      return;
    }
    if (correct === P.totalWhite) {
      solved = true;
      stopTimer();
      saveState();
      renderSwitcher();
      celebrateWin();
    } else if (!almostAlerted) {
      almostAlerted = true;
      sfx.wrong();
      openModal('almostModal');
    }
  }

  function celebrateWin() {
    sfx.win();
    for (let r = 0; r < P.rows; r++) {
      for (let c = 0; c < P.cols; c++) {
        if (P.black[r][c]) continue;
        const el = cellEls[r][c];
        setTimeout(() => {
          el.classList.add('pop');
          setTimeout(() => el.classList.remove('pop'), 450);
        }, (r + c) * 20);
      }
    }
    launchConfetti();

    const gold = assists === 0;
    dom.victoryStar.className = 'victory-star' + (gold ? '' : ' blue');
    dom.victoryEyebrow.textContent = gold ? 'GOLD STAR SOLVE' : 'PUZZLE COMPLETE';
    dom.victoryTitle.textContent = gold ? 'Flawless Solve!' : 'Puzzle Solved!';
    dom.victorySub.textContent = `${P.date} · By ${P.author}`;
    dom.victoryTime.textContent = formatTime(elapsed);
    dom.victoryAssists.textContent = String(assists);
    dom.victorySquares.textContent = String(P.totalWhite);
    dom.victoryNote.textContent = P.note || '';
    const otherIdx = (curIndex + 1) % INDEXED.length;
    dom.playNextPuzzleBtn.textContent = `Try ${INDEXED[otherIdx].shortDate}`;

    setTimeout(() => openModal('victoryModal'), 520);
  }

  function launchConfetti() {
    const canvas = dom.confettiCanvas;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const colors = ['#ffda00', '#2860d8', '#10b981', '#e63946', '#8b5cf6', '#f97316'];
    const parts = Array.from({ length: 120 }, () => ({
      x: window.innerWidth * (0.2 + Math.random() * 0.6),
      y: window.innerHeight * 0.32,
      vx: (Math.random() - 0.5) * 14,
      vy: -6 - Math.random() * 11,
      w: 6 + Math.random() * 6,
      h: 4 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.25,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 1,
    }));

    let frame = 0;
    function tick() {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      let alive = 0;
      for (const p of parts) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.32; p.vx *= 0.99; p.rot += p.vr;
        if (frame > 85) p.life -= 0.02;
        if (p.life > 0 && p.y < window.innerHeight + 30) {
          alive++;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        }
      }
      frame++;
      if (alive > 0 && frame < 180) requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
    requestAnimationFrame(tick);
  }

  // ==================== PUZZLE SWITCHING ====================
  function switchPuzzle(idx, broadcast = false, skipInitialSave = false) {
    if (!skipInitialSave) saveState();
    stopTimer();
    curIndex = idx;
    P = INDEXED[idx];
    const st = loadPuzzleState(P);
    board = st.board;
    boardLoaded = true;
    elapsed = st.elapsed;
    solved = st.solved;
    assists = st.assists;
    autocheck = st.autocheck;
    sel = st.sel;
    paused = false;
    almostAlerted = false;
    undoStack = [];
    lastOwnScrollKey = '';

    dom.pauseOverlay.classList.add('hidden');
    dom.puzzleByline.textContent = `${P.date} · By ${P.author} · Ed. ${P.editor}`;
    syncModeButtons();
    renderSwitcher();
    buildGridDOM();
    buildClueListsDOM();
    renderAllCells();
    renderSelectionAndClues();
    updateTimerUI();
    applyMobileClueTab(sel.dir);

    if (broadcast && coop.connected) {
      broadcastMeta({ type: 'switch_puzzle', puzzleId: P.id });
      broadcastCursor();
    }
  }

  // ==================== MODES, PREFS, DRAWERS, MODALS ====================
  function syncModeButtons() {
    dom.pencilBtn.setAttribute('aria-pressed', String(pencilMode));
    dom.mobilePencilBtn.setAttribute('aria-pressed', String(pencilMode));
    document.body.classList.toggle('pencil-on', pencilMode);

    dom.autocheckBtn.setAttribute('aria-pressed', String(autocheck));
    dom.sheetAutocheck.checked = autocheck;

    dom.soundBtn.setAttribute('aria-pressed', String(prefs.sound));
    dom.soundOnIcon.classList.toggle('hidden', !prefs.sound);
    dom.soundOffIcon.classList.toggle('hidden', prefs.sound);
    dom.optSound.checked = prefs.sound;
    dom.sheetSound.checked = prefs.sound;

    document.documentElement.dataset.theme = prefs.dark ? 'dark' : 'light';
    dom.themeMoonIcon.classList.toggle('hidden', prefs.dark);
    dom.themeSunIcon.classList.toggle('hidden', !prefs.dark);
    dom.optDark.checked = prefs.dark;
    dom.sheetDark.checked = prefs.dark;

    dom.optSkipFilled.checked = prefs.skipFilled;
    dom.sheetSkipFilled.checked = prefs.skipFilled;
    dom.optJumpNext.checked = prefs.jumpNext;
    dom.sheetJumpNext.checked = prefs.jumpNext;
    dom.optForceKb.checked = prefs.forceKb;
    document.body.classList.toggle('force-kb', prefs.forceKb);
  }

  function togglePencil() {
    pencilMode = !pencilMode;
    syncModeButtons();
    sfx.flip();
    showToast(pencilMode ? 'Pencil mode ON' : 'Pen mode ON', 1300);
  }

  function setAutocheck(val) {
    autocheck = val;
    syncModeButtons();
    if (autocheck) runCheck('puzzle');
    saveState();
    if (coop.connected) broadcastMeta({ type: 'autocheck', puzzleId: P.id, val });
  }

  function openModal(id) { closeAllDropdowns(); $(id).classList.remove('hidden'); }
  function closeModal(id) { $(id).classList.add('hidden'); }
  function closeAllModals() {
    ['coopModal', 'victoryModal', 'almostModal', 'settingsModal', 'mobileToolsSheet'].forEach(closeModal);
  }
  function closeAllDropdowns() {
    document.querySelectorAll('.dropdown.open').forEach((d) => {
      d.classList.remove('open');
      d.querySelector('button')?.setAttribute('aria-expanded', 'false');
    });
  }

  function openCluesDrawer() {
    applyMobileClueTab(sel.dir);
    dom.cluesCol.classList.add('drawer-open');
    const activeLi = clueEls[sel.dir][getActiveWordNum()];
    if (activeLi) setTimeout(() => scrollClueIntoView(activeLi), 60);
  }
  function closeCluesDrawer() { dom.cluesCol.classList.remove('drawer-open'); }
  function applyMobileClueTab(dir) {
    document.querySelectorAll('.clues-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.clueTab === dir);
    });
    document.querySelectorAll('.clue-column').forEach((col) => {
      col.classList.toggle('tab-visible', col.dataset.colDir === dir);
    });
  }

  // ==================== SNAPSHOT SHARING ====================
  function buildSnapshotURL() {
    const letters = [];
    for (let r = 0; r < P.rows; r++) {
      for (let c = 0; c < P.cols; c++) {
        if (!P.black[r][c]) letters.push(board[r][c].letter || '_');
      }
    }
    const payload = btoa(`${P.id}|${elapsed}|${letters.join('')}`);
    const u = new URL(window.location.href);
    u.search = '';
    u.hash = `snap=${payload}`;
    return u.toString();
  }

  function tryLoadSnapshotFromHash() {
    const hash = window.location.hash || '';
    if (!hash.startsWith('#snap=')) return null;
    try {
      const decoded = atob(hash.slice(6));
      const [pid, secStr, letters] = decoded.split('|');
      const idx = INDEXED.findIndex((x) => x.id === pid);
      if (idx < 0) return null;
      const targetP = INDEXED[idx];
      const snapBoard = makeEmptyBoard(targetP);
      let k = 0;
      for (let r = 0; r < targetP.rows; r++) {
        for (let c = 0; c < targetP.cols; c++) {
          if (targetP.black[r][c]) continue;
          const ch = letters[k++];
          if (ch && ch !== '_' && /^[A-Z]$/.test(ch)) {
            snapBoard[r][c].letter = ch;
            snapBoard[r][c].ts = Date.now();
          }
        }
      }
      history.replaceState(null, '', window.location.pathname);
      return { idx, board: snapBoard, elapsed: Number(secStr) || 0 };
    } catch (_) {
      return null;
    }
  }

  // ==================== LIVE CO-OP (RESILIENT MQTT-OVER-WSS MESH) ====================
  function randomCode() {
    let out = '';
    for (let i = 0; i < 4; i++) out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return out;
  }

  function getMyDisplayName() {
    const v = (dom.playerNameInput.value || prefs.playerName || '').trim();
    return v || 'Solver';
  }

  function getInviteURL() {
    const u = new URL(window.location.href);
    u.hash = '';
    u.searchParams.set('room', coop.roomCode);
    u.searchParams.set('p', P.id);
    return u.toString();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function safeColor(col) {
    return COLOR_SET.has(col) ? col : PLAYER_COLORS[0];
  }

  function setCoopStatus(msg) { dom.coopStatusMsg.textContent = msg || ''; }

  function updateCoopUI() {
    const count = coop.connected ? coop.peers.size + 1 : 0;
    dom.coopBtn.classList.toggle('live', coop.connected);
    dom.coopBtnLabel.textContent = coop.connected
      ? (window.innerWidth <= 420 ? `${count} live` : `${coop.roomCode} (${count})`)
      : 'Co-op';

    dom.coopDisconnectedView.classList.toggle('hidden', coop.connected);
    dom.coopConnectedView.classList.toggle('hidden', !coop.connected);
    dom.nativeShareBtn.classList.toggle('hidden', !navigator.share);

    if (coop.connected) {
      dom.roomCodeDisplay.textContent = coop.roomCode;
      dom.roomStatusPill.textContent = `${count} online`;
    }

    dom.playerChips.innerHTML = '';
    dom.roomPlayersList.innerHTML = '';
    if (!coop.connected) return;

    const all = [
      { id: coop.myId, name: `${getMyDisplayName()} (you)`, color: safeColor(prefs.playerColor) },
      ...Array.from(coop.peers.values()),
    ];
    for (const pl of all) {
      const col = safeColor(pl.color);
      const chip = document.createElement('span');
      chip.className = 'player-chip';
      chip.innerHTML = `<span class="player-chip-dot" style="background:${col}"></span>${escapeHtml(pl.name.replace(' (you)', ''))}`;
      dom.playerChips.appendChild(chip);

      const li = document.createElement('li');
      li.innerHTML = `<span class="player-chip-dot" style="background:${col}"></span><span>${escapeHtml(pl.name)}</span>`;
      dom.roomPlayersList.appendChild(li);
    }
  }

  async function connectToBroker(code, gen) {
    for (const brokerUrl of MQTT_BROKERS) {
      if (gen !== coop.gen) return null;
      const client = new MiniMqtt(brokerUrl, `ahxw_${coop.myId}_${Math.random().toString(36).slice(2, 6)}`);
      try {
        await client.connect();
        if (gen !== coop.gen) { client.close(); return null; }
        return client;
      } catch (_) {
        client.close();
      }
    }
    return null;
  }

  async function enterCoopRoom(code, isCreating = false) {
    const clean = (code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length < 4) {
      setCoopStatus('Enter a 4-character room code.');
      return;
    }

    // Preserve solo state before switching into room-scoped state!
    saveState();

    const gen = ++coop.gen;
    cleanupCoopTransport();
    coop.roomCode = clean;
    coop.topic = `ahxword/v2/${clean}`;
    setCoopStatus(isCreating ? 'Starting live room…' : `Joining room ${clean}…`);
    dom.createRoomBtn.disabled = true;
    dom.joinRoomBtn.disabled = true;

    const client = await connectToBroker(clean, gen);
    dom.createRoomBtn.disabled = false;
    dom.joinRoomBtn.disabled = false;

    if (!client || gen !== coop.gen) {
      if (gen === coop.gen) {
        coop.roomCode = null;
        coop.topic = null;
        setCoopStatus('Could not reach live sync server. You can still use Board Snapshot Link below.');
      }
      return;
    }

    coop.client = client;
    coop.connected = true;
    coop.peers.clear();

    // If creating a room, copy current solo progress into room storage so host keeps what they typed;
    // If joining an existing room, load room-scoped storage (keeps guest's solo progress untouched!)
    if (isCreating) {
      saveState();
    } else {
      switchPuzzle(curIndex, false, true);
    }

    client.onMessage = (_topic, payload) => {
      if (gen !== coop.gen) return;
      try {
        const msg = JSON.parse(payload);
        if (!msg || msg.from === coop.myId) return;
        handleCoopMessage(msg);
      } catch (_) {}
    };

    client.onClose = () => {
      if (gen !== coop.gen || !coop.roomCode) return;
      coop.connected = false;
      updateCoopUI();
      scheduleReconnect(gen);
    };

    client.subscribe(coop.topic);
    sendCoop({ type: 'hello', puzzleId: P.id, name: getMyDisplayName(), color: safeColor(prefs.playerColor), r: sel.r, c: sel.c, dir: sel.dir });
    if (!isCreating) sendCoop({ type: 'sync_req', puzzleId: P.id });

    // Heartbeat + stale peer GC
    clearInterval(coop.hbTimer);
    coop.hbTimer = setInterval(() => {
      if (!coop.connected) return;
      sendCoop({ type: 'cursor', puzzleId: P.id, name: getMyDisplayName(), color: safeColor(prefs.playerColor), r: sel.r, c: sel.c, dir: sel.dir });
      const now = Date.now();
      let pruned = false;
      for (const [pid, info] of coop.peers.entries()) {
        if (now - info.lastSeen > 26000) { coop.peers.delete(pid); pruned = true; }
      }
      if (pruned) { updateCoopUI(); renderSelectionAndClues(); }
    }, 8000);

    updateCoopUI();
    setCoopStatus(isCreating ? 'Room live! Share the invite link or 4-letter code.' : `Connected to room ${clean}!`);
    showToast(isCreating ? `Live room ${clean} ready!` : `Joined room ${clean}!`);
    if (!isCreating) closeModal('coopModal');
  }

  function scheduleReconnect(gen) {
    clearTimeout(coop.reconnectTimer);
    if (!coop.roomCode || gen !== coop.gen) return;
    coop.reconnectTimer = setTimeout(async () => {
      if (!coop.roomCode || gen !== coop.gen || coop.connected) return;
      const client = await connectToBroker(coop.roomCode, gen);
      if (!client || gen !== coop.gen) {
        scheduleReconnect(gen);
        return;
      }
      coop.client = client;
      coop.connected = true;
      client.onMessage = (_t, payload) => {
        if (gen !== coop.gen) return;
        try {
          const msg = JSON.parse(payload);
          if (msg && msg.from !== coop.myId) handleCoopMessage(msg);
        } catch (_) {}
      };
      client.onClose = () => {
        if (gen !== coop.gen || !coop.roomCode) return;
        coop.connected = false;
        updateCoopUI();
        scheduleReconnect(gen);
      };
      client.subscribe(coop.topic);
      sendCoop({ type: 'sync_req', puzzleId: P.id });
      sendCoop({ type: 'cursor', puzzleId: P.id, name: getMyDisplayName(), color: safeColor(prefs.playerColor), r: sel.r, c: sel.c, dir: sel.dir });
      updateCoopUI();
      showToast('Reconnected to live room');
    }, 1800);
  }

  function cleanupCoopTransport() {
    clearInterval(coop.hbTimer);
    clearTimeout(coop.reconnectTimer);
    clearTimeout(coop.cursorTimer);
    if (coop.client) { coop.client.close(); coop.client = null; }
  }

  function leaveCoopRoom(silent = false) {
    const wasInRoom = Boolean(coop.roomCode);
    if (coop.connected) sendCoop({ type: 'bye' });
    coop.gen++;
    cleanupCoopTransport();
    coop.roomCode = null;
    coop.topic = null;
    coop.connected = false;
    coop.peers.clear();
    if (wasInRoom) {
      // Restore solo saved progress seamlessly!
      switchPuzzle(curIndex, false, true);
    }
    updateCoopUI();
    renderSelectionAndClues();
    if (!silent) {
      setCoopStatus('');
      showToast('Left live room (solo progress restored)');
    }
  }

  function sendCoop(obj) {
    if (!coop.connected || !coop.client || !coop.topic) return;
    try {
      coop.client.publish(coop.topic, JSON.stringify({ ...obj, from: coop.myId }));
    } catch (_) {}
  }

  function broadcastCellPatch(patches) {
    if (!coop.connected || !patches.length) return;
    sendCoop({ type: 'cell_patch', puzzleId: P.id, patches, assists, elapsed });
  }

  function broadcastMeta(obj) {
    if (!coop.connected) return;
    sendCoop(obj);
  }

  function broadcastCursor() {
    if (!coop.connected) return;
    clearTimeout(coop.cursorTimer);
    coop.cursorTimer = setTimeout(() => {
      sendCoop({
        type: 'cursor',
        puzzleId: P.id,
        name: getMyDisplayName(),
        color: safeColor(prefs.playerColor),
        r: sel.r,
        c: sel.c,
        dir: sel.dir,
      });
    }, 30);
  }

  function mergeCellLWW(r, c, incomingRaw) {
    if (r < 0 || r >= P.rows || c < 0 || c >= P.cols || P.black[r][c]) return false;
    const inc = sanitizeCell(incomingRaw);
    const cur = board[r][c];
    // Deterministic Last-Write-Wins (timestamp, tie-break by sender ID)
    const incWins = inc.ts > cur.ts || (inc.ts === cur.ts && inc.by > cur.by);
    if (!incWins && cur.ts > 0) return false;
    board[r][c] = inc;
    renderCell(r, c);
    return true;
  }

  function handleCoopMessage(msg) {
    const now = Date.now();
    if (msg.type === 'hello' || msg.type === 'cursor') {
      const existed = coop.peers.has(msg.from);
      const name = String(msg.name || 'Solver').slice(0, 16);
      coop.peers.set(msg.from, {
        id: msg.from,
        name,
        color: safeColor(msg.color),
        puzzleId: String(msg.puzzleId || P.id),
        r: Number.isInteger(msg.r) ? msg.r : null,
        c: Number.isInteger(msg.c) ? msg.c : null,
        dir: msg.dir === 'down' ? 'down' : 'across',
        lastSeen: now,
      });
      if (msg.type === 'hello' && !existed) {
        showToast(`${name} joined the room!`);
        // Announce ourselves back so the newcomer sees our cursor & name immediately
        sendCoop({ type: 'cursor', puzzleId: P.id, name: getMyDisplayName(), color: safeColor(prefs.playerColor), r: sel.r, c: sel.c, dir: sel.dir });
      }
      updateCoopUI();
      renderSelectionAndClues();
    } else if (msg.type === 'bye') {
      const left = coop.peers.get(msg.from);
      coop.peers.delete(msg.from);
      updateCoopUI();
      renderSelectionAndClues();
      if (left) showToast(`${left.name} left the room`);
    } else if (msg.type === 'sync_req') {
      // Share our full state (with timestamps) so joining/reconnecting peers merge cleanly!
      sendCoop({
        type: 'sync_res',
        to: msg.from,
        puzzleId: P.id,
        board,
        elapsed,
        solved,
        assists,
        autocheck,
      });
    } else if (msg.type === 'sync_res') {
      if (msg.to && msg.to !== coop.myId) return;
      const idx = INDEXED.findIndex((x) => x.id === msg.puzzleId);
      if (idx >= 0 && idx !== curIndex) switchPuzzle(idx, false, false);
      if (Array.isArray(msg.board) && msg.board.length === P.rows) {
        for (let r = 0; r < P.rows; r++) {
          for (let c = 0; c < P.cols; c++) {
            if (!P.black[r][c] && msg.board[r]?.[c]) mergeCellLWW(r, c, msg.board[r][c]);
          }
        }
      }
      elapsed = Math.max(elapsed, Number(msg.elapsed) || 0);
      assists = Math.max(assists, Number(msg.assists) || 0);
      if (typeof msg.autocheck === 'boolean') autocheck = msg.autocheck;
      undoStack = [];
      syncModeButtons();
      renderSelectionAndClues();
      updateTimerUI();
      checkCompletion();
      saveState();
    } else if (msg.type === 'cell_patch') {
      if (msg.puzzleId !== P.id || !Array.isArray(msg.patches)) return;
      let changed = false;
      for (const item of msg.patches) {
        if (mergeCellLWW(item.r, item.c, item.cell)) changed = true;
      }
      if (typeof msg.assists === 'number') assists = Math.max(assists, msg.assists);
      if (typeof msg.elapsed === 'number') elapsed = Math.max(elapsed, msg.elapsed);
      if (changed) {
        startTimer();
        renderSelectionAndClues();
        updateTimerUI();
        checkCompletion();
        saveState();
      }
    } else if (msg.type === 'clear_puzzle') {
      if (msg.puzzleId !== P.id) return;
      const ts = Number(msg.ts) || Date.now();
      for (let r = 0; r < P.rows; r++) {
        for (let c = 0; c < P.cols; c++) {
          if (!P.black[r][c]) {
            board[r][c] = { ...makeEmptyCell(), ts, by: msg.from };
            renderCell(r, c);
          }
        }
      }
      solved = false;
      assists = 0;
      almostAlerted = false;
      undoStack = [];
      renderSelectionAndClues();
      renderSwitcher();
      saveState();
      showToast('Partner cleared the puzzle');
    } else if (msg.type === 'switch_puzzle') {
      const idx = INDEXED.findIndex((x) => x.id === msg.puzzleId);
      if (idx >= 0 && idx !== curIndex) {
        switchPuzzle(idx, false, false);
        showToast(`Switched to ${P.shortDate}`);
      }
    } else if (msg.type === 'autocheck') {
      if (msg.puzzleId === P.id) {
        autocheck = Boolean(msg.val);
        syncModeButtons();
        saveState();
      }
    }
  }

  // ==================== EVENT BINDING ====================
  function bindEvents() {
    // Reconnect co-op automatically when returning to Safari from Messages/lock screen!
    const handleForeground = () => {
      if (coop.roomCode && !coop.connected) scheduleReconnect(coop.gen);
      else if (coop.connected) {
        sendCoop({ type: 'sync_req', puzzleId: P.id });
        sendCoop({ type: 'cursor', puzzleId: P.id, name: getMyDisplayName(), color: safeColor(prefs.playerColor), r: sel.r, c: sel.c, dir: sel.dir });
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) handleForeground();
      else stopBkspHold();
    });
    window.addEventListener('pageshow', handleForeground);
    window.addEventListener('resize', () => { if (coop.connected) updateCoopUI(); });

    // Grid tap / click
    dom.gridContainer.addEventListener('pointerdown', (e) => {
      const cellEl = e.target.closest('.cell');
      if (!cellEl || cellEl.classList.contains('black')) return;
      e.preventDefault();
      selectCell(Number(cellEl.dataset.r), Number(cellEl.dataset.c), sel.dir, true);
    });

    // Clue bar tap to flip direction + swipe left/right for next/prev clue
    let swipeX = null, swipeMoved = false;
    dom.clueBarMain.addEventListener('pointerdown', (e) => {
      swipeX = e.clientX;
      swipeMoved = false;
    });
    dom.clueBarMain.addEventListener('pointermove', (e) => {
      if (swipeX == null) return;
      if (Math.abs(e.clientX - swipeX) > 26) swipeMoved = true;
    });
    dom.clueBarMain.addEventListener('pointerup', (e) => {
      if (swipeX == null) return;
      const dx = e.clientX - swipeX;
      swipeX = null;
      if (Math.abs(dx) > 34) { jumpClue(dx < 0 ? 1 : -1, false); sfx.flip(); }
      else if (!swipeMoved) flipDirection();
    });
    dom.clueBarMain.addEventListener('pointercancel', () => { swipeX = null; });

    dom.prevClueBtn.addEventListener('click', () => { jumpClue(-1, false); sfx.flip(); });
    dom.nextClueBtn.addEventListener('click', () => { jumpClue(1, false); sfx.flip(); });

    // Mobile Clues drawer & tabs
    dom.mobileCluesBtn.addEventListener('click', openCluesDrawer);
    dom.closeCluesDrawerBtn.addEventListener('click', closeCluesDrawer);
    document.querySelectorAll('.clues-tab').forEach((tab) => {
      tab.addEventListener('click', () => applyMobileClueTab(tab.dataset.clueTab));
    });

    // Native-feel on-screen keyboard:
    // - Zero-delay pointerdown
    // - Nearest-key fallback so taps on inter-key gaps NEVER drop!
    // - Pointer-tracked Backspace hold-to-repeat that stops cleanly at word start!
    let bkspHoldTimer = null, bkspRepeatTimer = null, bkspPointerId = null;
    function stopBkspHold() {
      clearTimeout(bkspHoldTimer);
      clearInterval(bkspRepeatTimer);
      bkspHoldTimer = null;
      bkspRepeatTimer = null;
      bkspPointerId = null;
    }

    function findKeyAtPoint(x, y) {
      let best = null, bestDist = Infinity;
      const keys = dom.mobileKeyboard.querySelectorAll('.kb-key');
      for (const btn of keys) {
        const rect = btn.getBoundingClientRect();
        const cx = Math.max(rect.left, Math.min(x, rect.right));
        const cy = Math.max(rect.top, Math.min(y, rect.bottom));
        const d = (x - cx) ** 2 + (y - cy) ** 2;
        if (d < bestDist) { bestDist = d; best = btn; }
      }
      return bestDist <= 900 ? best : null; // within 30px
    }

    dom.mobileKeyboard.addEventListener('pointerdown', (e) => {
      const btn = e.target.closest('.kb-key') || findKeyAtPoint(e.clientX, e.clientY);
      if (!btn) return;
      e.preventDefault();
      btn.classList.add('pressed');
      const k = btn.dataset.key;
      if (k === 'BACKSPACE') {
        handleBackspace(false);
        stopBkspHold();
        bkspPointerId = e.pointerId;
        bkspHoldTimer = setTimeout(() => {
          bkspRepeatTimer = setInterval(() => handleBackspace(true), 85);
        }, 360);
      } else if (k === 'FLIP') {
        flipDirection();
      } else {
        handleLetter(k);
      }
    });

    const releaseKeys = (e) => {
      if (bkspPointerId !== null && (!e || e.pointerId === bkspPointerId)) stopBkspHold();
      dom.mobileKeyboard.querySelectorAll('.kb-key.pressed').forEach((b) => b.classList.remove('pressed'));
    };
    window.addEventListener('pointerup', releaseKeys);
    window.addEventListener('pointercancel', releaseKeys);
    window.addEventListener('blur', () => { stopBkspHold(); releaseKeys(); });

    // Physical keyboard (Desktop + iPad hardware keyboard)
    document.addEventListener('keydown', (e) => {
      const activeEl = document.activeElement;
      const tag = activeEl?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') closeAllModals();
        return;
      }
      if (e.key === 'Escape') {
        closeAllDropdowns();
        closeAllModals();
        closeCluesDrawer();
        return;
      }
      if (document.querySelector('.modal-backdrop:not(.hidden)')) return;

      // Let focused toolbar/header buttons keep normal Enter/Space activation
      const inToolbarButton = tag === 'BUTTON' && activeEl !== dom.gridContainer && !activeEl.closest('.mobile-keyboard');
      if (inToolbarButton && (e.key === 'Enter' || e.key === ' ')) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        performUndo();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (/^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault();
        handleLetter(e.key);
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        handleBackspace(e.repeat);
      } else if (e.key === ' ') {
        e.preventDefault();
        flipDirection();
      } else if (e.key === 'Tab' || e.key === 'Enter') {
        e.preventDefault();
        jumpClue(e.shiftKey ? -1 : 1, true);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault(); moveArrow(0, 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault(); moveArrow(0, -1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault(); moveArrow(1, 0);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault(); moveArrow(-1, 0);
      } else if (e.key === '.' || e.key === '/') {
        e.preventDefault(); togglePencil();
      }
    });

    // Timer & Pause (fixed reload resume behavior!)
    dom.timerBtn.addEventListener('click', () => {
      if (solved) { openModal('victoryModal'); return; }
      if (paused) setPaused(false);
      else if (!timerRunning) startTimer();
      else setPaused(true);
    });
    dom.resumeBtn.addEventListener('click', () => setPaused(false));

    // Toolbar toggles
    dom.pencilBtn.addEventListener('click', togglePencil);
    dom.mobilePencilBtn.addEventListener('click', togglePencil);
    dom.autocheckBtn.addEventListener('click', () => setAutocheck(!autocheck));
    dom.undoBtn.addEventListener('click', performUndo);
    dom.soundBtn.addEventListener('click', () => { prefs.sound = !prefs.sound; savePrefs(); syncModeButtons(); });
    dom.themeBtn.addEventListener('click', () => { prefs.dark = !prefs.dark; savePrefs(); syncModeButtons(); });
    dom.settingsBtn.addEventListener('click', () => openModal('settingsModal'));
    dom.mobileToolsBtn.addEventListener('click', () => openModal('mobileToolsSheet'));

    // Dropdowns
    ['checkMenuBtn', 'revealMenuBtn', 'clearMenuBtn'].forEach((id) => {
      const btn = $(id);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const dd = btn.closest('.dropdown');
        const wasOpen = dd.classList.contains('open');
        closeAllDropdowns();
        if (!wasOpen) { dd.classList.add('open'); btn.setAttribute('aria-expanded', 'true'); }
      });
    });
    document.addEventListener('click', closeAllDropdowns);

    // Unified actions (desktop dropdowns + mobile sheet)
    document.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.action;
        closeAllDropdowns();
        closeModal('mobileToolsSheet');
        if (act === 'check-square') runCheck('square');
        else if (act === 'check-word') runCheck('word');
        else if (act === 'check-puzzle') runCheck('puzzle');
        else if (act === 'reveal-square') runReveal('square');
        else if (act === 'reveal-word') runReveal('word');
        else if (act === 'reveal-puzzle') runReveal('puzzle');
        else if (act === 'clear-word') runClear('word');
        else if (act === 'clear-incomplete') runClear('incomplete');
        else if (act === 'clear-puzzle') runClear('puzzle');
        else if (act === 'undo') performUndo();
        else if (act === 'reset-timer') {
          elapsed = 0; updateTimerUI(); saveState(); showToast('Timer reset');
        }
      });
    });

    // Settings checkboxes
    dom.optSkipFilled.addEventListener('change', (e) => { prefs.skipFilled = e.target.checked; savePrefs(); syncModeButtons(); });
    dom.sheetSkipFilled.addEventListener('change', (e) => { prefs.skipFilled = e.target.checked; savePrefs(); syncModeButtons(); });
    dom.optJumpNext.addEventListener('change', (e) => { prefs.jumpNext = e.target.checked; savePrefs(); syncModeButtons(); });
    dom.sheetJumpNext.addEventListener('change', (e) => { prefs.jumpNext = e.target.checked; savePrefs(); syncModeButtons(); });
    dom.optSound.addEventListener('change', (e) => { prefs.sound = e.target.checked; savePrefs(); syncModeButtons(); });
    dom.sheetSound.addEventListener('change', (e) => { prefs.sound = e.target.checked; savePrefs(); syncModeButtons(); });
    dom.optDark.addEventListener('change', (e) => { prefs.dark = e.target.checked; savePrefs(); syncModeButtons(); });
    dom.sheetDark.addEventListener('change', (e) => { prefs.dark = e.target.checked; savePrefs(); syncModeButtons(); });
    dom.optForceKb.addEventListener('change', (e) => { prefs.forceKb = e.target.checked; savePrefs(); syncModeButtons(); });
    dom.sheetAutocheck.addEventListener('change', (e) => setAutocheck(e.target.checked));

    // Modal closing
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bg) => {
      bg.addEventListener('click', (e) => { if (e.target === bg) closeModal(bg.id); });
    });

    // Almost & Victory modal actions
    dom.almostCheckBtn.addEventListener('click', () => { closeModal('almostModal'); runCheck('puzzle'); });
    dom.playNextPuzzleBtn.addEventListener('click', () => {
      closeModal('victoryModal');
      switchPuzzle((curIndex + 1) % INDEXED.length, true);
    });
    dom.shareResultBtn.addEventListener('click', async () => {
      const star = assists === 0 ? '⭐ Gold Star' : '🔵 Solved';
      const txt = `NYT Crossword (${P.shortDate})\n${star} in ${formatTime(elapsed)}${assists ? ` (${assists} assists)` : ''}\n${window.location.origin}/`;
      if (navigator.share) {
        try { await navigator.share({ title: 'NYT Crossword Result', text: txt }); return; } catch (_) {}
      }
      copyText(txt, 'Result copied!');
    });

    // Co-op modal & color swatches
    dom.playerNameInput.value = prefs.playerName || '';
    dom.playerNameInput.addEventListener('input', () => {
      prefs.playerName = dom.playerNameInput.value.trim();
      savePrefs();
      if (coop.connected) { updateCoopUI(); broadcastCursor(); }
    });

    PLAYER_COLORS.forEach((col) => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'swatch' + (prefs.playerColor === col ? ' selected' : '');
      sw.style.background = col;
      sw.setAttribute('aria-label', `Color ${col}`);
      sw.addEventListener('click', () => {
        prefs.playerColor = col;
        savePrefs();
        dom.colorSwatches.querySelectorAll('.swatch').forEach((s) => s.classList.remove('selected'));
        sw.classList.add('selected');
        if (coop.connected) { updateCoopUI(); broadcastCursor(); }
      });
      dom.colorSwatches.appendChild(sw);
    });

    dom.coopBtn.addEventListener('click', () => { updateCoopUI(); openModal('coopModal'); });
    dom.createRoomBtn.addEventListener('click', () => enterCoopRoom(randomCode(), true));
    dom.joinRoomBtn.addEventListener('click', () => enterCoopRoom(dom.joinCodeInput.value, false));
    dom.joinCodeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') enterCoopRoom(dom.joinCodeInput.value, false); });
    dom.leaveRoomBtn.addEventListener('click', () => leaveCoopRoom(false));
    dom.copyInviteBtn.addEventListener('click', () => copyText(getInviteURL(), 'Invite link copied!'));
    dom.nativeShareBtn.addEventListener('click', async () => {
      if (!navigator.share) return;
      try {
        await navigator.share({
          title: `Play NYT Crossword (${P.shortDate}) Together`,
          text: `Join my live crossword room (${coop.roomCode})!`,
          url: getInviteURL(),
        });
      } catch (_) {}
    });

    const copySnap = () => { copyText(buildSnapshotURL(), 'Board snapshot link copied!'); closeModal('mobileToolsSheet'); };
    dom.shareSnapshotBtn.addEventListener('click', copySnap);
    dom.sheetSnapshotBtn.addEventListener('click', copySnap);
  }

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(successMsg);
    }
  }

  // ==================== INIT ====================
  function init() {
    bindEvents();
    const params = new URLSearchParams(window.location.search);
    const paramPuzzle = params.get('p');
    const paramRoom = params.get('room');
    const snap = tryLoadSnapshotFromHash();

    const wantedIdx = snap ? snap.idx : (paramPuzzle ? INDEXED.findIndex((x) => x.id === paramPuzzle) : 0);
    curIndex = wantedIdx >= 0 ? wantedIdx : 0;

    // skipInitialSave = true so saved localStorage progress is NEVER wiped on reload!
    switchPuzzle(curIndex, false, true);

    if (snap) {
      board = snap.board;
      elapsed = snap.elapsed;
      renderAllCells();
      renderSelectionAndClues();
      updateTimerUI();
      showToast('Loaded shared board snapshot!');
    }

    updateCoopUI();

    if (paramRoom) {
      dom.joinCodeInput.value = paramRoom.toUpperCase();
      openModal('coopModal');
      enterCoopRoom(paramRoom, false);
    }
  }

  init();
})();
