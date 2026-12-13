/**
 * Học ký hiệu văn bản từ trích yếu  — thuần logic, KHÔNG đụng React / localStorage.
 *
 * Ý tưởng: lưu lại các cặp (trích yếu → ký hiệu, năm) đã gặp, rồi với trích yếu mới thì đếm xem các CỤM TỪ
 * (1–3 âm tiết liền nhau) của nó từng đi cùng ký hiệu nào, thuần đến đâu. Cụm vừa thuần vừa gặp nhiều lần
 * (vd "hộ nghèo") có trọng số cao; từ chung chung (vd "công", "báo") đi cùng nhiều ký hiệu nên tự bị giảm
 * trọng số — không cần danh sách "từ vô nghĩa" viết tay.
 *
 * Ký hiệu đổi tên theo năm (BVTE → TE …) được xử lý TỰ ĐỘNG, không cần khai báo nhóm: mỗi mẫu được tính
 * nặng/nhẹ theo khoảng cách giữa năm của nó và năm hồ sơ đang nhập (gần năm thì nặng) nên ký hiệu đúng
 * thời kỳ tự lên đầu.
 *
 * Dữ liệu gốc là danh sách MẪU; chỉ mục đếm cụm dựng lại từ mẫu (vài chục ms), nên nhập lại cùng một
 * file Excel không làm đếm đôi (mẫu trùng bị bỏ) và có thể gỡ một mẫu khi người dùng sửa lại ký hiệu.
 *
 * Ký hiệu được nhận diện bằng KHOÁ (codeKey): bỏ "/" đầu, bỏ "." cuối, không phân biệt hoa/thường.
 */
import { SuffixItem } from '../types';
import { normalizeSuffix } from './textFormatter';
import { isLearnOn } from './learnToggle';

// ============================================================
// HẰNG SỐ (đã chỉnh bằng kiểm thử chéo "bỏ-từng-dòng" trên dữ liệu thật)
// ============================================================

/** Cụm dài nhất tính bằng số âm tiết. */
const MAX_GRAM_WORDS = 3;
/**
 * Cụm phải xuất hiện ở ít nhất chừng này văn bản mới được coi là có bằng chứng.
 * = 1 (kiểm thử chéo trên dữ liệu thật: tốt hơn mức 2 ở MỌI cỡ dữ liệu, lợi thế còn tăng khi dữ liệu nhiều lên).
 */
const MIN_GRAM_DOCS = 1;
/** Ký hiệu (hoặc nhóm) có ít hơn chừng này mẫu thì bỏ qua — thường là gõ nhầm. */
const MIN_GROUP_DOCS = 3;
/**
 * Ngưỡng tự điền được HIỆU CHỈNH TỰ ĐỘNG theo dữ liệu của bạn: chọn ngưỡng thấp nhất mà kiểm thử chéo vẫn
 * đúng ≥ AUTO_TARGET_PRECISION. Dữ liệu càng nhiều/càng sạch thì ngưỡng càng thấp → tự điền được nhiều hơn.
 */
const AUTO_TARGET_PRECISION = 0.95;
/** Dưới chừng này văn bản chưa đủ để hiệu chỉnh → dùng ngưỡng mặc định (đo thực tế ≈ 97% đúng). */
const CALIBRATION_MIN_SAMPLES = 50;
const DEFAULT_AUTO_THRESHOLD = 0.8;
/** Không bao giờ tự điền khi ứng viên đầu chưa chiếm quá nửa tổng điểm. */
const MIN_AUTO_THRESHOLD = 0.5;
/** Ngưỡng chỉ được chọn nếu có ít nhất chừng này văn bản đạt — tránh chọn theo vài trường hợp may mắn. */
const MIN_AUTO_TRIALS = 10;
/** Hiệu chỉnh lại khi số mẫu đổi ≥ 5% (tối thiểu 20 mẫu). */
const RECALIBRATE_RATIO = 0.05;
const RECALIBRATE_MIN_DELTA = 20;

// ----- Tín hiệu bổ sung (chủ đề chung + các dòng vừa nhập) -----
/** Chỉ thử kết hợp khi có đủ mẫu để kiểm thử chéo đáng tin. */
const BLEND_MIN_SAMPLES = 200;
/** Số dòng học gần nhất dùng làm tín hiệu "đang nhập lô nào". */
const RECENT_WINDOW = 8;
/** Lưới trọng số thử: (chủ đề, dòng gần). Tổng ≤ 0.6 để phép đếm cụm vẫn là chủ đạo. */
const BLEND_TOPIC_GRID = [0, 0.15, 0.3, 0.45];
const BLEND_RECENT_GRID = [0, 0.1, 0.2, 0.3];
/** Chỉ bật tín hiệu bổ sung nếu kiểm thử chéo cho thấy tốt hơn ít nhất chừng này (tỉ lệ số trường hợp, tối thiểu 2 ca). */
const BLEND_MIN_GAIN_RATIO = 0.003;
/** Số ứng viên tối đa trả về cho thanh gợi ý. */
const MAX_CANDIDATES = 8;
/** Ứng viên ngoài top 2 chỉ được gợi ý nếu chiếm ít nhất chừng này tổng điểm (tránh rối mắt vì ký hiệu "chạy theo"). */
const MIN_CANDIDATE_SHARE = 0.05;
const MAX_REASONS = 3;
/** Giới hạn mẫu mỗi Loại VB (quá thì bỏ mẫu cũ nhất) để không phình localStorage. */
export const MAX_SAMPLES_PER_TEMPLATE = 20000;
const MAX_NAME_LENGTH = 300;

