import * as pdfjsLib from './lib/pdf.min.mjs';
pdfjsLib.GlobalWorkerOptions.workerSrc = './lib/pdf.worker.min.mjs';

/* ---------- Veritabanı (IndexedDB) ---------- */
const dbp = new Promise((res, rej) => {
  const r = indexedDB.open('kitapdb', 1);
  r.onupgradeneeded = () => {
    const d = r.result;
    d.createObjectStore('books', { keyPath: 'id' });
    d.createObjectStore('notes', { keyPath: 'id' });
    d.createObjectStore('media', { keyPath: 'id' });
  };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function tx(store, mode, fn) {
  const d = await dbp;
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => res(req && req.result);
    t.onerror = () => rej(t.error);
  });
}
const dbGet = (s, k) => tx(s, 'readonly', o => o.get(k));
const dbPut = (s, v) => tx(s, 'readwrite', o => o.put(v));
const dbDel = (s, k) => tx(s, 'readwrite', o => o.delete(k));
const dbAll = s => tx(s, 'readonly', o => o.getAll());
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const $ = id => document.getElementById(id);

/* ---------- Durum ---------- */
const S = { book: null, pdf: null, page: 1, scale: 1, tool: 'gez', color: '#e53935', showAns: true, notes: null, task: null, vw: 1, vh: 1 };
const pdfC = $('pdf'), inkC = $('ink'), box = $('pagebox'), itemsEl = $('items'), stage = $('stage');


/* ---------- Diller ---------- */
const I = {
  tr: { lib:'Kitaplarım', addPdf:'PDF ekle', empty:'Henüz kitap yok. "PDF ekle" ile cihazdan bir kitap seç.', back:'‹ Kitaplar', answers:'Cevaplar',
    gez:'Gez', kalem:'Kalem', vurgu:'Vurgu', silgi:'Silgi', cevap:'Cevap', ses:'Ses', video:'Video', resim:'Resim', undo:'Geri al',
    ok:'Tamam', cancel:'Vazgeç', close:'Kapat', open:'Aç', del:'Sil',
    delBook:'"{n}" ve üstündeki tüm notlar silinsin mi?', delItem:'Bu öğe silinsin mi?', gotoPage:'Hangi sayfaya gidilsin?', typeAns:'Cevabı yaz', editAns:'Cevabı düzenle' },
  en: { lib:'My books', addPdf:'Add PDF', empty:'No books yet. Tap "Add PDF" to pick a book from your device.', back:'‹ Books', answers:'Answers',
    gez:'Browse', kalem:'Pen', vurgu:'Highlight', silgi:'Eraser', cevap:'Answer', ses:'Audio', video:'Video', resim:'Image', undo:'Undo',
    ok:'OK', cancel:'Cancel', close:'Close', open:'Open', del:'Delete',
    delBook:'Delete "{n}" and all its notes?', delItem:'Delete this item?', gotoPage:'Go to which page?', typeAns:'Type the answer', editAns:'Edit the answer' },
  ru: { lib:'Мои книги', addPdf:'Добавить PDF', empty:'Книг пока нет. Нажмите «Добавить PDF» и выберите книгу на устройстве.', back:'‹ Книги', answers:'Ответы',
    gez:'Листать', kalem:'Ручка', vurgu:'Маркер', silgi:'Ластик', cevap:'Ответ', ses:'Аудио', video:'Видео', resim:'Картинка', undo:'Отменить',
    ok:'ОК', cancel:'Отмена', close:'Закрыть', open:'Открыть', del:'Удалить',
    delBook:'Удалить «{n}» и все заметки к ней?', delItem:'Удалить этот элемент?', gotoPage:'Перейти на страницу:', typeAns:'Введите ответ', editAns:'Изменить ответ' },
  tk: { lib:'Kitaplarym', addPdf:'PDF goş', empty:'Heniz kitap ýok. "PDF goş" düwmesine basyp, enjamyňyzdan kitap saýlaň.', back:'‹ Kitaplar', answers:'Jogaplar',
    gez:'Süýşür', kalem:'Galam', vurgu:'Marker', silgi:'Pozgyç', cevap:'Jogap', ses:'Ses', video:'Wideo', resim:'Surat', undo:'Yzyna al',
    ok:'Bolýar', cancel:'Ýatyr', close:'Ýap', open:'Aç', del:'Poz',
    delBook:'"{n}" we onuň ähli bellikleri pozulsunmy?', delItem:'Bu element pozulsunmy?', gotoPage:'Haýsy sahypa geçilsin?', typeAns:'Jogaby ýazyň', editAns:'Jogaby üýtgediň' }
};
let lang = localStorage.getItem('lang') || (navigator.language || 'tr').slice(0, 2).toLowerCase();
if (!I[lang]) lang = 'tr';
const t = (k, v = {}) => (I[lang][k] || I.tr[k] || k).replace(/\{(\w+)\}/g, (_, n) => (v[n] == null ? '' : v[n]));
function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('.langSel').forEach(s => { s.value = lang; });
  if (!$('lib').hidden) showLibrary();
  else if (S.pdf) renderItems();
}
document.querySelectorAll('.langSel').forEach(s => s.onchange = () => {
  lang = s.value; localStorage.setItem('lang', lang); applyLang();
});

