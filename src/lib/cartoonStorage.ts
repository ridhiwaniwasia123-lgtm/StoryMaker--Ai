import { CartoonProject } from "../types/cartoon";

// Dedicated IndexedDB database so existing StoryMaker AI stories & videos in storymaker_ai_db remain 100% untouched.
const DB_NAME = "storymaker_cartoons_db";
const DB_VERSION = 1;
const STORE_NAME = "cartoons";

function openCartoonDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("updatedAt", "updatedAt", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Could not open cartoons library."));
  });
}

export async function listCartoons(): Promise<CartoonProject[]> {
  try {
    const db = await openCartoonDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = (req.result as CartoonProject[]) || [];
        items.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return [];
  }
}

export async function saveCartoon(project: CartoonProject): Promise<void> {
  const db = await openCartoonDb();
  const payload: CartoonProject = { ...project, updatedAt: Date.now() };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(payload);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error("Could not save cartoon."));
    };
  });
}

export async function deleteCartoon(id: string): Promise<void> {
  const db = await openCartoonDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error("Could not delete cartoon."));
    };
  });
}
