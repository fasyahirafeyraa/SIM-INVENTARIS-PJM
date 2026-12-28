'use strict';
const auth = window.demoAuth;
if (!auth || !auth.isAuthenticated()) {
  window.location.replace('login.html');
} else {
const KEY = 'sistem-aset-v1';
const UNITS = ['Palembang', 'Jambi', 'Pangkal Balam'];
const STATUS = ['Baik', 'Perbaikan', 'Rusak'];
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iso = (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const tgl = s => s ? s.split('-').reverse().join('/') : '-';

function seed() {
  const categories = [
    {prefix:'CMP', name:'Komputer & Laptop', specs:['Merk & Tipe','Nomor Seri','Prosesor','RAM']},
    {prefix:'NET', name:'Perangkat Jaringan & Server', specs:['Merk & Model','Nomor Seri','Jumlah Port']},
    {prefix:'ELK', name:'Mesin & Elektronik Kantor', specs:['Merk & Tipe','Nomor Seri','Daya (Watt)']},
    {prefix:'FRK', name:'Furnitur Kantor', specs:['Jenis','Bahan','Dimensi']}
  ];
  const a = (code, name, cat, unit, loc, pic, status, next) => ({code, name, cat, unit, loc, pic, status, next, specs:{}, photo:'', note:'', archived:false, history:[{date:iso(-30), text:'Aset didaftarkan'}]});
  return {
    categories,
    assets: [
      a('CMP-P-001','Laptop operasional','CMP','Palembang','Ruang Admin','Pegawai A','Baik',iso(5)),
      a('CMP-J-001','Komputer pelayanan','CMP','Jambi','Ruang Pelayanan','Pegawai B','Perbaikan',iso(20)),
      a('NET-P-001','Router utama','NET','Palembang','Ruang Server','Pegawai C','Baik',iso(-2)),
      a('ELK-P-001','Radio komunikasi','ELK','Palembang','Ruang Radio','Pegawai D','Baik',iso(45)),
      a('ELK-B-001','Printer kantor','ELK','Pangkal Balam','Ruang Admin','Pegawai E','Rusak',''),
      a('FRK-P-001','Lemari arsip','FRK','Palembang','Ruang Arsip','Pegawai A','Baik','')
    ],
    loans: [{id:1, code:'CMP-P-001', borrower:'Pegawai F', out:iso(-6), due:iso(-1), back:'', purpose:'Kegiatan lapangan'}],
    checks: {},
    reports: [{id:1, date:iso(-1), code:'CMP-J-001', reporter:'Pegawai B', issue:'Komputer sering mati sendiri', status:'Diproses', photo:''}]
  };
}

let db = seed();
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.assets) db = s; } catch (e) {}
db.loans ||= seed().loans;
db.checks ||= {};
db.moves ||= [];
db.notif ||= {email:'admin@example.com', maintenance:true, loans:true, reports:true};
let scanned = '', stream = null, assetCameraStream = null, assetCameraRequest = 0, assetRecognitionRequest = 0, photoModelPromise = null;
let page = 'dashboard', query = '', fUnit = '', fStatus = '', selected = new Set(), dark = false;
const PHOTO_ASSETS = {
  'dining table': {name:'Meja', category:'FRK'},
  chair: {name:'Kursi', category:'FRK'},
  couch: {name:'Sofa', category:'FRK'},
  laptop: {name:'Laptop', category:'CMP'},
  keyboard: {name:'Keyboard', category:'CMP'},
  mouse: {name:'Mouse', category:'CMP'},
  tv: {name:'Televisi', category:'ELK'},
  'cell phone': {name:'Ponsel', category:'ELK'},
  remote: {name:'Remote', category:'ELK'}
};

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
  catch (e) { toast('Penyimpanan penuh atau diblokir. Perubahan hilang jika halaman ditutup.'); return false; }
}
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), 3000); }
function done(t) { $('#modal').close(); const ok = save(); render(); if (ok) toast(t); }

const active = () => db.assets.filter(a => !a.archived);
const find = code => db.assets.find(a => a.code === code);
const catName = p => (db.categories.find(c => c.prefix === p) || {}).name || p;
const due = () => active().filter(a => a.next && a.next <= iso(7)).sort((x, y) => x.next.localeCompare(y.next));
const badge = s => `<span class="badge ${s}">${s}</span>`;
const btn = (label, act, id = '', cls = '') => `<button type="button" class="btn small ${cls}" data-act="${act}" data-id="${esc(id)}">${label}</button>`;
const opts = (list, value) => list.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(t)}</option>`; }).join('');
const table = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${head.length}" class="muted">Belum ada data.</td></tr>`}</tbody></table></div>`;
const bars = pairs => { const max = Math.max(1, ...pairs.map(p => p[1])); return pairs.map(([l, n]) => `<div class="barrow"><span>${esc(l)}</span><div class="track"><div class="fill" style="width:${n / max * 100}%"></div></div><b>${n}</b></div>`).join(''); };

const PAGES = {
  dashboard: ['Dashboard Utama', 'Menu utama'], assets: ['Data Aset', 'Manajemen aset'], archive: ['Data Karantina'],
  scan: ['Pindai Aset', 'Operasional'], moves: ['Mutasi Aset'], notif: ['Notifikasi Email'], loans: ['Peminjaman Aset'], maintenance: ['Jadwal Pemeliharaan'], opname: ['Stock Opname'], reports: ['Laporan Kendala'], categories: ['Manajemen Kategori'], stats: ['Laporan & Statistik']
};
const PAGE_ICONS = {dashboard:'grid', assets:'box', archive:'archive', scan:'scan', moves:'move', notif:'bell', loans:'loan', maintenance:'wrench', opname:'clipboard', reports:'report', categories:'tags', stats:'chart'};
const icon = (name, className = '') => `<svg class="${className}" aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-${name}"></use></svg>`;

