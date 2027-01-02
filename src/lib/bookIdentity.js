// One catalog entry per title/author or ISBN. Additional physical copies
// belong in totalCopies, not in a new document. Keep canonicalization in sync
// with firestore.rules (including the ISBN-10/ISBN-13 equivalent prefix).
const spaces = /[ \t\r\n\f]+/g;
export const normalizeBookText = value => String(value ?? '').replace(spaces, ' ').trim().toLowerCase();
export const cleanIsbn = value => String(value ?? '').replace(/[ \t\r\n\f-]+/g, '').toUpperCase();

export function isbnIdentity(value) {
  const isbn = cleanIsbn(value);
  if (/^\d{9}[\dX]$/.test(isbn)) return '978' + isbn.slice(0, 9);
  if (/^97[89]\d{10}$/.test(isbn)) return isbn.slice(0, 12);
  return '';
}

export function isValidIsbn(value) {
  const isbn = cleanIsbn(value);
  if (!String(value ?? '').trim()) return true;
  if (/^\d{9}[\dX]$/.test(isbn)) {
    return [...isbn].reduce((sum, digit, i) => sum + (digit === 'X' ? 10 : Number(digit)) * (10 - i), 0) % 11 === 0;
  }
  if (/^97[89]\d{10}$/.test(isbn)) {
    return [...isbn].reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 3 : 1), 0) % 10 === 0;
  }
  return false;
}

export function sameBookIdentity(a, b) {
  return normalizeBookText(a?.title) === normalizeBookText(b?.title) &&
    normalizeBookText(a?.author) === normalizeBookText(b?.author) &&
    isbnIdentity(a?.isbn) === isbnIdentity(b?.isbn);
}

export function findBookDuplicate(books, book, ignoreId = null) {
  const title = normalizeBookText(book.title), author = normalizeBookText(book.author);
  const isbn = isbnIdentity(book.isbn);
  // Prefer an active match if both active and archived legacy records exist.
  let archived = null;
  for (const candidate of books) {
    if (candidate.id === ignoreId) continue;
    const byTitle = title && author && title === normalizeBookText(candidate.title) && author === normalizeBookText(candidate.author);
    const byIsbn = isbn && isbn === isbnIdentity(candidate.isbn);
    if (!byTitle && !byIsbn) continue;
    if (!candidate.archived) return candidate;
    archived ??= candidate;
  }
  return archived;
}

export class DuplicateBookError extends Error {
  constructor(book = null) {
    super(book?.archived
      ? 'This book already exists in archived books. Restore the existing title instead of adding it again.'
      : 'This book is already in the catalog. Update its total copies instead of adding another title.');
    this.name = 'DuplicateBookError';
    this.book = book;
  }
}

export function assertNoBookDuplicate(books, book, ignoreId = null) {
  const duplicate = findBookDuplicate(books, book, ignoreId);
  if (duplicate) throw new DuplicateBookError(duplicate);
}

async function hexHash(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(n => n.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export async function bookIdentityKeys(book) {
  const [title, author] = await Promise.all([hexHash(normalizeBookText(book.title)), hexHash(normalizeBookText(book.author))]);
  const isbn = isbnIdentity(book.isbn);
  return ['title_' + title + '_' + author, ...(isbn ? ['isbn_' + isbn] : [])];
}

// The caller provides transactional reads and writes. Read every lock before
// any writes, including previous keys, so concurrent writers cannot both win.
// Archiving does not release a key; the original record remains restorable.
export async function reserveBookIdentity({ id, previous, next, read, create, remove }) {
  const before = previous ? await bookIdentityKeys(previous) : [];
  const after = await bookIdentityKeys(next);
  const keys = [...new Set([...before, ...after])];
  const owners = new Map(await Promise.all(keys.map(async key => [key, await read(key)])));
  for (const key of after) {
    const owner = owners.get(key);
    if (owner && owner !== id) throw new DuplicateBookError();
  }
  for (const key of after) {
    if (!owners.get(key)) create(key, id);
  }
  for (const key of before) {
    if (!after.includes(key) && owners.get(key) === id) remove(key);
  }
}

// Build once for advisory form lookups. Candidate lists preserve legacy
// duplicates and their original order; the server transaction still checks
// identity locks and a fresh catalog before writes.
export function createBookIdentityIndex(books) {
  const entries=new Map();
  const keys=book=>{
    const title=normalizeBookText(book.title),author=normalizeBookText(book.author),isbn=isbnIdentity(book.isbn);
    return [...(title&&author?[JSON.stringify(['title',title,author])]:[]),...(isbn?[JSON.stringify(['isbn',isbn])]:[])];
  };
  books.forEach((book,index)=>{
    for(const key of keys(book)){
      if(!entries.has(key))entries.set(key,[]);
      entries.get(key).push({book,index});
    }
  });
  return (book,ignoreId=null)=>{
    let active=null,archived=null;
    for(const key of keys(book)){
      for(const entry of entries.get(key)||[]){
        if(entry.book.id===ignoreId)continue;
        if(entry.book.archived){if(!archived||entry.index<archived.index)archived=entry;}
        else if(!active||entry.index<active.index)active=entry;
      }
    }
    return (active||archived)?.book||null;
  };
}