/**
 * Trọng số theo năm: mẫu cùng năm hồ sơ nặng 1, mẫu cách càng xa càng nhẹ (nhưng không dưới YEAR_WEIGHT_FLOOR
 * để dữ liệu cũ vẫn còn giá trị). Mẫu hoặc hồ sơ không rõ năm thì nặng 1.
 */
const YEAR_WEIGHT_FLOOR = 0.3;
const YEAR_WEIGHT_DECAY = 1.5;
/** Trọng số của mẫu do người dùng tự sửa lại ký hiệu — tín hiệu mạnh nhất. */
export const CORRECTED_SAMPLE_WEIGHT = 2;
/** Từ khoá gắn tay của phiên bản cũ chỉ là cụm ngắn, tin vừa phải. */
const LEGACY_KEYWORD_WEIGHT = 0.5;

// ============================================================
// KIỂU DỮ LIỆU
// ============================================================

/** Một văn bản đã học. Tên trường viết tắt để file lưu gọn. */
export interface LearnedSample {
  /** Trích yếu đã chuẩn hoá (normalizeName). */
  n: string;
  /** Khoá ký hiệu (codeKey). */
  k: string;
  /** Năm của văn bản, nếu biết. */
  y?: number;
  /** Trọng số (mặc định 1). */
  w?: number;
}

export interface LearnedTemplateData {
  samples: LearnedSample[];
}

export interface LearnedModelData {
  version: 1;
  /** Chỉ các Loại VB trong danh sách này mới học thêm và gợi ý. */
  enabledTemplates: string[];
  templates: Record<string, LearnedTemplateData>;
  /** Các Loại VB đã nạp từ khoá gắn tay cũ (chỉ nạp một lần). */
  legacyMerged?: string[];
}

export interface SuffixCandidate {
  /** Mã ký hiệu trong danh mục (SuffixItem.code). */
  code: string;
  /** Phần điểm của ứng viên trên tổng điểm các ứng viên (0..1). */
  share: number;
}

export interface SuffixPrediction {
  /** Ứng viên đầu (đã chọn đúng thời kỳ theo năm). */
  code: string;
  /** 0..1 — phần điểm mà ứng viên đầu chiếm trong tổng điểm. */
  confidence: number;
  /** Đủ tin cậy để tự điền. */
  autoApply: boolean;
  /** Trích yếu trùng nguyên văn một văn bản đã học. */
  exact: boolean;
  /** Tối đa MAX_CANDIDATES ứng viên có trong danh mục, đã lọc ứng viên quá yếu; ứng viên đầu là `code`. */
  candidates: SuffixCandidate[];
  /** Cụm từ làm căn cứ cho ứng viên đầu. */
  reasons: { phrase: string; count: number }[];
  /** Tín hiệu bổ sung đã góp phần cho ứng viên đầu (chỉ có khi kiểm thử chéo cho thấy chúng có ích). */
  signals?: ('topic' | 'recent')[];
}

export interface PredictContext {
  /** Năm hồ sơ — mẫu gần năm này được tính nặng hơn. */
  year?: number;
  /** Ký hiệu của Loại VB đang nhập (danh mục hiện có). */
  available: SuffixItem[];
}

export interface EvaluationResult {
  total: number;
  /** Đoán đúng ở vị trí 1 (tính cả trường hợp không tự điền). */
  top1Correct: number;
  /** Đúng nếu ký hiệu thật nằm trong 3 gợi ý đầu — đây là mức "chọn nhanh được không cần mở danh sách". */
  top3Correct: number;
  /** Số văn bản mà app sẽ TỰ ĐIỀN, và trong đó bao nhiêu đúng. */
  autoApplied: number;
  autoCorrect: number;
  /** Ngưỡng tự điền đang dùng (Infinity = dữ liệu chưa đủ chắc để tự điền, chỉ gợi ý). */
  autoThreshold: number;
}

export interface CodeStat {
  key: string;
  count: number;
  years: number[];
}

// ============================================================
// CHUẨN HOÁ
// ============================================================

/** Khoá ký hiệu: "/SLĐTBXH-NCC", "slđtbxh-ncc." → "slđtbxh-ncc". */
export const codeKey = (code: string | undefined | null): string =>
  normalizeSuffix(code).replace(/^\/+/, '').replace(/\.+$/, '').trim();

/** Chuẩn hoá trích yếu: NFC, bỏ khoảng trắng không ngắt (Excel hay có), chữ thường. */
export function normalizeName(raw: string | undefined | null): string {
  return String(raw ?? '')
    .normalize('NFC')
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH);
}

const sampleKey = (s: LearnedSample): string => `${s.y ?? ''}|${s.k}|${s.n}`;

const tokenize = (name: string): string[] => name.split(/[^\p{L}]+/u).filter(Boolean);