const views = {
  dashboard() {
    const a = active(), n = s => a.filter(x => x.status === s).length;
    const stat = (label, val, color, go, symbol, st = '') => `<button class="card stat" style="--c:var(--${color})" data-act="go" data-id="${go}" data-status="${st}">${icon(symbol, 'stat-icon')}<span class="stat-label">${label}</span><b>${val}</b></button>`;
    return `<div class="stats">${stat('Total aset aktif', a.length, 'blue', 'assets', 'box')}${stat('Kondisi baik', n('Baik'), 'green', 'assets', 'check', 'Baik')}${stat('Dalam perbaikan', n('Perbaikan'), 'amber', 'assets', 'wrench', 'Perbaikan')}${stat('Rusak', n('Rusak'), 'red', 'assets', 'alert', 'Rusak')}${stat('Laporan belum selesai', db.reports.filter(r => r.status !== 'Selesai').length, 'red', 'reports', 'report')}</div>
    <div class="two"><section class="card"><h2>${icon('chart', 'heading-icon')}Aset per kategori</h2>${bars(db.categories.map(c => [c.name, a.filter(x => x.cat === c.prefix).length]))}</section>
    <section class="card"><h2>${icon('calendar', 'heading-icon')}Jadwal pemeliharaan (7 hari)</h2>${table(['Aset', 'Tanggal'], due().map(x => `<tr><td>${btn(esc(x.code), 'detail', x.code)} ${esc(x.name)}</td><td class="${x.next < iso() ? 'Rusak' : 'Perbaikan'}">${tgl(x.next)}${x.next < iso() ? ' (lewat)' : ''}</td></tr>`))}</section></div>`;
  },
  assets() {
    return `<section class="card"><div class="tools">${btn('+ Tambah aset', 'assetForm', '', 'primary')}${btn('Foto aset baru', 'captureAsset', '', 'success')}${btn('Cetak stiker QR', 'print', '', 'success')}${btn('Ekspor CSV', 'csv')}</div>
    <p id="photo-status" class="muted" role="status" aria-live="polite">Foto aset baru untuk mengenali barang; periksa dan lengkapi data sebelum menyimpan.</p>
    <div class="tools"><input id="q" placeholder="Cari nama, kode, lokasi, pemegang" value="${esc(query)}"><select id="fUnit" aria-label="Unit">${opts([['', 'Semua unit'], ...UNITS], fUnit)}</select><select id="fStatus" aria-label="Status">${opts([['', 'Semua status'], ...STATUS], fStatus)}</select></div><div id="list">${assetTable()}</div></section>`;
  },
  archive() {
    return `<section class="card">${table(['Kode', 'Nama', 'Kategori', 'Lokasi terakhir', 'Aksi'], db.assets.filter(a => a.archived).map(a => `<tr><td><b>${esc(a.code)}</b></td><td>${esc(a.name)}</td><td>${esc(catName(a.cat))}</td><td>${esc(a.loc)}</td><td>${btn('Pulihkan', 'restore', a.code, 'success')} ${btn('Hapus permanen', 'destroy', a.code, 'danger')}</td></tr>`))}</section>`;
  },
  reports() {
    return `<section class="card"><div class="tools">${btn('+ Buat laporan', 'reportForm', '', 'primary')}</div>${table(['Tanggal', 'Kode aset', 'Pelapor', 'Kendala', 'Bukti', 'Status', 'Aksi'], db.reports.map(r => `<tr><td>${tgl(r.date)}</td><td>${esc(r.code)}</td><td>${esc(r.reporter)}</td><td>${esc(r.issue)}</td><td>${r.photo ? `<img class="thumb" src="${esc(r.photo)}" alt="Bukti">` : '-'}</td><td>${badge(r.status)}</td><td>${r.status === 'Baru' ? btn('Proses', 'advance', r.id, 'primary') : r.status === 'Diproses' ? btn('Selesaikan', 'advance', r.id, 'success') : ''} ${btn('Hapus', 'delReport', r.id)}</td></tr>`))}</section>`;
  },
  loans() {
    return `<section class="card"><div class="tools">${btn('+ Catat peminjaman', 'loanForm', '', 'primary')}</div>${table(['Aset', 'Peminjam', 'Keperluan', 'Tgl pinjam', 'Batas kembali', 'Keterangan', 'Aksi'], db.loans.map(l => { const late = !l.back && l.due < iso(); return `<tr><td><b>${esc(l.code)}</b><br><span class="muted">${esc(find(l.code)?.name || 'Aset dihapus')}</span></td><td>${esc(l.borrower)}</td><td>${esc(l.purpose)}</td><td>${tgl(l.out)}</td><td>${tgl(l.due)}</td><td><span class="badge ${l.back ? 'Selesai' : late ? 'Rusak' : 'Diproses'}">${l.back ? 'Kembali ' + tgl(l.back) : late ? 'Terlambat' : 'Dipinjam'}</span></td><td>${l.back ? '' : btn('Kembalikan', 'giveBack', l.id, 'success')}</td></tr>`; }))}</section>`;
  },
  maintenance() {
    const list = active().filter(a => a.next).sort((x, y) => x.next.localeCompare(y.next));
    return `<section class="card"><p class="muted tools">Atur tanggal pemeliharaan melalui tombol Edit pada Data Aset.</p>${table(['Tanggal', 'Aset', 'Lokasi', 'Keterangan', 'Aksi'], list.map(a => `<tr><td>${tgl(a.next)}</td><td><b>${esc(a.code)}</b> ${esc(a.name)}</td><td>${esc(a.unit)}, ${esc(a.loc)}</td><td><span class="badge ${a.next < iso() ? 'Rusak' : a.next <= iso(7) ? 'Diproses' : 'Selesai'}">${a.next < iso() ? 'Terlewat' : a.next <= iso(7) ? 'Segera' : 'Terjadwal'}</span></td><td>${btn('Tandai selesai', 'maintain', a.code, 'success')}</td></tr>`))}</section>`;
  },
  opname() {
    const a = active(), n = a.filter(x => db.checks[x.code]).length, pct = a.length ? Math.round(n / a.length * 100) : 0;
    return `<section class="card"><h2>Sudah diperiksa: ${n} dari ${a.length} aset (${pct}%)</h2><div class="track"><div class="fill" style="width:${pct}%"></div></div></section>
    <section class="card"><div class="tools">${btn('Mulai periode baru', 'resetCheck')}</div>${table(['Aset', 'Lokasi tercatat', 'Hasil', 'Aksi'], a.map(x => { const c = db.checks[x.code]; return `<tr><td><b>${esc(x.code)}</b> ${esc(x.name)}</td><td>${esc(x.unit)}, ${esc(x.loc)}</td><td>${c ? `<span class="badge ${c.found ? 'Selesai' : 'Rusak'}">${c.found ? 'Sesuai' : 'Tidak ditemukan'}</span> ${tgl(c.date)}` : '<span class="muted">Belum diperiksa</span>'}</td><td>${btn('Sesuai', 'checkOk', x.code, 'success')} ${btn('Tidak ditemukan', 'checkNo', x.code, 'danger')}</td></tr>`; }))}</section>`;
  },
  scan() {
    const a = scanned && active().find(x => x.code === scanned);
    return `<div class="two"><section class="card"><h2>1. Pindai QR aset terdaftar</h2><div class="viewfinder"><video id="cam" playsinline muted></video><i></i></div>
    <div class="tools">${btn('Buka kamera', 'camera', '', 'primary')}${btn('Tutup kamera', 'stopCam')}</div>
    <section class="card"><h2>Tambah aset dengan foto</h2><p class="muted">Setelah foto diambil, sistem mencoba mengenali barang untuk mengisi nama dan kategori. Periksa dan ubah hasilnya, lalu lengkapi data lainnya secara manual.</p><div class="tools"><button type="button" class="btn primary" data-act="captureAsset">Buka kamera untuk foto</button></div><p id="photo-status" class="muted" role="status" aria-live="polite">Nama dan kategori tetap bisa diubah sebelum disimpan.</p></section>
    <form id="manual" class="tools"><input name="code" list="codes" placeholder="Atau ketik kode aset" required><datalist id="codes">${active().map(x => `<option value="${esc(x.code)}">`).join('')}</datalist><button class="btn">Cari</button></form></section>
    <section class="card"><h2>2. Hasil pindai</h2>${a ? `<h2>${esc(a.code)} · ${esc(a.name)}</h2><p>${badge(a.status)}</p><p class="muted">${esc(a.unit)}, ${esc(a.loc)}<br>Pemegang: ${esc(a.pic || '-')}</p><div class="stack">${btn('Lihat detail', 'detail', a.code, 'primary')}${btn('Laporkan kendala', 'reportForm', a.code, 'danger')}${btn('Tandai sesuai (stock opname)', 'checkOk', a.code, 'success')}</div>` : '<p class="muted">Belum ada aset yang dipindai.</p>'}</section></div>`;
  },
  moves() {
    const step = m => m.status === 'Selesai' ? 3 : 2;
    return `<section class="card"><div class="tools">${btn('+ Ajukan mutasi', 'moveForm', '', 'primary')}</div>${table(['Aset', 'Asal', 'Tujuan', 'Tanggal', 'Tahapan', 'Aksi'], db.moves.map(m => `<tr><td><b>${esc(m.code)}</b><br><span class="muted">${esc(find(m.code)?.name || 'Aset dihapus')}</span></td><td>${esc(m.from)}</td><td>${esc(m.to)}<br><span class="muted">${esc(m.loc)}</span></td><td>${tgl(m.date)}</td><td><ol class="steps">${['Diajukan', 'Dikirim', 'Diterima'].map((t, i) => `<li class="${i < step(m) ? 'on' : ''}">${t}</li>`).join('')}</ol></td><td>${m.status === 'Selesai' ? btn('Berita acara', 'bast', m.id) : btn('Konfirmasi terima', 'receive', m.id, 'success')}</td></tr>`))}</section>`;
  },
  notif() {
    const n = db.notif, items = [
      ['maintenance', 'Jadwal pemeliharaan', due().map(a => `${a.code} ${a.name} (${tgl(a.next)})`)],
      ['loans', 'Peminjaman terlambat', db.loans.filter(l => !l.back && l.due < iso()).map(l => `${l.code} dipinjam ${l.borrower}`)],
      ['reports', 'Laporan kendala baru', db.reports.filter(r => r.status === 'Baru').map(r => `${r.code}: ${r.issue}`)]];
    return `<div class="two"><section class="card"><h2>Pengaturan</h2><form id="notifForm" class="stack"><label>Email penerima<input type="email" name="email" value="${esc(n.email)}" required></label>${items.map(([k, t]) => `<label class="switch"><input type="checkbox" name="${k}" ${n[k] ? 'checked' : ''}> ${t}</label>`).join('')}<button class="btn primary">Simpan pengaturan</button></form></section>
    <section class="card"><h2>Pratinjau email</h2><div class="mail"><p class="muted">Kepada: ${esc(n.email)}<br>Subjek: Pengingat Simventa</p>${items.filter(([k]) => n[k]).map(([, t, list]) => `<h4>${t} (${list.length})</h4><ul>${list.map(x => `<li>${esc(x)}</li>`).join('') || '<li class="muted">Tidak ada</li>'}</ul>`).join('')}</div></section></div>`;
  },
  categories() {
    return `<section class="card"><div class="tools">${btn('+ Tambah kategori', 'catForm', '', 'primary')}</div>${table(['Kategori', 'Prefix', 'Input spesifikasi', 'Aksi'], db.categories.map(c => `<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.prefix)}</td><td class="muted">${esc(c.specs.join(', '))}</td><td>${btn('Edit', 'catForm', c.prefix)} ${btn('Hapus', 'delCat', c.prefix, 'danger')}</td></tr>`))}</section>`;
  },
  stats() {
    const a = active(), ok = a.length ? Math.round(a.filter(x => x.status === 'Baik').length / a.length * 100) : 0;
    return `<div class="stats"><div class="card stat" style="--c:var(--blue)"><span>Kategori terdaftar</span><b>${db.categories.length}</b></div><div class="card stat" style="--c:var(--green)"><span>Aset layak pakai</span><b>${ok}%</b></div><div class="card stat" style="--c:var(--red)"><span>Dalam pengawasan</span><b>${a.filter(x => x.status !== 'Baik').length}</b></div></div>
    <div class="two"><section class="card"><h2>Aset per unit</h2>${bars(UNITS.map(u => [u, a.filter(x => x.unit === u).length]))}</section><section class="card"><h2>Aset per kondisi</h2>${bars(STATUS.map(s => [s, a.filter(x => x.status === s).length]))}</section></div>
    <div class="tools">${btn('Cetak laporan', 'printPage', '', 'primary')}${btn('Ekspor CSV', 'csv')}</div>`;
  }
};

