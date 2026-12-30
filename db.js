'use strict';

// Membaca dan menyimpan data ke Supabase. Hanya baris yang berubah yang dikirim.
(() => {
  const TABLES = [['categories', 'prefix'], ['assets', 'code'], ['reports', 'id'], ['checks', 'code']];
  let saved = {}, queue = Promise.resolve();

  const rows = db => ({
    categories: db.categories.map(({prefix, name, specs}) => ({prefix, name, specs})),
    assets: db.assets.map(a => ({code: a.code, name: a.name, cat: a.cat, unit: a.unit, loc: a.loc, pic: a.pic, status: a.status, next: a.next || null, specs: a.specs, photo: a.photo, note: a.note, archived: a.archived, history: a.history})),
    reports: db.reports.map(({id, date, code, reporter, issue, status, photo}) => ({id, date, code, reporter, issue, status, photo})),
    checks: Object.entries(db.checks).map(([code, c]) => ({code, found: c.found, date: c.date}))
  });
  const byKey = (list, key) => new Map(list.map(r => [String(r[key]), JSON.stringify(r)]));

  async function load() {
    const client = window.cloudAuth.client;
    const results = await Promise.all(TABLES.map(([t]) => client.from(t).select('*')));
    const failed = results.find(r => r.error);
    if (failed) throw failed.error;
    const [categories, assets, reports, checks] = results.map(r => r.data);
    const db = {
      categories,
      assets: assets.map(a => ({...a, next: a.next || '', specs: a.specs || {}, history: a.history || []})),
      reports: reports.sort((a, b) => b.id - a.id),
      checks: Object.fromEntries(checks.map(c => [c.code, {found: c.found, date: c.date}]))
    };
    const current = rows(db);
    TABLES.forEach(([t, key]) => { saved[t] = byKey(current[t], key); });
    return db;
  }

  async function push(data) {
    const client = window.cloudAuth.client;
    for (const [t, key] of TABLES) {
      const changed = data[t].filter(r => saved[t].get(String(r[key])) !== JSON.stringify(r));
      if (!changed.length) continue;
      const {error} = await client.from(t).upsert(changed);
      if (error) throw error;
      changed.forEach(r => saved[t].set(String(r[key]), JSON.stringify(r)));
    }
    for (const [t, key] of [...TABLES].reverse()) {
      const keys = new Set(data[t].map(r => String(r[key])));
      const removed = [...saved[t].keys()].filter(k => !keys.has(k));
      if (!removed.length) continue;
      const {error} = await client.from(t).delete().in(key, removed);
      if (error) throw error;
      removed.forEach(k => saved[t].delete(k));
    }
  }

  function sync(db, onError) {
    const data = JSON.parse(JSON.stringify(rows(db)));
    queue = queue.then(() => push(data)).catch(error => { console.error(error); onError(error); });
    return queue;
  }

  window.cloudDb = Object.freeze({load, sync});
})();
