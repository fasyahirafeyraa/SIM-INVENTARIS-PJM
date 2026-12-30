'use strict';

const form = document.querySelector('.login-form');
const emailInput = document.querySelector('#email');
const passwordInput = document.querySelector('#password');
const errorMessage = document.querySelector('#login-error');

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