function assetTable() {
  const k = query.toLowerCase();
  const list = active().filter(a => (!fUnit || a.unit === fUnit) && (!fStatus || a.status === fStatus) && [a.code, a.name, a.loc, a.pic].join(' ').toLowerCase().includes(k));
  return table(['Pilih', 'Foto', 'Kode', 'Nama', 'Unit / lokasi', 'Pemegang', 'Pemeliharaan', 'Status', 'Aksi'], list.map(a => `<tr><td><input type="checkbox" data-code="${esc(a.code)}" aria-label="Pilih ${esc(a.code)}" ${selected.has(a.code) ? 'checked' : ''}></td><td>${a.photo ? `<img class="thumb" src="${esc(a.photo)}" alt="">` : '-'}</td><td><b>${esc(a.code)}</b></td><td>${esc(a.name)}<br><span class="muted">${esc(catName(a.cat))}</span></td><td>${esc(a.unit)}<br><span class="muted">${esc(a.loc)}</span></td><td>${esc(a.pic)}</td><td>${tgl(a.next)}</td><td>${badge(a.status)}</td><td style="white-space:nowrap">${btn('Detail', 'detail', a.code)} ${btn('Edit', 'assetForm', a.code)} ${btn('Arsipkan', 'archive', a.code)}</td></tr>`));
}