/** Các cụm 1–3 âm tiết (không lặp). Số và ký tự lẻ bị bỏ để không sinh cụm rác. */
export function extractGrams(name: string): string[] {
  const words = tokenize(name);
  const grams = new Set<string>();
  for (let n = 1; n <= MAX_GRAM_WORDS; n++) {
    for (let i = 0; i + n <= words.length; i++) {
      if (n === 1 && words[i].length < 2) continue;
      grams.add(words.slice(i, i + n).join(' '));
    }
  }
  return [...grams];
}

/** Từ và cặp từ liền nhau (không lấy số) — đơn vị của mô hình chủ đề. */
function topicGrams(name: string): string[] {
  const words = tokenize(name);
  const out = new Set<string>();
  words.forEach((w, i) => {
    if (w.length >= 2) out.add(w);
    if (i + 1 < words.length) out.add(`${w} ${words[i + 1]}`);
  });
  return [...out];
}

// ============================================================
// CHỈ MỤC ĐẾM CỤM (một chỉ mục cho mỗi Loại VB)
// ============================================================

/** Số mẫu (đã nhân trọng số) theo năm; năm 0 = không rõ năm. */
type YearCounts = Map<number, number>;
type PerCode = Map<string, YearCounts>;

const NO_YEAR = 0;

const bumpYear = (counts: YearCounts, year: number, delta: number): void => {
  const next = (counts.get(year) ?? 0) + delta;
  if (next > 1e-9) counts.set(year, next);
  else counts.delete(year);
};

const nestedPerCode = (map: Map<string, PerCode>, key: string): PerCode => {
  let inner = map.get(key);
  if (!inner) map.set(key, (inner = new Map()));
  return inner;
};

const yearsOf = (perCode: PerCode, code: string): YearCounts => {
  let counts = perCode.get(code);
  if (!counts) perCode.set(code, (counts = new Map()));
  return counts;
};

/** Trọng số của một mẫu năm `sampleYear` khi đoán cho năm `queryYear`. */
export function yearWeight(sampleYear: number, queryYear: number | undefined): number {
  if (!queryYear || sampleYear === NO_YEAR) return 1;
  return YEAR_WEIGHT_FLOOR + (1 - YEAR_WEIGHT_FLOOR) * Math.exp(-Math.abs(sampleYear - queryYear) / YEAR_WEIGHT_DECAY);
}

const sumYears = (counts: YearCounts | undefined): number => {
  let sum = 0;
  for (const count of counts?.values() ?? []) sum += count;
  return sum;
};

/** Tổng số mẫu đã tính trọng số năm của một ký hiệu. */
const weightedTotal = (counts: YearCounts, queryYear: number | undefined): number => {
  let sum = 0;
  for (const [year, count] of counts) sum += count * yearWeight(year, queryYear);
  return sum;
};

interface RankedCode {
  code: string;
  score: number;
}

class TemplateIndex {
  /** codeKey → số văn bản (đã nhân trọng số mẫu, chưa nhân trọng số năm) — để loại ký hiệu quá ít mẫu. */
  readonly codeDocs = new Map<string, number>();
  /** cụm → (ký hiệu → số mẫu theo năm). */
  private readonly grams = new Map<string, PerCode>();
  /** trích yếu nguyên văn → (ký hiệu → số mẫu theo năm). */
  private readonly exact = new Map<string, PerCode>();
  private readonly seen = new Set<string>();
  /** Mô hình chủ đề (Naive Bayes trên từ + cặp từ): ký hiệu → { số văn bản, tổng cụm, đếm từng cụm }. */
  private readonly topic = new Map<string, { docs: number; tot: number; g: Map<string, number> }>();
  private readonly topicDf = new Map<string, number>();
  private topicN = 0;

  constructor(samples: LearnedSample[]) {
    for (const s of samples) this.add(s);
  }

  /** Thêm mẫu; trả false nếu đã có mẫu y hệt. */
  add(sample: LearnedSample): boolean {
    const id = sampleKey(sample);
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    this.apply(sample, 1);
    return true;
  }

  /** Gỡ hẳn một mẫu (khi người dùng sửa lại). */
  remove(sample: LearnedSample): void {
    if (this.seen.delete(sampleKey(sample))) this.apply(sample, -1);
  }

  /** Gỡ tạm một mẫu (dùng cho kiểm thử chéo) — phải gọi restore ngay sau đó. */
  detach(sample: LearnedSample): void {
    this.apply(sample, -1);
  }

  restore(sample: LearnedSample): void {
    this.apply(sample, 1);
  }

  private apply(sample: LearnedSample, sign: 1 | -1): void {
    const w = (sample.w ?? 1) * sign;
    const year = sample.y ?? NO_YEAR;
    this.codeDocs.set(sample.k, (this.codeDocs.get(sample.k) ?? 0) + w);
    bumpYear(yearsOf(nestedPerCode(this.exact, sample.n), sample.k), year, w);
    for (const gram of extractGrams(sample.n)) bumpYear(yearsOf(nestedPerCode(this.grams, gram), sample.k), year, w);
    // Mô hình chủ đề.
    let cls = this.topic.get(sample.k);
    if (!cls) this.topic.set(sample.k, (cls = { docs: 0, tot: 0, g: new Map() }));
    cls.docs += w;
    this.topicN += w;
    for (const g of topicGrams(sample.n)) {
      cls.g.set(g, (cls.g.get(g) ?? 0) + w);
      cls.tot += w;
      this.topicDf.set(g, (this.topicDf.get(g) ?? 0) + w);
    }
  }

