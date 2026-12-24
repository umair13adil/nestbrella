import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Db, Row } from "../../relay-core/src/index.ts";

export interface Storage {
  open(circleId: string, create: boolean): { db: Db; close(): void } | undefined;
  circles(): string[];
}

/** One SQLite file per circle, so a community can back up, move or delete one circle alone. */
export function fileStorage(dir: string): Storage {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Circle ids are case-sensitive and some file systems are not, so the name is hex.
  const path = (circleId: string) => join(dir, `${Buffer.from(circleId).toString("hex")}.sqlite`);
  return {
    open(circleId, create) {
      if (!create && !existsSync(path(circleId))) return undefined;
      return openDatabase(path(circleId));
    },
    circles: () => readdirSync(dir).filter((f) => f.endsWith(".sqlite")).map((f) => Buffer.from(f.slice(0, -7), "hex").toString()),
  };
}

export function openDatabase(path: string): { db: Db; close(): void } | undefined {
  const sqlite = new DatabaseSync(path);
  // secure_delete overwrites removed rows, so deleted messages do not linger in the file.
  sqlite.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA secure_delete = ON;");
  const db: Db = {
    run: (sql, ...params) => { sqlite.prepare(sql).run(...params); },
    rows: (sql, ...params) => sqlite.prepare(sql).iterate(...params) as Iterable<Row>,
    transaction(fn) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const result = fn();
        sqlite.exec("COMMIT");
        return result;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };
  return { db, close: () => sqlite.close() };
}
