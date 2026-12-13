import { SpellDict, checkText, syllableKey } from './spellCheck';
import { PhraseModel, checkContext, checkNoAccent, checkTyping, rejectFix } from './spellContext';
import { CaseModel, checkLearnedCase } from './caseLearn';
import { checkNoisy } from './spellNoisy';
import { PlaceModel, checkPlaces } from './placeFuzz';

/** Mọi dữ liệu bộ quét cần (nạp một lần, truyền vào mỗi lượt quét). */
export interface LiveEnv {
  dict: SpellDict;
  freq: Map<string, number>;
  models: PhraseModel[];
  banned: Set<string>;
  corrections: Map<string, Map<string, number>> | any;
  rejected: Set<string>;
  ignore: Set<string>;
  caseModel: CaseModel;
  caseRej: Set<string> | any;
  /** Địa danh đã biết (có sẵn + học từ câu đã nhập) để sửa các chỗ nghe nhầm tên huyện / xã / ấp. */
  places?: PlaceModel;
  /** Có ghi nhớ "bạn đã từ chối" ra bộ nhớ không (kiểm thử thì tắt). */
  persistReject?: boolean;
  /** Kiểm thử: chọn bộ quét ('old' cũ, 'noisy' giải mã cả câu, mặc định cả hai). */
  mode?: 'old' | 'both' | 'noisy';
  /** Rà soát một dòng đã nằm sẵn trong kho: trừ chính nó ra khỏi số đếm để lỗi của nó không tự "chứng minh" cho mình. */
  selfText?: string;
  /** Chữ cuối đã gõ xong hẳn (bấm cách lần 2): không còn giữ lại chờ chữ kế tiếp. */
  final?: boolean;
}

export type LiveResult = { text: string; from: string; to: string; changes?: { from: string; to: string }[]; caret?: number };

