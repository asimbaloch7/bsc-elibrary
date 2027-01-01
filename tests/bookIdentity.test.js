import test from 'node:test';
import assert from 'node:assert/strict';
import {bookIdentityKeys,findBookDuplicate,assertNoBookDuplicate,DuplicateBookError,isValidIsbn,reserveBookIdentity,sameBookIdentity} from '../src/lib/bookIdentity.js';
import {validateBookInput,planBookEdit} from '../src/lib/bookEditing.js';

const book={id:'existing',title:'Colonies and Revolution',author:'David C. King',category:'History',isbn:'',description:'',totalCopies:1};
const withIsbn={...book,isbn:'0-306-40615-2'};

test('catalog catches identical titles despite case and whitespace, but allows different authors',()=>{
 const variant={...book,title:'  COLONIES  AND\tREVOLUTION ',author:' david c. king '};
 assert.equal(findBookDuplicate([book],variant),book);
 assert.equal(findBookDuplicate([book],{...variant,author:'Different author'}),null);
 assert.equal(findBookDuplicate([book],variant,book.id),null);
 assert.throws(()=>assertNoBookDuplicate([book],variant),DuplicateBookError);
 assert(sameBookIdentity(book,variant));
});

test('ISBN-10 and ISBN-13 of the same edition conflict even with different metadata',async()=>{
 const variant={...withIsbn,title:'Different title',author:'Other author',isbn:'978-0-306-40615-7'};
 assert.equal(findBookDuplicate([withIsbn],variant),withIsbn);
 assert.equal((await bookIdentityKeys(withIsbn))[1],(await bookIdentityKeys(variant))[1]);
 assert.deepEqual(await bookIdentityKeys(book),await bookIdentityKeys({...book,title:'  COLONIES   and REVOLUTION ',author:'DAVID C. KING'}));
});

test('archived records are still duplicates; active match wins',()=>{
 const archived={...book,id:'archived',archived:true};
 assert.equal(findBookDuplicate([archived],book),archived);
 assert.equal(findBookDuplicate([archived,book],book),book);
 assert.throws(()=>assertNoBookDuplicate([archived],book),/Restore/);
});

test('new metadata, stock and ISBN validation reject empty or invalid values',()=>{
 for(const isbn of ['','0-306-40615-2','9780306406157','0-8044-2957-X'])assert(isValidIsbn(isbn));
 for(const isbn of ['---','1234','9780306406158','0306406153','1234567890'])assert(!isValidIsbn(isbn));
 for(const field of ['title','author','category'])assert.throws(()=>validateBookInput({...book,[field]:'   '},{creating:true}),/required/);
 for(const totalCopies of ['',0,-1,1.5,10001,NaN,Infinity])assert.throws(()=>validateBookInput({...book,totalCopies},{creating:true}),/whole number/);
 assert.throws(()=>validateBookInput({...book,isbn:'1234'},{creating:true}),/valid ISBN/);
 assert.throws(()=>validateBookInput({...book,title:'x'.repeat(251)},{creating:true}),/length/);
 assert.throws(()=>validateBookInput({...book,description:'x'.repeat(10001)},{creating:true}),/length/);
 assert.equal(validateBookInput({...book,title:'  title  ',totalCopies:'3'},{creating:true}).metadata.title,'title');
 assert.equal(validateBookInput({...book,totalCopies:0}).total,0);
});

test('legacy invalid ISBN can remain unchanged, but new invalid ISBN is rejected',()=>{
 const legacy={...book,isbn:'unknown'};
 assert.doesNotThrow(()=>planBookEdit(book.id,{...legacy,description:'New'},legacy));
 assert.throws(()=>planBookEdit(book.id,{...legacy,isbn:'bad'},legacy),/valid ISBN/);
});

test('transaction locks reject a second writer and release only the renamed book’s keys',async()=>{
 const locks=new Map();
 const reserve=(id,previous,next)=>{
  let writing=false;
  return reserveBookIdentity({id,previous,next,
    read:async key=>{assert(!writing,'transaction read after write');return locks.get(key);},
    create:(key,owner)=>{writing=true;locks.set(key,owner);},
    remove:key=>{writing=true;locks.delete(key);}
  });
 };
 await reserve('first',null,withIsbn);
 await assert.rejects(reserve('second',null,{...withIsbn,title:'Other title'}),DuplicateBookError);
 await assert.rejects(reserve('second',null,book),DuplicateBookError);
 assert.equal(locks.size,2);
 // Restoring the same archived owner can reuse its reserved keys.
 await reserve('first',withIsbn,{...withIsbn,archived:false});
 const renamed={...withIsbn,title:'New title'};
 await reserve('first',withIsbn,renamed);
 const [oldTitle,isbn]=await bookIdentityKeys(withIsbn);
 assert(!locks.has(oldTitle));
 assert.equal(locks.get(isbn),'first');
 await reserve('second',null,book);
 assert.equal(locks.get(oldTitle),'second');
});
