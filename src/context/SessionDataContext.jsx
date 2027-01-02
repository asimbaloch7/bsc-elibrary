import { useEffect, useState } from 'react';
import { createLiveQueryStore } from '../lib/liveQueryStore.js';
import {createCoverLoader} from '../lib/coverLoader.js';
import {getCover} from '../services/books';
import { SessionDataContext } from './sessionData.js';

// Mount only inside the approved-member route, keyed by account and role.
export function SessionDataProvider({ children }) {
  const [store] = useState(()=>Object.assign(createLiveQueryStore(), { acquireCover:createCoverLoader(getCover) }));
  useEffect(() => () => {store.clear();store.acquireCover.clear();}, [store]);
  return <SessionDataContext.Provider value={store}>{children}</SessionDataContext.Provider>;
}
