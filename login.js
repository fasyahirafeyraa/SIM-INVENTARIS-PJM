'use strict';

const form = document.querySelector('.login-form');
const emailInput = document.querySelector('#email');
const passwordInput = document.querySelector('#password');
const rememberInput = document.querySelector('[name="remember"]');
const errorMessage = document.querySelector('#login-error');

if (window.demoAuth.isAuthenticated()) {
  window.location.replace('index.html');
}

form.addEventListener('submit', event => {
  event.preventDefault();
  errorMessage.hidden = true;

  if (!form.reportValidity()) return;

  try {
    const signedIn = window.demoAuth.signIn(emailInput.value, passwordInput.value, rememberInput.checked);
    if (!signedIn) {
      errorMessage.textContent = 'Email atau kata sandi tidak sesuai.';
      errorMessage.hidden = false;
      passwordInput.value = '';
      passwordInput.focus();
      return;
    }
    window.location.replace('index.html');
  } catch (error) {
    errorMessage.textContent = 'Status login tidak dapat disimpan di browser ini.';
    errorMessage.hidden = false;
    console.error('Gagal menyimpan sesi demo:', error);
  }
});
