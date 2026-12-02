// IndexedDB Memory Image Store + Client-Side Canvas Compressor
// Keeps localStorage tiny while supporting hundreds of mnemonic images offline.

window.ImageDB = (function () {
  const DB_NAME = "ielts_vocabdeck_images_v1";
  const STORE_NAME = "card_images";
  let dbPromise = null;
  const memoryCache = new Map(); // cardId -> dataUrl

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function initCache() {
    try {
      const db = await openDB();
      if (!db) return;
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) {
            memoryCache.set(cursor.key, cursor.value);
            cursor.continue();
          } else {
            resolve();
          }
        };
        req.onerror = () => resolve();
      });
    } catch {
      // Fallback gracefully if IndexedDB is unavailable
    }
  }

  function getCachedImage(cardId) {
    return memoryCache.get(cardId) || null;
  }

  async function saveImage(cardId, dataUrl) {
    memoryCache.set(cardId, dataUrl);
    try {
      const db = await openDB();
      if (!db) return;
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(dataUrl, cardId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {
      console.warn("IndexedDB save failed:", e);
    }
  }

  async function deleteImage(cardId) {
    memoryCache.delete(cardId);
    try {
      const db = await openDB();
      if (!db) return;
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(cardId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // ignore
    }
  }

  async function clearAll() {
    memoryCache.clear();
    try {
      const db = await openDB();
      if (!db) return;
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // ignore
    }
  }

  // Compress uploaded File to lightweight JPEG dataURL (max width 640px, quality 0.78)
  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxW = 640;
          const maxH = 480;
          let w = img.width;
          let h = img.height;
          if (w > maxW) {
            h = Math.round((h * maxW) / w);
            w = maxW;
          }
          if (h > maxH) {
            w = Math.round((w * maxH) / h);
            h = maxH;
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.78));
        };
        img.onerror = () => reject(new Error("圖片讀取失敗"));
        img.src = reader.result;
      };
      reader.onerror = () => reject(new Error("檔案讀取失敗"));
      reader.readAsDataURL(file);
    });
  }

  return {
    initCache,
    getCachedImage,
    saveImage,
    deleteImage,
    clearAll,
    compressImageFile
  };
})();
