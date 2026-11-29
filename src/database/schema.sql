-- SQLite schema for the business AI assistant.
-- Loaded by src/config/database.ts whenever a database connection is created.
-- All statements are idempotent so repeated starts and seed runs are safe.

CREATE TABLE IF NOT EXISTS businesses (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT NOT NULL,
  status      TEXT NOT NULL,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id           TEXT PRIMARY KEY,
  business_id  TEXT NOT NULL,
  name         TEXT NOT NULL,
  description  TEXT NOT NULL,
  price        INTEGER NOT NULL,
  currency     TEXT NOT NULL,
  availability TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS faqs (
  id          TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  question    TEXT NOT NULL,
  answer      TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_products_business_id ON products(business_id);
CREATE INDEX IF NOT EXISTS idx_faqs_business_id ON faqs(business_id);

-- Owner escalations (Step 5). Every row is scoped to one business.
CREATE TABLE IF NOT EXISTS escalations (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT NOT NULL,
  customer_identifier TEXT,
  question            TEXT NOT NULL,
  status              TEXT NOT NULL CHECK (status IN ('pending', 'resolved')),
  notification_status TEXT NOT NULL CHECK (notification_status IN ('pending', 'sent', 'failed')),
  created_at          TEXT NOT NULL,
  notified_at         TEXT,
  resolved_at         TEXT,
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_escalations_business_id ON escalations(business_id);
CREATE INDEX IF NOT EXISTS idx_escalations_status ON escalations(status);
CREATE INDEX IF NOT EXISTS idx_escalations_notification_status ON escalations(notification_status);
CREATE INDEX IF NOT EXISTS idx_escalations_business_created ON escalations(business_id, created_at);
