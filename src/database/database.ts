/**
 * Backwards-compatible re-export.
 * Database configuration now lives in src/config/database.ts; this module
 * remains so existing imports (and older tests) keep working unchanged.
 */
export {
  DEFAULT_DATABASE_PATH,
  closeDatabase,
  createDatabase,
  getDatabase,
  getDatabasePath,
  loadSchema,
  type SqliteDatabase,
} from "../config/database";
