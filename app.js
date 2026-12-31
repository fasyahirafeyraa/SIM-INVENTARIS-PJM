'use strict';
(async () => {
const auth = window.cloudAuth;
const session = auth ? await auth.session() : null;
if (!session) {
  window.location.replace('login.html');
} else {
const user = session.user || {};
const userMeta = user.user_metadata || {};
const appMeta = user.app_metadata || {};
const userEmail = String(user.email || '').trim();
const formatNameFromEmail = email => {
  const localPart = email.split('@')[0] || '';
  const words = localPart.split(/[._-]+/).filter(Boolean);
  return words.length ? words.map(w => w[0].toUpperCase() + w.slice(1)).join(' ') : 'Pengguna';
};
const userName = String(userMeta.full_name || userMeta.name || userMeta.display_name || '').trim() || formatNameFromEmail(userEmail);
const rawRole = String(userMeta.role || appMeta.role || '').trim();
const userRole = rawRole && rawRole.toLowerCase() !== 'authenticated' ? rawRole : 'Pengelola sistem aset';
const nameParts = userName.split(/\s+/).filter(Boolean);
const userInitials = (nameParts.length >= 2 ? nameParts[0][0] + nameParts[1][0] : userName.slice(0, 2)).toUpperCase() || 'U';
const profileAvatar = document.querySelector('.profile-avatar');
const profileName = document.querySelector('.profile-copy strong');
const profileSub = document.querySelector('.profile-copy small');
const profileBtn = document.querySelector('.sidebar-profile');
if (profileAvatar) profileAvatar.textContent = userInitials;
if (profileName) profileName.textContent = userName;
if (profileSub) profileSub.textContent = userEmail || userRole;
if (profileBtn) profileBtn.title = `${userName}${userEmail ? ' · ' + userEmail : ''}`;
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
    checks: {},
    reports: [{id:1, date:iso(-1), code:'CMP-J-001', reporter:'Pegawai B', issue:'Komputer sering mati sendiri', status:'Diproses', photo:''}]
  };
}

let local = null;
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.assets) local = s; } catch (e) {}
let db;
try { db = await window.cloudDb.load(); }
catch (error) {
  console.error(error);
  $('#page').innerHTML = `<section class="card"><h2>Data tidak dapat dimuat</h2><p>${esc(error.message)}</p><p class="muted">Periksa koneksi internet, lalu muat ulang halaman.</p></section>`;
  return;
}
// Database masih kosong: isi pertama kali dengan data di perangkat ini atau data contoh
const firstUse = !db.categories.length && !db.assets.length;
if (firstUse) db = local || seed();
db.checks ||= {};
db.notif = local?.notif || db.notif;
db.notif ||= {email:'admin@example.com', maintenance:true, reports:true};
let scanned = '', stream = null, assetCameraStream = null, assetCameraRequest = 0, assetRecognitionRequest = 0, photoModelPromise = null;
const PAGE_SIZE = 10;
let page = 'dashboard', query = '', fUnit = '', fStatus = '', assetPage = 1, selected = new Set(), dark = false;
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

