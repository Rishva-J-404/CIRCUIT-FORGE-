import { openDB, IDBPDatabase } from 'idb';
import { CircuitDocument } from '@/core/types';

const DB_NAME = 'circuitforge-db';
const DB_VERSION = 1;
const STORE_CIRCUITS = 'circuits';
const STORE_META = 'meta';

export interface SavedCircuitSummary {
  id: string;
  name: string;
  updatedAt: number;
  componentCount: number;
}

let dbPromise: Promise<IDBPDatabase> | null = null;
const memoryFallback = new Map<string, CircuitDocument>();
let memoryActiveId: string | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_CIRCUITS)) {
          db.createObjectStore(STORE_CIRCUITS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META);
        }
      }
    });
  }
  return dbPromise;
}

export async function saveWorkspaceCircuit(doc: CircuitDocument): Promise<void> {
  const copy = structuredClone(doc);
  if (!hasIndexedDb()) {
    memoryFallback.set(copy.id, copy);
    memoryActiveId = copy.id;
    return;
  }
  const db = await getDb();
  await db.put(STORE_CIRCUITS, copy);
  await db.put(STORE_META, copy.id, 'activeCircuitId');
}

export async function listWorkspaceCircuits(): Promise<SavedCircuitSummary[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryFallback.values())
      .map((d) => ({ id: d.id, name: d.name, updatedAt: d.updatedAt, componentCount: d.components.length }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }
  const db = await getDb();
  const all = (await db.getAll(STORE_CIRCUITS)) as CircuitDocument[];
  return all
    .map((d) => ({ id: d.id, name: d.name, updatedAt: d.updatedAt, componentCount: d.components.length }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadWorkspaceCircuit(id: string): Promise<CircuitDocument | null> {
  if (!hasIndexedDb()) {
    return memoryFallback.get(id) ?? null;
  }
  const db = await getDb();
  return ((await db.get(STORE_CIRCUITS, id)) as CircuitDocument | undefined) ?? null;
}

export async function loadLastActiveWorkspaceCircuit(): Promise<CircuitDocument | null> {
  if (!hasIndexedDb()) {
    return memoryActiveId ? memoryFallback.get(memoryActiveId) ?? null : null;
  }
  const db = await getDb();
  const activeId = (await db.get(STORE_META, 'activeCircuitId')) as string | undefined;
  if (!activeId) return null;
  return loadWorkspaceCircuit(activeId);
}

export async function deleteWorkspaceCircuit(id: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryFallback.delete(id);
    if (memoryActiveId === id) memoryActiveId = null;
    return;
  }
  const db = await getDb();
  await db.delete(STORE_CIRCUITS, id);
}
