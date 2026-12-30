'use strict';

// Login dan koneksi database (Supabase). Publishable key aman dipasang di situs karena tabel dilindungi RLS.
(() => {
  const client = window.supabase.createClient(
    'https://wvlplfcxotbjsikmrycf.supabase.co',
    'sb_publishable_oW83TRKLavlE0SbJNwRKFw_0KeSrQT5'
  );
  window.cloudAuth = Object.freeze({
    client,
    async session() { return (await client.auth.getSession()).data.session; },
    async signIn(email, password) { return (await client.auth.signInWithPassword({email: email.trim(), password})).error; },
    signOut() { return client.auth.signOut(); }
  });
})();