/* ---------- Yardımcı pencereler ---------- */
function openModal(build) {
  const body = $('modalBody');
  body.innerHTML = '';
  build(body);
  $('modal').hidden = false;
}
function closeModal() { $('modal').hidden = true; $('modalBody').innerHTML = ''; }
$('modalClose').onclick = closeModal;

function askText(title, initial = '') {
  return new Promise(resolve => {
    openModal(b => {
      const h = document.createElement('b'); h.textContent = title;
      const ta = document.createElement('textarea'); ta.value = initial;
      const row = document.createElement('div'); row.className = 'row';
      const ok = document.createElement('button'); ok.textContent = t('ok'); ok.className = 'primary';
      const no = document.createElement('button'); no.textContent = t('cancel');
      ok.onclick = () => { closeModal(); resolve(ta.value.trim()); };
      no.onclick = () => { closeModal(); resolve(null); };
      row.append(ok, no);
      b.append(h, ta, row);
      setTimeout(() => ta.focus(), 50);
    });
  });
}

function pickFile(accept, multiple = false) {
  return new Promise(resolve => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept; i.multiple = multiple;
    i.onchange = () => resolve([...i.files]);
    i.oncancel = () => resolve([]);
    i.click();
  });
}

/* ---------- Kitaplık ---------- */
async function showLibrary() {
  $('reader').hidden = true; $('lib').hidden = false;
  const list = await dbAll('books');
  list.sort((a, b) => b.added - a.added);
  const wrap = $('books'); wrap.innerHTML = '';
  $('empty').hidden = list.length > 0;
  for (const bk of list) {
    const d = document.createElement('div'); d.className = 'book';
    const t = document.createElement('b'); t.textContent = bk.name.replace(/\.pdf$/i, '');
    const row = document.createElement('div'); row.className = 'row';
    const open = document.createElement('button'); open.textContent = t('open'); open.className = 'primary';
    const del = document.createElement('button'); del.textContent = t('del'); del.className = 'del';
    open.onclick = () => openBook(bk.id);
    del.onclick = () => deleteBook(bk);
    row.append(open, del); d.append(t, row); wrap.append(d);
  }
}
$('addBook').onclick = async () => {
  const files = await pickFile('application/pdf', true);
  for (const f of files) await dbPut('books', { id: uid(), name: f.name, pdf: f, added: Date.now() });
  showLibrary();
};
async function deleteBook(bk) {
  if (!confirm(t('delBook', { n: bk.name.replace(/\.pdf$/i, '') }))) return;
  const n = await dbGet('notes', bk.id);
  if (n) for (const p of Object.values(n.pages)) for (const it of p.items || []) if (it.mediaId) await dbDel('media', it.mediaId);
  await dbDel('notes', bk.id); await dbDel('books', bk.id);
  showLibrary();
}

