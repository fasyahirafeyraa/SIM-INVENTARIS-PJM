g(() => {
  const dialog = document.createElement('dialog');
  dialog.innerHTML = `<h3>Pindai QR</h3>
    <video playsinline muted style="width:100%;max-width:360px;background:#000;border-radius:10px"></video>
    <p class="pesan">Arahkan stiker ke kamera.</p>
    <form><input name="kode" placeholder="Atau ketik kode aset" required> <button>Cari</button></form>
    <p><button type="button" class="tutup">Tutup</button></p>`;
  document.body.append(dialog);
  const video = dialog.querySelector('video'), pesan = dialog.querySelector('.pesan');
  let stream = null, sesi = 0;

  function matikan() { sesi++; stream?.getTracks().forEach(t => t.stop()); stream = null; }

  function ditemukan(kode) {
    dialog.close();
    // Sesuaikan bagian ini jika nama fungsi detail Anda berbeda
    if (typeof find === 'function' && typeof detail === 'function' && find(kode)) detail(kode);
    else alert('Kode terbaca: ' + kode + ' (detail aset tidak ditemukan)');
  }

  async function buka() {
    matikan();
    const ini = sesi;
    pesan.textContent = 'Arahkan stiker ke kamera.';
    dialog.showModal();
    try {
      const s = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment'}});
      if (ini !== sesi) return s.getTracks().forEach(t => t.stop());
      stream = video.srcObject = s;
      await video.play();
    } catch (e) { pesan.textContent = 'Kamera tidak dapat dibuka. Ketik kode aset.'; return; }
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', {willReadFrequently: true});
    (function baca() {
      if (ini !== sesi) return;
      if (video.videoWidth) {
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);
        const hasil = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
        if (hasil && hasil.data) return ditemukan(hasil.data);
      }
      setTimeout(baca, 250);
    })();
  }

  dialog.addEventListener('close', matikan);
  dialog.querySelector('.tutup').onclick = () => dialog.close();
  dialog.querySelector('form').onsubmit = e => { e.preventDefault(); ditemukan(e.target.elements.kode.value.trim().toUpperCase()); };
  document.getElementById('tombolPindai').onclick = buka;
})();