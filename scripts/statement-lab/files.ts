/** Small file writers (PDF, XLSX) so the lab makes real files without adding any dependency. */
import { deflateRawSync, crc32 } from 'node:zlib';
import { createHash } from 'node:crypto';

/* ------------------------------------ PDF ------------------------------------ */
export interface Text { x: number; y: number; s: string; size?: number; right?: boolean }
export type Page = Text[];

const W: Record<string, number> = { ' ': 278, ',': 278, '.': 278, '-': 333, '/': 278, '(': 333, ')': 333, ':': 278, i: 222, l: 222, I: 278 };
const width = (s: string, size: number) => [...s].reduce((n, c) => n + (W[c] ?? (/[A-Z]/.test(c) ? 690 : 556)), 0) * size / 1000;

function rc4(key: Buffer, data: Buffer): Buffer {
  const s = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; }
  const out = Buffer.alloc(data.length);
  for (let k = 0, i = 0, j = 0; k < data.length; k++) {
    i = (i + 1) & 255; j = (j + s[i]) & 255; [s[i], s[j]] = [s[j], s[i]];
    out[k] = data[k] ^ s[(s[i] + s[j]) & 255];
  }
  return out;
}
const md5 = (...b: Buffer[]) => createHash('md5').update(Buffer.concat(b)).digest();
const PAD = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');

export function makePdf(pages: Page[], password?: string): Buffer {
  const objs: Buffer[] = [];
  const id = Buffer.from('0123456789abcdef0123456789abcdef', 'hex');
  let key: Buffer | null = null;
  let encrypt = '';
  if (password) {
    const pw = Buffer.concat([Buffer.from(password, 'latin1'), PAD]).subarray(0, 32);
    const O = rc4(md5(pw).subarray(0, 5), pw);
    const perms = Buffer.from([0xfc, 0xff, 0xff, 0xff]);
    key = md5(pw, O, perms, id).subarray(0, 5);
    encrypt = `<< /Filter /Standard /V 1 /R 2 /O <${O.toString('hex')}> /U <${rc4(key, PAD).toString('hex')}> /P -4 >>`;
  }
  const add = (n: number, body: string, stream?: Buffer) => {
    let data = stream;
    if (data && key) data = rc4(md5(key, Buffer.from([n & 255, (n >> 8) & 255, 0, 0, 0])).subarray(0, 10), data);
    objs[n] = data
      ? Buffer.concat([Buffer.from(`${body.replace('LEN', String(data.length))}\nstream\n`), data, Buffer.from('\nendstream')])
      : Buffer.from(body);
  };
  const first = 5;
  const kids = pages.map((_, i) => `${first + i * 2} 0 R`).join(' ');
  add(1, '<< /Type /Catalog /Pages 2 0 R >>');
  add(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  add(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /ToUnicode 4 0 R >>');
  add(4, '<< /Length LEN >>', Buffer.from(
    '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapType 2 def 1 begincodespacerange <00> <ff> endcodespacerange ' +
    '1 beginbfrange <20> <7e> <0020> endbfrange 1 beginbfchar <80> <20b9> endbfchar endcmap end end'));
  pages.forEach((page, i) => {
    const ops = page.map((t) => {
      const size = t.size ?? 7;
      const x = t.right ? t.x - width(t.s, size) : t.x;
      const str = t.s.replace(/[\\()]/g, '\\$&').replace(/₹/g, '\\200');
      return `BT /F1 ${size} Tf ${x.toFixed(2)} ${t.y.toFixed(2)} Td (${str}) Tj ET`;
    }).join('\n');
    add(first + i * 2, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${first + i * 2 + 1} 0 R >>`);
    add(first + i * 2 + 1, '<< /Length LEN >>', Buffer.from(ops, 'latin1'));
  });
  const chunks = [Buffer.from('%PDF-1.4\n')];
  const offsets: number[] = [];
  let at = chunks[0].length;
  for (let n = 1; n < objs.length; n++) {
    offsets[n] = at;
    const b = Buffer.concat([Buffer.from(`${n} 0 obj\n`), objs[n], Buffer.from('\nendobj\n')]);
    chunks.push(b); at += b.length;
  }
  const xref = offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  chunks.push(Buffer.from(
    `xref\n0 ${objs.length}\n0000000000 65535 f \n${xref}trailer\n<< /Size ${objs.length} /Root 1 0 R /ID [<${id.toString('hex')}> <${id.toString('hex')}>]${encrypt ? ` /Encrypt ${encrypt}` : ''} >>\nstartxref\n${at}\n%%EOF`));
  return Buffer.concat(chunks);
}

/* ------------------------------------ XLSX ------------------------------------ */
function zip(files: Record<string, string>): Buffer {
  const local: Buffer[] = []; const central: Buffer[] = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text); const data = deflateRawSync(raw); const n = Buffer.from(name);
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0); head.writeUInt16LE(8, 4); head.writeUInt32LE(crc32(raw), 10);
    head.writeUInt32LE(data.length, 14); head.writeUInt32LE(raw.length, 18); head.writeUInt16LE(n.length, 22);
    const l = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), head, n, data]);
    const tail = Buffer.alloc(14); tail.writeUInt32LE(at, 10);
    central.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), head, tail, n]));
    local.push(l); at += l.length;
  }
  const c = Buffer.concat(central); const end = Buffer.alloc(18);
  end.writeUInt16LE(central.length, 4); end.writeUInt16LE(central.length, 6); end.writeUInt32LE(c.length, 8); end.writeUInt32LE(at, 12);
  return Buffer.concat([...local, c, Buffer.from('PK\x05\x06', 'latin1'), end]);
}

export type SheetCell = string | number | { date: string } | null;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const col = (i: number): string => (i >= 26 ? col(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

export function makeXlsx(sheets: Array<{ name: string; rows: SheetCell[][] }>): Buffer {
  const files: Record<string, string> = {
    '[Content_Types].xml': `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': '<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font/></fonts><fills count="1"><fill/></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>',
  };
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${s.rows.map((row, r) =>
      `<row r="${r + 1}">${row.map((v, c) => {
        const at = `${col(c)}${r + 1}`;
        if (v === null || v === '') return '';
        if (typeof v === 'number') return `<c r="${at}"><v>${v}</v></c>`;
        if (typeof v === 'object') return `<c r="${at}" s="1"><v>${Date.parse(v.date) / 86400000 + 25569}</v></c>`;
        return `<c r="${at}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`;
      }).join('')}</row>`).join('')}</sheetData></worksheet>`;
  });
  return zip(files);
}