  /**
   * Xác suất theo CHỦ ĐỀ của từng ký hiệu dùng được: cộng bằng chứng của MỌI từ (kể cả từ chưa từng đi cùng cụm nào
   * với ký hiệu đó), từ hiếm nặng hơn từ chung chung. Khác phép đếm cụm ở chỗ biết "cầu, đường, nhà văn hóa" cùng thuộc một nhóm.
   */
  topicProbs(name: string): Map<string, number> {
    const gs = topicGrams(name);
    const codes = [...this.topic].filter(([k]) => this.isUsable(k));
    const out = new Map<string, number>();
    if (codes.length === 0 || this.topicN <= 0) return out;
    const V = Math.max(1, this.topicDf.size);
    const norm = Math.max(1, Math.log(this.topicN) / 2);
    const sc = codes.map(([, c]) => {
      let ll = Math.log(Math.max(c.docs, 1e-9) / this.topicN);
      for (const g of gs) {
        const idf = Math.log(1 + this.topicN / (1 + (this.topicDf.get(g) ?? 0)));
        ll += (idf * Math.log(((c.g.get(g) ?? 0) + 0.1) / (c.tot + 0.1 * V))) / norm;
      }
      return ll;
    });
    const m = Math.max(...sc);
    const temp = Math.max(4, gs.length) / 4;
    const ex = sc.map((x) => Math.exp((x - m) / temp));
    const z = ex.reduce((a, b) => a + b, 0) || 1;
    codes.forEach(([k], i) => out.set(k, ex[i] / z));
    return out;
  }

  isUsable(code: string): boolean {
    return (this.codeDocs.get(code) ?? 0) >= MIN_GROUP_DOCS - 1e-9;
  }

  docsOf(code: string): number {
    return this.codeDocs.get(code) ?? 0;
  }

  /** Xếp hạng các ký hiệu cho một trích yếu. `exact` = trùng nguyên văn một văn bản đã học. */
  rank(name: string, year: number | undefined): { ranked: RankedCode[]; exact: boolean } {
    const exactHits = this.exact.get(name);
    if (exactHits) {
      const ranked = [...exactHits]
        .map(([code, counts]) => ({ code, score: weightedTotal(counts, year) }))
        .filter((r) => r.score > 0);
      if (ranked.length > 0) return { ranked: sortRanked(ranked), exact: true };
    }

    const scores = new Map<string, number>();
    for (const gram of extractGrams(name)) {
      for (const [code, score] of this.gramScores(gram, year)) scores.set(code, (scores.get(code) ?? 0) + score);
    }
    return { ranked: sortRanked([...scores].map(([code, score]) => ({ code, score }))), exact: false };
  }

  /**
   * Điểm của một cụm cho từng ký hiệu = độ thuần² × ln(1 + số văn bản) × số âm tiết,
   * trong đó số văn bản đã nhân trọng số năm. Cụm dài, thuần, gặp nhiều ở gần năm hồ sơ → nặng.
   */
  private gramScores(gram: string, year: number | undefined): [string, number][] {
    const perCode = this.grams.get(gram);
    if (!perCode) return [];
    const weighted: [string, number][] = [];
    let total = 0;
    for (const [code, counts] of perCode) {
      if (!this.isUsable(code)) continue;
      const w = weightedTotal(counts, year);
      if (w <= 0) continue;
      weighted.push([code, w]);
      total += w;
    }
    if (total < MIN_GRAM_DOCS * YEAR_WEIGHT_FLOOR) return [];
    const weight = Math.log(1 + total) * gram.split(' ').length;
    return weighted.map(([code, w]) => [code, (w / total) ** 2 * weight]);
  }

  /** Các cụm đóng góp nhiều nhất cho một ký hiệu — để giải thích vì sao gợi ý. */
  explain(name: string, code: string, year: number | undefined): { phrase: string; count: number }[] {
    const hits = extractGrams(name)
      .map((gram) => ({
        phrase: gram,
        count: Math.round(sumYears(this.grams.get(gram)?.get(code))),
        score: this.gramScores(gram, year).find(([c]) => c === code)?.[1] ?? 0,
      }))
      .filter((h) => h.score > 0)
      .sort((a, b) => b.score - a.score);

    const chosen: { phrase: string; count: number }[] = [];
    for (const hit of hits) {
      // Bỏ cụm nằm trọn trong cụm dài hơn đã chọn (vd "nghèo" khi đã có "hộ nghèo").
      if (chosen.some((c) => c.phrase.includes(hit.phrase))) continue;
      chosen.push({ phrase: hit.phrase, count: hit.count });
      if (chosen.length >= MAX_REASONS) break;
    }
    return chosen;
  }
}

function sortRanked(list: RankedCode[]): RankedCode[] {
  return list.sort((a, b) => b.score - a.score || a.code.localeCompare(b.code));
}

/** Độ tin cậy = điểm ứng viên đầu / tổng điểm. Chỉ có 1 ứng viên → 1. */
function confidenceOf(ranked: RankedCode[]): number {
  const total = ranked.reduce((sum, r) => sum + r.score, 0);
  return total > 0 ? ranked[0].score / total : 0;
}

interface Trial {
  confidence: number;
  correct: boolean;
  inTop3: boolean;
}

