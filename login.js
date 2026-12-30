'use strict';

const form = document.querySelector('.login-form');
const emailInput = document.querySelector('#email');
const passwordInput = document.querySelector('#password');
const errorMessage = document.querySelector('#login-error');
const togglePw = document.querySelector('#toggle-pw');

if (togglePw && passwordInput) {
  togglePw.addEventListener('click', () => {
    const show = passwordInput.type === 'password';
    passwordInput.type = show ? 'text' : 'password';
    togglePw.setAttribute('aria-label', show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
    togglePw.setAttribute('title', show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
    togglePw.innerHTML = show
      ? '<svg viewBox="0 0 24 24" fill="none"><path d="M3 3l18 18M10.6 10.6a2.5 2.5 0 0 0 2.8 2.8M9.9 5.2A9.8 9.8 0 0 1 12 5c6 0 9.5 7 9.5 7a16.8 16.8 0 0 1-3.1 4.1M6.3 6.3C3.9 8.2 2.5 12 2.5 12s3.5 7 9.5 7a9.7 9.7 0 0 0 4.3-1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="2.7" stroke="currentColor" stroke-width="1.7"/></svg>';
  });
}

window.cloudAuth.session().then(session => {
  if (session) window.location.replace('index.html');
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  errorMessage.hidden = true;
  if (!form.reportValidity()) return;
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  const error = await window.cloudAuth.signIn(emailInput.value, passwordInput.value);
  button.disabled = false;
  if (!error) return window.location.replace('index.html');
  errorMessage.textContent = error.code === 'invalid_credentials' ? 'Email atau kata sandi tidak sesuai.' : 'Tidak dapat masuk: ' + error.message;
  errorMessage.hidden = false;
});
