export const loadBookDetails=()=>import('../pages/BookDetails.jsx');
export const loadMyBooks=()=>import('../pages/StudentBooks.jsx');
export function preloadBookDetails(){void loadBookDetails().catch(()=>{});}
export function preloadMyBooks(){void loadMyBooks().catch(()=>{});}