/** Trọng số tín hiệu bổ sung đã chọn cho một Loại VB (0/0 = giữ nguyên cách đếm cụm như cũ). */
interface BlendWeights {
  topic: number;
  recent: number;
}
const NO_BLEND: BlendWeights = { topic: 0, recent: 0 };

/** Dữ liệu một lần kiểm thử chéo ở dạng mảng đã chuẩn hoá, để thử nhiều bộ trọng số rất nhanh. */
interface RawTrial {
  key: string;
  codes: string[];
  /** Xác suất theo từng tín hiệu, cùng thứ tự với `codes`. */
  pb: Float64Array;
  pt: Float64Array;
  pr: Float64Array;
}

/** Dựng RawTrial từ điểm cụm + xác suất chủ đề + các dòng vừa nhập (cùng công thức với blendRanked). */
function makeRawTrial(
  key: string,
  base: RankedCode[],
  topic: Map<string, number>,
  recent: string[],
  usable: (code: string) => boolean
): RawTrial {
  const baseTotal = base.reduce((sum, r) => sum + r.score, 0) || 1;
  const rec = new Map<string, number>();
  let recTotal = 0;
  recent.forEach((code, i) => {
    if (!usable(code)) return;
    rec.set(code, (rec.get(code) ?? 0) + (i + 1));
    recTotal += i + 1;
  });
  const codes = [...new Set<string>([...base.map((r) => r.code), ...topic.keys(), ...rec.keys()])];
  const baseMap = new Map(base.map((r) => [r.code, r.score / baseTotal]));
  return {
    key,
    codes,
    pb: Float64Array.from(codes, (c) => baseMap.get(c) ?? 0),
    pt: Float64Array.from(codes, (c) => topic.get(c) ?? 0),
    pr: Float64Array.from(codes, (c) => (recTotal > 0 ? (rec.get(c) ?? 0) / recTotal : 0)),
  };
}

/** Chấm một RawTrial với bộ trọng số `w`: độ tin cậy của ứng viên đầu, đúng ở vị trí 1 / trong 3 đầu. */
function scoreRawTrial(t: RawTrial, w: BlendWeights): Trial {
  const wBase = 1 - w.topic - w.recent;
  let total = 0;
  let keyScore = 0;
  const scores = new Float64Array(t.codes.length);
  for (let i = 0; i < t.codes.length; i++) {
    const sc = wBase * t.pb[i] + w.topic * t.pt[i] + w.recent * t.pr[i];
    scores[i] = sc;
    if (sc > 0) total += sc;
    if (t.codes[i] === t.key) keyScore = sc;
  }
  // Hạng của ký hiệu thật = số ký hiệu có điểm cao hơn (hoà điểm: ký hiệu có mã nhỏ hơn đứng trước, như sortRanked).
  let ahead = 0;
  let top = 0;
  for (let i = 0; i < t.codes.length; i++) {
    if (scores[i] > top) top = scores[i];
    if (scores[i] > keyScore || (scores[i] === keyScore && scores[i] > 0 && t.codes[i] !== t.key && t.codes[i].localeCompare(t.key) < 0)) ahead++;
  }
  return { confidence: total > 0 ? top / total : 0, correct: keyScore > 0 && ahead === 0, inTop3: keyScore > 0 && ahead < 3 };
}

/**
 * Kết hợp: điểm cụm (chuẩn hoá về xác suất) + xác suất chủ đề + tần suất ký hiệu trong các dòng vừa nhập.
 * Trọng số 0/0 trả lại đúng bảng điểm cũ (không chuẩn hoá lại) nên hành vi cũ được giữ nguyên.
 */
function blendRanked(
  base: RankedCode[],
  topic: Map<string, number>,
  recent: string[],
  usable: (code: string) => boolean,
  w: BlendWeights
): RankedCode[] {
  if (w.topic <= 0 && w.recent <= 0) return base;
  const baseTotal = base.reduce((sum, r) => sum + r.score, 0) || 1;
  const rec = new Map<string, number>();
  let recTotal = 0;
  recent.forEach((code, i) => {
    if (!usable(code)) return;
    rec.set(code, (rec.get(code) ?? 0) + (i + 1));
    recTotal += i + 1;
  });
  const keys = new Set<string>([...base.map((r) => r.code), ...topic.keys(), ...rec.keys()]);
  const wBase = 1 - w.topic - w.recent;
  const baseMap = new Map(base.map((r) => [r.code, r.score / baseTotal]));
  return sortRanked(
    [...keys].map((code) => ({
      code,
      score:
        wBase * (baseMap.get(code) ?? 0) +
        w.topic * (topic.get(code) ?? 0) +
        (recTotal > 0 ? w.recent * ((rec.get(code) ?? 0) / recTotal) : 0),
    }))
  ).filter((r) => r.score > 0);
}

/**
 * Chọn ngưỡng tự điền thấp nhất mà các văn bản có độ tin cậy ≥ ngưỡng vẫn đúng ≥ AUTO_TARGET_PRECISION.
 * Trả Infinity nếu không có ngưỡng nào đạt (khi đó không tự điền, chỉ gợi ý).
 */
