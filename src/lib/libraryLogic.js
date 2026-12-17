export function inventory(total,old={totalCopies:0,availableCopies:0}){const outstanding=Number(old.totalCopies)-Number(old.availableCopies);if(!Number.isInteger(total)||total<0||total>10000||!Number.isInteger(Number(old.totalCopies))||!Number.isInteger(Number(old.availableCopies))||Number(old.availableCopies)<0||!Number.isInteger(outstanding)||outstanding<0||total<outstanding)throw Error('Invalid stock or total below outstanding loans.');return {totalCopies:total,availableCopies:total-outstanding};}
export function periodBounds(period,day){if(!['day','week','month','year'].includes(period)||!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Invalid report period.');const d=new Date(day+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==day)throw Error('Invalid report date.');let y=d.getUTCFullYear(),m=d.getUTCMonth(),n=d.getUTCDate();if(period==='week')n-=(d.getUTCDay()+6)%7;if(period==='month')n=1;if(period==='year'){m=0;n=1;}const start=Date.UTC(y,m,n)-18000000;const end=period==='year'?Date.UTC(y+1,0,1)-18000000:period==='month'?Date.UTC(y,m+1,1)-18000000:start+(period==='week'?7:1)*86400000;return [new Date(start),new Date(end)];}
export function todayPKT(){return new Date(Date.now()+18000000).toISOString().slice(0,10);}
// Completion is defined as a normal return, once per loan, not per title.
// A reading-only reset starts a new counting period without changing circulation.
export function atOrAfterReset(value,resetAt){
 if(!resetAt)return true;
 const date=value?.toMillis?.(),cutoff=resetAt?.toMillis?.();
 return Number.isFinite(date)&&Number.isFinite(cutoff)&&date>=cutoff;
}
export const isCompletedReading=(record,resetAt=null)=>record.status==='returned'&&atOrAfterReset(record.returnDate,resetAt);
export function readingProgress(record,resetAt=null){
 if(record.status==='returned')return isCompletedReading(record,resetAt)?100:0;
 return atOrAfterReset(record.readingUpdatedAt,resetAt)?Number(record.readingPercent)||0:0;
}
export function createReportAccumulator(bounds,resetAt=null){
 const people=new Map(),titles=new Map();
 let issued=0,returned=0,completed=0,lost=0,damaged=0,carriedIn=0,unknownIssueDate=0;
 function person(r){let p=people.get(r.studentId);if(!p){p={id:r.studentId,name:r.studentName||r.studentId,issued:0,returned:0,completed:0,carriedIn:0,unknownIssueDate:0,lost:0,damaged:0};people.set(r.studentId,p);}return p;}
 return {
  issue(r){issued++;person(r).issued++;let b=titles.get(r.bookId);if(!b){b={title:r.bookTitle,count:0};titles.set(r.bookId,b);}b.count++;},
  close(r){
   if(!['returned','lost','damaged'].includes(r.status))return;
   const p=person(r);
   if(bounds){
    const t=r.borrowDate?.toMillis?.();
    if(!Number.isFinite(t)||t>=+bounds[1]){p.unknownIssueDate++;unknownIssueDate++;}
    else if(t<+bounds[0]){p.carriedIn++;carriedIn++;}
   }
   if(r.status==='returned'){returned++;p.returned++;if(isCompletedReading(r,resetAt)){completed++;p.completed++;}}
   else if(r.status==='lost'){lost++;p.lost++;}
   else {damaged++;p.damaged++;}
  },
  result(){return {issued,returned,completed,lost,damaged,carriedIn,unknownIssueDate,activityLoans:issued+carriedIn+unknownIssueDate,students:[...people.values()].map(p=>({...p,activityLoans:p.issued+p.carriedIn+p.unknownIssueDate})).sort((a,b)=>b.completed-a.completed||b.issued-a.issued||String(a.name).localeCompare(String(b.name))),titles:[...titles.values()].sort((a,b)=>b.count-a.count)};}
 };
}
export function summarize(issued,closed,bounds){const acc=createReportAccumulator(bounds);for(const r of issued)acc.issue(r);for(const r of closed)acc.close(r);return acc.result();}
export function csv(rows){return rows.map(row=>row.map(v=>{let s=String(v??'');if(/^\s*[=+\-@\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}).join(',')).join('\r\n');}

export function closeInventory(book,condition){if(!['returned','lost','damaged'].includes(condition))throw Error('Invalid return condition.');const total=Number(book.totalCopies),available=Number(book.availableCopies);if(!Number.isInteger(total)||!Number.isInteger(available)||available<0||available>=total)throw Error('Inventory mismatch.');return {totalCopies:total-(condition==='returned'?0:1),availableCopies:available+(condition==='returned'?1:0)};}

// Keep identities separate by Firebase UID; never merge equal display names.
export function attachMemberIdentities(report,members){const byId=new Map(members.map(m=>[m.id,m]));return {...report,students:report.students.map(p=>{const m=byId.get(p.id);return {...p,name:m?.name||p.name,email:m?.email||'',identityLabel:m?.email||'Account ID: '+p.id};})};}
