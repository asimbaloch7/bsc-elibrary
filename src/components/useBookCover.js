import {useEffect,useRef,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {useSessionCover} from '../context/sessionData.js';
export function useBookCover(book,{lazy=false}={}){
 const acquireCover=useSessionCover();
 const {user}=useAuth();const target=useRef(null);const [visible,setVisible]=useState(!lazy),[loaded,setLoaded]=useState(null);
 const id=book?.id,version=book?.coverVersion,uid=user?.uid,key=uid&&id&&version?JSON.stringify([uid,id,version]):'';
 useEffect(()=>{if(!lazy||visible||!target.current)return;if(typeof IntersectionObserver==='undefined'){setVisible(true);return;}const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:'180px'});observer.observe(target.current);return()=>observer.disconnect();},[lazy,visible,id]);
 useEffect(()=>{if(!key||!visible)return;let active=true;const request=acquireCover(key,id,version,{priority:!lazy});request.promise.then(url=>{if(active)setLoaded({key,url});}).catch(()=>{if(active)setLoaded({key,url:''});});return()=>{active=false;request.release();};},[acquireCover,key,id,version,visible,lazy]);
 return {ref:target,url:book?.coverImageUrl||(loaded?.key===key?loaded.url:'')||''};
}
