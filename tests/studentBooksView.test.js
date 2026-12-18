import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {createServer} from 'vite';

test('student view uses mobile-safe loan and history cards and preserves all loan details', async()=>{
  const server=await createServer({mode:'test',server:{middlewareMode:true,ws:false},appType:'custom'});
  try {
    const {StudentBooksView}=await server.ssrLoadModule('/src/pages/StudentBooks.jsx');
    const loan={id:'active',bookId:'long',bookTitle:'VeryLongBookTitle'.repeat(15),status:'borrowed',effectiveStatus:'borrowed',
      readingPercent:37,borrowDate:new Date('2026-12-18T12:00:00Z'),dueDate:new Date('2027-01-18T12:00:00Z')};
    const history=[
      {...loan,id:'returned',status:'returned',returnDate:new Date('2026-12-19T12:00:00Z')},
      {...loan,id:'lost',status:'lost',returnDate:new Date('2026-12-19T12:00:00Z')},
      {...loan,id:'damaged',status:'damaged',returnDate:new Date('2026-12-19T12:00:00Z')},
    ];
    const render=props=>renderToStaticMarkup(h(MemoryRouter,null,h(StudentBooksView,{current:[loan],history,resetAt:null,readCount:1,more:true,...props})));
    const markup=render({});
    assert.match(markup,/class="page student-books-page"/);
    assert.match(markup,/student-books-stats/);
    assert.match(markup,/student-loan-card/);
    assert.match(markup,/<option value="37" selected="">37%<\/option>/);
    assert.equal((markup.match(/class="student-history-card"/g)||[]).length,3);
    assert.match(markup,/Returned/);
    assert.match(markup,/Lost/);
    assert.match(markup,/Damaged/);
    assert.match(markup,/<dd>100%<\/dd>/);
    assert.match(markup,/Load more history/);
    assert.doesNotMatch(markup,/<table/);
    assert.match(render({busy:'active'}),/<select[^>]+disabled/);
    assert.match(render({historyError:'Access was denied.'}),/Access was denied./);
    assert.match(render({historyError:'Access was denied.'}),/Borrow history could not be loaded/);
    assert.doesNotMatch(render({resetAt:undefined}),/<select/);
  } finally {await server.close();}
});