function render() {
  $('#title').innerHTML = `${icon(PAGE_ICONS[page], 'page-icon')}<span>${PAGES[page][0]}</span>`;
  $('#nav').innerHTML = Object.entries(PAGES).map(([k, [t, group]]) => {
    const n = k === 'reports' ? db.reports.filter(r => r.status === 'Baru').length : 0;
    return `${group ? `<small>${group}</small>` : ''}<button data-act="go" data-id="${k}" class="${k === page ? 'on' : ''}"><span class="nav-label">${icon(PAGE_ICONS[k])}<span>${t}</span></span>${n ? `<em>${n}</em>` : ''}</button>`;
  }).join('');
  $('#page').innerHTML = views[page]();
}

function modal(title, body, onSave) {
  const m = $('#modal');
  m.innerHTML = `<form><h2>${title}</h2>${body}<div class="actions"><button type="button" class="btn" data-act="close">${onSave ? 'Batal' : 'Tutup'}</button>${onSave ? '<button class="btn primary">Simpan</button>' : ''}</div></form>`;
  m.querySelector('form').onsubmit = e => { e.preventDefault(); if (onSave) onSave(e.target.elements); };
  m.showModal();
}
const field = (label, html, cls = '') => `<label class="${cls}">${label}${html}</label>`;
const input = (name, value = '', extra = '') => `<input name="${name}" value="${esc(value)}" ${extra}>`;
const select = (name, list, value, attributes = '') => `<select name="${name}" ${attributes}>${opts(list, value)}</select>`;

// Foto diperkecil agar tidak cepat memenuhi penyimpanan peramban
function readPhoto(file, cb, onError) {
  if (!file) return cb('');
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => { const r = Math.min(1, 480 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = img.width * r; c.height = img.height * r; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); cb(c.toDataURL('image/jpeg', .7)); };
  img.onerror = () => { URL.revokeObjectURL(url); toast('Berkas foto tidak dapat dibaca.'); onError?.(); };
  img.src = url;
}

function loadPhotoModel() {
  if (typeof window.cocoSsd?.load !== 'function') throw new Error('Model pengenalan foto belum termuat.');
  if (!photoModelPromise) {
    photoModelPromise = window.cocoSsd.load({base:'mobilenet_v2'}).catch(error => {
      photoModelPromise = null;
      throw error;
    });
  }
  return photoModelPromise;
}

