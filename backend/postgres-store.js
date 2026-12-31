/* Elen Sheets — stockage PostgreSQL/Neon.
 * L'API métier conserve son modèle mémoire existant ; les snapshots sont
 * persistés atomiquement dans une ligne JSONB. Une seule instance web active
 * est recommandée tant que le modèle mémoire n'est pas distribué.
 */
'use strict';

const EMPTY_DB = () => ({
  users: [], sessions: {}, documents: [], shares: [],
  favorites: {}, comments: [], versions: [], activity: [], shareLinks: {}
});

async function createPostgresStore(databaseUrl) {
  if (!databaseUrl) throw new Error('DATABASE_URL est requis pour PostgreSQL.');
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(databaseUrl);
  await sql.query(`
    CREATE TABLE IF NOT EXISTS elen_sheets_state (
      state_key TEXT PRIMARY KEY,
      payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  const rows = await sql.query(
    'SELECT payload FROM elen_sheets_state WHERE state_key = $1',
    ['primary']
  );
  let db = Object.assign(EMPTY_DB(), rows[0]?.payload || {});
  let timer = null;
  let writeChain = Promise.resolve();
  let closed = false;

  async function persistNow() {
    const snapshot = JSON.stringify(db);
    writeChain = writeChain.then(() => sql.query(
      `INSERT INTO elen_sheets_state (state_key, payload, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (state_key) DO UPDATE
       SET payload = EXCLUDED.payload, updated_at = NOW()`,
      ['primary', snapshot]
    ));
    return writeChain;
  }

  function save() {
    if (closed || timer) return;
    timer = setTimeout(() => {
      timer = null;
      persistNow().catch((error) => console.error('[elen] sauvegarde Neon impossible :', error.message));
    }, 60);
    timer.unref?.();
  }

  async function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    await persistNow();
    await writeChain;
  }

  return {
    get db() { return db; },
    save,
    flush,
    dataDir: null,
    storage: 'neon-postgresql',
    close: async () => { if (closed) return; await flush(); closed = true; }
  };
}

module.exports = { createPostgresStore };
