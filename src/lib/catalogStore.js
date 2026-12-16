// Bound initial data transfer, then upgrade to the full live catalog only
// when global search, filters, additional pages, or a staff screen need it.
export const CATALOG_PAGE_SIZE=24;
export const CATALOG_PREVIEW_LIMIT=33;
const initial={books:[],loading:true,complete:false,error:null};
export function createCatalogStore(watch){
 let snapshot=initial,stop=null,mode=null,generation=0;
 const listeners=new Set();
 function publish(next){snapshot=next;for(const listener of listeners)listener();}
 function start(nextMode){
  if(mode==='full'||mode===nextMode)return;
  const version=++generation;
  stop?.();mode=nextMode;
  // Keep already loaded titles visible while the full query is loading.
  if(snapshot.error)publish(initial);
  const unsubscribe=watch((books,{complete=nextMode==='full'}={})=>{
   if(version!==generation)return;
   publish({books,loading:false,complete,error:null});
   // Archived titles can fill the preview. Don't mistake that for an empty catalog.
   if(nextMode==='preview'&&!complete&&books.filter(b=>!b.archived).length<CATALOG_PAGE_SIZE)start('full');
  },error=>{if(version===generation)publish({books:[],loading:false,complete:false,error});},
  nextMode==='preview'?CATALOG_PREVIEW_LIMIT:null);
  if(version===generation)stop=unsubscribe;else unsubscribe();
 }
 function reset(){
  generation++;mode=null;stop?.();stop=null;publish(initial);
 }
 function observe(listener){listeners.add(listener);return ()=>listeners.delete(listener);}
 function subscribe(listener,full){const off=observe(listener);start(full?'full':'preview');return off;}
 return {
  getSnapshot:()=>snapshot,
  observe,
  subscribe:listener=>subscribe(listener,true),
  subscribePreview:listener=>subscribe(listener,false),
  retry(){const previous=mode||'preview';reset();if(listeners.size)start(previous);},
  dispose(){reset();}
 };
}
