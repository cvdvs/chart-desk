// Run by osascript on a Mac (pdf.mjs): the text of each page of one PDF, through the system's own PDFKit
ObjC.import('PDFKit');
function run([path]) {
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(path));
  if (doc.isNil()) return JSON.stringify({ damaged: true });
  if (doc.isLocked) return JSON.stringify({ locked: true });
  const pages = [];
  for (let i = 0; i < doc.pageCount; i++) pages.push(ObjC.unwrap(doc.pageAtIndex(i).string) || '');
  return JSON.stringify({ pages });
}
