import {useEffect,useRef,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {getCover} from '../services/books';
// Bounded in-memory LRU, isolated by authenticated UID and immutable cover version.
const cache=new Map(),pending=new Map();
function fetchCover(key,id,version){if(cache.has(key)){const value=cache.get(key);cache.delete(key);cache.set(key,value);return Promise.resolve(value);}if(pending.has(key))return pending.get(key);const request=getCover(id,version).then(url=>{if(url){cache.set(key,url);if(cache.size>48)cache.delete(cache.keys().next().value);}return url;}).finally(()=>pending.delete(key));pending.set(key,request);return request;}
export function useBookCover(book,{lazy=false}={}){
 const {user}=useAuth();const target=useRef(null);const [visible,setVisible]=useState(!lazy),[loaded,setLoaded]=useState(null);
 const id=book?.id,version=book?.coverVersion,uid=user?.uid,key=uid&&id&&version?JSON.stringify([uid,id,version]):'';
 useEffect(()=>{if(!lazy||visible||!target.current)return;if(typeof IntersectionObserver==='undefined'){setVisible(true);return;}const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:'180px'});observer.observe(target.current);return()=>observer.disconnect();},[lazy,visible,id]);
 useEffect(()=>{if(!key||!visible)return;let active=true;fetchCover(key,id,version).then(url=>{if(active)setLoaded({key,url});}).catch(()=>{if(active)setLoaded({key,url:''});});return()=>{active=false;};},[key,id,version,visible]);
 return {ref:target,url:book?.coverImageUrl||(loaded?.key===key?loaded.url:'')||''};
}
