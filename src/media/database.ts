const DATABASE = 'dsh-background.media';
const IMAGES = 'images';

export function imageKey(source: string, thumbnail: boolean): string {
  return thumbnail ? `${source}#thumbnail` : source;
}

function open(factory: IDBFactory, disconnected: () => void): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DATABASE, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(IMAGES);
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Media database upgrade blocked'));
    };
    request.onsuccess = () => {
      const db = request.result;
      // An open request cannot be cancelled after reporting a blocked upgrade.
      if (blocked) return db.close();
      db.onclose = disconnected;
      db.onversionchange = () => {
        db.close();
        disconnected();
      };
      resolve(db);
    };
  });
}

export function createImageDatabase(window: Window) {
  let connection: Promise<IDBDatabase> | undefined;
  let closed = false;

  function connect() {
    if (!connection) {
      const disconnect = () => { if (connection === pending) connection = undefined; };
      const pending = open(window.indexedDB, disconnect);
      connection = pending;
      pending.catch(disconnect);
    }
    return connection;
  }

  function close() {
    closed = true;
    connection?.then(db => db.close(), () => {});
    connection = undefined;
  }

  async function run<T>(operation: 'read' | 'add' | 'remove', issue: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    if (closed && operation !== 'remove') throw new Error('Media database closed');
    const db = await connect();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(IMAGES, operation === 'read' ? 'readonly' : 'readwrite');
      transaction.onabort = () => reject(transaction.error ?? new Error('Media transaction aborted'));
      try {
        const request = issue(transaction.objectStore(IMAGES));
        // Request success alone does not guarantee a write survived the quota check.
        transaction.oncomplete = () => resolve(request.result);
      } catch (error) {
        transaction.abort();
        reject(error);
      }
    });
  }

  async function remove(source: string) {
    try {
      await run('remove', store => {
        store.delete(imageKey(source, true));
        return store.delete(source);
      });
    } finally {
      // Configuration rollback may finish after the application has been disposed.
      if (closed) close();
    }
  }

  return {
    async add(original: Blob, thumbnail?: Blob): Promise<string> {
      const id = window.crypto.getRandomValues(new Uint32Array(4)).join('-');
      const source = `idb://${id}`;
      await run('add', store => {
        if (closed) throw new Error('Media database closed');
        if (thumbnail) store.add(thumbnail, imageKey(source, true));
        return store.add(original, source);
      });
      if (closed) {
        await remove(source);
        throw new Error('Media database closed');
      }
      return source;
    },
    async read(source: string, thumbnail = false): Promise<Blob> {
      const get = (key: string) => run<Blob | undefined>('read', store => store.get(key));
      const preview = thumbnail ? await get(imageKey(source, true)) : undefined;
      const blob = preview ?? await get(source);
      if (!blob) throw new Error(`Missing local image: ${source}`);
      return blob;
    },
    remove,
    close,
  };
}