async function identifyAssetPhoto(canvas) {
  const model = await loadPhotoModel();
  const predictions = await model.detect(canvas, 20, 0.35);
  const match = predictions
    .filter(item => item.score >= 0.4 && PHOTO_ASSETS[item.class])
    .sort((a, b) => b.score - a.score)[0];
  if (!match) return {message:'Barang belum dikenali. Isi nama dan kategori secara manual.'};
  const recognized = PHOTO_ASSETS[match.class];
  const category = db.categories.find(item => item.prefix === recognized.category);
  return {
    name: recognized.name,
    category: category?.prefix || '',
    message: category
      ? `${recognized.name} terdeteksi. Nama dan kategori dapat diubah sebelum disimpan.`
      : `${recognized.name} terdeteksi, tetapi kategorinya tidak tersedia. Pilih kategori secara manual.`
  };
}
function nextCode(prefix, unit) {
  const head = `${prefix}-${unit === 'Pangkal Balam' ? 'B' : unit[0]}-`;
  const max = Math.max(0, ...db.assets.filter(a => a.code.startsWith(head)).map(a => +a.code.slice(head.length)));
  return head + String(max + 1).padStart(3, '0');
}

function assetForm(code, suggestion = null) {
  if (!db.categories.length) return toast('Tambahkan kategori terlebih dahulu.');
  const a = find(code);
  const specs = prefix => (db.categories.find(c => c.prefix === prefix)?.specs || []).map((s, i) => field(esc(s), input('spec' + i, a?.specs[s] || ''))).join('');
  const photoEntry = !a && Boolean(suggestion?.photo);
  const cat = a?.cat || suggestion?.category || (photoEntry ? '' : db.categories[0].prefix);
  const categories = db.categories.map(c => [c.prefix, c.name]);
  const units = photoEntry ? [['', 'Pilih unit / daerah'], ...UNITS] : UNITS;
  const statuses = photoEntry ? [['', 'Pilih kondisi'], ...STATUS] : STATUS;
  modal(a ? 'Edit aset ' + esc(a.code) : 'Tambah aset', `<div class="form">
    ${field('Kategori', select('cat', photoEntry ? [['', 'Pilih kategori'], ...categories] : categories, cat, photoEntry ? 'required' : ''))}
    ${field('Nama barang', input('name', a?.name || suggestion?.name, 'required'))}
    ${field('Unit / daerah', select('unit', units, a?.unit, photoEntry ? 'required' : ''))}
    ${field('Lokasi / ruangan', input('loc', a?.loc, 'required'))}
    ${field('Penanggung jawab', input('pic', a?.pic))}
    ${field('Kondisi', select('status', statuses, a?.status, photoEntry ? 'required' : ''))}
    ${field('Pemeliharaan berikutnya', input('next', a?.next, 'type="date"'))}
    ${field('Foto', '<input type="file" name="photo" accept="image/*">')}
    ${suggestion?.photo ? `<div class="full"><img src="${esc(suggestion.photo)}" alt="Foto barang terlampir" style="max-width:180px;max-height:120px;object-fit:cover;border-radius:8px"></div>` : ''}
    ${suggestion?.message ? `<p class="full muted" role="status">${esc(suggestion.message)}</p>` : ''}
    <div id="specs" class="form full">${specs(cat)}</div>
    ${field('Catatan', input('note', a?.note), 'full')}</div>`, f => {
    const c = db.categories.find(x => x.prefix === f.cat.value);
    if (!c) return toast('Pilih kategori aset.');
    const data = {name:f.name.value.trim(), cat:c.prefix, unit:f.unit.value, loc:f.loc.value.trim(), pic:f.pic.value.trim(), status:f.status.value, next:f.next.value, note:f.note.value.trim(), specs:Object.fromEntries(c.specs.map((s, i) => [s, f['spec' + i].value]))};
    if (!data.name || !data.unit || !data.loc || !data.status) return toast('Lengkapi kategori, nama, unit, lokasi, dan kondisi.');
    readPhoto(f.photo.files[0], photo => {
      const savedPhoto = photo || suggestion?.photo || '';
      if (a) {
        const changes = [['unit', 'Unit'], ['loc', 'Lokasi'], ['pic', 'Pemegang'], ['status', 'Kondisi']].filter(([k]) => a[k] !== data[k]).map(([k, l]) => `${l}: ${a[k] || '-'} → ${data[k] || '-'}`);
        a.history.push({date:iso(), text:changes.join('; ') || 'Data diperbarui'});
        Object.assign(a, data, savedPhoto ? {photo:savedPhoto} : {});
      } else {
        db.assets.unshift({...data, code:nextCode(c.prefix, data.unit), photo:savedPhoto, archived:false, history:[{date:iso(), text:'Aset didaftarkan'}]});
      }
      done('Data aset disimpan.');
    });
  });
  $('#modal [name=cat]').onchange = e => $('#specs').innerHTML = specs(e.target.value);
}

function detail(code) {
  const a = find(code);
  const rows = [['Kategori', catName(a.cat)], ['Unit', a.unit], ['Lokasi', a.loc], ['Pemegang', a.pic], ['Kondisi', a.status], ['Pemeliharaan', tgl(a.next)], ...Object.entries(a.specs), ['Catatan', a.note]];
  modal(`${esc(a.code)} · ${esc(a.name)}`, `${a.photo ? `<img src="${esc(a.photo)}" alt="" style="max-width:100%;border-radius:10px">` : ''}${table(['Data', 'Isi'], rows.map(([k, v]) => `<tr><td class="muted">${esc(k)}</td><td>${esc(v || '-')}</td></tr>`))}<h2 style="margin-top:14px">Riwayat</h2>${table(['Tanggal', 'Perubahan'], a.history.slice().reverse().map(h => `<tr><td>${tgl(h.date)}</td><td>${esc(h.text)}</td></tr>`))}`);
}