function pickAutoThreshold(trials: Trial[]): number {
  if (trials.length < CALIBRATION_MIN_SAMPLES) return DEFAULT_AUTO_THRESHOLD;
  const sorted = [...trials].sort((a, b) => b.confidence - a.confidence);
  let correct = 0;
  let threshold = Infinity;
  sorted.forEach((trial, i) => {
    if (trial.correct) correct += 1;
    const isBoundary = i === sorted.length - 1 || sorted[i + 1].confidence < trial.confidence;
    if (isBoundary && i + 1 >= MIN_AUTO_TRIALS && correct / (i + 1) >= AUTO_TARGET_PRECISION) {
      threshold = Math.max(trial.confidence, MIN_AUTO_THRESHOLD);
    }
  });
  return threshold;
}

/** Giữ ứng viên đầu, ứng viên thứ hai và các ứng viên còn lại nếu chiếm đủ tỉ trọng điểm. */
function selectCandidates<T extends { score: number }>(list: T[], total: number): T[] {
  return list.filter((c, i) => i < 2 || c.score / total >= MIN_CANDIDATE_SHARE).slice(0, MAX_CANDIDATES);
}

// ============================================================
// BỘ HỌC (giữ dữ liệu + chỉ mục)
// ============================================================

export const createEmptyLearnedData = (): LearnedModelData => ({ version: 1, enabledTemplates: [], templates: {} });

const emptyTemplateData = (): LearnedTemplateData => ({ samples: [] });

const cleanSample = (raw: LearnedSample): LearnedSample => ({
  n: normalizeName(raw.n),
  k: codeKey(raw.k),
  ...(raw.y ? { y: raw.y } : {}),
  ...(raw.w && raw.w !== 1 ? { w: raw.w } : {}),
});

export class SuffixLearner {
  private readonly data: LearnedModelData;
  private readonly indexes = new Map<string, TemplateIndex>();
  /** Ngưỡng tự điền đã hiệu chỉnh cho mỗi Loại VB, kèm số mẫu lúc hiệu chỉnh. */
  private readonly calibrations = new Map<string, { threshold: number; samples: number; blend: BlendWeights }>();

  constructor(data: LearnedModelData = createEmptyLearnedData()) {
    this.data = data;
  }

  /** Dữ liệu để lưu. Không sửa trực tiếp — dùng các hàm bên dưới. */
  getData(): LearnedModelData {
    return this.data;
  }

  /** Học ký hiệu theo ô tick của từng Loại VB (mặc định: bật cho Công văn, tắt cho loại khác). */
  isEnabled(template: string): boolean {
    return isLearnOn(template);
  }

  /** Giữ lại để tương thích dữ liệu/sao lưu cũ: chỉ ghi nhận bật, không còn cách tắt. */
  setEnabled(template: string, enabled: boolean): void {
    if (!enabled) return;
    if (!this.data.enabledTemplates.includes(template)) this.data.enabledTemplates = [...this.data.enabledTemplates, template];
  }

  private templateData(template: string): LearnedTemplateData {
    return (this.data.templates[template] ??= emptyTemplateData());
  }

  private indexFor(template: string): TemplateIndex {
    let index = this.indexes.get(template);
    if (!index) {
      index = new TemplateIndex(this.templateData(template).samples);
      this.indexes.set(template, index);
    }
    return index;
  }

  /** Học thêm mẫu. Trả về số mẫu MỚI thực sự được thêm (mẫu trùng bị bỏ qua). */
  learn(template: string, samples: LearnedSample[]): number {
    const data = this.templateData(template);
    const index = this.indexFor(template);
    let added = 0;
    for (const raw of samples) {
      const sample = cleanSample(raw);
      if (!sample.n || !sample.k || !index.add(sample)) continue;
      data.samples.push(sample);
      added += 1;
    }
    if (data.samples.length > MAX_SAMPLES_PER_TEMPLATE) {
      data.samples.splice(0, data.samples.length - MAX_SAMPLES_PER_TEMPLATE);
      this.indexes.delete(template); // dựng lại từ mẫu còn giữ
      this.calibrations.delete(template);
    }
    return added;
  }

  /** Gỡ một mẫu đã học (cùng trích yếu, ký hiệu, năm). Trả true nếu có gỡ. */
  unlearn(template: string, raw: LearnedSample): boolean {
    const data = this.data.templates[template];
    if (!data) return false;
    const target = cleanSample(raw);
    const id = sampleKey(target);
    const at = data.samples.findIndex((s) => sampleKey(s) === id);
    if (at < 0) return false;
    const [stored] = data.samples.splice(at, 1);
    this.indexFor(template).remove(stored);
    return true;
  }

  /**
   * Người dùng sửa lại một văn bản: gỡ bản học cũ rồi học bản mới với trọng số cao.
   * `before` có thể chưa từng được học (vd dòng nhập từ Excel) — khi đó chỉ học bản mới.
   */
  relearn(
    template: string,
    before: { sample: LearnedSample; template: string } | null,
    after: LearnedSample,
    weight: number = CORRECTED_SAMPLE_WEIGHT
  ): boolean {
    const removed = before ? this.unlearn(before.template, before.sample) : false;
    const added = this.learn(template, [{ ...after, w: weight }]) > 0;
    return removed || added;
  }

