/**
 * Reads the old binary Excel format (.xls, BIFF5/BIFF8) that many Indian net-banking sites still produce.
 * Only cell values are read: no formatting, formulas, macros or links are evaluated.
 */
export type XlsValue = string | number | Date | null;

const FREE = 0xfffffff0; // sector ids from here on are markers, not sectors

/** Pulls the "Workbook" stream out of the OLE container that wraps every .xls file. */
function workbookStream(b: Uint8Array): Uint8Array | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const size = 1 << v.getUint16(30, true);
  const miniSize = 1 << v.getUint16(32, true);
  const sector = (id: number) => b.subarray(512 + id * size, 512 + (id + 1) * size);
  const ids = (s: Uint8Array) => {
    const d = new DataView(s.buffer, s.byteOffset, s.byteLength);
    return Array.from({ length: Math.floor(s.byteLength / 4) }, (_, i) => d.getUint32(i * 4, true));
  };

  const fatSectors: number[] = [];
  for (let i = 0; i < 109; i++) fatSectors.push(v.getUint32(76 + i * 4, true));
  for (let next = v.getUint32(68, true), n = 0; next < FREE && n < 1000; n++) {
    const list = ids(sector(next));
    next = list.pop() ?? FREE;
    fatSectors.push(...list);
  }
  const fat = fatSectors.filter((s) => s < FREE).flatMap((s) => ids(sector(s)));

  const read = (start: number, table: number[], part: (id: number) => Uint8Array, length?: number) => {
    const parts: Uint8Array[] = [];
    for (let id = start, n = 0; id < FREE && n <= table.length; id = table[id] ?? FREE, n++) parts.push(part(id));
    const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return length === undefined ? out : out.subarray(0, length);
  };

  const dir = read(v.getUint32(48, true), fat, sector);
  const dv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
  let root: { start: number; size: number } | null = null;
  let book: { start: number; size: number } | null = null;
  for (let at = 0; at + 128 <= dir.length; at += 128) {
    const nameLength = Math.max(0, dv.getUint16(at + 64, true) / 2 - 1);
    let name = '';
    for (let i = 0; i < Math.min(nameLength, 31); i++) name += String.fromCharCode(dv.getUint16(at + i * 2, true));
    const entry = { start: dv.getUint32(at + 116, true), size: dv.getUint32(at + 120, true) };
    if (dir[at + 66] === 5) root = entry;
    else if (name === 'Workbook' || name === 'Book') book = entry;
  }
  if (!book) return null;
  if (book.size >= v.getUint32(56, true) || !root) return read(book.start, fat, sector, book.size);
  const mini = read(root.start, fat, sector);
  const miniFat = ids(read(v.getUint32(60, true), fat, sector));
  return read(book.start, miniFat, (id) => mini.subarray(id * miniSize, (id + 1) * miniSize), book.size);
}

const BUILT_IN_DATES = new Set([14, 15, 16, 17, 22]);