/* ---------- Kitap açma ---------- */
async function openBook(id) {
  S.book = await dbGet('books', id);
  const data = await S.book.pdf.arrayBuffer();
  S.pdf = await pdfjsLib.getDocument({ data }).promise;
  S.notes = (await dbGet('notes', id)) || { id, pages: {}, last: 1 };
  S.page = Math.min(S.notes.last || 1, S.pdf.numPages);
  $('lib').hidden = true; $('reader').hidden = false;
  $('bookName').textContent = S.book.name.replace(/\.pdf$/i, '');
  const first = await S.pdf.getPage(1);
  S.scale = Math.max(0.5, (stage.clientWidth - 24) / first.getViewport({ scale: 1 }).width);
  renderPage();
}
function closeBook() {
  save(true);
  if (S.pdf) S.pdf.destroy();
  S.pdf = null; S.book = null;
  showLibrary();
}
$('back').onclick = closeBook;

const pg = () => (S.notes.pages[S.page] ||= { strokes: [], items: [] });
let saveT;
function save(now) {
  clearTimeout(saveT);
  const go = () => S.notes && dbPut('notes', S.notes);
  if (now) go(); else saveT = setTimeout(go, 400);
}

/* ---------- Sayfa çizimi ---------- */
async function renderPage() {
  if (S.task) { try { S.task.cancel(); } catch (e) {} }
  const page = await S.pdf.getPage(S.page);
  const vp = page.getViewport({ scale: S.scale });
  const dpr = window.devicePixelRatio || 1;
  S.vw = vp.width; S.vh = vp.height;
  for (const c of [pdfC, inkC]) {
    c.width = Math.round(vp.width * dpr); c.height = Math.round(vp.height * dpr);
    c.style.width = vp.width + 'px'; c.style.height = vp.height + 'px';
  }
  const ctx = pdfC.getContext('2d');
  S.task = page.render({ canvasContext: ctx, viewport: vp, transform: [dpr, 0, 0, dpr, 0, 0] });
  S.task.promise.catch(() => {});
  $('pageLbl').textContent = S.page + ' / ' + S.pdf.numPages;
  S.notes.last = S.page;
  redrawInk(); renderItems(); save();
}
function goPage(n) {
  n = Math.max(1, Math.min(S.pdf.numPages, n));
  if (n === S.page) return;
  S.page = n; stage.scrollTop = 0; renderPage();
}
$('prev').onclick = () => goPage(S.page - 1);
$('next').onclick = () => goPage(S.page + 1);
$('pageLbl').onclick = async () => {
  const v = await askText(t('gotoPage'), String(S.page));
  if (v && !isNaN(+v)) goPage(+v);
};
$('zin').onclick = () => { S.scale = Math.min(5, S.scale * 1.25); renderPage(); };
$('zout').onclick = () => { S.scale = Math.max(0.4, S.scale / 1.25); renderPage(); };

