-- Elen Sheets: stockage persistant JSONB (une seule instance applicative).
CREATE TABLE IF NOT EXISTS elen_sheets_state (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  state JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