function reportForm(chosen) {
  if (!active().length) return toast('Belum ada aset aktif.');
  modal('Laporan kendala', `<div class="form">${field('Aset', select('code', active().map(a => [a.code, a.code + ' · ' + a.name]), chosen), 'full')}${field('Nama pelapor', input('reporter', '', 'required'))}${field('Foto bukti', '<input type="file" name="photo" accept="image/*">')}${field('Uraian kendala', '<textarea name="issue" rows="3" required></textarea>', 'full')}</div>`, f => {
    const code = f.code.value, reporter = f.reporter.value.trim(), issue = f.issue.value.trim();
    if (!reporter || !issue) return toast('Lengkapi pelapor dan uraian kendala.');
    readPhoto(f.photo.files[0], photo => { db.reports.unshift({id:Date.now(), date:iso(), code, reporter, issue, status:'Baru', photo}); done('Laporan dikirim.'); });
  });
}

const borrowed = code => db.loans.some(l => l.code === code && !l.back);
function loanForm() {
  const free = active().filter(a => a.status === 'Baik' && !borrowed(a.code));
  if (!free.length) return toast('Tidak ada aset yang dapat dipinjam.');
  modal('Catat peminjaman', `<div class="form">${field('Aset (kondisi baik dan tersedia)', select('code', free.map(a => [a.code, a.code + ' · ' + a.name])), 'full')}${field('Nama peminjam', input('borrower', '', 'required'))}${field('Batas kembali', input('due', iso(3), `type="date" min="${iso()}" required`))}${field('Keperluan', input('purpose', '', 'required'), 'full')}</div>`, f => {
    const borrower = f.borrower.value.trim(), purpose = f.purpose.value.trim(), code = f.code.value;
    if (!borrower || !purpose) return toast('Lengkapi nama peminjam dan keperluan.');
    db.loans.unshift({id:Date.now(), code, borrower, purpose, out:iso(), due:f.due.value, back:''});
    find(code).history.push({date:iso(), text:'Dipinjam oleh ' + borrower});
    done('Peminjaman dicatat.');
  });
}

function stopCam() {
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
  const video = $('#cam');
  if (video) { video.pause(); video.srcObject = null; }
}

function stopAssetCamera() {
  assetCameraRequest++;
  assetCameraStream?.getTracks().forEach(track => track.stop());
  assetCameraStream = null;
  const video = $('#asset-cam');
  if (video) { video.pause(); video.srcObject = null; }
}

async function captureAsset() {
  if (!navigator.mediaDevices?.getUserMedia) {
    return toast('Kamera langsung tidak tersedia. Buka aplikasi melalui localhost atau HTTPS.');
  }
  stopAssetCamera();
  const request = assetCameraRequest;
  modal('Foto aset baru', `<div class="viewfinder"><video id="asset-cam" playsinline muted></video></div><p id="asset-recognition-status" class="muted" role="status" aria-live="polite">Arahkan kamera ke barang, lalu ambil foto.</p><div class="actions"><button type="button" class="btn primary" data-act="takeAssetPhoto">Ambil foto</button></div>`);
  try {
    const cameraStream = await navigator.mediaDevices.getUserMedia({audio:false, video:{facingMode:{ideal:'environment'}}});
    if (request !== assetCameraRequest) {
      cameraStream.getTracks().forEach(track => track.stop());
      return;
    }
    assetCameraStream = cameraStream;
    const video = $('#asset-cam');
    video.srcObject = assetCameraStream;
    await video.play();
  } catch (error) {
    if (request !== assetCameraRequest) return;
    console.error('Gagal mengakses kamera untuk foto aset:', error);
    stopAssetCamera();
    $('#modal').close();
    const message = error.name === 'NotAllowedError' || error.name === 'SecurityError'
      ? 'Izin kamera ditolak. Aktifkan izin kamera untuk halaman ini.'
      : error.name === 'NotFoundError' ? 'Kamera tidak ditemukan pada perangkat ini.'
      : 'Kamera tidak dapat dibuka. Periksa izin dan koneksi kamera.';
    toast(message);
  }
}