/** Every sheet as rows of plain values, or null when the file is not a readable .xls workbook. */
export function readXls(bytes: Uint8Array): XlsValue[][][] | null {
  const s = workbookStream(bytes);
  if (!s) return null;
  const v = new DataView(s.buffer, s.byteOffset, s.byteLength);

  interface Rec { type: number; start: number; end: number }
  const records: Rec[] = [];
  for (let at = 0; at + 4 <= s.length;) {
    const end = Math.min(at + 4 + v.getUint16(at + 2, true), s.length);
    records.push({ type: v.getUint16(at, true), start: at + 4, end });
    at = end;
  }

  let biff8 = true;
  let date1904 = false;
  const strings: string[] = [];
  const formats = new Map<number, string>();
  const cellFormats: number[] = [];
  const sheets: XlsValue[][][] = [];
  let rows: XlsValue[][] | null = null;
  let depth = 0;
  let pendingFormula: [number, number] | null = null;

  const chars = (at: number, n: number, wide: boolean) => {
    let out = '';
    for (let i = 0; i < n; i++) out += String.fromCharCode(wide ? v.getUint16(at + i * 2, true) : s[at + i]);
    return out;
  };
  /** A string with a 16-bit length, as used in cells and formats. */
  const text = (at: number) => {
    const n = v.getUint16(at, true);
    return biff8 ? chars(at + 3, n, (s[at + 2] & 1) === 1) : chars(at + 2, n, false);
  };
  const isDate = (xf: number) => {
    const id = cellFormats[xf];
    if (id === undefined) return false;
    if (BUILT_IN_DATES.has(id)) return true;
    const f = formats.get(id)?.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    return f !== undefined && /[dy]/i.test(f);
  };
  const put = (r: number, c: number, value: XlsValue) => {
    if (rows && r < 65536 && c < 256) (rows[r] ??= [])[c] = value;
  };
  const number = (r: number, c: number, xf: number, n: number) =>
    put(r, c, isDate(xf) && n > 0 ? new Date(Math.round((n + (date1904 ? 1462 : 0) - 25569) * 86400000)) : n);
  const rk = (at: number) => {
    const raw = v.getInt32(at, true);
    let n: number;
    if (raw & 2) n = raw >> 2;
    else {
      const d = new DataView(new ArrayBuffer(8));
      d.setInt32(4, raw & ~3, true);
      n = d.getFloat64(0, true);
    }
    return raw & 1 ? n / 100 : n;
  };

  /** The shared string table can spill over several CONTINUE records, even in the middle of a string. */
  const readStrings = (index: number) => {
    let i = index;
    let at = records[i].start + 8;
    const total = v.getUint32(records[i].start + 4, true);
    const nextRecord = () => {
      if (records[i + 1]?.type !== 0x3c) return false;
      at = records[++i].start;
      return true;
    };
    while (strings.length < total) {
      if (at >= records[i].end && !nextRecord()) return;
      let left = v.getUint16(at, true);
      let flags = s[at + 2];
      at += 3;
      let skip = 0;
      if (flags & 8) { skip += v.getUint16(at, true) * 4; at += 2; }
      if (flags & 4) { skip += v.getUint32(at, true); at += 4; }
      let out = '';
      while (left > 0) {
        if (at >= records[i].end) {
          if (!nextRecord()) return;
          flags = s[at++];
        }
        const wide = (flags & 1) === 1;
        const n = Math.min(left, Math.floor((records[i].end - at) / (wide ? 2 : 1)));
        if (n <= 0) { at = records[i].end; continue; }
        out += chars(at, n, wide);
        at += n * (wide ? 2 : 1);
        left -= n;
      }
      while (skip > 0) {
        const n = Math.min(skip, records[i].end - at);
        at += n;
        skip -= n;
        if (skip > 0 && !nextRecord()) return;
      }
      strings.push(out);
    }
  };

  records.forEach(({ type, start, end }, index) => {
    switch (type) {
      case 0x809: // start of the workbook globals, then of each sheet
        if (depth++ === 0) {
          biff8 = v.getUint16(start, true) !== 0x500;
          if (v.getUint16(start + 2, true) === 0x10) sheets.push((rows = []));
        }
        break;
      case 0x0a: if (--depth <= 0) { depth = 0; rows = null; } break;
      case 0x22: date1904 = v.getUint16(start, true) === 1; break;
      case 0x41e: formats.set(v.getUint16(start, true), biff8 ? text(start + 2) : chars(start + 3, s[start + 2], false)); break;
      case 0xe0: cellFormats.push(v.getUint16(start + 2, true)); break;
      case 0xfc: readStrings(index); break;
      case 0xfd: put(v.getUint16(start, true), v.getUint16(start + 2, true), strings[v.getUint32(start + 6, true)] ?? null); break;
      case 0x204: put(v.getUint16(start, true), v.getUint16(start + 2, true), text(start + 6)); break;
      case 0x203: number(v.getUint16(start, true), v.getUint16(start + 2, true), v.getUint16(start + 4, true), v.getFloat64(start + 6, true)); break;
      case 0x27e: number(v.getUint16(start, true), v.getUint16(start + 2, true), v.getUint16(start + 4, true), rk(start + 6)); break;
      case 0xbd:
        for (let at = start + 4, c = v.getUint16(start + 2, true); at + 6 <= end - 2; at += 6, c++) {
          number(v.getUint16(start, true), c, v.getUint16(at, true), rk(at + 2));
        }
        break;
      case 0x06:
        pendingFormula = null;
        if (v.getUint16(start + 12, true) !== 0xffff) number(v.getUint16(start, true), v.getUint16(start + 2, true), v.getUint16(start + 4, true), v.getFloat64(start + 6, true));
        else if (s[start + 6] === 0) pendingFormula = [v.getUint16(start, true), v.getUint16(start + 2, true)];
        break;
      case 0x207: if (pendingFormula) put(pendingFormula[0], pendingFormula[1], text(start)); pendingFormula = null; break;
    }
  });
  return sheets.map((sheet) => Array.from(sheet, (r) => Array.from(r ?? [], (c) => c ?? null)));
}