/* ---------- Çizim ---------- */
function redrawInk(extra) {
  const ctx = inkC.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, S.vw, S.vh);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const s of [...pg().strokes, ...(extra ? [extra] : [])]) {
    ctx.globalAlpha = s.a; ctx.strokeStyle = s.c; ctx.lineWidth = s.w * S.vw;
    ctx.beginPath();
    s.p.forEach(([x, y], i) => { const px = x * S.vw, py = y * S.vh; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    if (s.p.length === 1) ctx.lineTo(s.p[0][0] * S.vw + 0.1, s.p[0][1] * S.vh);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
const rel = e => {
  const r = inkC.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
};
let cur = null, erasing = false;
inkC.addEventListener('pointerdown', async e => {
  if (S.tool === 'gez') return;
  e.preventDefault();
  const [x, y] = rel(e);
  if (S.tool === 'kalem' || S.tool === 'vurgu') {
    inkC.setPointerCapture(e.pointerId);
    cur = S.tool === 'kalem'
      ? { c: S.color, a: 1, w: 0.004, p: [[x, y]] }
      : { c: S.color, a: 0.35, w: 0.022, p: [[x, y]] };
    redrawInk(cur);
  } else if (S.tool === 'silgi') {
    inkC.setPointerCapture(e.pointerId);
    erasing = true; erase(x, y);
  } else {
    await addItem(S.tool, x, y);
  }
});
inkC.addEventListener('pointermove', e => {
  if (cur) { cur.p.push(rel(e)); redrawInk(cur); }
  else if (erasing) { const [x, y] = rel(e); erase(x, y); }
});
const endDraw = () => {
  if (cur) { pg().strokes.push(cur); cur = null; redrawInk(); save(); }
  erasing = false;
};
inkC.addEventListener('pointerup', endDraw);
inkC.addEventListener('pointercancel', endDraw);
function erase(x, y) {
  const before = pg().strokes.length;
  pg().strokes = pg().strokes.filter(s => !s.p.some(([sx, sy]) => Math.hypot((sx - x) * S.vw, (sy - y) * S.vh) < 22));
  if (pg().strokes.length !== before) { redrawInk(); save(); }
}
$('undo').onclick = () => { pg().strokes.pop(); redrawInk(); save(); };

/* ---------- Öğeler: cevap, ses, video, resim ---------- */
const ACCEPT = { ses: 'audio/*', video: 'video/*', resim: 'image/*' };
async function addItem(type, x, y) {
  const it = { id: uid(), type, x, y };
  if (type === 'cevap') {
    const t = await askText(t('typeAns'));
    if (!t) return;
    it.text = t;
  } else {
    const [f] = await pickFile(ACCEPT[type]);
    if (!f) return;
    it.mediaId = uid(); it.name = f.name;
    await dbPut('media', { id: it.mediaId, blob: f, type: f.type });
  }
  pg().items.push(it); renderItems(); save();
}
function renderItems() {
  itemsEl.innerHTML = '';
  for (const it of pg().items) {
    if (it.type === 'cevap' && !S.showAns) continue;
    const el = document.createElement('div');
    el.className = 'item ' + (it.type === 'cevap' ? 'ans' : 'media');
    el.style.left = it.x * 100 + '%'; el.style.top = it.y * 100 + '%';
    el.textContent = it.type === 'cevap' ? it.text : t(it.type);
    let timer = null, long = false;
    el.addEventListener('pointerdown', () => {
      long = false;
      timer = setTimeout(async () => {
        long = true;
        if (confirm(t('delItem'))) {
          if (it.mediaId) await dbDel('media', it.mediaId);
          pg().items = pg().items.filter(i => i !== it); renderItems(); save();
        }
      }, 650);
    });
    const stop = () => clearTimeout(timer);
    el.addEventListener('pointerleave', stop); el.addEventListener('pointercancel', stop);
    el.addEventListener('pointerup', () => { stop(); if (!long) activate(it); });
    itemsEl.append(el);
  }
}
async function activate(it) {
  if (it.type === 'cevap') {
    const t = await askText(t('editAns'), it.text);
    if (t) { it.text = t; renderItems(); save(); }
    return;
  }
  const m = await dbGet('media', it.mediaId);
  if (!m) return;
  const url = URL.createObjectURL(m.blob);
  const tag = it.type === 'ses' ? 'audio' : it.type === 'video' ? 'video' : 'img';
  openModal(b => {
    const el = document.createElement(tag);
    el.src = url;
    if (tag !== 'img') { el.controls = true; el.autoplay = true; }
    b.append(el);
  });
  const prev = $('modalClose').onclick;
  $('modalClose').onclick = () => { URL.revokeObjectURL(url); closeModal(); $('modalClose').onclick = prev; };
}
$('ansToggle').onclick = e => {
  S.showAns = !S.showAns;
  e.currentTarget.classList.toggle('on', S.showAns);
  renderItems();
};

/* ---------- Araç çubuğu ---------- */
document.querySelectorAll('#tools [data-tool]').forEach(b => b.onclick = () => {
  S.tool = b.dataset.tool;
  document.querySelectorAll('#tools [data-tool]').forEach(x => x.classList.toggle('on', x === b));
  inkC.style.pointerEvents = S.tool === 'gez' ? 'none' : 'auto';
});
document.querySelectorAll('#tools .sw').forEach(b => b.onclick = () => {
  S.color = b.dataset.color;
  document.querySelectorAll('#tools .sw').forEach(x => x.classList.toggle('on', x === b));
});
document.querySelector('#tools .sw').classList.add('on');
inkC.style.pointerEvents = 'none';

/* ---------- Android geri tuşu ---------- */
const CapApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
if (CapApp) {
  CapApp.addListener('backButton', () => {
    if (!$('modal').hidden) $('modalClose').click();
    else if (!$('reader').hidden) closeBook();
    else CapApp.exitApp();
  });
}
window.addEventListener('pagehide', () => save(true));

applyLang();
