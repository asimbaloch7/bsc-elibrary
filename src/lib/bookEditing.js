import {inventory} from './libraryLogic.js';

export function bookFields(p){
 const title=p.title.trim(),author=p.author.trim();
 if(!title||!author||!p.category)throw Error('Title, author and category are required.');
 if(title.length>250||author.length>200||String(p.category).length>100||String(p.description||'').length>10000)throw Error('Book details exceed the allowed length.');
 return {title,author,isbn:p.isbn.trim(),category:p.category,description:p.description.trim()};
}

// Only save fields the editor actually changed; unrelated concurrent edits and
// circulation updates must not be overwritten by a stale form.
export function planBookEdit(id,p,original){
 const metadata=bookFields(p),total=Number(p.totalCopies);
 if(!Number.isInteger(total)||total<0||total>10000)throw Error('Invalid stock or total below outstanding loans.');
 const known=original?.id===id;
 if(known&&original.archived)throw Error('Book not found.');
 const changes=known?Object.fromEntries(Object.entries(metadata).filter(([key,value])=>value!==(original[key]??''))):metadata;
 const stockChanged=!known||total!==Number(original.totalCopies);
 const legacyCover=known&&original.coverImageUrl?.startsWith('data:image/jpeg;base64,');
 return {changes,total,stockChanged,coverChanged:Boolean(p.coverChanged),
  transactional:!known||stockChanged||Boolean(p.coverChanged)||Boolean(legacyCover)};
}

// Stock changes must be based on the latest loan counts, not the form snapshot.
export function bookTransactionPatch(plan,current){
 if(!current||current.archived)throw Error('Book not found.');
 return {...plan.changes,...(plan.stockChanged?inventory(plan.total,current):{})};
}

// The small, injectable write router also allows network-call regression tests.
export async function saveBookEdit(plan,{writeMetadata,writeTransaction}){
 if(plan.transactional)return writeTransaction(plan);
 if(Object.keys(plan.changes).length)return writeMetadata(plan.changes);
}
