import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const json=name=>JSON.parse(readFileSync(new URL('../'+name,import.meta.url),'utf8'));
test('Firebase deploy uses the root rules and indexes',()=>{
 const config=json('firebase.json');assert.equal(config.firestore.rules,'firestore.rules');assert.equal(config.firestore.indexes,'firestore.indexes.json');
});
test('critical circulation and request composite indexes remain configured',()=>{
 const {indexes}=json('firestore.indexes.json');
 for(const [collectionGroup,fields] of [
 ['borrowRecords',[['studentId','ASCENDING'],['returnDate','DESCENDING']]],
 ['borrowRecords',[['studentId','ASCENDING'],['borrowDate','DESCENDING']]],
 ['borrowRecords',[['status','ASCENDING'],['borrowDate','DESCENDING']]],
 ['borrowRecords',[['status','ASCENDING'],['dueDate','ASCENDING']]],
 ['bookRequests',[['studentId','ASCENDING'],['requestedAt','DESCENDING']]],
 ['bookRequests',[['status','ASCENDING'],['requestedAt','ASCENDING']]]
 ]){
  assert(indexes.some(i=>i.collectionGroup===collectionGroup&&i.queryScope==='COLLECTION'&&fields.every(([fieldPath,order],n)=>i.fields[n]?.fieldPath===fieldPath&&i.fields[n]?.order===order)), 'Missing '+collectionGroup+' '+JSON.stringify(fields));
 }
});
