// Session-local in-flight registry. No result cache: explicit refreshes and
// post-mutation reads always start with current server data.
export function createReadRegistry() {
  const pending = new Map();
  return {
    read(parts, load) {
      const key = JSON.stringify(parts);
      if (pending.has(key)) return pending.get(key);
      const promise = Promise.resolve().then(load).finally(() => {
        if (pending.get(key) === promise) pending.delete(key);
      });
      pending.set(key, promise);
      return promise;
    },
    clear() { pending.clear(); },
  };
}