async function takeAssetPhoto() {
  const video = $('#asset-cam');
  if (!video || !assetCameraStream || !video.videoWidth || !video.videoHeight) {
    return toast('Kamera belum siap. Tunggu pratinjau muncul lalu coba lagi.');
  }
  const canvas = document.createElement('canvas');
  const ratio = Math.min(1, 480 / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.round(video.videoWidth * ratio);
  canvas.height = Math.round(video.videoHeight * ratio);
  const context = canvas.getContext('2d');
  if (!context) return toast('Foto tidak dapat diproses. Coba lagi.');
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const photo = canvas.toDataURL('image/jpeg', .7);
  const request = ++assetRecognitionRequest;
  const status = $('#asset-recognition-status');
  status.textContent = 'Foto diambil. Sedang mengenali barang…';
  $('#modal [data-act="takeAssetPhoto"]').disabled = true;
  stopAssetCamera();
  let recognition;
  try {
    recognition = await identifyAssetPhoto(canvas);
  } catch (error) {
    console.error('Gagal mengenali foto aset:', error);
    recognition = {message:'Pengenalan otomatis tidak tersedia. Isi nama dan kategori secara manual.'};
  }
  if (request !== assetRecognitionRequest) return;
  $('#modal').close();
  assetForm('', {...recognition, photo});
}

function showScan(code) {
  const normalized = code.trim().toUpperCase();
  const asset = active().find(a => a.code === normalized);
  if (!asset) return toast('Kode aset tidak ditemukan.');
  stopCam(); scanned = asset.code; render();
}
async function camera() {
  const video = $('#cam');
  if (!video) return;
  if (!navigator.mediaDevices?.getUserMedia) return toast('Akses kamera tidak tersedia. Buka aplikasi melalui localhost atau HTTPS.');
  const nativeQr = 'BarcodeDetector' in window;
  if (!nativeQr && typeof window.jsQR !== 'function') return toast('Pemindai QR belum termuat. Periksa koneksi internet atau ketik kode aset.');
  stopCam();
  try { stream = await navigator.mediaDevices.getUserMedia({audio:false, video:{facingMode:{ideal:'environment'}}}); }
  catch (e) {
    console.error('Gagal mengakses kamera:', e);
    const message = e.name === 'NotAllowedError' || e.name === 'SecurityError'
      ? 'Izin kamera ditolak. Aktifkan izin kamera untuk halaman ini.'
      : e.name === 'NotFoundError' ? 'Kamera tidak ditemukan pada perangkat ini.'
      : 'Kamera tidak dapat dibuka. Periksa izin dan koneksi kamera.';
    return toast(message);
  }

  const current = stream;
  video.srcObject = current;
  try { await video.play(); }
  catch (e) {
    console.error('Gagal memulai video kamera:', e);
    stopCam();
    return toast('Video kamera tidak dapat dimulai. Coba tutup aplikasi kamera lain.');
  }

  const detector = nativeQr ? new BarcodeDetector({formats:['qr_code']}) : null;
  const canvas = detector ? null : document.createElement('canvas');
  const context = canvas?.getContext('2d', {willReadFrequently:true});
  if (!detector && !context) {
    stopCam();
    return toast('Pemindai QR tidak dapat menyiapkan gambar kamera.');
  }

  async function read() {
    if (stream !== current) return;
    try {
      let code = '';
      if (detector) {
        const [hit] = await detector.detect(video);
        code = hit?.rawValue || '';
      } else if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        context.drawImage(video, 0, 0);
        code = window.jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data || '';
      }
      if (code) {
        const normalized = code.trim().toUpperCase();
        if (active().some(a => a.code === normalized)) return showScan(normalized);
        stopCam();
        return toast('QR terbaca, tetapi kode aset tidak ditemukan.');
      }
    } catch (e) {
      if (stream !== current) return;
      console.error('Gagal membaca kode QR:', e);
      stopCam();
      return toast('Pemindaian QR gagal. Pastikan kamera mengarah jelas ke stiker.');
    }
    setTimeout(read, 300);
  }
  read();
}

function moveForm() {
  const pending = c => db.moves.some(m => m.code === c && m.status !== 'Selesai');
  const free = active().filter(a => !borrowed(a.code) && !pending(a.code));
  if (!free.length) return toast('Tidak ada aset yang dapat dimutasi.');
  modal('Ajukan mutasi aset', `<div class="form">${field('Aset', select('code', free.map(a => [a.code, `${a.code} · ${a.name} (${a.unit})`])), 'full')}${field('Unit tujuan', select('to', UNITS))}${field('Ruangan tujuan', input('loc', '', 'required'))}${field('Alasan', input('reason', '', 'required'), 'full')}</div>`, f => {
    const a = find(f.code.value), to = f.to.value, loc = f.loc.value.trim(), reason = f.reason.value.trim();
    if (a.unit === to) return toast('Unit tujuan harus berbeda dari unit asal.');
    if (!loc || !reason) return toast('Lengkapi ruangan tujuan dan alasan.');
    db.moves.unshift({id:Date.now(), code:a.code, from:a.unit, to, loc, reason, date:iso(), status:'Dikirim', received:''});
    a.history.push({date:iso(), text:`Mutasi diajukan ke ${to}`});
    done('Mutasi diajukan.');
  });
}
function bast(id) {
  const m = db.moves.find(x => x.id === +id);
  modal('Berita Acara Serah Terima', table(['Data', 'Isi'], [['Kode aset', m.code], ['Nama', find(m.code)?.name || '-'], ['Dari unit', m.from], ['Ke unit', `${m.to}, ${m.loc}`], ['Alasan', m.reason], ['Tanggal diterima', tgl(m.received)]].map(([k, v]) => `<tr><td>${k}</td><td>${esc(v)}</td></tr>`)) + '<div class="sign"><p>Yang menyerahkan<br><br><br>(................)</p><p>Yang menerima<br><br><br>(................)</p></div>');
}

function catForm(prefix) {
  const c = db.categories.find(x => x.prefix === prefix);
  modal(c ? 'Edit kategori' : 'Tambah kategori', `<div class="form">${field('Nama kategori', input('name', c?.name, 'required'))}${field('Prefix kode', input('prefix', c?.prefix, `required maxlength="4" ${c ? 'readonly' : ''}`))}${field('Input spesifikasi (pisahkan dengan koma)', input('specs', c ? c.specs.join(', ') : 'Merk & Tipe, Nomor Seri'), 'full')}</div>`, f => {
    const p = f.prefix.value.trim().toUpperCase(), name = f.name.value.trim();
    if (!name || !/^[A-Z]{2,4}$/.test(p)) return toast('Isi nama dan prefix 2 sampai 4 huruf.');
    if (!c && db.categories.some(x => x.prefix === p)) return toast('Prefix sudah dipakai.');
    const data = {name, prefix:p, specs:[...new Set(f.specs.value.split(',').map(s => s.trim()).filter(Boolean))]};
    c ? Object.assign(c, data) : db.categories.push(data);
    done('Kategori disimpan.');
  });
}

function csv() {
  const cell = v => '"' + String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""') + '"';
  const rows = [['Kode', 'Nama', 'Kategori', 'Unit', 'Lokasi', 'Pemegang', 'Kondisi', 'Pemeliharaan'], ...active().map(a => [a.code, a.name, catName(a.cat), a.unit, a.loc, a.pic, a.status, a.next])];
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\n')], {type:'text/csv'}));
  link.download = 'data-aset.csv'; link.click();
}