const syncFailed = error => toast('Gagal menyimpan ke database: ' + error.message);
function save() {
  window.cloudDb.sync(db, syncFailed);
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
const table = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${head.length}" class="muted empty-cell">Belum ada data.</td></tr>`}</tbody></table></div>`;
const bars = pairs => { const max = Math.max(1, ...pairs.map(p => p[1])); return pairs.map(([l, n]) => `<div class="barrow"><span>${esc(l)}</span><div class="track"><div class="fill" style="width:${n / max * 100}%"></div></div><b>${n}</b></div>`).join(''); };
const donut = list => {
  const total = list.reduce((sum, [, n]) => sum + n, 0);
  const r = 56, c = 2 * Math.PI * r;
  let offset = 0;
  const rings = total ? list.map(([, n, color]) => {
    const len = (n / total) * c;
    const endOffset = -offset;
    const startOffset = endOffset + len;
    const seg = n ? `<circle class="donut-ring" cx="72" cy="72" r="${r}" fill="none" stroke="${color}" stroke-width="18" stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${endOffset.toFixed(2)}" style="--start-offset:${startOffset.toFixed(2)};--end-offset:${endOffset.toFixed(2)}" stroke-linecap="butt"/>` : '';
    offset += len;
    return seg;
  }).join('') : '';
  const legend = list.map(([label, n, color]) => {
    const pct = total ? Math.round((n / total) * 100) : 0;
    return `<div class="legend-item"><span class="legend-left"><span class="legend-dot" style="background:${color}"></span>${esc(label)}</span><span class="legend-val">${n}<small>${pct}%</small></span></div>`;
  }).join('');
  return `<div class="donut-wrap"><svg class="donut-svg" viewBox="0 0 144 144" role="img" aria-label="Distribusi kondisi aset"><circle cx="72" cy="72" r="${r}" fill="none" stroke="var(--line)" stroke-width="18"/>${rings}<text x="72" y="69" text-anchor="middle" class="donut-center-val">${total}</text><text x="72" y="85" text-anchor="middle" class="donut-center-sub">Total aset</text></svg><div class="donut-legend">${legend}</div></div>`;
};

const PAGES = {
  dashboard: ['Dashboard Utama', 'Menu utama'], assets: ['Data Aset', 'Manajemen aset'], archive: ['Data Karantina'],
  scan: ['Pindai Aset', 'Operasional'], notif: ['Notifikasi Email'], maintenance: ['Jadwal Pemeliharaan'], opname: ['Stock Opname'], reports: ['Laporan Kendala'], categories: ['Manajemen Kategori'], stats: ['Laporan & Statistik']
};
const PAGE_ICONS = {dashboard:'grid', assets:'box', archive:'archive', scan:'scan', notif:'bell', maintenance:'wrench', opname:'clipboard', reports:'report', categories:'tags', stats:'chart'};
const icon = (name, className = '') => `<svg class="${className}" aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-${name}"></use></svg>`;

const views = {
  dashboard() {
    const a = active(), n = s => a.filter(x => x.status === s).length;
    const stat = (label, val, hint, color, go, symbol, st = '') => `<button class="card stat" style="--c:var(--${color})" data-act="go" data-id="${go}" data-status="${st}">${icon(symbol, 'stat-icon')}<span class="stat-label">${label}</span><b>${val}</b><span class="stat-hint">${hint}</span></button>`;
    const openList = db.reports.filter(r => r.status !== 'Selesai');
    const openReports = openList.length;
    const upcoming = due();
    const condData = [['Kondisi Baik', n('Baik'), 'var(--green)'], ['Perbaikan', n('Perbaikan'), 'var(--amber)'], ['Rusak', n('Rusak'), 'var(--red)']];
    return `<div class="dashboard-view">
    <section class="dashboard-hero">
      <div class="hero-copy">
        <span class="hero-kicker"><span class="hero-dot"></span>Inventaris Aktif · Simventa</span>
        <h2>Semua aset terpantau rapi</h2>
        <p>Saat ini terdapat <b>${a.length}</b> aset aktif, <b>${upcoming.length}</b> jadwal pemeliharaan dekat, dan <b>${openReports}</b> laporan kendala yang masih terbuka.</p>
        <div class="hero-actions">
          <button type="button" class="hero-btn hero-btn-solid" data-act="assetForm">${icon('plus')}Tambah aset</button>
          <button type="button" class="hero-btn hero-btn-ghost" data-act="go" data-id="scan">${icon('scan')}Pindai QR</button>
        </div>
      </div>
      <div class="hero-orb">${icon('box')}</div>
    </section>
    <div class="stats stats-4">
      ${stat('Total aset aktif', a.length, 'Terdaftar di sistem', 'blue', 'assets', 'box')}
      ${stat('Kondisi baik', n('Baik'), 'Siap operasional', 'green', 'assets', 'check', 'Baik')}
      ${stat('Dalam perbaikan', n('Perbaikan'), 'Sedang ditangani', 'amber', 'assets', 'wrench', 'Perbaikan')}
      ${stat('Rusak', n('Rusak'), 'Perlu perhatian', 'red', 'assets', 'alert', 'Rusak')}
    </div>
    <div class="two analytics-grid">
      <section class="card"><div class="card-head"><h2>${icon('chart', 'heading-icon')}Aset per kategori</h2><span class="card-chip">${db.categories.length} kategori</span></div>${bars(db.categories.map(c => [c.name, a.filter(x => x.cat === c.prefix).length]))}</section>
      <section class="card"><div class="card-head"><h2>${icon('pie', 'heading-icon')}Distribusi kondisi</h2><span class="card-chip">${a.length ? Math.round(n('Baik') / a.length * 100) : 0}% layak</span></div>${donut(condData)}</section>
    </div>
    <div class="two analytics-grid">
      <section class="card"><div class="card-head"><h2>${icon('calendar', 'heading-icon')}Jadwal pemeliharaan (7 hari)</h2><span class="card-chip">${upcoming.length} terjadwal</span></div>${table(['Aset', 'Lokasi', 'Tanggal', 'Status'], upcoming.map(x => `<tr><td>${btn(esc(x.code), 'detail', x.code, 'code-chip')} <b>${esc(x.name)}</b></td><td class="muted">${esc(x.unit)}, ${esc(x.loc)}</td><td>${tgl(x.next)}</td><td><span class="badge ${x.next < iso() ? 'Rusak' : 'Perbaikan'}">${x.next < iso() ? 'Lewat' : 'Segera'}</span></td></tr>`))}</section>
      <section class="card"><div class="card-head"><h2>${icon('report', 'heading-icon')}Laporan kendala terbuka</h2><span class="card-chip${openReports ? ' chip-danger' : ''}">${openReports} terbuka</span></div>${table(['Aset', 'Kendala', 'Status'], openList.slice(0, 4).map(r => `<tr><td>${btn(esc(r.code), 'detail', r.code, 'code-chip')}</td><td>${esc(r.issue)}</td><td>${badge(r.status)}</td></tr>`))}<div class="tools tools-right" style="margin:12px 0 0">${btn('Kelola laporan →', 'go', 'reports', openReports ? 'primary' : '')}</div></section>
    </div></div>`;
  },
  assets() {
    return `<section class="card"><div class="tools tools-right">${btn(`${icon('plus')}Tambah aset`, 'assetForm', '', 'primary')}${btn('Foto aset baru', 'captureAsset', '', 'success')}${btn('Cetak stiker QR', 'print', '', 'success')}${btn('Ekspor CSV', 'csv')}</div>
    <p id="photo-status" class="helper-banner" role="status" aria-live="polite">${icon('info')}<span>Gunakan <b>Foto aset baru</b> untuk mengenali barang secara otomatis; periksa dan lengkapi data sebelum menyimpan.</span></p>
    <div class="tools"><div class="search-wrap">${icon('search')}<input id="q" placeholder="Cari nama, kode, lokasi, atau pemegang..." value="${esc(query)}"></div><select id="fUnit" aria-label="Unit">${opts([['', 'Semua unit'], ...UNITS], fUnit)}</select><select id="fStatus" aria-label="Status">${opts([['', 'Semua status'], ...STATUS], fStatus)}</select></div><div id="list">${assetTable()}</div></section>`;
  },
  archive() {
    return `<section class="card">${table(['Kode', 'Nama', 'Kategori', 'Lokasi terakhir', 'Aksi'], db.assets.filter(a => a.archived).map(a => `<tr><td><span class="btn small code-chip" style="pointer-events:none">${esc(a.code)}</span></td><td><b>${esc(a.name)}</b></td><td>${esc(catName(a.cat))}</td><td>${esc(a.loc)}</td><td style="white-space:nowrap">${btn('Pulihkan', 'restore', a.code, 'success')} ${btn('Hapus permanen', 'destroy', a.code, 'danger')}</td></tr>`))}</section>`;
  },
  reports() {
    return `<section class="card"><div class="tools tools-right">${btn(`${icon('plus')}Buat laporan`, 'reportForm', '', 'primary')}</div>${table(['Tanggal', 'Kode aset', 'Pelapor', 'Kendala', 'Bukti', 'Status', 'Aksi'], db.reports.map(r => `<tr><td>${tgl(r.date)}</td><td>${btn(esc(r.code), 'detail', r.code, 'code-chip')}</td><td><b>${esc(r.reporter)}</b></td><td>${esc(r.issue)}</td><td>${r.photo ? `<img class="thumb" src="${esc(r.photo)}" alt="Bukti">` : '<span class="muted">-</span>'}</td><td>${badge(r.status)}</td><td style="white-space:nowrap">${r.status === 'Baru' ? btn('Proses', 'advance', r.id, 'primary') : r.status === 'Diproses' ? btn('Selesaikan', 'advance', r.id, 'success') : ''} ${btn('Hapus', 'delReport', r.id)}</td></tr>`))}</section>`;
  },
  maintenance() {
    const list = active().filter(a => a.next).sort((x, y) => x.next.localeCompare(y.next));
    return `<section class="card"><p class="helper-banner">${icon('info')}<span>Atur tanggal pemeliharaan berikutnya melalui tombol <b>Edit</b> pada halaman Data Aset.</span></p>${table(['Tanggal', 'Aset', 'Lokasi', 'Keterangan', 'Aksi'], list.map(a => `<tr><td>${tgl(a.next)}</td><td>${btn(esc(a.code), 'detail', a.code, 'code-chip')} <b>${esc(a.name)}</b></td><td class="muted">${esc(a.unit)}, ${esc(a.loc)}</td><td><span class="badge ${a.next < iso() ? 'Rusak' : a.next <= iso(7) ? 'Diproses' : 'Selesai'}">${a.next < iso() ? 'Terlewat' : a.next <= iso(7) ? 'Segera' : 'Terjadwal'}</span></td><td>${btn('Tandai selesai', 'maintain', a.code, 'success')}</td></tr>`))}</section>`;
  },
  opname() {
    const a = active(), n = a.filter(x => db.checks[x.code]).length, pct = a.length ? Math.round(n / a.length * 100) : 0;
    return `<section class="card"><div class="opname-hero"><div><h2>Progres Stock Opname</h2><p class="muted">Sudah diperiksa <b>${n}</b> dari <b>${a.length}</b> aset aktif</p></div><span class="opname-pct">${pct}%</span></div><div class="track opname-track"><div class="fill" style="width:${pct}%"></div></div></section>
    <section class="card"><div class="tools">${btn('Mulai periode baru', 'resetCheck')}</div>${table(['Aset', 'Lokasi tercatat', 'Hasil', 'Aksi'], a.map(x => { const c = db.checks[x.code]; return `<tr><td><span class="btn small code-chip" style="pointer-events:none">${esc(x.code)}</span> <b>${esc(x.name)}</b></td><td>${esc(x.unit)}, ${esc(x.loc)}</td><td>${c ? `<span class="badge ${c.found ? 'Selesai' : 'Rusak'}">${c.found ? 'Sesuai' : 'Tidak ditemukan'}</span> <span class="muted">${tgl(c.date)}</span>` : '<span class="muted">Belum diperiksa</span>'}</td><td>${btn('Sesuai', 'checkOk', x.code, 'success')} ${btn('Tidak ditemukan', 'checkNo', x.code, 'danger')}</td></tr>`; }))}</section>`;
  },
  scan() {
    const a = scanned && active().find(x => x.code === scanned);
    return `<div class="two"><section class="card"><h2>${icon('scan', 'heading-icon')}1. Pindai QR aset terdaftar</h2><div class="viewfinder"><video id="cam" playsinline muted></video><i></i></div>
    <div class="tools" style="justify-content:center">${btn('Buka kamera', 'camera', '', 'primary')}${btn('Tutup kamera', 'stopCam')}</div>
    <div class="scan-subbox"><h2>Tambah aset dengan foto</h2><p class="muted">Setelah foto diambil, sistem mencoba mengenali barang untuk mengisi nama dan kategori. Periksa dan ubah hasilnya, lalu lengkapi data lainnya secara manual.</p><div class="tools" style="margin-bottom:8px"><button type="button" class="btn primary small" data-act="captureAsset">Buka kamera untuk foto</button></div><p id="photo-status" class="muted" style="margin-bottom:0" role="status" aria-live="polite">Nama dan kategori tetap bisa diubah sebelum disimpan.</p></div>
    <form id="manual" class="tools" style="margin-bottom:0"><input name="code" list="codes" placeholder="Atau ketik kode aset..." style="flex:1" required><datalist id="codes">${active().map(x => `<option value="${esc(x.code)}">`).join('')}</datalist><button class="btn primary">Cari</button></form></section>
    <section class="card"><h2>${icon('box', 'heading-icon')}2. Hasil pindai</h2>${a ? `<div class="scan-result-card"><div class="card-head" style="margin-bottom:10px"><span class="btn small code-chip" style="pointer-events:none">${esc(a.code)}</span>${badge(a.status)}</div><h2 style="font-size:18px;margin-bottom:6px">${esc(a.name)}</h2><p class="muted">${esc(a.unit)}, ${esc(a.loc)}<br>Pemegang: ${esc(a.pic || '-')}</p><div class="stack">${btn('Lihat detail', 'detail', a.code, 'primary')}${btn('Laporkan kendala', 'reportForm', a.code, 'danger')}${btn('Tandai sesuai (stock opname)', 'checkOk', a.code, 'success')}</div></div>` : `<div class="scan-result-empty">${icon('scan')}<strong>Belum ada aset dipindai</strong><span style="font-size:12.5px">Arahkan kamera ke stiker QR atau ketik kode aset secara manual.</span></div>`}</section></div>`;
  },
  notif() {
    const n = db.notif, items = [
      ['maintenance', 'Jadwal pemeliharaan', due().map(a => `${a.code} ${a.name} (${tgl(a.next)})`)],
      ['reports', 'Laporan kendala baru', db.reports.filter(r => r.status === 'Baru').map(r => `${r.code}: ${r.issue}`)]];
    return `<div class="two"><section class="card"><h2>${icon('bell', 'heading-icon')}Pengaturan</h2><form id="notifForm" class="stack"><label>Email penerima<input type="email" name="email" value="${esc(n.email)}" required></label>${items.map(([k, t]) => `<label class="switch"><input type="checkbox" name="${k}" ${n[k] ? 'checked' : ''}> ${t}</label>`).join('')}<button class="btn primary">Simpan pengaturan</button><button type="button" class="btn success" data-act="kirimPengingat">Kirim pengingat sekarang</button></form></section>
    <section class="card"><h2>${icon('mail', 'heading-icon')}Pratinjau email</h2><div class="mail"><div class="mail-head"><span class="muted">Kepada:</span> <b>${esc(n.email)}</b><br><span class="muted">Subjek:</span> <b>Pengingat Simventa</b></div><div class="mail-body">${items.filter(([k]) => n[k]).map(([, t, list]) => `<h4>${t} (${list.length})</h4><ul>${list.map(x => `<li>${esc(x)}</li>`).join('') || '<li class="muted">Tidak ada</li>'}</ul>`).join('')}</div></div></section></div>`;
  },
  categories() {
    return `<section class="card"><div class="tools tools-right">${btn(`${icon('plus')}Tambah kategori`, 'catForm', '', 'primary')}</div>${table(['Kategori', 'Prefix', 'Input spesifikasi', 'Aksi'], db.categories.map(c => `<tr><td><b>${esc(c.name)}</b></td><td><span class="btn small code-chip" style="pointer-events:none">${esc(c.prefix)}</span></td><td class="muted">${esc(c.specs.join(', '))}</td><td>${btn('Edit', 'catForm', c.prefix)} ${btn('Hapus', 'delCat', c.prefix, 'danger')}</td></tr>`))}</section>`;
  },
  stats() {
    const a = active(), n = s => a.filter(x => x.status === s).length, ok = a.length ? Math.round(n('Baik') / a.length * 100) : 0;
    const condData = [['Kondisi Baik', n('Baik'), 'var(--green)'], ['Perbaikan', n('Perbaikan'), 'var(--amber)'], ['Rusak', n('Rusak'), 'var(--red)']];
    return `<div class="stats"><div class="card stat" style="--c:var(--blue)">${icon('tags', 'stat-icon')}<span>Kategori terdaftar</span><b>${db.categories.length}</b><span class="stat-hint">Kelompok aset aktif</span></div><div class="card stat" style="--c:var(--green)">${icon('check', 'stat-icon')}<span>Aset layak pakai</span><b>${ok}%</b><span class="stat-hint">${n('Baik')} dari ${a.length} unit</span></div><div class="card stat" style="--c:var(--red)">${icon('alert', 'stat-icon')}<span>Dalam pengawasan</span><b>${a.filter(x => x.status !== 'Baik').length}</b><span class="stat-hint">Perbaikan & rusak</span></div></div>
    <div class="two analytics-grid"><section class="card"><h2>${icon('chart', 'heading-icon')}Aset per unit</h2>${bars(UNITS.map(u => [u, a.filter(x => x.unit === u).length]))}</section><section class="card"><h2>${icon('pie', 'heading-icon')}Aset per kondisi</h2>${donut(condData)}</section></div>
    <div class="tools">${btn('Cetak laporan', 'printPage', '', 'primary')}${btn('Ekspor CSV', 'csv')}</div>`;
  }
};

function paginationPages(current, total) {
  if (total <= 7) return Array.from({length: total}, (_, i) => i + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, '...', total];
  if (current >= total - 3) return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
  return [1, '...', current - 1, current, current + 1, '...', total];
}

function assetTable() {
  const k = query.toLowerCase();
  const list = active().filter(a => (!fUnit || a.unit === fUnit) && (!fStatus || a.status === fStatus) && [a.code, a.name, a.loc, a.pic].join(' ').toLowerCase().includes(k));
  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  assetPage = Math.min(Math.max(1, assetPage), totalPages);
  const start = (assetPage - 1) * PAGE_SIZE;
  const slice = list.slice(start, start + PAGE_SIZE);
  const rows = slice.map(a => `<tr><td><input type="checkbox" data-code="${esc(a.code)}" aria-label="Pilih ${esc(a.code)}" ${selected.has(a.code) ? 'checked' : ''}></td><td>${a.photo ? `<img class="thumb" src="${esc(a.photo)}" alt="">` : '<span class="muted">-</span>'}</td><td>${btn(esc(a.code), 'detail', a.code, 'code-chip')}</td><td><b>${esc(a.name)}</b><br><span class="muted">${esc(catName(a.cat))}</span></td><td>${esc(a.unit)}<br><span class="muted">${esc(a.loc)}</span></td><td>${esc(a.pic || '-')}</td><td>${tgl(a.next)}</td><td>${badge(a.status)}</td><td style="white-space:nowrap">${btn('Detail', 'detail', a.code)} ${btn('Edit', 'assetForm', a.code)} ${btn('Arsipkan', 'archive', a.code)}</td></tr>`);
  const end = Math.min(start + PAGE_SIZE, total);
  const pages = paginationPages(assetPage, totalPages).map(p => p === '...'
    ? `<span class="page-dots" aria-hidden="true">…</span>`
    : `<button type="button" class="btn small page-num${p === assetPage ? ' active' : ''}" data-act="assetPage" data-id="${p}" aria-label="Halaman ${p}"${p === assetPage ? ' aria-current="page"' : ''}>${p}</button>`
  ).join('');
  const pager = total ? `<div class="pagination" aria-label="Navigasi halaman data aset">
    <div class="pagination-info">Menampilkan <b>${start + 1}–${end}</b> dari <b>${total}</b> aset<span id="selected-count" class="pagination-selected">${selected.size ? ` · ${selected.size} dipilih` : ''}</span></div>
    <div class="pagination-controls">
      <button type="button" class="btn small page-nav" data-act="assetPage" data-id="${assetPage - 1}"${assetPage <= 1 ? ' disabled' : ''}>‹ Sebelumnya</button>
      <div class="page-nums">${pages}</div>
      <button type="button" class="btn small page-nav" data-act="assetPage" data-id="${assetPage + 1}"${assetPage >= totalPages ? ' disabled' : ''}>Berikutnya ›</button>
    </div>
  </div>` : '';
  return table(['Pilih', 'Foto', 'Kode', 'Nama', 'Unit / lokasi', 'Pemegang', 'Pemeliharaan', 'Status', 'Aksi'], rows) + pager;
}

function animateCounters() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('#page .stat b').forEach(el => {
    const raw = el.textContent.trim();
    const match = /^(\d+)(%?)$/.exec(raw);
    if (!match) return;
    const target = Number(match[1]);
    const suffix = match[2];
    if (target <= 0) return;
    const duration = 560;
    const start = performance.now();
    const step = now => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = Math.round(target * eased) + suffix;
      if (progress < 1) requestAnimationFrame(step);
    };
    el.textContent = '0' + suffix;
    requestAnimationFrame(step);
  });
}

