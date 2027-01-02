/** Share a subscription pattern across vehicle and character cards. Each
 * cache owns its subscribers so the same key cannot cross between them. */
export function createPortraitSubscriptions() {
  const listeners = new Map<string, Set<() => void>>();
  function subscribe(key: string, listener: () => void) {
    const group = listeners.get(key) ?? new Set<() => void>();
    if (!group.size) listeners.set(key, group);
    group.add(listener);
    return () => {
      if (group.delete(listener) && !group.size) listeners.delete(key);
    };
  }
  function notify(key: string) {
    listeners.get(key)?.forEach(listener => listener());
  }
  return { subscribe, notify };
}
