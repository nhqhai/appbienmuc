// ============================================================
// Phân tích câu nói ngắn → SỐ VĂN BẢN (kèm chữ A/B/C) và NGÀY THÁNG NĂM.
// Dùng cho 2 nút micro nhỏ ở thanh nhập nhanh (không liên quan ô Trích yếu).
//
// Ý tưởng: so khớp theo dạng KHÔNG DẤU (ascii) để các từ nghe nhầm dấu vẫn quy về đúng số
// (mốt/một/mọt → 1, bẩy/bảy → 7, nấm/năm → 5 ...). Từ không nhận ra thì bỏ qua.
// ============================================================

/** Bỏ dấu tiếng Việt, đ→d, chữ thường. */
function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd');
}

// Từ số (đã bỏ dấu) → chữ số 0-9
const DIGIT_WORDS: Record<string, number> = {
  khong: 0, o: 0,
  mot: 1,
  hai: 2, hay: 2,
  ba: 3,
  bon: 4, tu: 4,
  nam: 5, lam: 5,
  sau: 6,
  bay: 7,
  tam: 8,
  chin: 9, chinh: 9,
};
// 'muoi' vừa là "mười" (=10) vừa là "mươi" (×10) — phân biệt theo ngữ cảnh.
const MARKER_WORDS = new Set(['muoi', 'chuc', 'tram', 'nghin', 'ngan', 'linh', 'le']);
// Chữ cái được phép ở số văn bản
const LETTER_WORDS: Record<string, 'A' | 'B' | 'C'> = {
  a: 'A', ay: 'A',
  b: 'B', be: 'B', bi: 'B',
  c: 'C', xe: 'C', xi: 'C', si: 'C', ce: 'C',
};

function isNumberWord(w: string): boolean {
  return w in DIGIT_WORDS || MARKER_WORDS.has(w);
}

/** Đổi một nhóm từ-số liền nhau thành chuỗi chữ số. */
function evalWords(words: string[]): string {
  const isNumTok = (w: string) => /^\d+$/.test(w);
  const valOf = (w: string) => (isNumTok(w) ? parseInt(w, 10) : DIGIT_WORDS[w]);
  const hasMarker = words.some((w) => MARKER_WORDS.has(w) && w !== "linh" && w !== "le")
    || words.some((w) => w === 'linh' || w === 'le');
  if (!hasMarker) {
    // Đọc từng chữ số: "không năm" → "05", "hai không hai năm" → "2025"
    return words.map((w) => String(DIGIT_WORDS[w])).join('');
  }
  let total = 0;
  let section = 0;
  let pending: number | null = null;
  for (const w of words) {
    if (w in DIGIT_WORDS || isNumTok(w)) {
      if (pending !== null) section += pending;
      pending = valOf(w);
    } else if (w === 'tram') {
      section += (pending !== null ? pending : 1) * 100;
      pending = null;
    } else if (w === 'muoi' || w === 'chuc') {
      if (pending !== null) { section += pending * 10; pending = null; } // "hai mươi"
      else section += 10;                                                // "mười"
    } else if (w === 'nghin' || w === 'ngan') {
      const base = section + (pending !== null ? pending : 0);
      total += (base || 1) * 1000;
      section = 0;
      pending = null;
    }
    // 'linh' / 'le' chỉ là từ đệm ("một trăm linh năm")
  }
  return String(total + section + (pending !== null ? pending : 0));
}

/** Danh sách token (đã bỏ dấu) gồm chữ số và từ-số → chuỗi chữ số. Token lạ đã bị lọc trước. */
function evalNumberTokens(tokens: string[]): string {
  // Trình nhận dạng hay trả lẫn chữ số và từ ("1 nghìn không trăm linh 3"):
  // khi có từ chỉ hàng (nghìn, trăm, mươi…) thì cả chuỗi phải tính chung, nếu không
  // chữ số bị nối vào trước → "1003" thành "11003".
  if (tokens.some((t) => MARKER_WORDS.has(t) && t !== 'linh' && t !== 'le') && tokens.some((t) => /^\d+$/.test(t))) {
    const mixed = tokens.filter((t) => /^\d+$/.test(t) || isNumberWord(t));
    return evalWords(mixed);
  }
  let out = '';
  let run: string[] = [];
  const flush = () => { if (run.length) { out += evalWords(run); run = []; } };
  for (const t of tokens) {
    if (/^\d+$/.test(t)) { flush(); out += t; }
    else if (isNumberWord(t)) run.push(t);
  }
  flush();
  return out;
}

function tokenize(text: string): string[] {
  return fold(text).split(/[^a-z0-9]+/).filter(Boolean);
}

