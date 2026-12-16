// A single catalog listener per authenticated layout. Keep it alive across
// library routes so navigating back to the catalog doesn't fetch every title.
const initial={books:[],loading:true,error:null};
export function createCatalogStore(watch){
 let snapshot=initial,stop=null,started=false,generation=0;
 const listeners=new Set();
 function publish(next){snapshot=next;for(const listener of listeners)listener();}
 function start(){
  if(started)return;
  started=true;
  const version=++generation;
  stop=watch(books=>{if(version===generation)publish({books,loading:false,error:null});},
   error=>{if(version===generation)publish({books:[],loading:false,error});});
 }
 function reset(){
  generation++;started=false;stop?.();stop=null;publish(initial);
 }
 return {
  getSnapshot:()=>snapshot,
  subscribe(listener){listeners.add(listener);start();return ()=>listeners.delete(listener);},
  retry(){reset();if(listeners.size)start();},
  dispose(){reset();}
 };
}
