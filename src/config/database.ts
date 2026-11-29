import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import Database from "better-sqlite3";

export type SqliteDatabase = Database.Database;

export const DEFAULT_DATABASE_PATH = resolve(process.cwd(), "data", "business.db");

/** Allows deployments to relocate the SQLite file without touching code. */
export function getDatabasePath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  return configured ? resolve(configured) : DEFAULT_DATABASE_PATH;
}

/**
 * Finds schema.sql both from TypeScript sources and from compiled output.
 * The build step copies the SQL file next to dist/config/database.js.
 */
export function loadSchema(): string {
  const candidates = [
    resolve(__dirname, "../database/schema.sql"),
    resolve(process.cwd(), "src/database/schema.sql"),
  ];

  for (const candidate of new Set(candidates)) {
    try {
      return readFileSync(candidate, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
  }

  throw new Error(
    "Database schema is missing. Expected src/database/schema.sql (or dist/database/schema.sql in a build).",
  );
}

/** Creates (or opens) a database, enables foreign keys, and applies the schema. */
export function createDatabase(filename: string = getDatabasePath()): SqliteDatabase {
  if (filename !== ":memory:") {
    mkdirSync(dirname(filename), { recursive: true });
  }

  const db = new Database(filename);
  db.pragma("foreign_keys = ON");
  db.exec(loadSchema());
  return db;
}

let sharedDatabase: SqliteDatabase | undefined;

/** Lazily initialized so unrelated startup paths do not open a database file. */
export function getDatabase(): SqliteDatabase {
  sharedDatabase ??= createDatabase();
  return sharedDatabase;
}

export function closeDatabase(): void {
  sharedDatabase?.close();
  sharedDatabase = undefined;
}
