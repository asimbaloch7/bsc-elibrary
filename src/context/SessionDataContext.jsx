import { useEffect, useState } from 'react';
import { createLiveQueryStore } from '../lib/liveQueryStore.js';
import { SessionDataContext } from './sessionData.js';

// Mount only inside the approved-member route, keyed by account and role.
export function SessionDataProvider({ children }) {
  const [store] = useState(createLiveQueryStore);
  useEffect(() => () => store.clear(), [store]);
  return <SessionDataContext.Provider value={store}>{children}</SessionDataContext.Provider>;
}
