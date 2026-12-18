import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {createServer} from 'vite';

test('actual member card displays effective status and protects inactive members from issue actions',async()=>{
 const server=await createServer({mode:'test',server:{middlewareMode:true,ws:false},appType:'custom'});
 try{
  const {MemberCard}=await server.ssrLoadModule('/src/components/MemberCard.jsx');
  const student={id:'test-student',name:'Test Student',email:'student-with-long-email@example.invalid',role:'student',status:'active'};
  const render=(row,isOwnerAdmin=true)=>renderToStaticMarkup(h(MemoryRouter,null,h(MemberCard,{row,userId:'staff',isOwnerAdmin,busy:false,historyBusy:false,onChange:()=>{},onHistory:()=>{}},h('button',null,'Suspend'))));
  const suspended={...student,suspendedUntil:{toMillis:()=>Date.now()+86400000}};
  const adminView=render(suspended);
  assert.match(adminView,/<option selected="">suspended<\/option>/);
  assert.match(adminView,/Suspended until/);
  assert.doesNotMatch(adminView,/Issue book/);
  const staffView=render(suspended,false);
  assert.match(staffView,/<span>suspended<\/span>/);
  assert.doesNotMatch(staffView,/<select/);
  const active=render({...student,suspendedUntil:{toMillis:()=>0}});
  assert.match(active,/<option selected="">active<\/option>/);
  assert.match(active,/Issue book/);
  assert.match(active,/member-card/);
  assert.doesNotMatch(active,/<table/);
 }finally{await server.close();}
});
