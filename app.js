/**
 * Expense Calendar v2
 * Fast entry, quick repeats, paid/back, heatmap month view,
 * no-spend markers, budget, category summary, CSV import/export.
 */
(() => {
  'use strict';

  // -------------------- STORAGE --------------------
  // v3 starts with a clean slate: older v2/v1 browser data (which may contain
  // seeded or previously imported entries) is never loaded into a fresh copy.
  const STORAGE_KEY = window.PERSONAL_STORAGE_KEY || 'expense-calendar.v3';

  function defaultState() {
    return { entries: {}, meta: {}, budget: null, quickAdds: [], novemberImported: false, decemberImported: false, theme: 'light' };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return normalizeState(parsed);
      }
      // A personal build can embed the user's own starting data in the file,
      // so it still shows their expenses even if the browser wipes storage.
      if (window.PERSONAL_DATA && typeof window.PERSONAL_DATA === 'object') {
        return normalizeState(window.PERSONAL_DATA);
      }
      return defaultState();
    } catch (e) {
      console.warn('Could not load saved data:', e);
      return defaultState();
    }
  }

  function normalizeState(s) {
    const base = defaultState();
    if (!s || typeof s !== 'object' || Array.isArray(s)) return base;
    // handle case where someone stored plain map
    const hasKnownKeys = ('entries' in s) || ('meta' in s) || ('budget' in s) || ('quickAdds' in s) || ('theme' in s);
    if (!hasKnownKeys) {
      // maybe it's a plain entries map
      const looksLikeMap = Object.keys(s).length === 0 || Object.values(s).every(v => Array.isArray(v));
      if (looksLikeMap) { base.entries = s; return base; }
      return base;
    }
    base.entries = (s.entries && typeof s.entries === 'object' && !Array.isArray(s.entries)) ? s.entries : {};
    base.meta = (s.meta && typeof s.meta === 'object' && !Array.isArray(s.meta)) ? s.meta : {};
    base.budget = (typeof s.budget === 'number' && isFinite(s.budget) && s.budget > 0) ? s.budget : null;
    base.quickAdds = Array.isArray(s.quickAdds) ? s.quickAdds : [];
    base.decemberImported = !!s.decemberImported;
    base.novemberImported = !!s.novemberImported;
    base.theme = s.theme === 'dark' ? 'dark' : 'light';
    return base;
  }

  // Some browsers (notably Brave with strict privacy settings) clear
  // localStorage for file:// pages even on a refresh. Detect that and give
  // the user a durable file-backed save/open option.
  let storageOkay = true;
  let fileHandle = null;
  let fileWriteTimer = null;

  function probeLocalStorage() {
    try {
      const k = STORAGE_KEY + '.probe';
      localStorage.setItem(k, '1');
      const ok = localStorage.getItem(k) === '1';
      localStorage.removeItem(k);
      return ok;
    } catch (e) {
      return false;
    }
  }

  function showStorageWarning() {
    const el = document.getElementById('storageWarning');
    if (el) el.hidden = false;
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      storageOkay = false;
      showStorageWarning();
      console.warn('Could not save to localStorage:', e);
    }
    if (fileHandle) scheduleFileSave();
  }

  function scheduleFileSave() {
    clearTimeout(fileWriteTimer);
    fileWriteTimer = setTimeout(writeLinkedFile, 150);
  }

  async function writeLinkedFile() {
    if (!fileHandle) return;
    try {
      const writable = await fileHandle.createWritable();
      await writable.write(JSON.stringify(state, null, 2));
      await writable.close();
    } catch (e) {
      fileHandle = null;
      showStorageWarning();
      showToast('Could not update your data file. Use "Save to file" again.');
      console.warn('Could not write linked file:', e);
    }
  }

  function downloadJsonBackup() {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `expense-calendar-${toDateKey(new Date())}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Data file saved.');
  }

  async function saveToJsonFile() {
    if (window.showSaveFilePicker) {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: `expense-calendar-${toDateKey(new Date())}.json`,
          types: [{ description: 'Expense Calendar data', accept: { 'application/json': ['.json'] } }]
        });
        fileHandle = handle;
        await writeLinkedFile();
        showToast('Saved to file — future changes auto-save to it.');
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        console.warn('File picker unavailable, downloading instead:', e);
      }
    }
    downloadJsonBackup();
  }

  async function loadFromJsonFile() {
    let text = null;
    if (window.showOpenFilePicker) {
      try {
        const [handle] = await window.showOpenFilePicker({
          types: [{ description: 'Expense Calendar data', accept: { 'application/json': ['.json'] } }]
        });
        fileHandle = handle;
        const file = await handle.getFile();
        text = await file.text();
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        console.warn('Open file picker unavailable, using file input:', e);
      }
    }
    if (text == null) {
      document.getElementById('loadJsonFileInput').click();
      return;
    }
    applyLoadedJson(text);
  }

  function applyLoadedJson(text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch (e) { showToast('That file is not valid JSON.'); return; }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
        !parsed.entries || typeof parsed.entries !== 'object') {
      showToast('That file does not look like Expense Calendar data.');
      return;
    }
    state = normalizeState(parsed);
    saveState();
    applyTheme();
    render();
    renderQuickAdds();
    if (panelOverlay.classList.contains('open')) renderDayExpenses();
    const count = Object.values(state.entries).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0);
    showToast(`Loaded ${count} ${count === 1 ? 'entry' : 'entries'}.`);
  }

  // -------------------- STATE --------------------
  let state = loadState();
  const today = new Date();
  let viewYear = today.getFullYear();
  let viewMonth = today.getMonth();
  let selectedDateKey = toDateKey(today);
  let searchQuery = '';
  let toastTimer = null;

  // -------------------- DOM --------------------
  const monthTitle = document.getElementById('monthTitle');
  const prevMonthTotal = document.getElementById('prevMonthTotal');
  const prevMonthLabel = document.getElementById('prevMonthLabel');
  const prevMonthAmount = document.getElementById('prevMonthAmount');
  const calendarGrid = document.getElementById('calendarGrid');
  const monthTotalEl = document.getElementById('monthTotal');
  const monthReceivedEl = document.getElementById('monthReceived');
  const monthLeft = document.getElementById('monthLeft');
  const monthLeftValue = document.getElementById('monthLeftValue');
  const monthEntriesEl = document.getElementById('monthEntries');
  const monthActiveDaysEl = document.getElementById('monthActiveDays');
  const budgetRow = document.getElementById('budgetRow');
  const budgetBarFill = document.getElementById('budgetBarFill');
  const budgetText = document.getElementById('budgetText');
  const catSplitEl = document.getElementById('catSplit');
  const biggestExpenseEl = document.getElementById('biggestExpense');

  const miniMonthLabel = document.getElementById('miniMonthLabel');
  const miniGrid = document.getElementById('miniGrid');

  const panelOverlay = document.getElementById('panelOverlay');
  const panelWeekday = document.getElementById('panelWeekday');
  const panelDate = document.getElementById('panelDate');
  const panelDayTotal = document.getElementById('panelDayTotal');
  const panelDayReceived = document.getElementById('panelDayReceived');
  const panelDayCount = document.getElementById('panelDayCount');
  const expenseList = document.getElementById('expenseList');
  const noSpendBtn = document.getElementById('noSpendBtn');

  const fastEntryForm = document.getElementById('fastEntryForm');
  const fastEntryInput = document.getElementById('fastEntryInput');
  const entryFeedback = document.getElementById('entryFeedback');
  const quickAddList = document.getElementById('quickAddList');

  const expenseForm = document.getElementById('expenseForm');
  const expenseNote = document.getElementById('expenseNote');
  const expenseAmount = document.getElementById('expenseAmount');
  const expenseBack = document.getElementById('expenseBack');
  const expenseKind = document.getElementById('expenseKind');
  const expenseCategory = document.getElementById('expenseCategory');
  const expenseWhere = document.getElementById('expenseWhere');
  const netPreview = document.getElementById('netPreview');
  const detailsFormWrap = document.getElementById('detailsFormWrap');
  const toggleDetailsBtn = document.getElementById('toggleDetailsBtn');

  const togglePasteBtn = document.getElementById('togglePasteBtn');
  const pasteWrap = document.getElementById('pasteWrap');
  const pasteInput = document.getElementById('pasteInput');

  const toastEl = document.getElementById('toast');
  const themeToggle = document.getElementById('themeToggle');

  const budgetModal = document.getElementById('budgetModal');
  const budgetInput = document.getElementById('budgetInput');

  // -------------------- UTIL --------------------
  function toDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  function parseDateKey(key) { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); }
  function isSameDay(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
  function monthName(year, month) { return new Date(year, month, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }); }
  function formatLongDate(date) { return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }); }
  function formatShortDate(date) { return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); }
  function formatWeekday(date) { return date.toLocaleDateString('en-IN', { weekday: 'long' }); }
  function uid() { return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); }
  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

  function escapeCsv(value) {
    const s = String(value ?? '');
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function formatCurrency(amount) {
    const num = Number(amount) || 0;
    const abs = Math.abs(num);
    const hasFraction = Math.abs(abs % 1) > 0.001;
    return (num < 0 ? '-' : '') + '₹' + abs.toLocaleString('en-IN', {
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: 2
    });
  }

  function formatCompactCurrency(amount) {
    const num = Number(amount) || 0;
    const abs = Math.abs(num);
    const sign = num < 0 ? '-' : '';
    if (abs >= 100000) {
      const lakhs = abs / 100000;
      const label = lakhs >= 10 ? Math.round(lakhs).toString() : lakhs.toFixed(1).replace(/\.0$/, '');
      return sign + '₹' + label + 'L';
    }
    if (abs >= 1000) return sign + '₹' + abs.toLocaleString('en-IN', { maximumFractionDigits: 0 });
    const hasFraction = Math.abs(abs % 1) > 0.001;
    return sign + '₹' + abs.toLocaleString('en-IN', { minimumFractionDigits: hasFraction ? 2 : 0, maximumFractionDigits: 2 });
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
  }

  function showFeedback(msg, isError) {
    entryFeedback.textContent = msg;
    entryFeedback.className = 'entry-feedback' + (isError ? ' error' : '');
    if (!isError && msg) {
      setTimeout(() => { if (entryFeedback.textContent === msg) { entryFeedback.textContent = ''; entryFeedback.className = 'entry-feedback'; } }, 2200);
    }
  }

  // -------------------- DATA --------------------
  function getDayEntries(dateKey) {
    const list = state.entries[dateKey];
    return Array.isArray(list) ? list : [];
  }
  function setDayEntries(dateKey, list) {
    if (!list || list.length === 0) delete state.entries[dateKey];
    else state.entries[dateKey] = list;
  }
  function getDayMeta(dateKey) {
    const m = state.meta[dateKey];
    return (m && typeof m === 'object') ? m : {};
  }
  function setDayMeta(dateKey, meta) {
    if (!meta || (!meta.noSpend && Object.keys(meta).length === 0)) delete state.meta[dateKey];
    else state.meta[dateKey] = meta;
  }
  function isNoSpend(dateKey) {
    return !!getDayMeta(dateKey).noSpend;
  }

  function isReceived(item) {
    return item && item.kind === 'received';
  }

  function getFilteredDayEntries(dateKey) {
    return getDayEntries(dateKey);
  }

  function dayAmounts(dateKey) {
    const list = getFilteredDayEntries(dateKey);
    let spend = 0;   // net spend = paid - back
    let back = 0;    // money back on spend entries
    let received = 0; // standalone received/income entries
    for (const item of list) {
      if (isReceived(item)) received += Number(item.amount) || 0;
      else {
        spend += Number(item.amount) || 0;
        back += Number(item.back) || 0;
      }
    }
    return { spend: round2(spend), back: round2(back), received: round2(received), list };
  }

  function monthStats(year, month) {
    let total = 0;
    let back = 0;
    let received = 0;
    let count = 0;
    const activeDays = new Set();
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    const byCategory = {};

    for (const key of Object.keys(state.entries)) {
      if (!key.startsWith(prefix)) continue;
      const list = getFilteredDayEntries(key);
      if (list.length === 0) continue;
      activeDays.add(key);
      const day = dayAmounts(key);
      total += day.spend;
      back += day.back;
      received += day.received;
      for (const item of list) {
        if (isReceived(item)) continue;
        count += 1;
        const cat = item.category || 'other';
        byCategory[cat] = (byCategory[cat] || 0) + (Number(item.amount) || 0);
      }
    }
    return { total: round2(total), back: round2(back), received: round2(received), count, activeDays: activeDays.size, byCategory };
  }

  function getBiggestExpense(year, month) {
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    let best = null;
    let bestKey = null;
    for (const key of Object.keys(state.entries)) {
      if (!key.startsWith(prefix)) continue;
      for (const item of getFilteredDayEntries(key)) {
        if (isReceived(item)) continue;
        const amt = Number(item.amount) || 0;
        if (!best || amt > (Number(best.amount) || 0)) { best = item; bestKey = key; }
      }
    }
    return best ? { item: best, dateKey: bestKey } : null;
  }

  function categoryLabel(cat) {
    const map = {
      food: 'Food & drink', milk: 'Milk', transport: 'Transport', shopping: 'Shopping',
      bills: 'Bills & utilities', health: 'Health', entertainment: 'Entertainment', other: 'Other'
    };
    return map[cat] || 'Other';
  }

  function normalizeCategory(cat) {
    const allowed = ['food','milk','transport','shopping','bills','health','entertainment','other'];
    return allowed.includes(cat) ? cat : 'other';
  }

  // -------------------- CATEGORY GUESSING --------------------
  // Whole-word / whole-phrase matching so "chocolate" ≠ "ola" and "sweater" ≠ "eat".
  function guessCategory(text) {
    const hay = ' ' + String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
    if (!hay.trim()) return 'other';
    const rules = [
      ['milk', ['milk','dairy']],
      ['food', ['breakfast','lunch','dinner','snack','snacks','tea','coffee','water','grocery','groceries','fruit','fruits','pineapple','vegetable','vegetables','biryani','pizza','burger','mcd','kfc','domino','restaurant','food','eat','eating','samosa','maggi','noodles','momos','cold drink','nom nom','chai','juice','ice cream','cake','sweet','sweets','chocolate','faluda','paneer','curd','bread','egg','eggs','rice','dal','cafe','biscuit','biscuits']],
      ['transport', ['auto','rickshaw','cab','uber','ola','bus','train','metro','petrol','fuel','rapido','bike','taxi','parking','toll','flight']],
      ['shopping', ['amazon','flipkart','myntra','clothes','shoe','shoes','shirt','shirts','tshirt','tshirts','t-shirt','t-shirts','hair care','haircare','jeans','sweater','jacket','hoodie','trouser','trousers','kurta','dress','shopping','order','gift','bag','watch']],
      ['bills', ['recharge','bill','electricity','wifi','internet','rent','gas','dth','subscription bill','phone','mobile recharge']],
      ['health', ['medicine','doctor','hospital','pharmacy','medical','tablet','test','clinic','gym']],
      ['entertainment', ['movie','netflix','prime','spotify','game','games','show','concert','outing']]
    ];
    for (const [cat, words] of rules) {
      for (const w of words) {
        const phrase = ' ' + w.replace(/\s+/g, ' ') + ' ';
        if (hay.includes(phrase)) return cat;
      }
    }
    return 'other';
  }

  // -------------------- FAST ENTRY PARSER --------------------
  // Returns { error } or { entries: [ ... ] }.
  // Spend entries always store paid + back with amount = net (paid - back).
  function parseFastEntry(input) {
    const raw = (input || '').trim();
    if (!raw) return { error: 'Type an amount and item, like “20 auto”.' };

    const numRe = /(\d+(?:\.\d+)?)/g;
    const matches = [];
    let m;
    while ((m = numRe.exec(raw)) !== null) {
      matches.push({ value: parseFloat(m[1]), index: m.index, end: m.index + m[0].length, raw: m[0] });
    }
    if (matches.length === 0) return { error: 'Add an amount, like “20 auto”.' };

    const lower = raw.toLowerCase();
    // Exact phrases only — bare "got" must not turn "got snacks 63" into income.
    const RECEIVED_PHRASE = '(?:got back|money back|cash back|cashback|received|recieved|refund(?:ed)?|returned|back|income)';
    const receivedWordRe = new RegExp('\\b' + RECEIVED_PHRASE + '\\b', 'i');
    // A lone "back" only means money back when no word follows it (so "back pack" is a spend).
    const hasReceivedWord = receivedWordRe.test(lower.replace(/\bback\b(?=\s+[a-z])/g, m => ' '));

    function cleanNote(text) {
      return text
        .replace(/\b(got back|money back|cash back|got|back|return|returned|received|recieved|cashback|refund|refunded|income|rs|rupees|₹)\b/gi, ' ')
        .replace(/\s+/g, ' ').trim()
        .replace(/^[\s\-:,.>→+–]+|[\s\-:,.>→+–]+$/g, '').trim();
    }

    // Standalone money received: "99 received", "+99 received", "got 99 back", "99 refund"
    if (matches.length === 1 && hasReceivedWord && !/\b(spent|bought|cost)\b/.test(lower)) {
      const amt = round2(matches[0].value);
      if (amt <= 0) return { error: 'Enter an amount greater than 0.' };
      const note = cleanNote(raw.slice(0, matches[0].index) + ' ' + raw.slice(matches[0].end));
      return { entries: [{ note: note || 'Money received', amount: amt, kind: 'received', category: 'other', paid: amt, back: 0, where: '' }] };
    }

    const used = new Set();
    let paid = 0;
    let back = 0;

    if (matches.length >= 2 && hasReceivedWord) {
      // The number next to a received/back phrase is the money back.
      let recIdx = -1;
      for (let i = 0; i < matches.length; i++) {
        const after = lower.slice(matches[i].end, matches[i].end + 18);
        const before = lower.slice(Math.max(0, matches[i].index - 18), matches[i].index);
        if (new RegExp('^\\s*' + RECEIVED_PHRASE + '\\b', 'i').test(after) ||
            (i > 0 && /\b(got|received|recieved)\s*$/.test(before))) {
          recIdx = i;
          break;
        }
      }
      if (recIdx === 0) {
        back = matches[0].value;
        paid = matches[1].value;
        used.add(0); used.add(1);
      } else {
        const backIdx = recIdx > 0 ? recIdx : 1;
        paid = matches[0].value;
        back = matches[backIdx].value;
        used.add(0); used.add(backIdx);
      }
    } else if (matches.length >= 2) {
      // Quantity heuristic: "2 samosa 18" -> ₹18 for "2 samosa", not ₹2.
      const first = matches[0];
      const last = matches[matches.length - 1];
      const afterFirst = lower.slice(first.end, first.end + 10);
      const beforeLast = lower.slice(Math.max(0, last.index - 24), last.index);
      const firstIsQty = Number.isInteger(first.value) && first.value >= 1 && first.value <= 99 &&
        /^\s*(?:x|×|\*|pcs?|pieces?|pack|pkt|kg|g|l|litres?|nos?|units?)?\s*[a-z]/.test(afterFirst) &&
        /[a-z]/.test(beforeLast);
      const amountIdx = firstIsQty ? matches.length - 1 : 0;
      paid = matches[amountIdx].value;
      used.add(amountIdx);
    } else {
      paid = matches[0].value;
      used.add(0);
    }

    if (!Number.isFinite(paid) || paid <= 0) return { error: 'Enter an amount greater than 0.' };
    if (!Number.isFinite(back) || back < 0) return { error: 'Invalid money back amount.' };
    if (back > paid) return { error: 'Money back cannot be more than the amount paid.' };

    let note = raw;
    const toRemove = matches.filter((_, i) => used.has(i)).sort((a, b) => b.index - a.index);
    for (const token of toRemove) note = note.slice(0, token.index) + ' ' + note.slice(token.end);
    note = cleanNote(note) || 'Expense';

    return { entries: [{
      note, amount: round2(paid - back), kind: 'spend',
      category: guessCategory(note), paid: round2(paid), back: round2(back), where: ''
    }] };
  }

  function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

  // -------------------- QUICK ADDS --------------------
  const DEFAULT_QUICK_ADDS = [
    { note: 'Auto', amount: 20, category: 'transport' },
    { note: 'Train ticket', amount: 14.55, category: 'transport' },
    { note: 'Metro ticket', amount: 20, category: 'transport' },
    { note: 'Milk', amount: 35, category: 'milk' },
    { note: 'Tea', amount: 10, category: 'food' }
  ];

  function getQuickAdds() {
    // Build from defaults + frequent recent items
    const freq = new Map();
    const allKeys = Object.keys(state.entries).sort().reverse().slice(0, 120); // recent days
    for (const key of allKeys) {
      for (const item of getDayEntries(key)) {
        const note = (item.note || '').trim();
        const amt = Number(item.amount) || 0;
        if (!note || amt <= 0) continue;
        const k = note.toLowerCase() + '|' + amt.toFixed(2);
        const prev = freq.get(k);
        if (prev) prev.count += 1;
        else freq.set(k, { note, amount: amt, category: normalizeCategory(item.category), count: 1 });
      }
    }

    const learned = Array.from(freq.values())
      .filter(x => x.count >= 2)
      .sort((a, b) => b.count - a.count || b.amount - a.amount)
      .slice(0, 4);

    // Merge defaults + learned, dedupe by note+amount
    const out = [];
    const seen = new Set();
    const add = (item) => {
      const k = item.note.toLowerCase() + '|' + Number(item.amount).toFixed(2);
      if (seen.has(k)) return;
      seen.add(k);
      out.push(item);
    };

    // Prefer learned first? Or defaults first. Defaults are handy; keep them but also show learned.
    for (const d of DEFAULT_QUICK_ADDS) add(d);
    for (const l of learned) add(l);
    return out.slice(0, 8);
  }

  function renderQuickAdds() {
    const items = getQuickAdds();
    quickAddList.innerHTML = '';
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quick-add-chip';
      btn.title = `Add ${item.note} (${formatCurrency(item.amount)})`;

      const plus = document.createElement('span');
      plus.className = 'qa-plus';
      plus.textContent = '+';
      const name = document.createElement('span');
      name.className = 'qa-name';
      name.textContent = item.note;
      const amt = document.createElement('span');
      amt.className = 'qa-amt';
      amt.textContent = formatCompactCurrency(item.amount);

      btn.appendChild(plus);
      btn.appendChild(name);
      btn.appendChild(amt);
      btn.addEventListener('click', () => {
        addExpenseEntry(selectedDateKey, {
          note: item.note,
          amount: round2(item.amount),
          paid: round2(item.amount),
          back: 0,
          category: normalizeCategory(item.category),
          where: ''
        });
        showToast(`Added ${item.note} · ${formatCurrency(item.amount)}`);
        renderDayExpenses();
        render();
        fastEntryInput.focus({ preventScroll: true });
      });
      quickAddList.appendChild(btn);
    }
  }  // -------------------- ADD / DELETE --------------------
  function addExpenseEntry(dateKey, data) {
    const received = data.kind === 'received';
    const paid = received
      ? round2(data.paid != null ? data.paid : data.amount)
      : round2(data.paid != null ? data.paid : (data.amount != null ? data.amount + (Number(data.back) || 0) : 0));
    const back = received ? 0 : clamp(round2(data.back || 0), 0, Math.max(0, paid));
    const amount = received ? paid : round2(paid - back);

    const entry = {
      id: uid(),
      kind: received ? 'received' : 'spend',
      note: (data.note || (received ? 'Money received' : 'Expense')).trim(),
      amount,
      paid,
      back,
      category: normalizeCategory(data.category),
      where: (data.where || '').trim(),
      createdAt: Date.now()
    };
    const list = getDayEntries(dateKey).slice();
    list.push(entry);
    setDayEntries(dateKey, list);
    // If day was marked no-spend, keep it? Better clear no-spend when adding a real expense.
    if (isNoSpend(dateKey) && entry.amount > 0) {
      const meta = getDayMeta(dateKey);
      delete meta.noSpend;
      setDayMeta(dateKey, meta);
    }
    saveState();
    return entry;
  }

  function deleteExpense(dateKey, id) {
    const list = getDayEntries(dateKey).filter(item => item.id !== id);
    setDayEntries(dateKey, list);
    saveState();
    renderDayExpenses();
    render();
  }

  function toggleNoSpend(dateKey) {
    const meta = { ...getDayMeta(dateKey) };
    meta.noSpend = !meta.noSpend;
    // If marking no-spend, it's allowed even if there are entries? Better only when no entries.
    const hasEntries = getDayEntries(dateKey).length > 0;
    if (meta.noSpend && hasEntries) {
      showToast('Remove expenses first, or keep the day as spent.');
      return;
    }
    setDayMeta(dateKey, meta);
    saveState();
    renderDayExpenses();
    render();
  }

  // -------------------- RENDER --------------------
  function render() {
    renderMonthHeader();
    renderCalendar();
    renderMiniMonth();
    renderSummary();
    renderNoSpendButton();
  }

  function renderMonthHeader() {
    monthTitle.textContent = monthName(viewYear, viewMonth);
    miniMonthLabel.textContent = monthName(viewYear, viewMonth);
    const prevDate = new Date(viewYear, viewMonth - 1, 1);
    const prevLabel = monthName(prevDate.getFullYear(), prevDate.getMonth());
    const prevShort = prevDate.toLocaleDateString('en-IN', { month: 'short' });
    const prevTotal = formatCurrency(monthStats(prevDate.getFullYear(), prevDate.getMonth()).total);
    prevMonthLabel.textContent = `Last month · ${prevShort}`;
    prevMonthAmount.textContent = prevTotal;
    prevMonthTotal.title = `${prevLabel} net spend`;
    prevMonthTotal.setAttribute('aria-label', `${prevLabel} net spend: ${prevTotal}`);
  }

  // Only the days of the visible month — no adjacent-month cells.
  function buildCalendarDays(year, month) {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const days = [];
    for (let d = 1; d <= daysInMonth; d++) days.push({ date: new Date(year, month, d) });
    return days;
  }

  function heatLevel(amount, max) {
    if (amount <= 0 || max <= 0) return 0;
    const ratio = amount / max;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  }

  function renderCalendar() {
    const days = buildCalendarDays(viewYear, viewMonth);
    const startDay = days.length > 0 ? days[0].date.getDay() : 0;

    // Compute max daily net spend in this visible month for heat scaling
    let maxSpend = 0;
    for (const cell of days) {
      const t = dayAmounts(toDateKey(cell.date)).spend;
      if (t > maxSpend) maxSpend = t;
    }

    calendarGrid.style.setProperty('--cal-rows', String(Math.ceil((startDay + days.length) / 7)));
    calendarGrid.innerHTML = '';
    let col = startDay + 1;
    let row = 1;
    for (const cell of days) {
      const dateKey = toDateKey(cell.date);
      const { spend, back, received } = dayAmounts(dateKey);
      const noSpend = isNoSpend(dateKey);
      const isToday = isSameDay(cell.date, today);
      const isSelected = dateKey === selectedDateKey;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'day-cell' + (isToday ? ' today' : '') + (isSelected ? ' selected' : '');
      btn.dataset.date = dateKey;
      btn.style.gridRow = String(row);
      btn.style.gridColumn = String(col);
      col++;
      if (col > 7) { col = 1; row++; }
      const level = spend > 0 ? heatLevel(spend, maxSpend) : 0;
      if (level > 0) btn.dataset.heat = String(level);
      btn.setAttribute('role', 'gridcell');

      const labelParts = [formatLongDate(cell.date)];
      if (spend > 0) labelParts.push(`${formatCurrency(spend)} net spent`);
      if (back > 0) labelParts.push(`${formatCurrency(back)} back`);
      if (received > 0) labelParts.push(`${formatCurrency(received)} received`);
      if (spend === 0 && back === 0 && received === 0) labelParts.push(noSpend ? 'marked as no-spend' : 'no expenses');
      btn.setAttribute('aria-label', labelParts.join(', '));
      if (isSelected) btn.setAttribute('aria-current', 'date');

      const top = document.createElement('div');
      top.className = 'day-cell-top';

      const num = document.createElement('span');
      num.className = 'day-number';
      num.textContent = String(cell.date.getDate());
      top.appendChild(num);

      const totals = document.createElement('div');
      totals.className = 'day-cell-totals';
      if (spend > 0) {
        const spendEl = document.createElement('span');
        spendEl.className = 'day-cell-total';
        spendEl.textContent = formatCompactCurrency(spend);
        spendEl.title = `Net spend ${formatCurrency(spend)}`;
        totals.appendChild(spendEl);
      }
      if (back > 0) {
        const backEl = document.createElement('span');
        backEl.className = 'day-cell-received';
        backEl.innerHTML = '+' + escapeHtmlText(formatCompactCurrency(back)) + '<span class="money-suffix"> back</span>';
        backEl.title = `Got ${formatCurrency(back)} back (already subtracted from the net spend)`;
        totals.appendChild(backEl);
      }
      if (received > 0) {
        const recEl = document.createElement('span');
        recEl.className = 'day-cell-received';
        recEl.textContent = '+' + formatCompactCurrency(received);
        recEl.title = `Received ${formatCurrency(received)}`;
        totals.appendChild(recEl);
      }
      top.appendChild(totals);
      btn.appendChild(top);

      btn.addEventListener('click', () => openDay(dateKey));
      calendarGrid.appendChild(btn);
    }
  }

  function renderMiniMonth() {
    miniGrid.innerHTML = '';
    const first = new Date(viewYear, viewMonth, 1);
    const startDay = first.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    let col = startDay + 1;
    let row = 1;
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(viewYear, viewMonth, d);
      const dateKey = toDateKey(date);
      const isToday = isSameDay(date, today);
      const isSelected = dateKey === selectedDateKey;
      const hasExpense = getFilteredDayEntries(dateKey).length > 0;
      const noSpend = !hasExpense && isNoSpend(dateKey);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mini-day' + (isToday ? ' today' : '') + (isSelected ? ' selected' : '') + (hasExpense ? ' has-expense' : '') + (noSpend ? ' no-spend' : '');
      btn.style.gridRow = String(row);
      btn.style.gridColumn = String(col);
      col++;
      if (col > 7) { col = 1; row++; }
      btn.textContent = String(d);
      btn.dataset.date = dateKey;
      btn.title = formatLongDate(date);
      btn.setAttribute('aria-label', formatLongDate(date));
      btn.addEventListener('click', () => {
        viewYear = date.getFullYear();
        viewMonth = date.getMonth();
        openDay(dateKey);
      });
      miniGrid.appendChild(btn);
    }
  }

  function renderSummary() {
    const stats = monthStats(viewYear, viewMonth);
    monthTotalEl.textContent = formatCurrency(stats.total);
    const moneyParts = [];
    if (stats.back > 0) moneyParts.push(`${formatCurrency(stats.back)} back`);
    if (stats.received > 0) moneyParts.push(`+${formatCurrency(stats.received)} received`);
    monthReceivedEl.textContent = moneyParts.join(' · ');

    // Amount left out of the money credited this month (received - net spend)
    if (stats.received > 0) {
      const left = round2(stats.received - stats.total);
      monthLeft.hidden = false;
      monthLeft.classList.toggle('over', left < 0);
      const creditedText = escapeHtmlText(formatCurrency(stats.received));
      if (left >= 0) {
        monthLeftValue.innerHTML = `<strong>${escapeHtmlText(formatCurrency(left))}</strong> <span class="left-context">left of ${creditedText} credited</span>`;
      } else {
        monthLeftValue.innerHTML = `<strong>${escapeHtmlText(formatCurrency(Math.abs(left)))}</strong> <span class="left-context">over ${creditedText} credited</span>`;
      }
    } else {
      monthLeft.hidden = true;
    }

    monthEntriesEl.textContent = `${stats.count} ${stats.count === 1 ? 'spend' : 'spends'}`;
    monthActiveDaysEl.textContent = `${stats.activeDays} active ${stats.activeDays === 1 ? 'day' : 'days'}`;

    // Budget
    const budget = state.budget;
    if (budget && budget > 0) {
      const remaining = budget - stats.total;
      const pct = clamp((stats.total / budget) * 100, 0, 100);
      budgetBarFill.style.width = pct + '%';
      budgetBarFill.classList.toggle('over', stats.total > budget);
      if (remaining >= 0) {
        budgetText.innerHTML = `<strong>${formatCurrency(remaining)}</strong> left of ${formatCurrency(budget)}`;
      } else {
        budgetText.innerHTML = `<span class="over-text">${formatCurrency(Math.abs(remaining))} over</span> budget of ${formatCurrency(budget)}`;
      }
    } else {
      budgetBarFill.style.width = '0%';
      budgetBarFill.classList.remove('over');
      budgetText.textContent = 'No budget set';
    }

    // Category split
    renderCategorySplit(stats.byCategory, stats.total);

    // Biggest expense
    renderBiggestExpense();
  }

  function renderCategorySplit(byCategory, total) {
    const entries = Object.entries(byCategory)
      .map(([cat, amt]) => ({ cat, amt }))
      .filter(x => x.amt > 0)
      .sort((a, b) => b.amt - a.amt);

    catSplitEl.innerHTML = '';
    if (entries.length === 0) {
      const p = document.createElement('p');
      p.className = 'muted-empty';
      p.textContent = 'No spending yet this month.';
      catSplitEl.appendChild(p);
      return;
    }

    const max = entries[0].amt;
    for (const item of entries) {
      const row = document.createElement('div');
      row.className = 'cat-row';

      const top = document.createElement('div');
      top.className = 'cat-row-top';

      const name = document.createElement('div');
      name.className = 'cat-row-name';
      const dot = document.createElement('span');
      dot.className = 'cat-dot';
      dot.dataset.cat = item.cat;
      const label = document.createElement('span');
      label.textContent = categoryLabel(item.cat);
      name.appendChild(dot);
      name.appendChild(label);

      const amt = document.createElement('span');
      amt.className = 'cat-row-amt';
      amt.textContent = formatCurrency(item.amt);

      top.appendChild(name);
      top.appendChild(amt);

      const bar = document.createElement('div');
      bar.className = 'cat-bar';
      const fill = document.createElement('div');
      fill.className = 'cat-bar-fill';
      fill.dataset.cat = item.cat;
      fill.style.width = (max > 0 ? (item.amt / max) * 100 : 0) + '%';
      bar.appendChild(fill);

      row.appendChild(top);
      row.appendChild(bar);
      catSplitEl.appendChild(row);
    }
  }

  function renderBiggestExpense() {
    const big = getBiggestExpense(viewYear, viewMonth);
    biggestExpenseEl.innerHTML = '';
    if (!big) {
      const p = document.createElement('p');
      p.className = 'muted-empty';
      p.textContent = 'Nothing yet.';
      biggestExpenseEl.appendChild(p);
      return;
    }
    const { item, dateKey } = big;
    const d = parseDateKey(dateKey);

    const name = document.createElement('p');
    name.className = 'biggest-expense-name';
    name.textContent = item.note || 'Expense';

    const meta = document.createElement('p');
    meta.className = 'biggest-expense-meta';
    meta.textContent = `${formatShortDate(d)} · ${categoryLabel(item.category)}`;

    const amt = document.createElement('p');
    amt.className = 'biggest-expense-amt';
    amt.textContent = formatCurrency(Number(item.amount) || 0);

    biggestExpenseEl.appendChild(name);
    biggestExpenseEl.appendChild(meta);
    biggestExpenseEl.appendChild(amt);
  }

  function renderNoSpendButton() {
    if (!selectedDateKey) return;
    const noSpend = isNoSpend(selectedDateKey);
    noSpendBtn.setAttribute('aria-pressed', noSpend ? 'true' : 'false');
    noSpendBtn.textContent = noSpend ? 'No-spend marked' : 'Mark no-spend';
  }
  // -------------------- PANEL --------------------
  function openDay(dateKey) {
    selectedDateKey = dateKey;
    const d = parseDateKey(dateKey);
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();

    panelWeekday.textContent = formatWeekday(d);
    panelDate.textContent = formatLongDate(d);

    renderDayExpenses();
    renderQuickAdds();
    renderNoSpendButton();
    render();

    panelOverlay.classList.add('open');
    panelOverlay.setAttribute('aria-hidden', 'false');
    showFeedback('', false);

    window.requestAnimationFrame(() => {
      fastEntryInput.focus({ preventScroll: true });
    });
  }

  function closePanel() {
    panelOverlay.classList.remove('open');
    panelOverlay.setAttribute('aria-hidden', 'true');
  }

  function renderDayExpenses() {
    if (!selectedDateKey) return;
    const { spend, back, received, list } = dayAmounts(selectedDateKey);
    panelDayTotal.textContent = formatCurrency(spend);
    const moneyParts = [];
    if (back > 0) moneyParts.push(`${formatCurrency(back)} back`);
    if (received > 0) moneyParts.push(`+${formatCurrency(received)} received`);
    panelDayReceived.textContent = moneyParts.join(' · ');
    panelDayCount.textContent = `${list.length} item${list.length === 1 ? '' : 's'}`;

    expenseList.innerHTML = '';

    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'expense-empty';
      if (isNoSpend(selectedDateKey)) {
        empty.innerHTML = 'Marked as no-spend.<span>Nice. You can unmark it if you need to add something.</span>';
      } else {
        empty.innerHTML = 'No expenses recorded for this day.<span>Type something like "20 auto" above and press Enter.</span>';
      }
      expenseList.appendChild(empty);
      return;
    }

    const sorted = list.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    for (const item of sorted) {
      const rec = isReceived(item);
      const row = document.createElement('div');
      row.className = 'expense-item' + (rec ? ' received' : '');

      const left = document.createElement('div');
      left.className = 'expense-item-left';

      const dot = document.createElement('span');
      dot.className = 'expense-cat-dot';
      dot.dataset.cat = normalizeCategory(item.category);

      const info = document.createElement('div');
      info.className = 'expense-item-info';

      const note = document.createElement('p');
      note.className = 'expense-item-note';
      note.textContent = item.note || 'Expense';

      const meta = document.createElement('p');
      meta.className = 'expense-item-meta';
      const parts = [categoryLabel(item.category)];
      if (item.where && item.where.trim()) parts.push(item.where.trim());
      const paid = Number(item.paid);
      const back = Number(item.back);
      let metaHtml = parts.map(escapeHtmlText).join(' · ');
      if (rec) metaHtml = `Money received · ` + metaHtml;
      if (back > 0 && paid > 0) {
        metaHtml += ` · <span class="back-note">paid ${escapeHtmlText(formatCurrency(paid))}, got ${escapeHtmlText(formatCurrency(back))} back</span>`;
      }
      meta.innerHTML = metaHtml;

      info.appendChild(note);
      info.appendChild(meta);
      left.appendChild(dot);
      left.appendChild(info);

      const right = document.createElement('div');
      right.className = 'expense-item-right';

      const amount = document.createElement('span');
      amount.className = 'expense-item-amount' + (rec ? ' received-color' : ' spend-color');
      amount.textContent = (rec ? '+' : '') + formatCurrency(Number(item.amount) || 0);
      if (!rec && back > 0 && paid > 0) {
        amount.title = `Paid ${formatCurrency(paid)}, got ${formatCurrency(back)} back · net ${formatCurrency(Number(item.amount) || 0)}`;
      }

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'icon-btn expense-delete';
      del.setAttribute('aria-label', `Delete expense ${item.note || ''}`);
      del.title = 'Delete';
      del.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 7h14M9 7V5h6v2M8 7l1 11h6l1-11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      del.addEventListener('click', () => deleteExpense(selectedDateKey, item.id));

      right.appendChild(amount);
      right.appendChild(del);
      row.appendChild(left);
      row.appendChild(right);
      expenseList.appendChild(row);
    }
  }

  function escapeHtmlText(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // -------------------- CSV EXPORT / IMPORT --------------------
  function exportCsv() {
    const rows = [['Date', 'Kind', 'Item', 'Category', 'Amount', 'Paid', 'GotBack', 'PlaceNote']];
    const keys = Object.keys(state.entries).sort();
    for (const key of keys) {
      const list = getDayEntries(key);
      for (const item of list) {
        rows.push([
          key,
          isReceived(item) ? 'received' : 'spend',
          item.note || '',
          categoryLabel(item.category),
          String(Number(item.amount) || 0),
          item.paid != null ? String(Number(item.paid) || 0) : String(Number(item.amount) || 0),
          item.back != null ? String(Number(item.back) || 0) : '0',
          item.where || ''
        ]);
      }
    }
    for (const key of Object.keys(state.meta).sort()) {
      if (isNoSpend(key) && getDayEntries(key).length === 0) {
        rows.push([key, '', '[NO SPEND]', '', '0', '0', '0', '']);
      }
    }

    const csv = rows.map(r => r.map(escapeCsv).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `expenses-${toDateKey(new Date())}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('CSV exported.');
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') { field += '"'; i++; }
        else if (ch === '"') { inQuotes = false; }
        else { field += ch; }
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === ',') { row.push(field); field = ''; }
        else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
        else if (ch === '\r') { }
        else { field += ch; }
      }
    }
    if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
    return rows.filter(r => r.some(c => String(c).trim() !== ''));
  }

  function importCsvText(text) {
    const rows = parseCsv(text);
    if (rows.length === 0) { showToast('No rows found in CSV.'); return; }

    let start = 0;
    const header = rows[0].map(h => h.trim().toLowerCase());
    const hasHeader = header.includes('date') || header.includes('item') || header.includes('amount');
    if (hasHeader) start = 1;

    const col = (nameList) => {
      if (!hasHeader) return -1;
      for (const name of nameList) {
        const idx = header.indexOf(name);
        if (idx !== -1) return idx;
      }
      return -1;
    };

    const kindCol = col(['kind', 'type']);
    const dateCol = col(['date']);
    const itemCol = col(['item', 'note', 'description', 'what']);
    const catCol = col(['category']);
    const amountCol = col(['amount', 'net', 'cost']);
    const paidCol = col(['paid']);
    const backCol = col(['gotback', 'back', 'got back', 'returned']);
    const whereCol = col(['placenote', 'place', 'note/place', 'where', 'notes']);
    const hasKindCol = kindCol >= 0;

    // Content-based signature counts so re-importing the same backup never
    // duplicates rows, while genuine same-day repeats are kept.
    const seen = new Map();
    for (const key of Object.keys(state.entries)) {
      for (const item of getDayEntries(key)) {
        const sig = entrySignature(key, item);
        seen.set(sig, (seen.get(sig) || 0) + 1);
      }
    }

    let added = 0;
    let skipped = 0;
    let marked = 0;

    for (let i = start; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length === 0) continue;
      // Legacy 7-column CSV has no Kind column; new 8-column CSV does.
      const shift = hasKindCol ? 0 : -1;
      const dateStr = (dateCol >= 0 ? r[dateCol] : r[0] || '').trim();
      const kindRaw = hasKindCol ? (r[kindCol] || '').trim().toLowerCase() : 'spend';
      const item = (itemCol >= 0 ? r[itemCol] : r[1 + shift] || '').trim();
      const catRaw = (catCol >= 0 ? r[catCol] : r[2 + shift] || '').trim();
      const amountStr = (amountCol >= 0 ? r[amountCol] : r[3 + shift] || '').trim();
      const paidStr = (paidCol >= 0 ? r[paidCol] : r[4 + shift] || '').trim();
      const backStr = (backCol >= 0 ? r[backCol] : r[5 + shift] || '').trim();
      const where = (whereCol >= 0 ? r[whereCol] : r[6 + shift] || '').trim();

      const dateKey = normalizeDateString(dateStr);
      if (!dateKey) continue;

      if (item.toUpperCase() === '[NO SPEND]') {
        if (getDayEntries(dateKey).length === 0 && !isNoSpend(dateKey)) {
          setDayMeta(dateKey, { ...getDayMeta(dateKey), noSpend: true }); marked++;
        }
        continue;
      }

      const amount = parseFloat(amountStr);
      const paid = parseFloat(paidStr);
      const back = parseFloat(backStr);
      const hasAmount = Number.isFinite(amount) && amount > 0;
      const hasPaid = Number.isFinite(paid) && paid > 0;
      if (!item && !hasAmount && !hasPaid) continue;

      const kind = (kindRaw === 'received' || kindRaw === 'income' || item.toLowerCase().includes('money received')) ? 'received' : 'spend';
      const backVal = kind === 'received' ? 0 : (Number.isFinite(back) && back > 0 ? back : 0);
      let paidVal;
      if (kind === 'received') paidVal = hasAmount ? amount : (hasPaid ? paid : 0);
      else paidVal = hasPaid ? paid : (hasAmount ? amount + backVal : 0);

      const newEntry = {
        note: item || (kind === 'received' ? 'Money received' : 'Imported expense'),
        amount: round2(kind === 'received' ? paidVal : Math.max(0, paidVal - backVal)),
        kind,
        paid: round2(paidVal),
        back: round2(Math.min(backVal, paidVal)),
        category: guessCategoryFromLabel(catRaw) || guessCategory(item),
        where
      };
      const sig = entrySignature(dateKey, newEntry);
      const remaining = seen.get(sig) || 0;
      if (remaining > 0) { seen.set(sig, remaining - 1); skipped++; continue; }
      seen.set(sig, 1);
      addExpenseEntry(dateKey, newEntry);
      added++;
    }

    saveState();
    render();
    if (panelOverlay.classList.contains('open')) renderDayExpenses();
    showToast(`Imported ${added} expense${added === 1 ? '' : 's'}${skipped ? `, ${skipped} duplicate${skipped === 1 ? '' : 's'} skipped` : ''}${marked ? `, ${marked} no-spend day${marked === 1 ? '' : 's'}` : ''}.`);
  }

  function entrySignature(dateKey, item) {
    return [
      dateKey,
      isReceived(item) ? 'received' : 'spend',
      (item.note || '').trim().toLowerCase(),
      normalizeCategory(item.category),
      round2(item.amount),
      round2(item.paid),
      round2(item.back),
      (item.where || '').trim().toLowerCase()
    ].join('|');
  }

  function normalizeDateString(s) {
    const str = (s || '').trim();
    if (!str) return null;
    let m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (m) return `${m[1]}-${String(m[2]).padStart(2,'0')}-${String(m[3]).padStart(2,'0')}`;
    m = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (m) return `${m[3]}-${String(m[2]).padStart(2,'0')}-${String(m[1]).padStart(2,'0')}`;
    const d = new Date(str);
    if (!isNaN(d.getTime()) && d.getFullYear() > 2000) return toDateKey(d);
    return null;
  }

  function guessCategoryFromLabel(label) {
    const t = (label || '').trim().toLowerCase();
    if (!t) return null;
    if (t.includes('food')) return 'food';
    if (t.includes('transport')) return 'transport';
    if (t.includes('shop')) return 'shopping';
    if (t.includes('bill') || t.includes('util')) return 'bills';
    if (t.includes('health')) return 'health';
    if (t.includes('entertain')) return 'entertainment';
    if (t.includes('other')) return 'other';
    return null;
  }

  // -------------------- THEME --------------------
  function applyTheme() {
    const dark = state.theme === 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const toggleTitle = dark ? 'Switch to light mode' : 'Switch to dark mode';
    themeToggle.setAttribute('aria-label', toggleTitle);
    themeToggle.setAttribute('title', toggleTitle);
  }

  // -------------------- EVENTS --------------------
  function bindEvents() {
    themeToggle.addEventListener('click', () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
      saveState();
    });

    document.getElementById('prevMonth').addEventListener('click', () => changeMonth(-1));
    document.getElementById('nextMonth').addEventListener('click', () => changeMonth(1));
    document.getElementById('miniPrev').addEventListener('click', () => changeMonth(-1));
    document.getElementById('miniNext').addEventListener('click', () => changeMonth(1));

    document.getElementById('todayBtn').addEventListener('click', goToToday);
    document.getElementById('openTodayBtn').addEventListener('click', goToToday);

    document.getElementById('closePanel').addEventListener('click', closePanel);
    panelOverlay.addEventListener('click', (e) => { if (e.target === panelOverlay) closePanel(); });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (budgetModal.classList.contains('open')) closeBudgetModal();
        else if (panelOverlay.classList.contains('open')) closePanel();
      }
    });

    // Fast entry
    fastEntryForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!selectedDateKey) return;
      const raw = fastEntryInput.value.trim();
      if (!raw) { showFeedback('Type something like "20 auto" or "99 received".', true); return; }
      const parsed = parseFastEntry(raw);
      if (parsed.error) { showFeedback(parsed.error, true); return; }
      for (const item of parsed.entries) addExpenseEntry(selectedDateKey, item);
      fastEntryInput.value = '';
      const first = parsed.entries[0];
      showFeedback(`Added ${first.note} · ${formatCurrency(first.amount)}${first.back > 0 ? ` (paid ${formatCurrency(first.paid)}, got ${formatCurrency(first.back)} back)` : ''}`);
      renderDayExpenses();
      renderQuickAdds();
      render();
      fastEntryInput.focus({ preventScroll: true });
    });

    // Detailed form
    expenseForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!selectedDateKey) return;
      const kind = expenseKind.value === 'received' ? 'received' : 'spend';
      const note = expenseNote.value.trim();
      const paid = Number(expenseAmount.value);
      const back = Number(expenseBack.value) || 0;
      const category = expenseCategory.value || 'other';
      const where = expenseWhere.value.trim();

      if (!note) { expenseNote.focus(); return; }
      if (!Number.isFinite(paid) || paid <= 0) { expenseAmount.focus(); return; }

      if (kind === 'received') {
        addExpenseEntry(selectedDateKey, { note, amount: round2(paid), kind: 'received', paid: round2(paid), back: 0, category, where });
        showFeedback(`Added received ${note} · +${formatCurrency(paid)}`);
      } else {
        const net = round2(paid - back);
        if (net < 0) { showToast('Money back cannot be more than the amount paid.'); return; }
        addExpenseEntry(selectedDateKey, { note, amount: net, kind: 'spend', paid: round2(paid), back: round2(back), category, where });
        showFeedback(`Added ${note} · ${formatCurrency(net)}${back > 0 ? ` (paid ${formatCurrency(paid)}, got ${formatCurrency(back)} back)` : ''}`);
      }
      expenseNote.value = '';
      expenseAmount.value = '';
      expenseBack.value = '';
      expenseWhere.value = '';
      updateNetPreview();
      renderDayExpenses();
      renderQuickAdds();
      render();
      expenseNote.focus();
    });

    function updateNetPreview() {
      const kind = expenseKind.value;
      const paid = Number(expenseAmount.value) || 0;
      const back = Number(expenseBack.value) || 0;
      if (kind === 'received') {
        netPreview.innerHTML = `Money received: <strong class="received-color">+${escapeHtmlText(formatCurrency(paid))}</strong>`;
        return;
      }
      const net = round2(paid - back);
      if (paid <= 0 && back <= 0) { netPreview.textContent = 'Net cost: ₹0'; return; }
      if (back > 0) {
        netPreview.innerHTML = `Paid: ${escapeHtmlText(formatCurrency(paid))} · Back: <strong class="received-color">${escapeHtmlText(formatCurrency(back))}</strong> · Net cost: <strong class="spend-color">${escapeHtmlText(formatCurrency(Math.max(0, net)))}</strong>`;
      } else {
        netPreview.innerHTML = `Net cost: <strong class="spend-color">${escapeHtmlText(formatCurrency(paid))}</strong>`;
      }
    }
    expenseAmount.addEventListener('input', updateNetPreview);
    expenseBack.addEventListener('input', updateNetPreview);
    expenseKind.addEventListener('change', updateNetPreview);

    // Toggle details form
    toggleDetailsBtn.addEventListener('click', () => {
      const isHidden = detailsFormWrap.hasAttribute('hidden');
      if (isHidden) {
        detailsFormWrap.removeAttribute('hidden');
        toggleDetailsBtn.textContent = 'Hide form';
        toggleDetailsBtn.setAttribute('aria-expanded', 'true');
      } else {
        detailsFormWrap.setAttribute('hidden', '');
        toggleDetailsBtn.textContent = 'Detailed form';
        toggleDetailsBtn.setAttribute('aria-expanded', 'false');
      }
    });

    // No-spend toggle
    noSpendBtn.addEventListener('click', () => {
      if (!selectedDateKey) return;
      toggleNoSpend(selectedDateKey);
    });

    // Paste list
    togglePasteBtn.addEventListener('click', () => {
      const isHidden = pasteWrap.hasAttribute('hidden');
      if (isHidden) {
        pasteWrap.removeAttribute('hidden');
        togglePasteBtn.textContent = 'Hide';
        togglePasteBtn.setAttribute('aria-expanded', 'true');
      } else {
        pasteWrap.setAttribute('hidden', '');
        togglePasteBtn.textContent = 'Show';
        togglePasteBtn.setAttribute('aria-expanded', 'false');
      }
    });

    document.getElementById('pasteAddBtn').addEventListener('click', () => {
      if (!selectedDateKey) return;
      const text = pasteInput.value || '';
      const lines = text.split(/\n/).map(l => l.trim()).filter(Boolean);
      if (lines.length === 0) { showToast('Paste some lines first.'); return; }
      let added = 0;
      let failed = 0;
      for (const line of lines) {
        const parsed = parseFastEntry(line);
        if (parsed.error) { failed++; continue; }
        for (const item of parsed.entries) {
          addExpenseEntry(selectedDateKey, item);
          added++;
        }
      }
      pasteInput.value = '';
      saveState();
      renderDayExpenses();
      renderQuickAdds();
      render();
      if (added > 0) showToast(`Added ${added} item${added === 1 ? '' : 's'}${failed ? `, ${failed} skipped` : ''}.`);
      else showToast('Could not read those lines. Try "20 auto" format.');
    });



    // Export / Import
    document.getElementById('exportBtn').addEventListener('click', exportCsv);
    document.getElementById('importBtn').addEventListener('click', () => document.getElementById('importFileInput').click());
    document.getElementById('importFileInput').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        importCsvText(text);
      } catch (err) {
        console.error(err);
        showToast('Could not read that file.');
      } finally {
        e.target.value = '';
      }
    });

    // Durable file-backed save / load
    document.getElementById('saveJsonBtn').addEventListener('click', saveToJsonFile);
    document.getElementById('loadJsonBtn').addEventListener('click', loadFromJsonFile);
    document.getElementById('loadJsonFileInput').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try { applyLoadedJson(await file.text()); }
      catch (err) { console.warn('Could not read data file:', err); showToast('Could not read that file.'); }
      finally { e.target.value = ''; }
    });

    // Budget modal
    document.getElementById('setBudgetBtn').addEventListener('click', openBudgetModal);
    document.getElementById('closeBudgetModal').addEventListener('click', closeBudgetModal);
    budgetModal.addEventListener('click', (e) => { if (e.target === budgetModal) closeBudgetModal(); });
    document.getElementById('saveBudgetBtn').addEventListener('click', saveBudget);
    document.getElementById('clearBudgetBtn').addEventListener('click', () => {
      budgetInput.value = '';
      state.budget = null;
      saveState();
      render();
      closeBudgetModal();
      showToast('Budget cleared.');
    });
    budgetInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); saveBudget(); }
    });
  }

  function goToToday() {
    const now = new Date();
    viewYear = now.getFullYear();
    viewMonth = now.getMonth();
    openDay(toDateKey(now));
  }

  function changeMonth(delta) {
    const d = new Date(viewYear, viewMonth + delta, 1);
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();
    render();
  }

  function openBudgetModal() {
    budgetInput.value = state.budget ? String(state.budget) : '';
    budgetModal.classList.add('open');
    budgetModal.setAttribute('aria-hidden', 'false');
    window.requestAnimationFrame(() => budgetInput.focus({ preventScroll: true }));
  }
  function closeBudgetModal() {
    budgetModal.classList.remove('open');
    budgetModal.setAttribute('aria-hidden', 'true');
  }
  function saveBudget() {
    const raw = budgetInput.value.trim();
    if (!raw) { state.budget = null; saveState(); render(); closeBudgetModal(); showToast('Budget cleared.'); return; }
    const val = Number(raw);
    if (!Number.isFinite(val) || val < 0) { showToast('Enter a valid budget amount.'); return; }
    state.budget = round2(val);
    saveState();
    render();
    closeBudgetModal();
    showToast('Budget saved.');
  }

  // -------------------- OBSIDIAN NOTE SYNC --------------------
  function makeNoteEntry(key, row) {
    const amount = round2(row.amount);
    return {
      id: uid() + Math.random().toString(36).slice(2, 6),
      source: 'note',
      kind: row.kind === 'received' ? 'received' : 'spend',
      note: row.note,
      amount,
      paid: round2(row.paid != null ? row.paid : amount),
      back: round2(row.back || 0),
      category: row.category ? normalizeCategory(row.category) : guessCategory(row.note),
      where: '',
      createdAt: Date.now()
    };
  }

  // Syncs a month's entries with its Obsidian note on every load: note-owned
  // rows that were edited or removed in the note are replaced, while entries
  // added in the app itself are left untouched.
  function syncNoteMonth(data, year, month, legacyObsolete) {
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    const expected = new Map();
    const rows = [];
    for (const row of data) {
      const key = `${prefix}${String(row.day).padStart(2, '0')}`;
      const entry = makeNoteEntry(key, row);
      const sig = entrySignature(key, entry);
      expected.set(sig, (expected.get(sig) || 0) + 1);
      rows.push({ key, entry, sig });
    }

    const userCounts = new Map();
    for (const key of Object.keys(state.entries)) {
      if (!key.startsWith(prefix)) continue;
      const kept = [];
      for (const item of getDayEntries(key)) {
        const sig = entrySignature(key, item);
        const obsolete = !item.source && legacyObsolete && legacyObsolete(key, item);
        const noteOwned = item.source === 'note' || obsolete;
        const legacyMatch = !item.source && expected.has(sig);
        if (noteOwned || legacyMatch) {
          const avail = expected.get(sig) || 0;
          if (avail > 0) {
            expected.set(sig, avail - 1);
            item.source = 'note';
            kept.push(item);
            continue;
          }
          if (noteOwned) continue; // edited or removed in the note
        }
        kept.push(item);
        userCounts.set(sig, (userCounts.get(sig) || 0) + 1);
      }
      if (kept.length === 0) delete state.entries[key];
      else state.entries[key] = kept;
    }

    for (const { key, entry, sig } of rows) {
      const avail = expected.get(sig) || 0;
      if (avail <= 0) continue;
      const userAvail = userCounts.get(sig) || 0;
      if (userAvail > 0) { userCounts.set(sig, userAvail - 1); expected.set(sig, avail - 1); continue; }
      expected.set(sig, avail - 1);
      if (!state.entries[key]) state.entries[key] = [];
      state.entries[key].push(entry);
    }
  }

  // -------------------- DECEMBER DATA IMPORT --------------------
  function importDecemberData() {
    if (!Array.isArray(window.DECEMBER_SPENDING_DATA)) return;
    if (!state.decemberImported) {
      // One-time cleanup of the earlier sample/demo entries (December only)
      const demoSignatures = new Set([
        '2|Breakfast|80', '2|Auto|20', '5|Groceries|540', '5|Milk|35',
        '9|McD order|108.9', '12|Train ticket|14.55', '12|Lunch|180', '15|Medicine|220'
      ]);
      for (const key of Object.keys(state.entries)) {
        if (!key.startsWith('2026-12-')) continue;
        const dayNum = Number(key.split('-')[2]);
        state.entries[key] = state.entries[key].filter(item => !demoSignatures.has(`${dayNum}|${item.note}|${Number(item.amount)}`));
        if (state.entries[key].length === 0) delete state.entries[key];
      }
      for (const key of Object.keys(state.meta)) {
        if (!key.startsWith('2026-12-')) continue;
        if (getDayEntries(key).length > 0) delete state.meta[key];
      }
    }

    // Earlier versions had a ₹1,000 credited entry on 6 Dec and a ₹500
    // credited entry on 7 Dec; note now has just ₹500 credited on 6 Dec.
    const oldMarker = state.meta['2026-12-07'];
    if (oldMarker && Object.keys(oldMarker).every(k => k === 'noSpend')) delete state.meta['2026-12-07'];

    const data = Array.isArray(window.DECEMBER_SPENDING_DATA) ? window.DECEMBER_SPENDING_DATA : [];
    const legacyObsolete = (key, item) => (
      (key === '2026-12-07' && isReceived(item) && round2(item.amount) === 500) ||
      (key === '2026-12-06' && isReceived(item) && round2(item.amount) === 1000)
    );
    syncNoteMonth(data, 2026, 11, legacyObsolete); // December 2026; do not shift with the current year
    state.decemberImported = true;
    saveState();
  }

  // -------------------- NOVEMBER DATA IMPORT --------------------
  function importNovemberData() {
    if (!Array.isArray(window.NOVEMBER_SPENDING_DATA)) return;
    const data = window.NOVEMBER_SPENDING_DATA;
    syncNoteMonth(data, 2026, 10); // November 2026; do not shift with the current year
    state.novemberImported = true;
    saveState();
  }

  // -------------------- ANY MONTH NOTE DATA --------------------
  // Add a script defining window.EXPENSE_NOTE_DATA = {
  //   '2027-01': [ { day: 1, note: 'milk', amount: 52 }, ... ]
  // } to sync any month from an Obsidian note. Category is optional and is
  // guessed from the note text (e.g. "milk" -> Milk, "metro ticket" -> Transport).
  function importNoteMonths() {
    const map = window.EXPENSE_NOTE_DATA;
    if (!map || typeof map !== 'object') return;
    let changed = false;
    for (const [monthKey, rows] of Object.entries(map)) {
      const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
      if (!match || !Array.isArray(rows)) continue;
      syncNoteMonth(rows, Number(match[1]), Number(match[2]) - 1);
      changed = true;
    }
    if (changed) saveState();
  }

  // Normalize older saved data: paid + back -> net amount, and drop the old
  // separate "(money received)" twin entries so the back is never counted twice.
  function migrateBackModel() {
    let changed = false;
    for (const key of Object.keys(state.entries)) {
      const list = getDayEntries(key);
      if (list.length === 0) continue;

      for (const item of list) {
        if (isReceived(item)) continue;
        const paid = round2(item.paid != null ? item.paid : item.amount);
        const back = clamp(round2(item.back || 0), 0, paid);
        const net = round2(paid - back);
        if (item.paid !== paid || item.back !== back || item.amount !== net) {
          item.paid = paid;
          item.back = back;
          item.amount = net;
          changed = true;
        }
      }

      const redundantIds = new Set();
      for (const item of list) {
        if (!isReceived(item) || !/\(money received\)\s*$/i.test(item.note || '')) continue;
        const amt = round2(item.amount);
        if (amt > 0 && list.some(it => !isReceived(it) && round2(it.back) === amt)) {
          redundantIds.add(item.id);
        }
      }
      if (redundantIds.size > 0) {
        state.entries[key] = list.filter(it => !redundantIds.has(it.id));
        changed = true;
      }
    }
    if (changed) saveState();
  }

  // -------------------- INIT --------------------
  // Milk used to be saved under Food; upgrade any remaining old milk entries.
  function migrateMilk() {
    let changed = false;
    for (const key of Object.keys(state.entries)) {
      for (const item of getDayEntries(key)) {
        if (!isReceived(item) && (item.note || '').trim().toLowerCase() === 'milk' && item.category === 'food') {
          item.category = 'milk';
          changed = true;
        }
      }
    }
    if (changed) saveState();
  }

  function init() {
    storageOkay = probeLocalStorage();
    if (!storageOkay) showStorageWarning();
    migrateBackModel();
    migrateMilk();
    importDecemberData();
    importNovemberData();
    importNoteMonths();
    applyTheme();
    bindEvents();
    render();
    openDay(selectedDateKey);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

