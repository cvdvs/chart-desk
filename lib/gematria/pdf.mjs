// ============================================================
// The text of a PDF, page by page. On a Mac the system reads it (PDFKit, run by
// osascript); elsewhere pdftotext does, a free program that has to be installed.
// Either runs on its own with the file's path as an argument, never through a
// shell, and is stopped when it takes too long.
// ============================================================
import { spawn } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MAC_SCRIPT = fileURLToPath(new URL('./pdf-text.js', import.meta.url));
const MAX_MS = 3 * 60e3, MAX_OUT = 200e6;
const GET_PDFTOTEXT = 'To read PDFs on this computer, Chart Desk needs pdftotext, a small free program. On Linux, install the package poppler-utils, then press Read again. On Windows, get Poppler from github.com/oschwartz10612/poppler-windows, add its folder Library\\bin to your PATH, then start Chart Desk again.';
const DAMAGED = 'This PDF is damaged: it can’t be opened.', LOCKED = 'This PDF is locked with a password.';

const run = (cmd, args) => new Promise((done, fail) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const out = [];
  let size = 0, said = '', why = null;
  const stop = (reason) => { why ??= new Error(reason); p.kill('SIGKILL'); };
  const late = setTimeout(() => stop('This PDF took too long to read, so it was left out.'), MAX_MS);
  p.stdout.on('data', (b) => { size += b.length; if (size > MAX_OUT) stop('This PDF has more text than a book should hold, so it was left out.'); else out.push(b); });
  p.stderr.on('data', (b) => { said = (said + b).slice(-2000); });
  p.on('error', (e) => { clearTimeout(late); fail(e); });
  p.on('close', (code) => { clearTimeout(late); if (why) fail(why); else done({ code, said, out: Buffer.concat(out).toString('utf8') }); });
});

/** The pages of one PDF as text ; throws a sentence when it can't be read */
export async function readPdf(path, { mac = process.platform === 'darwin' } = {}) {
  closeSync(openSync(path));   // one that isn't there, or isn't ours to read, says so here
  let pages;
  if (mac) {
    const { code, out } = await run('osascript', ['-l', 'JavaScript', MAC_SCRIPT, path]);
    if (code !== 0) throw new Error(DAMAGED);
    const got = JSON.parse(out);
    if (got.locked || got.damaged) throw new Error(got.locked ? LOCKED : DAMAGED);
    pages = got.pages;
  } else {
    // -raw reads one column after the other
    const { code, said, out } = await run('pdftotext', ['-raw', '-enc', 'UTF-8', path, '-']).catch((e) => { throw e.code === 'ENOENT' ? new Error(GET_PDFTOTEXT) : e; });
    if (code !== 0) throw new Error(/password/i.test(said) ? LOCKED : DAMAGED);
    pages = out.replace(/\f$/, '').split('\f');
  }
  const letters = pages.reduce((n, t) => n + (t.match(/\p{L}/gu)?.length ?? 0), 0);
  if (letters < 20 * pages.length) {
    throw new Error(`This PDF is a scan: pictures of pages, with ${letters ? 'almost no' : 'no'} text in them. It needs OCR first: OCRmyPDF puts the text into the PDF, obsidian-bookshelf turns it into Markdown. Both are free.`);
  }
  return pages;
}
