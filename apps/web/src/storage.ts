import type { OpenedEvent, Role } from "@nestbrella/circle";
import type { PersonalVault, VaultStore } from "@nestbrella/vault";

/** Circle data is kept apart from the vault, so leaving a circle can never touch the vault. */
export interface CircleLocal {
  role: Role;
  /** When the sample circle was last started. Its events are rebuilt from this time. */
  startedAt: number;
  /** Events made on this device, after the sample ones. */
  events: OpenedEvent[];
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("nestbrella", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("kv", mode);
      const req = work(tx.objectStore("kv"));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

const get = <T,>(key: string) => run<T | undefined>("readonly", (s) => s.get(key));
const put = (key: string, value: unknown) => run("readwrite", (s) => s.put(value, key)).then(() => undefined);
const drop = (key: string) => run("readwrite", (s) => s.delete(key)).then(() => undefined);

export const vaultStore: VaultStore = {
  load: () => get<PersonalVault>("vault"),
  save: (v) => put("vault", v),
  clear: () => drop("vault"),
};
export const circleStore = {
  load: () => get<CircleLocal>("circle"),
  save: (c: CircleLocal) => put("circle", c),
  clear: () => drop("circle"),
};