function render() {
  const titleEl = $('#title');
  titleEl.innerHTML = `${icon(PAGE_ICONS[page], 'page-icon')}<span>${PAGES[page][0]}</span>`;
  titleEl.classList.remove('title-anim');
  void titleEl.offsetWidth;
  titleEl.classList.add('title-anim');
  $('#nav').innerHTML = Object.entries(PAGES).map(([k, [t, group]]) => {
    const n = k === 'reports' ? db.reports.filter(r => r.status === 'Baru').length : 0;
    return `${group ? `<small>${group}</small>` : ''}<button data-act="go" data-id="${k}" class="${k === page ? 'on' : ''}" title="${esc(t)}"><span class="nav-label">${icon(PAGE_ICONS[k])}<span>${t}</span></span>${n ? `<em>${n}</em>` : ''}</button>`;
  }).join('');
  $('#page').innerHTML = views[page]();
  animateCounters();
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

async function identifyOffline(canvas) {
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
// Coba Gemini lebih dulu; jika gagal, pakai model di peramban
async function identifyAssetPhoto(canvas) {
  try {
    const response = await fetch('/api/kenali', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({foto: canvas.toDataURL('image/jpeg', .8).split(',')[1], kategori: db.categories.map(({prefix, name}) => ({prefix, name}))}),
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw new Error('Layanan pengenalan gagal: ' + response.status);
    const {nama, kategori} = await response.json();
    if (!nama) return {message:'Barang belum dikenali. Isi nama dan kategori secara manual.'};
    const category = db.categories.find(item => item.prefix === kategori);
    return {name: nama, category: category?.prefix || '', message: `${nama} terdeteksi. Periksa nama dan kategori sebelum disimpan.`};
  } catch (error) {
    console.warn(error);
    return identifyOffline(canvas);
  }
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

// Tempel URL web app Google Apps Script di sini
const URL_EMAIL = 'https://script.google.com/macros/s/AKfycbwhK7rQeGR0tzK0DVzb3I4DpxsjSh_ZXbeKn0SXmeGZfhK8cmHdBEgvKjulIprn8M2e/exec';

async function kirimPengingat() {
  if (!URL_EMAIL) return toast('URL Apps Script belum diisi di app.js.');
  const n = db.notif, bagian = [];
  if (n.maintenance && due().length) bagian.push('Jadwal pemeliharaan:\n' + due().map(a => `- ${a.code} ${a.name} (${tgl(a.next)})`).join('\n'));
  const baru = db.reports.filter(r => r.status === 'Baru');
  if (n.reports && baru.length) bagian.push('Laporan kendala baru:\n' + baru.map(r => `- ${r.code}: ${r.issue}`).join('\n'));
  if (!bagian.length) return toast('Tidak ada yang perlu diingatkan.');
  try {
    const response = await fetch(URL_EMAIL, {method:'POST', body:JSON.stringify({email:n.email, isi:bagian.join('\n\n')})});
    const hasil = await response.json();
    toast(hasil.ok ? 'Email pengingat terkirim.' : 'Gagal mengirim: ' + hasil.pesan);
  } catch (error) {
    console.error(error);
    toast('Gagal menghubungi layanan email.');
  }
}

const actions = {
  go(id, el) { stopCam(); page = id; query = ''; fUnit = ''; fStatus = el.dataset.status || ''; assetPage = 1; $('#side').classList.remove('open'); $('#side-backdrop')?.classList.remove('show'); render(); },
  assetPage(n) {
    assetPage = Number(n) || 1;
    const listEl = $('#list');
    if (listEl) {
      listEl.innerHTML = assetTable();
      listEl.closest('.card')?.scrollIntoView({behavior:'smooth', block:'start'});
    }
  },
  profile() { modal('Profil Pengguna', `<div class="profile-details"><div><span class="muted">Nama</span><strong>${esc(userName)}</strong></div><div><span class="muted">Email</span><strong>${esc(userEmail || '-')}</strong></div><div><span class="muted">Peran</span><strong>${esc(userRole)}</strong></div></div>`); },
  captureAsset,
  takeAssetPhoto,
  kirimPengingat,
  close() { stopAssetCamera(); $('#modal').close(); },
  assetForm, detail, reportForm, camera, stopCam,
  maintain(code) { const a = find(code); a.history.push({date:iso(), text:'Pemeliharaan selesai'}); a.next = iso(90); done('Jadwal berikutnya 90 hari lagi.'); },
  checkOk(code) { db.checks[code] = {found:true, date:iso()}; done('Hasil dicatat.'); },
  checkNo(code) { db.checks[code] = {found:false, date:iso()}; done('Hasil dicatat.'); },
  resetCheck() { if (!confirm('Kosongkan hasil pemeriksaan?')) return; db.checks = {}; done('Periode baru dimulai.'); }, catForm, csv, print: printStickers, printPage: () => window.print(),
  archive(code) { if (!confirm('Pindahkan aset ke karantina?')) return; const a = find(code); a.archived = true; a.history.push({date:iso(), text:'Dipindahkan ke karantina'}); selected.delete(code); done('Aset diarsipkan.'); },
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
document.addEventListener('input', e => { if (e.target.id === 'q') { query = e.target.value; assetPage = 1; $('#list').innerHTML = assetTable(); } });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'fUnit' || t.id === 'fStatus') { t.id === 'fUnit' ? fUnit = t.value : fStatus = t.value; assetPage = 1; $('#list').innerHTML = assetTable(); }
  if (t.dataset.code) {
    t.checked ? selected.add(t.dataset.code) : selected.delete(t.dataset.code);
    const sc = $('#selected-count');
    if (sc) sc.textContent = selected.size ? ` · ${selected.size} dipilih` : '';
  }
});
document.addEventListener('submit', e => {
  const f = e.target.elements;
  if (e.target.id === 'manual') { e.preventDefault(); showScan(f.code.value.trim().toUpperCase()); }
  if (e.target.id === 'notifForm') { e.preventDefault(); db.notif = {email:f.email.value.trim(), maintenance:f.maintenance.checked, reports:f.reports.checked}; if (save()) toast('Pengaturan disimpan.'); render(); }
});
$('#burger').onclick = () => {
  const side = $('#side');
  if (window.matchMedia('(max-width:820px)').matches) {
    const open = side.classList.toggle('open');
    $('#side-backdrop')?.classList.toggle('show', open);
  } else {
    const collapsed = side.classList.toggle('collapsed');
    try { localStorage.setItem('sidebar-collapsed', collapsed ? '1' : '0'); }
    catch (e) { toast('Status sidebar tidak dapat disimpan di peramban ini.'); }
  }
};
$('#side-backdrop')?.addEventListener('click', () => {
  $('#side').classList.remove('open');
  $('#side-backdrop').classList.remove('show');
});
const headerDate = $('#header-date');
if (headerDate) {
  const formatted = new Intl.DateTimeFormat('id-ID', {weekday:'short', day:'numeric', month:'short', year:'numeric'}).format(new Date());
  headerDate.innerHTML = `${icon('calendar')}<span>${esc(formatted)}</span>`;
}
const applyTheme = isDark => {
  dark = isDark;
  document.body.classList.toggle('dark', dark);
  const tBtn = $('#theme');
  if (tBtn) {
    tBtn.innerHTML = `${icon(dark ? 'sun' : 'moon')}<span>${dark ? 'Mode Terang' : 'Mode Gelap'}</span>`;
    tBtn.classList.remove('spin');
    void tBtn.offsetWidth;
    tBtn.classList.add('spin');
  }
  try { localStorage.setItem('simventa-theme', dark ? 'dark' : 'light'); } catch (e) {}
};
try {
  if (localStorage.getItem('sidebar-collapsed') === '1') $('#side').classList.add('collapsed');
  if (localStorage.getItem('simventa-theme') === 'dark') applyTheme(true);
} catch (e) {
  toast('Status tampilan sebelumnya tidak dapat dibaca dari peramban ini.');
}
$('#theme').onclick = () => applyTheme(!dark);
$('#logout').onclick = () => { auth.signOut().then(() => { localStorage.removeItem(KEY); window.location.replace('login.html'); }); };
render();
if (firstUse) window.cloudDb.sync(db, syncFailed);
}
})();