// ------------------------------------------------------------
// SỐ VĂN BẢN
// ------------------------------------------------------------
/** "mười hai" → "12"; "không năm" → "05"; "ba bê" → "03B"; "12a" → "12A". Không nhận ra → ''. */
export function parseDocNumber(text: string): string {
  const tokens = tokenize(text);
  const numTokens: string[] = [];
  let letter = '';
  let seenNumber = false;
  for (const t of tokens) {
    const m = t.match(/^(\d+)([abc])$/);            // "12a"
    if (m) { numTokens.push(m[1]); seenNumber = true; if (!letter) letter = m[2].toUpperCase(); continue; }
    if (/^\d+$/.test(t) || isNumberWord(t)) { numTokens.push(t); seenNumber = true; continue; }
    // "ba" đã là số 3 (nằm trong DIGIT_WORDS nên đến được đây là không phải số)
    if (seenNumber && !letter && t in LETTER_WORDS) { letter = LETTER_WORDS[t]; continue; }
    // token lạ ("số", "văn", "bản"...) → bỏ qua
  }
  let num = evalNumberTokens(numTokens);
  if (!num) return '';
  if (/^\d+$/.test(num) && num.length < 2) num = num.padStart(2, '0');
  return num + letter;
}

/** Thử lần lượt các phương án nhận diện, lấy phương án đầu tiên ra được số. */
export function parseDocNumberAlts(alts: string[]): { value: string; heard: string } | null {
  for (const a of alts) {
    const v = parseDocNumber(a);
    if (v) return { value: v, heard: a };
  }
  return null;
}

// ------------------------------------------------------------
// NGÀY THÁNG NĂM
// ------------------------------------------------------------
export interface SpokenDate {
  day?: string;   // '01'..'31'
  month?: string; // '01'..'12'
  year?: string;  // '2020'
}

function normYear(s: string): string | undefined {
  if (!s) return undefined;
  if (s.length === 4) return s;
  if (s.length === 2) return (parseInt(s, 10) <= 30 ? '20' : '19') + s; // "năm 95" → 1995, "năm 25" → 2025
  return undefined;
}

function normDM(s: string, max: number): string | undefined {
  if (!s) return undefined;
  const n = parseInt(s, 10);
  if (isNaN(n) || n < 1 || n > max) return undefined;
  return String(n).padStart(2, '0');
}

export function parseSpokenDate(text: string): SpokenDate {
  // 1) Dạng số có gạch: 01/01/2020, 1-1-2020, 1.1
  const m = text.match(/(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?:\s*[\/\-.]\s*(\d{2,4}))?/);
  if (m) {
    const r: SpokenDate = {};
    const d = normDM(m[1], 31), mo = normDM(m[2], 12), y = normYear(m[3] || '');
    if (d) r.day = d;
    if (mo) r.month = mo;
    if (y) r.year = y;
    if (r.day || r.month) return r;
  }

  const tokens = tokenize(text);
  const hasKeyword = tokens.some((t) => t === 'ngay' || t === 'mung' || t === 'mong' || t === 'thang');

  // 2) Không có từ khoá: "1 1 2020" (chỉ nhận khi là các số rời)
  if (!hasKeyword) {
    const nums = tokens.filter((t) => /^\d+$/.test(t));
    if (nums.length >= 2) {
      const r: SpokenDate = {};
      const d = normDM(nums[0], 31), mo = normDM(nums[1], 12), y = normYear(nums[2] || '');
      if (d) r.day = d;
      if (mo) r.month = mo;
      if (y) r.year = y;
      return r;
    }
  }

  // 3) Có từ khoá ngày / tháng / năm
  const segs: Record<'day' | 'month' | 'year', string[]> = { day: [], month: [], year: [] };
  let cur: 'day' | 'month' | 'year' = 'day';
  for (const t of tokens) {
    if (t === 'ngay' || t === 'mung' || t === 'mong') { cur = 'day'; continue; }
    if (t === 'thang') { cur = 'month'; continue; }
    if (t === 'nam') {
      // "năm" là từ khoá khi đoạn hiện tại đã có số; còn trống thì là số 5.
      if (cur !== 'year' && segs[cur].length > 0) { cur = 'year'; continue; }
      segs[cur].push('nam');
      continue;
    }
    if (/^\d+$/.test(t) || isNumberWord(t)) segs[cur].push(t);
  }
  const r: SpokenDate = {};
  const d = normDM(evalNumberTokens(segs.day), 31);
  const mo = normDM(evalNumberTokens(segs.month), 12);
  const y = normYear(evalNumberTokens(segs.year));
  if (d) r.day = d;
  if (mo) r.month = mo;
  if (y) r.year = y;
  return r;
}

export function parseSpokenDateAlts(alts: string[]): { value: SpokenDate; heard: string } | null {
  let best: { value: SpokenDate; heard: string; score: number } | null = null;
  for (const a of alts) {
    const v = parseSpokenDate(a);
    const score = (v.day ? 1 : 0) + (v.month ? 1 : 0) + (v.year ? 1 : 0);
    if (score > 0 && (!best || score > best.score)) best = { value: v, heard: a, score };
    if (score === 3) break;
  }
  return best ? { value: best.value, heard: best.heard } : null;
}
