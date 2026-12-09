export const UNCATEGORIZED='Uncategorized';
const key=s=>String(s).trim().toLowerCase();
export function categoryRows(defaults,legacy,overrides){
 const map=new Map([...defaults,...legacy].filter(s=>typeof s==='string'&&s.trim()&&s!==UNCATEGORIZED).map(value=>[value,{value,name:value,archived:false}]));
 for(const r of overrides||[])if(r&&typeof r.value==='string'&&r.value!==UNCATEGORIZED&&typeof r.name==='string')map.set(r.value,r);
 return [...map.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
export function categoryLabel(rows,value){if(value===UNCATEGORIZED)return UNCATEGORIZED;const row=rows.find(r=>r.value===value);return row&&!row.archived?row.name:UNCATEGORIZED;}
export function activeCategoryValue(rows,value){return rows.some(r=>r.value===value&&!r.archived)?value:UNCATEGORIZED;}
export function changeCategory(rows,overrides,action){
 const {type,value}=action;const current=rows.find(r=>r.value===value);
 if(value===UNCATEGORIZED)throw Error('Uncategorized is reserved.');
 if(type!=='add'&&!current)throw Error('Category no longer exists.');
 if(type==='add'&&current)throw Error('Category already exists.');
 let name=type==='add'||type==='rename'?String(action.name||'').trim():current.name;
 if(!name||name.length>100)throw Error('Enter a category name up to 100 characters.');
 if(key(name)===key(UNCATEGORIZED))throw Error('Uncategorized is reserved.');
 if(['add','rename','restore'].includes(type)&&rows.some(r=>r.value!==value&&!r.archived&&key(r.name)===key(name)))throw Error('That category name already exists.');
 if(!['add','rename','delete','restore'].includes(type))throw Error('Invalid category operation.');
 const archived=type==='delete'?true:type==='restore'||type==='add'?false:current.archived;
 const next=[...(overrides||[]).filter(r=>r.value!==value),{value,name,archived}];
 if(next.length>300)throw Error('Category limit reached (300 changes or custom categories).');
 return next;
}