function printStickers() {
  const list = active().filter(a => selected.has(a.code));
  if (!list.length) return toast('Centang minimal satu aset.');
  if (typeof QRCode === 'undefined') return toast('Pembuat QR belum termuat. Periksa koneksi internet.');
  const box = $('#stickers'); box.innerHTML = '';
  list.forEach(a => {
    const s = document.createElement('div'); s.className = 'sticker';
    s.innerHTML = `<div></div><div><b>${esc(a.code)}</b><br>${esc(a.name)}<br>${esc(a.unit)} · ${esc(a.loc)}</div>`;
    new QRCode(s.firstChild, {text:a.code, width:80, height:80});
    box.append(s);
  });
  document.body.classList.add('printing');
  setTimeout(() => { window.print(); document.body.classList.remove('printing'); }, 300);
}

const actions = {
  go(id, el) { stopCam(); page = id; query = ''; fUnit = ''; fStatus = el.dataset.status || ''; $('#side').classList.remove('open'); render(); },
  captureAsset,
  takeAssetPhoto,
  close() { stopAssetCamera(); $('#modal').close(); },
  assetForm, detail, reportForm, loanForm, moveForm, bast, camera, stopCam,
  receive(id) { const m = db.moves.find(x => x.id === +id), a = find(m.code); if (!a) return toast('Aset sudah dihapus.'); a.unit = m.to; a.loc = m.loc; m.status = 'Selesai'; m.received = iso(); a.history.push({date:iso(), text:`Diterima di ${m.to}`}); done('Aset diterima di unit tujuan.'); },
  giveBack(id) { const l = db.loans.find(x => x.id === +id); l.back = iso(); find(l.code)?.history.push({date:iso(), text:'Dikembalikan oleh ' + l.borrower}); done('Aset sudah dikembalikan.'); },
  maintain(code) { const a = find(code); a.history.push({date:iso(), text:'Pemeliharaan selesai'}); a.next = iso(90); done('Jadwal berikutnya 90 hari lagi.'); },
  checkOk(code) { db.checks[code] = {found:true, date:iso()}; done('Hasil dicatat.'); },
  checkNo(code) { db.checks[code] = {found:false, date:iso()}; done('Hasil dicatat.'); },
  resetCheck() { if (!confirm('Kosongkan hasil pemeriksaan?')) return; db.checks = {}; done('Periode baru dimulai.'); }, catForm, csv, print: printStickers, printPage: () => window.print(),
  archive(code) { if (borrowed(code)) return toast('Aset masih dipinjam.'); if (db.moves.some(m => m.code === code && m.status !== 'Selesai')) return toast('Aset sedang dimutasi.'); if (!confirm('Pindahkan aset ke karantina?')) return; const a = find(code); a.archived = true; a.history.push({date:iso(), text:'Dipindahkan ke karantina'}); selected.delete(code); done('Aset diarsipkan.'); },
  restore(code) { const a = find(code); a.archived = false; a.history.push({date:iso(), text:'Dipulihkan dari karantina'}); done('Aset dipulihkan.'); },
  destroy(code) { if (!confirm('Hapus permanen? Data tidak dapat dikembalikan.')) return; db.assets = db.assets.filter(a => a.code !== code); done('Aset dihapus.'); },
  advance(id) {
    const r = db.reports.find(x => x.id === +id), a = find(r.code);
    r.status = r.status === 'Baru' ? 'Diproses' : 'Selesai';
    if (a) { const open = db.reports.some(x => x.code === r.code && x.status === 'Diproses'); a.status = open ? 'Perbaikan' : 'Baik'; a.history.push({date:iso(), text:`Laporan kendala ${r.status.toLowerCase()}: ${r.issue}`}); }
    done('Status laporan diperbarui.');
  },
  delReport(id) { if (!confirm('Hapus laporan ini?')) return; db.reports = db.reports.filter(r => r.id !== +id); done('Laporan dihapus.'); },
  delCat(p) { if (db.assets.some(a => a.cat === p)) return toast('Kategori masih dipakai aset.'); if (!confirm('Hapus kategori ini?')) return; db.categories = db.categories.filter(c => c.prefix !== p); done('Kategori dihapus.'); }
};

document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (el) actions[el.dataset.act](el.dataset.id, el); });
$('#modal').addEventListener('close', () => { stopAssetCamera(); assetRecognitionRequest++; });
document.addEventListener('input', e => { if (e.target.id === 'q') { query = e.target.value; $('#list').innerHTML = assetTable(); } });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'fUnit' || t.id === 'fStatus') { t.id === 'fUnit' ? fUnit = t.value : fStatus = t.value; $('#list').innerHTML = assetTable(); }
  if (t.dataset.code) t.checked ? selected.add(t.dataset.code) : selected.delete(t.dataset.code);
});
document.addEventListener('submit', e => {
  const f = e.target.elements;
  if (e.target.id === 'manual') { e.preventDefault(); showScan(f.code.value.trim().toUpperCase()); }
  if (e.target.id === 'notifForm') { e.preventDefault(); db.notif = {email:f.email.value.trim(), maintenance:f.maintenance.checked, loans:f.loans.checked, reports:f.reports.checked}; if (save()) toast('Pengaturan disimpan.'); render(); }
});
$('#burger').onclick = () => $('#side').classList.toggle('open');
$('#theme').onclick = () => { dark = !dark; document.body.classList.toggle('dark', dark); };
$('#logout').onclick = () => { auth.signOut(); window.location.replace('login.html'); };
render();
}
