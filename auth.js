'use strict';

(() => {
  const KEY = 'sistem-aset-demo-auth';
  const EMAIL = 'admin@aset.local';
  const PASSWORD = 'AsetPusat2026!';

  function isAuthenticated() {
    return sessionStorage.getItem(KEY) === '1' || localStorage.getItem(KEY) === '1';
  }

  function signIn(email, password, remember) {
    if (email.trim().toLowerCase() !== EMAIL || password !== PASSWORD) return false;
    const storage = remember ? localStorage : sessionStorage;
    const otherStorage = remember ? sessionStorage : localStorage;
    otherStorage.removeItem(KEY);
    storage.setItem(KEY, '1');
    return true;
  }

  function signOut() {
    sessionStorage.removeItem(KEY);
    localStorage.removeItem(KEY);
  }

  window.demoAuth = Object.freeze({isAuthenticated, signIn, signOut});
})();