  /**
   * Nạp từ khoá gắn tay của phiên bản cũ vào bộ học — chỉ làm MỘT lần cho mỗi Loại VB.
   * Trả số mẫu mới thêm (0 nếu đã nạp trước đó hoặc không có từ khoá).
   */
  mergeLegacyKeywords(template: string, items: SuffixItem[]): number {
    const done = (this.data.legacyMerged ??= []);
    if (done.includes(template)) return 0;
    done.push(template);
    const samples = items
      .filter((item) => item.templateRef === template)
      .flatMap((item) => (item.keywords ?? []).map((keyword) => ({ n: keyword, k: item.code, w: LEGACY_KEYWORD_WEIGHT })));
    return this.learn(template, samples);
  }

  /** Xoá toàn bộ dữ liệu đã học của một Loại VB (hoặc tất cả nếu bỏ trống). */
  reset(template?: string): void {
    if (template === undefined) {
      this.data.templates = {};
      this.indexes.clear();
      this.calibrations.clear();
    } else {
      delete this.data.templates[template];
      this.indexes.delete(template);
      this.calibrations.delete(template);
    }
  }

  /** Xoá toàn bộ mẫu đã học của MỘT ký hiệu trong một Loại VB. Trả số mẫu đã xoá. */
  removeCode(template: string, key: string): number {
    const data = this.data.templates[template];
    if (!data) return 0;
    const before = data.samples.length;
    data.samples = data.samples.filter((s) => s.k !== key);
    this.indexes.delete(template);
    this.calibrations.delete(template);
    return before - data.samples.length;
  }

  sampleCount(template: string): number {
    return this.data.templates[template]?.samples.length ?? 0;
  }

  /** Thống kê theo ký hiệu, nhiều nhất trước. */
  codeStats(template: string): CodeStat[] {
    const byKey = new Map<string, { count: number; years: Set<number> }>();
    for (const s of this.data.templates[template]?.samples ?? []) {
      const entry = byKey.get(s.k) ?? { count: 0, years: new Set<number>() };
      entry.count += 1;
      if (s.y) entry.years.add(s.y);
      byKey.set(s.k, entry);
    }
    return [...byKey]
      .map(([key, e]) => ({ key, count: e.count, years: [...e.years].sort((a, b) => a - b) }))
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  }

  // ----- Dự đoán -----

  predict(template: string, rawName: string, ctx: PredictContext): SuffixPrediction | null {
    if (!this.isEnabled(template) || !this.data.templates[template]) return null;
    const name = normalizeName(rawName);
    if (!name) return null;

    const index = this.indexFor(template);
    const cal = this.calibrate(template);
    const base = index.rank(name, ctx.year);
    const exact = base.exact;
    if (base.ranked.length === 0) return null;
    // Tín hiệu bổ sung chỉ chạy khi kiểm thử chéo đã xác nhận chúng có ích (blend ≠ 0/0) và trích yếu không trùng nguyên văn.
    const useBlend = !exact && (cal.blend.topic > 0 || cal.blend.recent > 0);
    const topic = useBlend && cal.blend.topic > 0 ? index.topicProbs(name) : new Map<string, number>();
    const recent = useBlend ? this.recentCodes(template) : [];
    const ranked = useBlend ? blendRanked(base.ranked, topic, recent, (c) => index.isUsable(c), cal.blend) : base.ranked;
    if (ranked.length === 0) return null;

    const total = ranked.reduce((sum, r) => sum + r.score, 0);
    if (total <= 0) return null;

    // Chỉ ký hiệu có trong danh mục mới chọn được; ký hiệu thiếu trong danh mục bị bỏ qua khi gợi ý.
    const catalog = new Map(ctx.available.map((item) => [codeKey(item.code), item.code]));
    const resolved = ranked.flatMap((r) => (catalog.has(r.code) ? [{ ...r, code: catalog.get(r.code) as string, key: r.code }] : []));
    if (resolved.length === 0) return null;

    const confidence = confidenceOf(ranked);
    const topIsInCatalog = resolved[0].key === ranked[0].code;
    return {
      code: resolved[0].code,
      confidence,
      autoApply: topIsInCatalog && confidence >= cal.threshold,
      exact,
      candidates: selectCandidates(resolved, total).map((r) => ({ code: r.code, share: r.score / total })),
      reasons: exact ? [] : index.explain(name, resolved[0].key, ctx.year),
      ...(useBlend ? { signals: signalsFor(resolved[0].key, topic, recent, cal.blend) } : {}),
    };
  }

  /** Các ký hiệu của những dòng học gần nhất (cũ → mới) — tín hiệu "đang nhập lô nào". */
  private recentCodes(template: string): string[] {
    const samples = this.data.templates[template]?.samples ?? [];
    return samples.slice(-RECENT_WINDOW).map((s) => s.k);
  }

