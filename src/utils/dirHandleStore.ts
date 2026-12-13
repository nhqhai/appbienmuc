// Lưu trữ handle thư mục xuất Excel gần nhất vào IndexedDB, để lần xuất file tiếp
// theo không phải chọn lại thư mục (chỉ cần đặt tên file).
// Dùng `any` cho các kiểu File System Access API vì lib.dom hiện tại của dự án
// chưa khai báo sẵn (ExportModal.tsx gốc cũng đang cast `window as any` cho lý do này).
// localStorage KHÔNG lưu được các handle này nên phải dùng IndexedDB.

const DB_NAME = 'appbienmuc-store';
const STORE_NAME = 'handles';
const KEY = 'lastExportDir';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLastExportDir(handle: any): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(handle, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    console.warn('Không lưu được thư mục xuất file gần nhất:', e);
  }
}

export async function loadLastExportDir(): Promise<any | null> {
  try {
    const db = await openDB();
    const handle = await new Promise<any | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    return handle;
  } catch {
    return null;
  }
}

// ===== Thư mục lưu THỨ 2 (lưu song song 2 nơi, vd ổ A và ổ B) =====
const KEY2 = 'secondExportDir';

export async function saveSecondExportDir(handle: any): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(handle, KEY2);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    console.warn('Không lưu được thư mục xuất thứ 2:', e);
  }
}

export async function loadSecondExportDir(): Promise<any | null> {
  try {
    const db = await openDB();
    return await new Promise<any | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(KEY2);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function clearSecondExportDir(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(KEY2);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch { /* ignore */ }
}
