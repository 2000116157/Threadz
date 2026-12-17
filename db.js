const DB_NAME = "threadz-wardrobe";
const DB_VERSION = 2;
const STORE_NAMES = ["items", "outfits", "planner", "ratings"];

let connection;

export function openDB() {
  if (connection) return connection;
  connection = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      for (const name of STORE_NAMES) {
        if (!database.objectStoreNames.contains(name)) {
          database.createObjectStore(name, { keyPath: "id" });
        }
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => {
      connection = undefined;
      reject(request.error ?? new Error("Could not open your browser wardrobe."));
    };
    request.onblocked = () => reject(new Error("Close other THREADZ tabs to update your wardrobe."));
  });
  return connection;
}

export async function getAll(store) {
  const database = await openDB();
  return new Promise((resolve, reject) => {
    const request = database.transaction(store, "readonly").objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error(`Could not read ${store}.`));
  });
}

export async function put(store, value) {
  const database = await openDB();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(store, "readwrite");
    transaction.objectStore(store).put(value);
    transaction.oncomplete = () => resolve(value);
    transaction.onerror = () => reject(transaction.error ?? new Error(`Could not save to ${store}.`));
    transaction.onabort = () => reject(transaction.error ?? new Error(`Saving to ${store} was interrupted.`));
  });
}

export async function putMany(store, values) {
  const database = await openDB();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(store, "readwrite");
    const objectStore = transaction.objectStore(store);
    for (const value of values) objectStore.put(value);
    transaction.oncomplete = () => resolve(values);
    transaction.onerror = () => reject(transaction.error ?? new Error(`Could not save to ${store}.`));
    transaction.onabort = () => reject(transaction.error ?? new Error(`Saving to ${store} was interrupted.`));
  });
}

export async function remove(store, id) {
  const database = await openDB();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(store, "readwrite");
    transaction.objectStore(store).delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error(`Could not update ${store}.`));
    transaction.onabort = () => reject(transaction.error ?? new Error(`Updating ${store} was interrupted.`));
  });
}

export async function replaceAll(data) {
  const database = await openDB();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAMES, "readwrite");
    for (const store of STORE_NAMES) {
      const objectStore = transaction.objectStore(store);
      objectStore.clear();
      for (const value of data[store] ?? []) objectStore.put(value);
    }
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not restore this backup."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Restoring this backup was interrupted."));
  });
}