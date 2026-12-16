// Never present a pending local write as a completed access change.
export function confirmedMemberRows(snapshot){
 if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return null;
 return snapshot.docs.map(s=>({...s.data(),id:s.id})).sort((a,b)=>(a.name||'').localeCompare(b.name||''));
}
