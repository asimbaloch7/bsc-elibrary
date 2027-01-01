import {inventory} from './libraryLogic.js';
import {isValidIsbn,sameBookIdentity} from './bookIdentity.js';

export function bookFields(p){
 const title=String(p.title??'').trim(),author=String(p.author??'').trim();
 const category=String(p.category??'').trim(),isbn=String(p.isbn??'').trim(),description=String(p.description??'').trim();
 if(!title||!author||!category)throw Error('Title, author and category are required.');
 if(title.length>250||author.length>200||category.length>100||isbn.length>32||description.length>10000)throw Error('Book details exceed the allowed length.');
 return {title,author,isbn,category,description};
}

export function validateBookInput(p,{creating=false,original=null}={}){
 const metadata=bookFields(p);
 const total=Number(p.totalCopies);
 if(String(p.totalCopies??'').trim()===''||!Number.isInteger(total)||total<(creating?1:0)||total>10000)throw Error(creating?'Enter a whole number of copies between 1 and 10,000.':'Invalid stock: enter a whole number of copies between 0 and 10,000.');
 // Permit an unchanged old ISBN, including legacy placeholder numbers; new
 // or corrected ISBNs must be legitimate ISBN-10 or ISBN-13 values.
 if((creating||metadata.isbn!==String(original?.isbn??'').trim())&&!isValidIsbn(metadata.isbn))throw Error('Enter a valid ISBN-10 or ISBN-13, or leave ISBN blank.');
 return {metadata,total};
}

// Only save fields the editor actually changed; unrelated concurrent edits and
// circulation updates must not be overwritten by a stale form.
export function planBookEdit(id,p,original){
 const known=original?.id===id;
 const {metadata,total}=validateBookInput(p,{original:known?original:null});
 // Don't rewrite unchanged legacy values just because the editor trims them.
 if(known&&metadata.isbn===String(original.isbn??'').trim())metadata.isbn=original.isbn??'';
 if(known&&original.archived)throw Error('Book not found.');
 const identityChanged=!known||!sameBookIdentity(metadata,original);
 const changes=known?Object.fromEntries(Object.entries(metadata).filter(([key,value])=>value!==(original[key]??''))):metadata;
 const stockChanged=!known||total!==Number(original.totalCopies);
 const legacyCover=known&&original.coverImageUrl?.startsWith('data:image/jpeg;base64,');
 return {changes,total,stockChanged,identityChanged,coverChanged:Boolean(p.coverChanged),
  transactional:identityChanged||stockChanged||Boolean(p.coverChanged)||Boolean(legacyCover)};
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