  /** Kiểm thử chéo "bỏ từng dòng": giấu từng văn bản đi, chấm bằng các tín hiệu rồi để bước sau đối chiếu ký hiệu thật. */
  private rawTrials(template: string): RawTrial[] {
    const samples = this.data.templates[template]?.samples ?? [];
    const index = this.indexFor(template);
    const pending: { key: string; ranked: RankedCode[]; topic: Map<string, number>; recent: string[] }[] = [];
    samples.forEach((sample, i) => {
      // Ký hiệu quá ít mẫu bị bỏ qua khi dự đoán thật, nên không đưa vào kiểm thử.
      if (index.docsOf(sample.k) < MIN_GROUP_DOCS + 1) return;
      index.detach(sample);
      const { ranked } = index.rank(sample.n, sample.y);
      const topic = samples.length >= BLEND_MIN_SAMPLES ? index.topicProbs(sample.n) : new Map<string, number>();
      index.restore(sample);
      pending.push({ key: sample.k, ranked, topic, recent: samples.slice(Math.max(0, i - RECENT_WINDOW), i).map((s) => s.k) });
    });
    // Dựng sau khi đã trả mọi mẫu về chỉ mục để isUsable phản ánh dữ liệu đầy đủ.
    return pending.map((p) => makeRawTrial(p.key, p.ranked, p.topic, p.recent, (c) => index.isUsable(c)));
  }

  /**
   * Hiệu chỉnh một Loại VB: chọn ngưỡng tự điền VÀ trọng số tín hiệu bổ sung bằng kiểm thử chéo.
   * Tín hiệu bổ sung chỉ được bật khi KHÔNG làm kém đi so với cách đếm cụm hiện tại ở cả ba chỉ số
   * (đúng ở gợi ý đầu, đúng trong 3 gợi ý đầu, số văn bản tự điền được) và tốt hơn rõ rệt ở ít nhất một chỉ số.
   * Không đạt thì dùng 0/0 = đúng như phiên bản trước.
   */
  private computeCalibration(template: string): { threshold: number; blend: BlendWeights; trials: Trial[] } {
    const raw = this.rawTrials(template);
    const run = (w: BlendWeights) => {
      const trials: Trial[] = raw.map((t) => scoreRawTrial(t, w));
      const threshold = pickAutoThreshold(trials);
      const auto = Number.isFinite(threshold) ? trials.filter((t) => t.confidence >= threshold).length : 0;
      const top1 = trials.filter((t) => t.correct).length;
      const top3 = trials.filter((t) => t.inTop3).length;
      return { trials, threshold, auto, top1, top3 };
    };
    const base = run(NO_BLEND);
    let best = { ...base, blend: NO_BLEND };
    if (raw.length >= BLEND_MIN_SAMPLES) {
      const need = Math.max(2, Math.ceil(raw.length * BLEND_MIN_GAIN_RATIO));
      let bestGain = need - 1;
      for (const wt of BLEND_TOPIC_GRID) {
        for (const wr of BLEND_RECENT_GRID) {
          if ((wt === 0 && wr === 0) || wt + wr > 0.6 + 1e-9) continue;
          const r = run({ topic: wt, recent: wr });
          if (r.top1 < base.top1 || r.top3 < base.top3 || r.auto < base.auto) continue;
          const gain = r.top1 - base.top1 + (r.top3 - base.top3) + (r.auto - base.auto);
          if (gain > bestGain) {
            bestGain = gain;
            best = { ...r, blend: { topic: wt, recent: wr } };
          }
        }
      }
    }
    return { threshold: best.threshold, blend: best.blend, trials: best.trials };
  }

  /** Ngưỡng tự điền + trọng số tín hiệu của một Loại VB (tự hiệu chỉnh lại khi dữ liệu đổi đáng kể). */
  private calibrate(template: string): { threshold: number; blend: BlendWeights } {
    const samples = this.sampleCount(template);
    const cached = this.calibrations.get(template);
    const staleBy = Math.max(RECALIBRATE_MIN_DELTA, Math.ceil((cached?.samples ?? 0) * RECALIBRATE_RATIO));
    if (cached && Math.abs(samples - cached.samples) < staleBy) return cached;

    const { threshold, blend } = this.computeCalibration(template);
    const entry = { threshold, blend, samples };
    this.calibrations.set(template, entry);
    return entry;
  }

  /** Ngưỡng tự điền hiện hành của một Loại VB. */
  autoThreshold(template: string): number {
    return this.calibrate(template).threshold;
  }

  /** Trọng số tín hiệu bổ sung đang dùng (0/0 = chỉ đếm cụm như cũ) — để hiển thị / kiểm thử. */
  blendWeights(template: string): { topic: number; recent: number } {
    return this.calibrate(template).blend;
  }

  /** Độ chính xác thực của dữ liệu đang có, theo đúng ngưỡng tự điền và tín hiệu đang dùng. */
  evaluate(template: string): EvaluationResult {
    const { threshold, blend, trials } = this.computeCalibration(template);
    this.calibrations.set(template, { threshold, blend, samples: this.sampleCount(template) });

    const auto = trials.filter((t) => t.confidence >= threshold);
    return {
      total: trials.length,
      top1Correct: trials.filter((t) => t.correct).length,
      top3Correct: trials.filter((t) => t.inTop3).length,
      autoApplied: auto.length,
      autoCorrect: auto.filter((t) => t.correct).length,
      autoThreshold: threshold,
    };
  }
}

/** Tín hiệu bổ sung nào đã góp phần cho ứng viên đầu (để hiển thị cho người dùng thấy). */
function signalsFor(code: string, topic: Map<string, number>, recent: string[], w: BlendWeights): ('topic' | 'recent')[] {
  const out: ('topic' | 'recent')[] = [];
  if (w.topic > 0 && (topic.get(code) ?? 0) >= 0.5) out.push('topic');
  if (w.recent > 0 && recent.filter((c) => c === code).length >= 2) out.push('recent');
  return out;
}
