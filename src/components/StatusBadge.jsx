export function StatusBadge({status,availableCopies,compact=false}) {
 let tone=status,label=status;
 if(availableCopies!==undefined&&!status){if(availableCopies>0){tone='available';label=compact?'Available':`${availableCopies} available`;}else{tone='borrowed';label='All copies out';}}
 else if(status==='available')label='Available';
 else if(status==='borrowed')label='Borrowed';
 else if(status==='overdue')label='Overdue';
 else if(status==='returned')label='Returned';
 else if(status==='lost'||status==='damaged'){tone='overdue';label=status==='lost'?'Lost':'Damaged';}
 return <span className={`badge badge-${tone}`}>{label}</span>;
}