/** Một lượt quét TOÀN BỘ ô: áp tất cả chỗ chắc chắn (không chồng nhau) trong một lần. */
export function liveFixOnce(text: string, caret: number, env: LiveEnv, keep?: Set<string>): LiveResult | null {
  if (!text) return null;
  const isW = (ch: string | undefined) => !!ch && /[\p{L}\p{N}]/u.test(ch);
  let ps = caret; let pe = caret;
  if (isW(text[caret - 1])) {
    while (ps > 0 && isW(text[ps - 1])) ps--;
    while (pe < text.length && isW(text[pe])) pe++;
  }
  const pieces: { s: number; e: number }[] = [];
  if (ps < pe) {
    pieces.push({ s: 0, e: text.slice(0, ps).replace(/\s+$/, '').length });
    pieces.push({ s: pe, e: text.replace(/\s+$/, '').length });
  } else {
    pieces.push({ s: 0, e: text.replace(/\s+$/, '').length });
  }
  const guardEnd = text.slice(0, ps).replace(/\s+$/, '').length; // chữ vừa gõ xong sát con trỏ
  const { dict, freq, models, banned, corrections, rejected, ignore, caseModel, caseRej } = env;
  type Fix = { start: number; end: number; to: string; from: string };
  const scan = (str: string, off: number): (Fix & { sure: true })[] => {
    const con0 = checkContext(str, { dict, models, banned, corrections, rejected, ignore, selfText: env.selfText });
    const syl0 = checkText(str, dict, { freq, ignore, corrections, rejected });
    // Cùng một chữ mà cả hai cách cùng báo: giữ cách chắc chắn hơn
    const con = con0.filter((c) => !(c.confidence !== 'sure' && syl0.some((x) => x.start === c.start && x.confidence === 'sure')));
    const conStarts = new Set(con.map((i) => i.start));
    const syl = syl0.filter((i) => !conStarts.has(i.start));
    const typ = checkTyping(str, dict, { freq, models, banned });
    const overlapsTyp = (i: { start: number; end: number }) => typ.some((t) => t.confidence === 'sure' && i.start < t.end && t.start < i.end);
    // Chữ dính liền chữ số (the63): sửa chữ mà để lại số là sai — chỉ phần sửa lỗi gõ (VNI/Telex) mới được xử lý, vì nó bỏ cả số
    const glued = (i: { start: number; end: number }) => /\d/.test(str[i.end] ?? '') || /\d/.test(str[i.start - 1] ?? '');
    const mode = env.mode ?? 'both';
    const oldIssues = mode === 'noisy' ? [...typ] : [...typ, ...syl.filter((i) => !overlapsTyp(i) && !glued(i)), ...con.filter((i) => !overlapsTyp(i) && !glued(i))];
    // Giải mã cả câu: bắt thêm các chữ mà hai bộ trên bỏ sót (nhiều lỗi liền nhau, thiếu/thừa/đảo chữ...)
    const noi = mode === 'old' ? [] : checkNoisy(str, { dict, models, banned, corrections, rejected, ignore, selfText: env.selfText })
      .filter((i) => !glued(i) && !overlapsTyp(i))
      .filter((i) => i.confidence === 'sure' || !oldIssues.some((o) => o.start === i.start && o.confidence === 'sure'));
    // Cùng một chữ mà hai bộ cùng "chắc" nhưng khác kết quả: tin bộ giải mã cả câu (nó nhìn cả ngữ cảnh lẫn độ gần của chữ gõ)
    const merged = [...oldIssues.filter((o) => !noi.some((x) => x.start === o.start && x.confidence === 'sure' && (o.confidence !== 'sure' || x.suggestions[0] !== o.suggestions[0]))), ...noi];
    return merged
      .filter((i) => i.confidence === 'sure')
      // Chữ cuối vừa gõ xong mà bị đoán là "gõ thiếu" thì chưa sửa ngay: có thể bạn lỡ bấm cách giữa chữ (đà o → đào) nên đợi chữ kế tiếp
      .filter((i) => env.final || !(((i as { kind?: string }).kind === 'trunc' || (i as { kind?: string }).kind === 'near') && i.end + off >= guardEnd && i.end + off <= ps))
      .map((i) => ({ start: i.start + off, end: i.end + off, from: i.word, to: i.suggestions[0], sure: true as const }));
  };
  const finish = (fixes: Fix[]): LiveResult | null => {
    // Bỏ các chỗ chồng lên nhau (giữ chỗ dài hơn / đứng trước), áp tất cả một lượt từ cuối về đầu
    const sorted = fixes.slice().sort((a, b) => a.start - b.start || b.end - a.end);
    const kept: Fix[] = [];
    for (const f of sorted) if (!kept.length || f.start >= kept[kept.length - 1].end) kept.push(f);
    // Chữ bạn đã tự xóa / sửa lại rồi gõ đúng chữ đó lần nữa = chủ đích của bạn: không sửa, và nhớ luôn (ưu tiên hơn mọi cách tự sửa)
    const real = kept.filter((f) => {
      if (text.slice(f.start, f.end) === f.to) return false;
      const k = `${f.from.toLowerCase()}>${f.to.toLowerCase()}`;
      if (keep && (keep.has(k) || Array.from(keep).some((x) => x.startsWith(`${f.from.toLowerCase()}>`)))) { if (env.persistReject !== false) rejectFix(f.from, f.to); return false; }
      return true;
    });
    if (!real.length) return null;
    let out = text;
    for (const f of real.slice().reverse()) out = out.slice(0, f.start) + f.to + out.slice(f.end);
    let nc = caret;
    for (const f of real) {
      if (f.end <= caret) nc += f.to.length - (f.end - f.start);
      else if (f.start < caret) nc = f.start + f.to.length; // chỗ sửa trùm lên con trỏ
    }
    const changes = real.map((f) => ({ from: f.from, to: f.to }));
    const lastC = changes[changes.length - 1];
    return { text: out, from: lastC.from, to: lastC.to, changes, caret: Math.max(0, Math.min(out.length, nc)) };
  };
  // Chữ gõ KHÔNG DẤU: khôi phục dấu cho cả cụm trong một lần (không chờ từng chữ)
  const naAll: Fix[] = [];
  for (const pc of pieces) {
    const str = text.slice(pc.s, pc.e);
    if (!str) continue;
    // Chữ bị tách đôi ("tro ng", "nh ận") ghép lại trước, không đoán dấu từng mảnh
    const mg = env.mode === 'old' ? [] : checkNoisy(str, { dict, models, banned, corrections, rejected, ignore, selfText: env.selfText, mergesOnly: true });
    for (const i of mg) naAll.push({ start: i.start + pc.s, end: i.end + pc.s, from: i.word, to: i.suggestions[0] });
    for (const i of checkNoAccent(str, { dict, models, banned, corrections, rejected, ignore, selfText: env.selfText })) {
      if (i.confidence === 'sure' && !mg.some((m) => i.start < m.end && m.start < i.end)) naAll.push({ start: i.start + pc.s, end: i.end + pc.s, from: i.word, to: i.suggestions[0] });
    }
  }
  if (naAll.length) { const r = finish(naAll); if (r) return r; }
  // Chữ gõ thường mà trước đây bạn luôn viết hoa (N4, N7, Mỏ Cày Bắc…): viết hoa lại theo cách đã học
  const caseAll: Fix[] = [];
  for (const pc of pieces) {
    const str = text.slice(pc.s, pc.e);
    if (!str) continue;
    for (const i of checkLearnedCase(str, caseModel, caseRej)) caseAll.push({ start: i.start + pc.s, end: i.end + pc.s, from: i.word, to: i.to });
  }
  if (caseAll.length) { const r = finish(caseAll); if (r) return r; }
  // Địa danh nghe nhầm dấu / phụ âm cuối ("mở cày bắc", "thạnh ngải") → địa danh đã biết gần nhất
  if (env.places) {
    const placeAll: Fix[] = [];
    for (const pc of pieces) {
      const str = text.slice(pc.s, pc.e);
      if (!str) continue;
      for (const i of checkPlaces(str, env.places, { open: !env.final })) placeAll.push({ start: i.start + pc.s, end: i.end + pc.s, from: i.word, to: i.to });
    }
    if (placeAll.length) { const r = finish(placeAll); if (r) return r; }
  }
  let cands: Fix[] = [];
  for (const pc of pieces) {
    const str = text.slice(pc.s, pc.e);
    if (!str) continue;
    cands = cands.concat(scan(str, pc.s));
    // Chữ chưa rõ nghĩa (gõ dở / hỏng): quét riêng phần trước nó và phần sau nó, để chữ sai còn lại vẫn có ngữ cảnh đối chiếu
    const unclear = Array.from(str.matchAll(/[\p{L}\p{N}]+/gu)).filter((m) => /\p{L}/u.test(m[0]) && (/\d/.test(m[0]) || !dict.keys.has(syllableKey(m[0].toLowerCase()))));
    for (const u of unclear.slice(-8)) {
      const i = u.index ?? 0;
      if (i > 0) cands = cands.concat(scan(str.slice(0, i), pc.s));
      const after = i + u[0].length;
      if (after < str.length) cands = cands.concat(scan(str.slice(after), pc.s + after));
    }
  }
  return finish(cands);
}

/** Sửa liên tiếp: một chữ sửa xong có thể làm lộ chữ sai kế bên, nên quét lại toàn bộ ô ngay đến khi hết. */
export function liveFixAll(text: string, caret: number, env: LiveEnv, keep?: Set<string>): LiveResult | null {
  let cur = text;
  let cc = caret;
  const all: { from: string; to: string }[] = [];
  const seen = new Set<string>([text]);
  for (let k = 0; k < 12; k++) {
    const r = liveFixOnce(cur, cc, env, keep);
    if (!r || r.text === cur || seen.has(r.text)) break;
    all.push(...(r.changes && r.changes.length ? r.changes : [{ from: r.from, to: r.to }]));
    cur = r.text;
    cc = r.caret ?? cur.length;
    seen.add(cur);
  }
  if (!all.length) return null;
  const last = all[all.length - 1];
  return { text: cur, from: last.from, to: last.to, changes: all, caret: cc };
}
