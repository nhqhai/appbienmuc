// ============================================================
// TEXT FORMATTER — Pipeline xử lý text cho gõ tay và giọng nói
// ============================================================
import { ALL_ADMIN_PLACES, PLACE_MISHEAR_RULES } from './administrativePlaces';
import { parseDictValue, ParsedDictValue } from './dictSpacing';

// ============================================================
// ✅ REGEX CACHE
// ============================================================
const REGEX_CACHE = new Map<string, RegExp>();

function getCachedRegex(pattern: string, flags: string): RegExp {
  const key = flags + '::' + pattern;
  let re = REGEX_CACHE.get(key);
  if (!re) {
    re = new RegExp(pattern, flags);
    REGEX_CACHE.set(key, re);
  }
  return re;
}

// ✅ [FIX #3] Từ điển tra theo KHÓA TỰ DO (chữ người dùng gõ/nói) phải không có prototype, nếu không
// 'constructor', 'toString', '__proto__'... sẽ tra ra hàm của Object ("hàm constructor" → "hàm function Object() {...}").
function nullProto<T>(o: Record<string, T>): Record<string, T> {
  return Object.assign(Object.create(null), o) as Record<string, T>;
}

// ============================================================
// ✅ DICT NGẦM
// ============================================================
const ADMIN_ABBREVIATIONS: Record<string, string> = nullProto({
  'llvt': 'LLVT', 'qđnd': 'QĐND', 'qdnd': 'QĐND', 'cand': 'CAND',
  'csgt': 'CSGT', 'cstt': 'CSTT', 'pccc': 'PCCC', 'bqp': 'BQP', 'bca': 'BCA',
  'chxhcnvn': 'CHXHCNVN', 'ubnd': 'UBND', 'hđnd': 'HĐND', 'hdnd': 'HĐND',
  'tand': 'TAND', 'vksnd': 'VKSND', 'mttq': 'MTTQ', 'đtn': 'ĐTN', 'dtn': 'ĐTN',
  'ccb': 'CCB', 'lhld': 'LĐLĐ', 'ldld': 'LĐLĐ', 'tw': 'TW', 'twh': 'TWH',
  'vp': 'VP', 'lđtbxh': 'LĐTBXH', 'ldtbxh': 'LĐTBXH', 'bhxh': 'BHXH',
  'bhyt': 'BHYT', 'bhtn': 'BHTN', 'tthc': 'TTHC', 'tnmt': 'TNMT',
  'qldt': 'QLĐT', 'qlđt': 'QLĐT', 'gd&đt': 'GD&ĐT', 'gd&dt': 'GD&ĐT',
  'gdđt': 'GDĐT', 'bct': 'BCT', 'btc': 'BTC', 'byt': 'BYT', 'bgdt': 'BGĐT',
  'bgđt': 'BGĐT', 'bgtvt': 'BGTVT', 'khcn': 'KH&CN', 'nn&ptnt': 'NN&PTNT',
  'qsdđ': 'QSDĐ', 'qsdd': 'QSDĐ', 'gcnqsdđ': 'GCNQSDĐ', 'gcnqsdd': 'GCNQSDĐ',
  'gcn': 'GCN', 'cmnd': 'CMND', 'cccd': 'CCCD', 'ddcn': 'ĐDCN', 'đdcn': 'ĐDCN',
  'htx': 'HTX', 'tnhh': 'TNHH', 'cp': 'CP', 'kdc': 'KDC', 'kcn': 'KCN',
  'cntt': 'CNTT', 'qđ': 'QĐ', 'qd': 'QĐ', 'bc': 'BC', 'tb': 'TB', 'kh': 'KH',
  'nq': 'NQ', 'ct': 'CT', 'tt': 'TT', 'nđ-cp': 'NĐ-CP', 'nd-cp': 'NĐ-CP',
  'tt-btc': 'TT-BTC', 'tt-bnv': 'TT-BNV', 'v/v': 'v/v', 'iso': 'ISO',
  'hiv': 'HIV', 'aids': 'AIDS', 'arv': 'ARV', 'pcr': 'PCR', 'usaid': 'USAID',
  'unicef': 'UNICEF', 'undp': 'UNDP', 'who': 'WHO', 'fao': 'FAO', 'adb': 'ADB',
  'asean': 'ASEAN', 'apec': 'APEC', 'wto': 'WTO',
});

// ✅ [FIX #4] Mã văn bản CÓ dấu gạch/xéo: applyAdminAbbreviations tách token theo - và / nên các khóa
// 'nđ-cp', 'nd-cp', 'tt-btc', 'tt-bnv', 'v/v' trong ADMIN_ABBREVIATIONS KHÔNG BAO GIỜ khớp.
// Xử lý nguyên cụm bằng regex riêng (chạy TRƯỚC khi tách token).
const COMPOUND_ADMIN_CODES: Array<[RegExp, string]> = [
  [/(?<![\p{L}\p{N}_])n[đd]\s*-\s*cp(?![\p{L}\p{N}_])/giu, 'NĐ-CP'],
  [/(?<![\p{L}\p{N}_])tt\s*-\s*btc(?![\p{L}\p{N}_])/giu, 'TT-BTC'],
  [/(?<![\p{L}\p{N}_])tt\s*-\s*bnv(?![\p{L}\p{N}_])/giu, 'TT-BNV'],
  [/(?<![\p{L}\p{N}_])v\s*\/\s*v(?![\p{L}\p{N}_])/giu, 'v/v'],
];

// ============================================================
// ✅ SPELLING CORRECTIONS
// ============================================================
const SPELLING_CORRECTIONS: Array<[RegExp, string]> = [
  [/(?:^|(?<=[^a-zA-Z0-9_à-ỹÀ-Ỹ]))xắp\s+xếp(?:$|(?=[^a-zA-Z0-9_à-ỹÀ-Ỹ]))/gi, 'sắp xếp'],
  [/(?:^|(?<=[^a-zA-Z0-9_à-ỹÀ-Ỹ]))xử\s+nhiệm(?:$|(?=[^a-zA-Z0-9_à-ỹÀ-Ỹ]))/gi, 'chủ nhiệm'],
  [/(?:^|(?<=[^a-zA-Z0-9_à-ỹÀ-Ỹ]))sử\s+lý(?:$|(?=[^a-zA-Z0-9_à-ỹÀ-Ỹ]))/gi, 'xử lý'],
  [/(?:^|(?<=[^a-zA-Z0-9_à-ỹÀ-Ỹ]))xử\s+lí(?:$|(?=[^a-zA-Z0-9_à-ỹÀ-Ỹ]))/gi, 'xử lý'],
  [/(?:^|(?<=[^a-zA-Z0-9_à-ỹÀ-Ỹ]))quản\s+lí(?:$|(?=[^a-zA-Z0-9_à-ỹÀ-Ỹ]))/gi, 'quản lý'],
  [/(?:^|(?<=[^a-zA-Z0-9_à-ỹÀ-Ỹ]))bổ\s+nhiệm\s+lại(?:$|(?=[^a-zA-Z0-9_à-ỹÀ-Ỹ]))/gi, 'bổ nhiệm lại'],
  [/(?:^|(?<=[^a-zA-Z0-9_à-ỹÀ-Ỹ]))chuẩn\s+y(?:$|(?=[^a-zA-Z0-9_à-ỹÀ-Ỹ]))/gi, 'chuẩn y'],
];

// ============================================================
// ✅ HỌ NGƯỜI VIỆT
// ============================================================
const VIETNAMESE_SURNAMES = new Set([
  'nguyễn','nguyen','trần','tran','lê','le','phạm','pham','hoàng','hoang',
  'huỳnh','huynh','phan','vũ','vu','võ','vo','đặng','dang','bùi','bui',
  'đỗ','do','hồ','ho','ngô','ngo','dương','duong','lý','ly','đào','dao',
  'đinh','dinh','đoàn','doan','mai','trương','truong','phùng','phung',
  'lương','luong','tạ','ta','cao','quách','quach','tô','to','thái','thai',
  'trịnh','trinh','hà','ha','châu','chau','hô','tống','tong','hứa','hua',
  'kiều','kieu','la','lâm','lam','liêu','lieu','lục','luc','mã','ma',
  'mạc','mac','mạch','mach','nghiêm','nghiem','nhan','nhữ','nhu','ông',
  'ong','phó','pho','quản','quan','sầm','sam','sử','su','tào','tao',
  'thạch','thach','thiều','thieu','tiêu','tieu','tôn','ton','từ','tu',
  'uyên','uyen','văn','van','vi','vy','vương','vuong','xà','xa','yên','yen',
  'danh','diệp','diep','đồng','dong','giang','ngụy','nguy','ôn','on',
  'sơn','son','tăng','tang','thân','than','thị','trà','tra','triệu','trieu',
  'trầm','tram','sùng','sung','giàng','vàng','vang','thào','thao','mùa','mua',
  'bàn','ban','nông','nong','đàm','dam','lò','lo','cà','ca','phàng','phang',
  'thèn','then','âu','au','bạch','bach','bế','be','cầm','cam','chử','chu',
  'cù','cu','dịp','dip','giả','gia','hàn','han','hình','hinh','khương','khuong',
  'lại','lai','lều','leu','lữ','lu','mẫn','man','mộc','moc','nịnh','ninh',
  'phí','phi','phương','phuong','quảng','quang','sái','sai','tần','tan',
  'tất','tat','thang','thôi','thoi','thượng','thuong','tiết','tiet','trang',
  'trác','trac','trình','ung','vệ','ve','xích','xich',
]);

// Họ ít trùng từ tiếng Việt thường — dùng cho phép đoán "cả dòng này là tên người" (không có từ chỉ người đi trước).
const UNAMBIGUOUS_SURNAMES = new Set([
  'nguyễn', 'nguyen', 'trần', 'tran', 'lê', 'phạm', 'pham', 'hoàng', 'hoang', 'huỳnh', 'huynh', 'phan',
  'vũ', 'vu', 'đặng', 'dang', 'bùi', 'bui', 'dương', 'duong', 'đinh', 'dinh', 'trịnh', 'trinh', 'phùng',
  'phung', 'tống', 'quách', 'quach', 'lương', 'luong', 'trương', 'truong',
]);

// ✅ [FIX #1] Đoán "cả dòng là tên người" (KHÔNG có từ chỉ người đứng trước) rủi ro cao hơn nhiều so với nhánh có
// "ông/bà/anh..." vì không có tín hiệu nào khác. Trước đây dùng thẳng UNAMBIGUOUS_SURNAMES nên các từ thường
// bắt đầu bằng họ bị viết hoa nhầm: "lương cơ sở", "phạm vi áp dụng", "vũ khí", "trần nhà", "dinh dưỡng"...
//  - Họ CHẮC CHẮN (không phải từ thường): chỉ cần có họ là đủ.
//  - Họ trùng từ thường (lương, phạm, vũ, trần, hoàng, đinh, dương...): phải có >= 3 chữ VÀ chữ thứ 2 là
//    tên đệm quen thuộc (văn, thị, đức, ngọc...).
// Nhánh có từ chỉ người đứng trước (formatPersonNamesInText phía trên) KHÔNG đổi, vẫn dùng UNAMBIGUOUS_SURNAMES.
const WHOLE_LINE_STRONG_SURNAMES = new Set(['nguyễn', 'nguyen', 'huỳnh', 'đặng', 'phan', 'quách', 'phùng']);

// ============================================================
// ✅ CỤM DẪN DẮT TÊN NGƯỜI
// ============================================================
// Từ thường đứng NGAY SAU tên người (động từ, giới từ, trợ từ...). Gặp từ này thì
// kết thúc tên, phần còn lại là nội dung nên không viết hoa theo.
// Chỉ liệt kê những từ gần như không bao giờ là tên đệm/tên gọi.
const NAME_END_WORDS = new Set([
  'được', 'cử', 'đi', 'đến', 'tới', 'về', 'tại', 'ở', 'là', 'có', 'đã', 'sẽ',
  'đang', 'bị', 'và', 'với', 'cùng', 'của', 'thôi', 'nghỉ', 'xin', 'đề', 'để',
  'thì', 'nên', 'nhưng',
  // Giới từ / liên từ thường đứng ngay sau tên người — không phải một phần của tên
  // (vd "em Nguyễn Thúy An trong dự án..." trước đây bị viết hoa thành "An Trong Dự").
  'trong', 'khi', 'nhân', 'nhằm', 'cho', 'do', 'bởi', 'vì', 'qua', 'sau', 'trước',
  'theo', 'vào', 'trên', 'dưới', 'ngoài', 'giữa', 'thăm', 'tham', 'hưởng', 'nhận', 'tặng', 'mất', 'chết',
  // Đơn vị hành chính / từ nối thường đứng ngay sau tên người (không bao giờ là tên đệm/tên gọi).
  'xã', 'huyện', 'tỉnh', 'xóm', 'thôn', 'phường', 'quận', 'trợ', 'khiếu', 'nại', 'thờ', 'cúng',
  'hiện', 'nay', 'không', 'chưa', 'cũng', 'đều', 'thuộc', 'gồm', 'như', 'mà', 'vừa', 'rồi', 'lại',
  // Động từ chỉ nơi ở / sinh sống / công tác đứng ngay sau tên ("ông Lê Văn Hòa cư ngụ tại...").
  'ngụ', 'sống', 'nguyên', 'giữ', 'đảm', 'phụ', 'công', 'làm', 'sinh', 'quê', 'cư', 'trú', 'thường', 'từng', 'mới', 'vẫn', 'còn', 'phải', 'cần', 'muốn', 'yêu', 'đề',
]);
const DATE_LEAD_WORDS = new Set(['năm', 'ngày', 'tháng']);

const PERSON_INDICATORS = [
  'hộ gia đình ông','hộ gia đình bà','hộ gia đình anh','hộ gia đình chị',
  'hộ gia đình em','hộ gia đình cháu','hộ gia đình con',
  'gia đình ông','gia đình bà','gia đình anh','gia đình chị',
  'gia đình em','gia đình cháu','gia đình con',
  'hộ ông','hộ bà','hộ anh','hộ chị','hộ em',
  'đối với đồng chí','đối với đ/c',
  'đối với ông','đối với bà','đối với anh','đối với chị',
  'đối với em','đối với cháu','đối với con',
  'đối với cô','đối với chú','đối với bác','đối với dì',
  'đối với cụ','đối với ngài',
  'cho đồng chí','cho đ/c','cho ông','cho bà','cho anh','cho chị',
  'cho em','cho cháu','cho con','cho cô','cho chú','cho bác','cho dì',
  'cho cụ','cho ngài','cho hộ gia đình','cho gia đình','cho hộ',
  'của đồng chí','của đ/c','của ông','của bà','của anh','của chị',
  'của em','của cháu','của con','của cô','của chú','của bác','của dì',
  'của cụ','của ngài','của hộ gia đình','của gia đình','của hộ',
  'gửi đồng chí','gửi đ/c','gửi ông','gửi bà','gửi anh','gửi chị',
  'gửi em','gửi cháu','gửi con','gửi cô','gửi chú','gửi bác','gửi dì',
  'tặng ông','tặng bà','tặng anh','tặng chị','tặng em','tặng cháu',
  'trao cho ông','trao cho bà','trao cho anh','trao cho chị','trao cho em',
  'đồng chí','đ/c',
  'ông','bà','anh','chị','em','cháu','con',
  'cô','chú','bác','dì','cụ','ngài', 'đối với mẹ','đối với Mẹ'
];

// Tên đệm phổ biến — dùng để xác nhận cụm bắt đầu bằng HỌ MƠ HỒ (trùng từ thường: ta, la, vi, văn, thái,
// quản, mai, cao, hồ, đào, hà...) đúng là tên người. Họ ít mơ hồ (Nguyễn, Trần, Lê...) thì không cần.
// Tránh: "anh ta đi" → "anh Ta", "cho em vi phạm" → "em Vi Phạm", "gia đình văn hóa" → "gia đình Văn Hóa".
const NAME_MIDDLE_WORDS = new Set([
  'văn','van','thị','thi','đức','duc','hữu','huu','đình','dinh','ngọc','ngoc','minh','thanh','xuân','xuan',
  'công','cong','thế','the','quang','hồng','hong','kim','bảo','bao','gia','phúc','phuc','trọng','trong',
  'đăng','dang','mạnh','manh','tuấn','tuan','anh','hải','hai','trung','tiến','tien','quốc','quoc','duy',
  'khắc','khac','viết','viet','như','nhu','mỹ','my','thùy','thuy','thúy','thuý','hoài','hoai','lan','mai',
  'bích','bich','diệu','dieu','tố','to','phương','phuong','thu','nhật','nhat','vĩnh','vinh','kiều','kieu',
  'huy','hoàng','hoang','đại','dai','thiện','thien','chí','chi','sỹ','sĩ','si','tất','tat','xuân','đông',
]);

// Cụm token (bắt đầu bằng họ đã biết) có dạng tên người không?
// Độ dài tên (tối đa 5 từ), dừng sớm tại từ báo hiệu hết tên (bỏ qua họ ở vị trí 0).
function cutNameAtEndWord(tokens: string[]): number {
  const max = Math.min(tokens.length, 5);
  for (let i = 1; i < max; i++) {
    const t = tokens[i].toLowerCase();
    if (NAME_END_WORDS.has(t)) {
      // Từ vừa là động từ vừa có thể là tên gọi (Công, Làm, Thường, Trú, Cư, Sinh, Quê, Sống, Giữ, Phụ, Đảm, Mới, Từng, Còn...):
      // chỉ coi là hết tên khi KHÔNG phải từ cuối tên có thể, tức là có từ động từ đi kèm phía sau.
      const next = tokens[i + 1]?.toLowerCase() ?? '';
      const AMBIG: Record<string, string[]> = {
        'công': ['tác', 'việc', 'ty', 'tại'], 'làm': ['việc', 'nhiệm', 'tại', 'chủ', 'giám', 'trưởng', 'phó'],
        'thường': ['trú', 'xuyên', 'ngày'], 'trú': ['tại', 'ở'], 'cư': ['ngụ', 'trú', 'xá'], 'sinh': ['sống', 'ra', 'tại', 'con', 'năm', 'ngày'],
        'quê': ['quán', 'ở', 'tại', 'hương'], 'sống': ['tại', 'ở', 'cùng', 'với'], 'giữ': ['chức', 'vai', 'nhiệm'],
        'phụ': ['trách', 'cấp', 'nữ'], 'đảm': ['nhiệm', 'nhận', 'bảo'], 'nguyên': ['là', 'chủ', 'giám', 'phó', 'trưởng', 'bí', 'cán', 'thủ', 'giáo', 'hiệu'],
        'mới': ['được', 'vừa', 'nghỉ', 'mất', 'chuyển', 'về'], 'từng': ['là', 'giữ', 'làm', 'công', 'tham', 'học'], 'vẫn': [], 'còn': ['sống', 'đang', 'hiện'],
        'phải': ['nghỉ', 'đi', 'làm', 'chịu'], 'cần': ['được', 'phải'], 'muốn': [], 'yêu': ['cầu', 'nước'],
      };
      const amb = AMBIG[t];
      if (!amb) return i;
      if (i + 1 >= tokens.length || amb.includes(next)) return i;
      continue;
    }
    // Số không bao giờ là một phần của tên: "đỗ văn đình 1945".
    if (/^\d/.test(t)) return i;
    // "năm/ngày/tháng + số" là mốc thời gian; "năm" đứng một mình có thể là tên (Nguyễn Văn Năm).
    if (DATE_LEAD_WORDS.has(t) && i + 1 < tokens.length && /^\d/.test(tokens[i + 1])) return i;
    // "hy sinh": "hy" đứng một mình có thể là tên (Nguyễn Văn Hy).
    if (t === 'hy' && tokens[i + 1]?.toLowerCase() === 'sinh') return i;
    // "sinh năm 1950": "sinh" đứng một mình có thể là tên (Nguyễn Văn Sinh).
    if (t === 'sinh' && DATE_LEAD_WORDS.has(tokens[i + 1]?.toLowerCase() ?? '')) return i;
  }
  return max;
}

function startsWithPersonSurname(tokens: string[]): boolean {
  if (tokens.length === 0) return false;
  const first = tokens[0].toLowerCase();
  if (!VIETNAMESE_SURNAMES.has(first)) return false;
  if (UNAMBIGUOUS_SURNAMES.has(first)) return true;
  return tokens.length >= 2 && NAME_MIDDLE_WORDS.has(tokens[1].toLowerCase());
}

// Từ dẫn dắt "YẾU": bản thân là danh từ chung hay xuất hiện ở nội dung khác
// ("trẻ em nghèo", "liệt sĩ và thương binh", "gia đình liệt sĩ"...). Chỉ coi là tên người khi
// phần phía sau CÓ DẠNG TÊN (xem isLikelyPersonName) — khác với PERSON_INDICATORS ở trên (kích hoạt ngay khi gặp họ).
// Muốn thêm từ mới (vd 'thương binh','bệnh binh','nạn nhân'...) chỉ cần thêm vào đây.
const WEAK_PERSON_INDICATORS = [
  'trẻ em', 'trẻ',
  'liệt sĩ', 'liệt sỹ',
  // Danh hiệu "Bà mẹ Việt Nam anh hùng" — viết hoa tên người đứng sau y hệt liệt sĩ (cụm dài đặt trước cụm ngắn).
  'bà mẹ việt nam anh hùng', 'mẹ việt nam anh hùng', 'bà mẹ vnah', 'mẹ vnah',
  'thương binh', 'bệnh binh',
  'nạn nhân',
  // Giới từ/động từ đứng trước tên người không kèm danh xưng ("đối với lê văn hòa", "cho nguyễn thị lan").
  'đối với', 'trao cho', 'gửi cho', 'cho', 'của', 'gửi', 'tặng', 'bởi', 'giao cho', 'thông báo cho', 'báo cho',
];

// Phần sau từ dẫn dắt yếu có phải tên người không?
//  - Tên phải từ WEAK_MIN_NAME_WORDS chữ trở lên (mặc định 3: Họ + đệm + tên) để tránh nhầm
//    cụm thường như "trẻ lê la", "liệt sĩ hà nội";
//  - Họ phải thuộc tập họ ĐÃ biết; toàn chữ cái; không dính từ báo hiệu hết tên.
// Muốn nới (nhận cả tên 2 chữ như "Lê Hùng") thì giảm xuống 2 — chấp nhận nhầm nhiều hơn.
const WEAK_MIN_NAME_WORDS = 3;
const PERSON_TITLE_WORDS = new Set(['đồng','đ/c','ông','bà','anh','chị','em','cháu','con','cô','chú','bác','dì','cụ','ngài','hộ','gia','mẹ']);
function looksLikeWholeLineName(tokens: string[]): boolean {
  if (tokens.length < 2) return false;
  const first = tokens[0].toLowerCase();
  if (WHOLE_LINE_STRONG_SURNAMES.has(first)) return true;
  if (!UNAMBIGUOUS_SURNAMES.has(first)) return false;
  return tokens.length >= 3 && NAME_MIDDLE_WORDS.has(tokens[1].toLowerCase());
}

// Cặp "họ + chữ kế" là cụm từ THƯỜNG (không phải tên) — dùng cho họ không mơ hồ (Lương, Phạm, Vũ, Trần, Hoàng...)
// ở nhánh từ dẫn dắt yếu: "liệt sĩ lương cơ sở", "nạn nhân vũ khí hóa học", "liệt sĩ phạm vi áp dụng".
// Gặp cụm thường mới (vd "dương lịch") chỉ cần thêm vào đây.
const WEAK_NOT_NAME_BIGRAMS = new Set([
  'lương cơ', 'lương thực', 'lương hưu', 'lương bổng', 'lương tháng', 'lương khoán', 'lương tối', 'lương sản',
  'lương thiện', 'lương tâm', 'lương y', 'lương dân', 'lương giáo', 'lương tri', 'lương duyên',
  'phạm vi', 'phạm nhân', 'phạm tội', 'phạm pháp', 'phạm luật', 'phạm quy', 'phạm húy',
  'vũ khí', 'vũ trang', 'vũ lực', 'vũ điệu', 'vũ trụ', 'vũ đài', 'vũ nữ',
  'trần nhà', 'trần truồng', 'trần thuật', 'trần tình', 'trần gian', 'trần trụi',
  'hoàng gia', 'hoàng đế', 'hoàng hậu', 'hoàng tử', 'hoàng cung', 'hoàng thượng', 'hoàng hôn', 'hoàng đạo', 'hoàng thành',
  'bùi nhùi', 'bùi ngùi',
  'dương lịch', 'dương tính', 'dương xỉ', 'dương cầm', 'dương gian',
  'đinh tán', 'đinh ốc', 'đinh ba', 'đinh hương',
  'tống đạt', 'tống tiền', 'tống khứ', 'tống giam', 'tống tiễn',
  'trương mục', 'trương lực',
  'lê la',
]);
// Tên đệm ít gặp hơn — chỉ dùng cho họ MƠ HỒ ở nhánh yếu (liệt sĩ võ nguyên giáp, cao bá quát...).
const WEAK_EXTRA_MIDDLE = new Set([
  'bá', 'nguyên', 'thúc', 'thừa', 'quý', 'tấn', 'đắc', 'hiếu', 'sơn', 'tường', 'khánh', 'tiên', 'hưng', 'ngũ',
]);

function isLikelyPersonName(nameTokens: string[]): boolean {
  if (nameTokens.length < 2) return false;
  if (!nameTokens.every((w) => /^[a-zA-Zà-ỹÀ-Ỹ]+$/.test(w))) return false;
  const first = nameTokens[0].toLowerCase();
  if (!VIETNAMESE_SURNAMES.has(first)) return false;
  // Họ gần như không trùng từ thường (Nguyễn, Huỳnh, Đặng, Phan, Quách, Phùng) → tên 2 chữ ("Nguyễn Hùng") cũng nhận.
  if (WHOLE_LINE_STRONG_SURNAMES.has(first)) return true;
  // Các họ còn lại cần đủ WEAK_MIN_NAME_WORDS chữ (Họ + đệm + tên).
  if (nameTokens.length < WEAK_MIN_NAME_WORDS) return false;
  const second = nameTokens[1].toLowerCase();
  // Họ ít mơ hồ (Trần, Lê, Phạm, Lương...): mặc định là tên, trừ các cặp từ thường đã biết.
  if (UNAMBIGUOUS_SURNAMES.has(first)) return !WEAK_NOT_NAME_BIGRAMS.has(`${first} ${second}`);
  // Họ trùng từ thường (Đỗ, Hồ, Võ, Mai, Cao, Hà...): bắt buộc chữ kế là tên đệm quen thuộc.
  return NAME_MIDDLE_WORDS.has(second) || WEAK_EXTRA_MIDDLE.has(second);
}

// ✅ Một cơ chế "khóa" chung (trước đây có 2 kiểu khác nhau: \uE000n\uE001 và \u0000LCKn\u0000).
// Cả hai ký tự là vùng riêng/điều khiển, không phải chữ/số nên mọi regex ranh giới từ đều coi như dấu ngắt.
const LOCK_RESTORE_RE = /\uE000(\d+)\uE001/g;
function createLocker() {
  const items: string[] = [];
  return {
    /** Cất `value`, trả về ô giữ chỗ để chèn vào câu. */
    lock(value: string): string {
      items.push(value);
      return `\uE000${items.length - 1}\uE001`;
    },
    /** Trả mọi ô giữ chỗ về giá trị gốc (nguyên văn, không diễn giải $&, $$...). */
    restore(text: string): string {
      return items.length ? text.replace(LOCK_RESTORE_RE, (_m, i: string) => items[Number(i)]) : text;
    },
  };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ============================================================
// ✅ ƯU TIÊN QUY TẮC: sửa tay (cao nhất) > TỪ ĐIỂN (nói/viết) > mọi quy tắc tự động còn lại.
// Chữ do từ điển tạo ra được KHÓA bằng ô giữ chỗ; các quy tắc tự động (số, ngày tháng, La Mã, tên người,
// viết tắt, ngoặc kép, khoảng trắng...) không được đụng vào, cuối cùng trả lại nguyên văn.
// ============================================================

/** Giá trị từ điển (NFC, bỏ trùng, ≥ 2 ký tự, dài trước) để khóa lại trong câu. */
function collectDictValues(replacements: Record<string, string> | null | undefined): string[] {
  const set = new Set<string>();
  for (const v of Object.values(replacements ?? {})) {
    if (typeof v !== 'string') continue;
    // Bỏ ký tự cờ khoảng cách (đầu/cuối) — chỉ khóa đúng chữ thay thế thật sự.
    const nv = parseDictValue(v).text.normalize('NFC');
    if (nv.length >= 2) set.add(nv);
  }
  return Array.from(set).sort((a, b) => b.length - a.length);
}

/** Khóa mọi chỗ trong `text` trùng nguyên văn một giá trị từ điển. Chừa \uE000/\uE001 để không chui vào ô giữ chỗ cũ. */
function lockDictValues(text: string, values: string[], locker: ReturnType<typeof createLocker>): string {
  for (const val of values) {
    if (!text.includes(val)) continue;
    const re = getCachedRegex(
      `(?<![\\p{L}\\p{N}_\\uE000])${escapeRegExp(val)}(?![\\p{L}\\p{N}_\\uE001])`,
      'gu'
    );
    text = text.replace(re, () => locker.lock(val));
  }
  return text;
}

/**
 * Trong các giá trị từ điển ĐANG CÓ MẶT trong `text`, lọc ra những giá trị mà `postRules` sẽ làm đổi (đứng một mình hoặc
 * sau từ ngữ cảnh như "số", "ngày"). Chỉ các giá trị này mới cần khóa ở các bước chạy SAU khi trả chữ về — còn lại để
 * nguyên để quy tắc nhìn thấy ngữ cảnh (vd "quý", "khóa" từ từ điển vẫn giúp đổi "quý ba" → "quý III").
 * Chỉ kiểm giá trị có mặt trong câu và nhớ kết quả từng giá trị nên từ điển lớn vẫn nhanh.
 */
const RISK_PROBE_PREFIXES = ['', 'số ', 'ngày ', 'tháng ', 'quý '];
function makeRiskFilter(postRules: (s: string, tag: string) => string) {
  const memo = new Map<string, boolean>();
  return (text: string, values: string[], tag = ''): string[] => {
    const out: string[] = [];
    for (const v of values) {
      if (!text.includes(v)) continue;
      const key = tag + '\u0001' + v;
      let risky = memo.get(key);
      if (risky === undefined) {
        risky = RISK_PROBE_PREFIXES.some((pre) => {
          try { return postRules(pre + v, tag) !== pre + v; } catch { return false; }
        });
        if (memo.size > 5000) memo.clear();
        memo.set(key, risky);
      }
      if (risky) out.push(v);
    }
    return out;
  };
}


// ============================================================
// ✅ KHỚP KHÓA TỪ ĐIỂN LINH HOẠT THEO CÁCH VIẾT TIẾNG VIỆT
// Nhận diện giọng nói / bàn phím có thể ra cùng 1 chữ nhưng khác cách viết:
//  - i ↔ y có dấu:        mĩ / mỹ, kĩ / kỹ, sĩ / sỹ, lí / lý
//  - vị trí dấu thanh:    hòa / hoà, thủy / thuỷ, khỏe / khoẻ, qúy / quý
// Khóa từ điển chỉ cần nhập 1 kiểu, câu nghe ra kiểu nào cũng khớp.
// ============================================================
const IY_GROUPS = ['íý', 'ìỳ', 'ỉỷ', 'ĩỹ', 'ịỵ'];
const TONE_POS_PAIRS: Array<[string, string]> = [
  ['òa', 'oà'], ['óa', 'oá'], ['ỏa', 'oả'], ['õa', 'oã'], ['ọa', 'oạ'],
  ['òe', 'oè'], ['óe', 'oé'], ['ỏe', 'oẻ'], ['õe', 'oẽ'], ['ọe', 'oẹ'],
  ['ùy', 'uỳ'], ['úy', 'uý'], ['ủy', 'uỷ'], ['ũy', 'uỹ'], ['ụy', 'uỵ'],
];
const TONE_POS_MAP: Record<string, string> = Object.create(null);
for (const [a, b] of TONE_POS_PAIRS) {
  const alt = `(?:${a}|${b})`;
  TONE_POS_MAP[a] = alt;
  TONE_POS_MAP[b] = alt;
}
const IY_MAP: Record<string, string> = Object.create(null);
for (const g of IY_GROUPS) for (const ch of g) IY_MAP[ch] = `[${g}]`;

function keyToFlexiblePattern(key: string): string {
  return key
    .normalize('NFC')
    .trim()
    .split(/\s+/)
    .map((word) => {
      let out = '';
      // Khóa viết tắt (không có nguyên âm: qđ, nđ, tđ, ttg, cp...): Google hay bỏ gạch ngang chữ đ ("qd-ttg") nên d/đ coi như một.
      // Từ thường (có nguyên âm) giữ nguyên để "đi" không khớp nhầm "di".
      const abbr = !/[aăâeêioôơuưyàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i.test(word);
      for (let i = 0; i < word.length; ) {
        if (abbr && (word[i] === 'd' || word[i] === 'đ' || word[i] === 'D' || word[i] === 'Đ')) { out += '[dđ]'; i += 1; continue; }
        const two = word.slice(i, i + 2);
        if (TONE_POS_MAP[two]) { out += TONE_POS_MAP[two]; i += 2; continue; }
        const ch = word[i];
        // Dấu gạch nối nằm GIỮA từ khóa (vd "qđ-ttg", "nđ-cp"): giọng nói/Google khi thì ghi "qđ-ttg", khi "qđ ttg",
        // "qđ - ttg", "qđ–ttg" hay "qđttg" → coi cả các dạng đó là một, khỏi phải thêm từng biến thể vào từ điển.
        if (ch === '-' && i > 0 && i < word.length - 1) { out += '\\s*[-\\u2010\\u2011\\u2013\\u2014]?\\s*'; i += 1; continue; }
        out += IY_MAP[ch] ?? escapeRegExp(ch);
        i += 1;
      }
      return out;
    })
    .join('\\s+');
}

// ============================================================
// ✅ MATCH CỤM DÀI NHẤT
// ============================================================

/** 1 mục từ điển đã tiền xử lý (regex + cách thay) — tính 1 lần cho mỗi object từ điển. */
interface PreparedEntry {
  re: RegExp;
  /** Chỉ có khi mục bật "sát đầu/sát cuối": cùng khoá nhưng nuốt thêm khoảng trắng 2 bên (nhóm 1 = trước, nhóm 2 = sau). */
  reTight?: RegExp;
  tightLeft: boolean;
  tightRight: boolean;
  value: string;
  /** 'self' = giá trị = chính khóa (khóa bảo vệ); 'lock' = khóa giá trị sau khi thay; 'plain' = thay thường */
  mode: 'self' | 'lock' | 'plain';
}

/**
 * Mục XOÁ TỪ: giá trị rỗng ('ạ' → '') nghĩa là gặp nguyên từ đó thì xoá, không thay bằng gì.
 * Chỉ xoá khi là một TỪ NGUYÊN VẸN (không phải chữ trong từ khác: xoá 'nhỉ' nhưng giữ 'nhỉnh'). Những chỗ từ đó
 * nằm trong một cụm khác của từ điển / địa danh (vd 'nha' trong 'Phong Nha', 'Tây Ban Nha') được bảo vệ, không xoá.
 */
interface PreparedDelete {
  /** Dạng dùng để dò nhanh xem câu có từ này không (không cờ g → không giữ trạng thái). */
  probe: RegExp;
  /** Khớp từ kèm khoảng trắng 2 bên: nhóm 1 = khoảng trắng trước, nhóm 2 = khoảng trắng sau. */
  re: RegExp;
  /** Các cụm dài hơn (khóa/giá trị từ điển, địa danh) có chứa từ này — chỗ từ nằm trong các cụm này thì giữ lại. */
  guards: RegExp[];
}

interface PreparedReplacements {
  entries: PreparedEntry[];
  deletes: PreparedDelete[];
  /** Các giá trị của mục TỰ CHỨA — những chỗ đã có sẵn đúng giá trị thì được khóa lại trước khi thay */
  selfRefValueRes: RegExp[];
}

// Từ điển là state bất biến (mỗi lần sửa tạo object mới) nên có thể cache theo định danh object.
// WeakMap tự giải phóng khi object từ điển cũ không còn được tham chiếu.
const PREPARED_CACHE = new WeakMap<Record<string, string>, PreparedReplacements>();

const WORD_BEFORE = '(?<![\\p{L}\\p{N}_])';
const WORD_AFTER = '(?![\\p{L}\\p{N}_])';

function prepareDeletes(deleteKeys: string[], keys: string[], values: Record<string, string>): PreparedDelete[] {
  if (!deleteKeys.length) return [];
  // Các cụm có thể chứa từ cần xoá: khóa + giá trị từ điển và địa danh hành chính (vd 'Nha Trang').
  const phrases = new Set<string>();
  for (const k of keys) {
    phrases.add(k.normalize('NFC').trim());
    phrases.add(values[k].normalize('NFC').trim());
  }
  for (const place of ALL_ADMIN_PLACES) phrases.add(place.normalize('NFC').trim());

  return deleteKeys.map((key) => {
    const word = keyToFlexiblePattern(key);
    const containsWord = new RegExp(`${WORD_BEFORE}${word}${WORD_AFTER}`, 'iu');
    const guards: RegExp[] = [];
    for (const ph of phrases) {
      // Chỉ cụm DÀI HƠN từ (có thêm chữ khác) mới cần bảo vệ.
      if (ph.length > key.length && containsWord.test(ph)) {
        guards.push(new RegExp(`${WORD_BEFORE}${keyToFlexiblePattern(ph)}${WORD_AFTER}`, 'giu'));
      }
    }
    return {
      probe: containsWord,
      re: new RegExp(`([ \\t]*)${WORD_BEFORE}${word}${WORD_AFTER}([ \\t]*)`, 'giu'),
      guards,
    };
  });
}

/** Xoá các từ trong mục XOÁ TỪ. Bỏ luôn khoảng trắng thừa: giữa câu còn 1 dấu cách, đầu/cuối câu hoặc sát dấu câu thì không còn. */
function applyDeletes(text: string, deletes: PreparedDelete[]): string {
  for (const d of deletes) {
    if (!d.probe.test(text)) continue;
    const spans: Array<[number, number]> = [];
    for (const g of d.guards) {
      g.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = g.exec(text)) !== null) {
        spans.push([m.index, m.index + m[0].length]);
        if (m[0].length === 0) g.lastIndex++;
      }
    }
    text = text.replace(d.re, (m: string, before: string, after: string, offset: number) => {
      const start = offset + before.length;
      const end = offset + m.length - after.length;
      if (spans.some(([a, b]) => start >= a && end <= b)) return m;
      return before && after ? ' ' : '';
    });
  }
  return text;
}

function prepareReplacements(replacements: Record<string, string>): PreparedReplacements {
  const cached = PREPARED_CACHE.get(replacements);
  if (cached) return cached;

  const allKeys = Object.keys(replacements).filter((k) => k && typeof replacements[k] === 'string');
  // Giá trị lưu có thể kèm cờ khoảng cách (xem dictSpacing.ts): tách ra chữ thay thế + cờ ngay từ đầu.
  const parsed: Record<string, ParsedDictValue> = Object.create(null);
  for (const k of allKeys) parsed[k] = parseDictValue(replacements[k]);
  const deleteKeys = allKeys.filter((k) => parsed[k].text === '');
  const keys = allKeys.filter((k) => parsed[k].text !== '').sort((a, b) => b.length - a.length);

  // Giải chuỗi A → B → C khi giá trị B khớp NGUYÊN VĂN một khóa khác (vd người dùng thêm
  // 'mai tán phí chống mỹ' → 'mai táng phí chống mỹ' để sửa chữ nghe lệch, và 'mai táng phí chống mỹ' → câu dài).
  // Giá trị dài (>= 4 từ) bị khóa bằng placeholder nên không thể nối chuỗi ở lượt sau → phải giải sẵn ra
  // giá trị cuối cùng trước khi thay.
  // Tối ưu: khớp linh hoạt (i↔y, vị trí dấu thanh, nhiều khoảng trắng) luôn GIỮ NGUYÊN độ dài khi
  // chuẩn hoá khoảng trắng, nên chỉ cần thử những khóa có cùng độ dài chuẩn hoá với giá trị
  // (thay vì thử regex của TẤT CẢ khóa). Thứ tự ưu tiên giữ nguyên (khóa đứng trước trong `keys`).
  const canonLen = (str: string) => str.trim().split(/\s+/).join(' ').length;
  const resolvedValue: Record<string, string> = Object.create(null);
  {
    type KeyExact = { k: string; re?: RegExp };
    const byLen = new Map<number, KeyExact[]>();
    for (const k of keys) {
      const len = canonLen(k.normalize('NFC'));
      const bucket = byLen.get(len);
      if (bucket) bucket.push({ k });
      else byLen.set(len, [{ k }]);
    }
    const matchesKey = (x: KeyExact, text: string) => {
      if (!x.re) x.re = new RegExp(`^${keyToFlexiblePattern(x.k)}$`, 'iu');
      return x.re.test(text);
    };
    for (const key of keys) {
      let v = parsed[key].text.normalize('NFC');
      const seen = new Set<string>([key]);
      for (let i = 0; i < 5; i++) {
        const vt = v.trim();
        const next = byLen.get(canonLen(vt))?.find((x) => !seen.has(x.k) && matchesKey(x, vt));
        if (!next) break;
        seen.add(next.k);
        v = parsed[next.k].text.normalize('NFC');
      }
      resolvedValue[key] = v;
    }
  }

  // Mục TỰ CHỨA (giá trị có chứa chính khóa, vd 'gói thầu' → 'gói thầu:'): nếu để chạy lại ở lượt sau sẽ
  // bị thay lặp ('gói thầu:::'). Nên khóa giá trị lại ngay khi thay, giống mục câu dài.
  const selfRefKeys = new Set<string>();
  for (const key of keys) {
    const probe = new RegExp(`(?<![\\p{L}\\p{N}_])${keyToFlexiblePattern(key)}(?![\\p{L}\\p{N}_])`, 'iu');
    // Giá trị chỉ là cách viết khác của chính khóa (vd 'mĩ' → 'mỹ': i/y khớp linh hoạt) thì KHÔNG phải mục
    // tự chứa — nếu coi là tự chứa, 'mỹ' sẽ bị khóa sớm và làm hỏng các khóa dài chứa 'mỹ'.
    const exactSelf = new RegExp(`^${keyToFlexiblePattern(key)}$`, 'iu');
    if (probe.test(resolvedValue[key]) && !exactSelf.test(resolvedValue[key].trim())) selfRefKeys.add(key);
  }

  // Với mục tự chứa, những chỗ ĐÃ có sẵn đúng giá trị trong câu (vd đã là '"Tổ quốc ghi công"', hoặc gõ
  // sẵn 'gói thầu:') thì giữ nguyên, không bọc/thêm lần nữa. Nhờ vậy chạy lại hàm này trên chuỗi đã
  // thay (vd lúc bấm THÊM) cũng không ra '""Tổ quốc ghi công""'.
  const selfRefValueRes: RegExp[] = Array.from(selfRefKeys)
    .map((k) => resolvedValue[k])
    .sort((a, b) => b.length - a.length)
    .map((v) => new RegExp(escapeRegExp(v), 'g'));

  const entries: PreparedEntry[] = keys.map((key) => {
    const value = resolvedValue[key];
    const core = `(?<![\\p{L}\\p{N}_])${keyToFlexiblePattern(key)}(?![\\p{L}\\p{N}_])`;
    const re = getCachedRegex(core, 'giu');
    // Giá trị bắt đầu bằng "/" (vd '/CT-TTg') thì tự dính vào chữ đứng trước ("09 /CT-TTg" → "09/CT-TTg"); kết thúc bằng "/" thì dính chữ sau.
    // Không cần bật cờ "sát" thủ công cho từng mục như trước.
    const tightLeft = parsed[key].tightLeft || /^\//.test(value.trim());
    const tightRight = parsed[key].tightRight || /\/$/.test(value.trim());
    // Nuốt khoảng trắng ngang sát khoá (không nuốt xuống dòng). Khoảng trắng ở bên KHÔNG bật cờ được trả lại nguyên vẹn.
    const reTight = tightLeft || tightRight ? getCachedRegex(`([ \\t]*)${core}([ \\t]*)`, 'giu') : undefined;
    let mode: PreparedEntry['mode'];
    if (value === key) mode = 'self';
    // Cụm nhiều chữ mà chỉ đổi hoa/thường (quý tỵ → Quý Tỵ) cũng khóa lại: nếu không, khóa ngắn hơn chạy sau ('quý' → 'quý') sẽ hạ "Quý" xuống thành "quý Tỵ".
    else if (selfRefKeys.has(key) || value.trim().split(/\s+/).length >= 4 ||
      (/\s/.test(value.trim()) && value.normalize('NFC').toLowerCase().replace(/\s+/g, ' ') === key.normalize('NFC').toLowerCase().replace(/\s+/g, ' '))) mode = 'lock';
    else mode = 'plain';
    return { re, reTight, tightLeft, tightRight, value, mode };
  });

  const deletes = prepareDeletes(deleteKeys, keys, resolvedValue);

  const prepared: PreparedReplacements = { entries, deletes, selfRefValueRes };
  PREPARED_CACHE.set(replacements, prepared);
  return prepared;
}

// ============================================================
// ✅ CHUẨN BỊ SẴN (WARM-UP) — chỉ dời công việc tính trước ra lúc rảnh, KHÔNG đổi kết quả.
// Lần gọi đầu tiên sau khi mở app / sửa từ điển phải biên dịch hàng loạt regex (tính theo định danh object từ điển
// nên PREPARED_CACHE dùng lại được). Gọi hàm này sau khi nạp/lưu từ điển để lần nói/gõ đầu không bị khựng.
// Mỗi việc chạy ở một lượt rảnh riêng để không chặn giao diện quá lâu. Trả về hàm hủy (dùng cho useEffect cleanup).
// ============================================================
let staticWarmed = false;
export function warmUpFormatter(
  speechReplacements?: Record<string, string> | null,
  writeReplacements?: Record<string, string> | null
): () => void {
  if (typeof window === 'undefined') return () => {};
  const w = window as unknown as {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  const tasks: Array<() => void> = [];
  if (!staticWarmed) {
    // Câu mẫu làm nóng các regex/dữ liệu cố định (địa danh, ngày tháng, số...). Hàm thuần nên không có tác dụng phụ.
    // Tách thành nhiều việc nhỏ để mỗi lượt chặn giao diện ngắn nhất có thể.
    const sample = 'ngày năm tháng ba năm hai nghìn không trăm hai mươi tư số mười hai chương ba khóa chín quý ba 8 giờ 30 phút ngoặc đơn mở ngoặc kép ủy ban nhân dân ông nguyễn văn a';
    tasks.push(() => { formatForTyping(sample, {}); });
    tasks.push(() => { formatForTyping(sample, {}, { respectManualCase: true }); });
    tasks.push(() => { formatSpeechRecognitionText('ngày 5 tháng 3 năm 2024 đến ngày 7 tháng 3 năm 2024', {}); });
    tasks.push(() => { formatSpeechRecognitionText(sample, { 'xyz': 'Số 5 / QĐ' }); });
    tasks.push(() => { staticWarmed = true; });
  }
  // Chạy thử trên 1 câu ASCII và 1 câu có dấu: V8 biên dịch regex lười, lần chạy đầu và riêng cho chuỗi 1 byte / 2 byte,
  // nên chạy thử cả hai để mọi regex của từ điển được biên dịch sẵn. applyReplacements là hàm thuần, kết quả bỏ đi.
  // Tách thành 3 việc nhỏ cho mỗi từ điển (chuẩn bị / chạy thử ASCII / chạy thử có dấu) để mỗi lượt chặn ngắn hơn.
  const warmDict = (d: Record<string, string>) => {
    if (!Object.keys(d).length) return;
    tasks.push(() => { prepareReplacements(d); });
    tasks.push(() => { applyReplacements('abc', d); });
    tasks.push(() => { applyReplacements('ủy ban nhân dân', d); });
  };
  if (speechReplacements) warmDict(speechReplacements);
  if (writeReplacements && writeReplacements !== speechReplacements) warmDict(writeReplacements);

  let cancelled = false;
  let handle: number | undefined;
  const schedule = (cb: () => void) => {
    if (w.requestIdleCallback) handle = w.requestIdleCallback(cb, { timeout: 3000 });
    else handle = window.setTimeout(cb, 300) as unknown as number;
  };
  const next = () => {
    if (cancelled) return;
    const t = tasks.shift();
    if (!t) return;
    try { t(); } catch { /* warm-up chỉ là tối ưu, lỗi thì bỏ qua — lần dùng thật vẫn tự tính */ }
    if (tasks.length) schedule(next);
  };
  if (tasks.length) schedule(next);
  return () => {
    cancelled = true;
    if (handle === undefined) return;
    if (w.cancelIdleCallback && w.requestIdleCallback) w.cancelIdleCallback(handle);
    else window.clearTimeout(handle);
  };
}

// ✅ Số lượng 1–9 đứng một mình, theo sau là danh từ đếm ("3 bản", "5 người", "2 hồ sơ") → thêm 0 phía trước ("03 bản").
// Không đụng số chỉ khóa/niên học/ngày/tháng/quý/điều/khoản/số hiệu... (xét từ đứng ngay trước số), số dính dấu / . , - :,
// và số đứng trước từ chỉ giờ giấc (giờ, phút, giây) hay đơn vị đo.
const COUNT_UNITS = [
  'bản', 'tập', 'người', 'hồ sơ', 'cái', 'bộ', 'quyển', 'cuốn', 'trang', 'tờ', 'đồng chí', 'cán bộ', 'đơn vị', 'cơ quan',
  'văn bản', 'tài liệu', 'thành viên', 'nhân viên', 'công chức', 'viên chức', 'lần', 'đợt', 'ngày', 'tháng', 'năm', 'hộp',
  'cặp', 'chiếc', 'xã', 'huyện', 'phường', 'hộ', 'trường', 'lớp', 'phòng', 'ban', 'tổ', 'nhóm', 'đoàn', 'thửa', 'căn', 'ngôi',
  'bức', 'tấm', 'mẫu', 'phiếu', 'đơn', 'giấy', 'quyết định', 'công văn', 'báo cáo', 'biên bản', 'hợp đồng', 'bìa', 'túi', 'thùng',
];
const COUNT_UNIT_RE = new RegExp(
  '(?<![\\p{L}\\p{N}/.,:\\-])([1-9])(?=[ \\t]+(?:' +
    COUNT_UNITS.map((u) => u.replace(/ /g, '[ \\t]+')).join('|') +
    ')(?![\\p{L}\\p{N}_]))',
  'gu'
);
const COUNT_NO_PAD_PREV = new Set([
  'số', 'khóa', 'khoá', 'lớp', 'quý', 'tháng', 'ngày', 'năm', 'điều', 'khoản', 'điểm', 'chương', 'mục', 'phần', 'tiết', 'thứ',
  'kỳ', 'kì', 'học', 'niên', 'học kỳ', 'tầng', 'phòng', 'ấp', 'tổ', 'khu', 'đợt', 'lần', 'bậc', 'hạng', 'loại', 'cấp', 'độ',
  'nhiệm', 'tờ', 'trang', 'bìa', 'hộp', 'cặp', 'tập', 'quyển', 'cuốn', 'phụ', 'lục', 'mẫu', 'biểu', 'bảng', 'hình', 'sơ', 'đồ',
  'từ', 'đến', 'tới', 'qua', 'vào', 'lúc', 'giờ', 'tuần', 'đường', 'hẻm', 'ngõ', 'ngách', 'thửa', 'tuyến', 'nhà', 'căn', 'xe',
]);
function padCountNumbers(text: string): string {
  if (!text || !/[1-9]/.test(text)) return text;
  return text.replace(COUNT_UNIT_RE, (m: string, d: string, offset: number) => {
    const before = text.slice(0, offset);
    const prev = before.match(/([\p{L}]+)[ \t]*$/u)?.[1]?.toLowerCase();
    if (prev && COUNT_NO_PAD_PREV.has(prev)) return m;
    return '0' + d;
  });
}

/**
 * Sửa tay có ưu tiên cao nhất (dùng khi lưu ở "Sửa dòng"): chữ HOA người dùng đã chủ ý gõ không bị từ điển
 * kéo về chữ thường. Mục từ điển có chủ đích VIẾT HOA chữ người dùng gõ thường (vd 'báo cáo' → 'Báo cáo')
 * vẫn chạy như cũ.
 *  - Chỗ khớp chỉ khác giá trị ở HOA/THƯỜNG và người dùng viết HOA ở chỗ giá trị viết thường
 *    (gõ "Bác sỹ", mục 'bác sỹ' → 'bác sỹ') → giữ nguyên như đã gõ.
 *  - Chỗ khớp khác chữ (gõ "Bác sĩ", mục 'bác sĩ' → 'bác sỹ'): vẫn thay chữ, nhưng nếu người dùng viết hoa
 *    chữ cái đầu mà giá trị viết thường thì giữ chữ hoa đầu ("Bác sỹ").
 */
function preserveManualCase(match: string, value: string): string {
  if (match === value) return value;
  const lc = (x: string) => x.toLocaleLowerCase('vi-VN');
  const uc = (x: string) => x.toLocaleUpperCase('vi-VN');
  const isUpper = (c: string) => c !== lc(c);
  const isLower = (c: string) => c !== uc(c);
  if (lc(match) === lc(value)) {
    for (let k = 0; k < match.length; k++) {
      if (isUpper(match[k]) && isLower(value[k] ?? '')) return match; // người dùng chủ ý viết hoa
    }
    return value;
  }
  const f = match.charAt(0);
  const v = value.charAt(0);
  if (f && v && isUpper(f) && isLower(v)) return uc(v) + value.slice(1);
  return value;
}

/**
 * Gom nhiều dấu "/" liền nhau thành một ("2019//TT-BLĐTBXH" → "2019/TT-BLĐTBXH").
 * Giữ nguyên "://" của đường dẫn (http://...). Sinh ra khi lần nói trước đã kết thúc bằng "/"
 * (Google tự chèn hoặc nói "gạch chéo") rồi mục từ điển lại bắt đầu bằng "/".
 */
export function collapseDoubleSlash(text: string): string {
  if (!text || !text.includes('//')) return text;
  return text.replace(/(?<!:)\/{2,}/g, '/');
}

/**
 * Giá trị thay thế bắt đầu bằng "/" (vd '/NĐ-CP') mà ngay trước chỗ khớp đã có sẵn "/" (Google tự chèn,
 * hoặc lần nói trước kết thúc bằng "/") → bỏ "/" đầu của giá trị để không ra "//".
 * `rest` là các đối số còn lại của callback replace: [...nhóm bắt, offset, chuỗi gốc].
 */
function dropDupLeadSlash(value: string, rest: unknown[], adjacent = true): string {
  if (!adjacent || value.charCodeAt(0) !== 47) return value;
  const oi = rest.findIndex((x) => typeof x === 'number');
  if (oi < 0) return value;
  const offset = rest[oi] as number;
  const str = rest[oi + 1];
  if (typeof str !== 'string' || offset <= 0 || str[offset - 1] !== '/') return value;
  if (offset >= 2 && str[offset - 2] === ':') return value; // giữ "://"
  return value.replace(/^\/+/, '');
}

const DOC_CODE_LOCK_RE =
  /(?<![\p{L}\p{N}_\/-])(?:\d+[A-Za-zđ]?)?\/(?:[A-ZĐ]{1,8}(?:-[\p{L}\p{N}]{1,12}){0,3}|[\p{L}Đđ]{1,8}(?:-[\p{L}\p{N}]{1,12}){1,3})(?![\p{L}\p{N}_\/-])/gu;

// KÝ HIỆU VĂN BẢN VIẾT HOA đầy đủ (vd QĐ/TU, 04-KL/TW, 22/2011/QĐ-UBND, TT-BTTTT): phân biệt hoa/thường nên chữ gõ
// thường như "qđ", "kl" vẫn thay bình thường; chỉ cụm đã viết hoa đúng dạng mã mới được giữ nguyên.
const DOC_CODE_UPPER_RE =
  /(?<![\p{L}\p{N}_])(?:\p{N}+[A-Za-zđ]?(?:[\/-]\p{N}+)*[\/-])?[A-ZĐ]{1,8}(?:[\/-][A-ZĐ][\p{L}\p{N}]{0,11}){1,3}(?![\p{L}\p{N}_\/-])/gu;

export function applyReplacements(
  text: string,
  replacements: Record<string, string>,
  options?: { allowDeletes?: boolean; keepManualCase?: boolean }
): string {
  if (!text || !replacements) return text;
  let result = text.normalize('NFC');
  const { entries, deletes, selfRefValueRes } = prepareReplacements(replacements);

  // Mục XOÁ TỪ chạy trước các mục thay thế (khóa dài đã được bảo vệ ở prepareDeletes).
  // CHỈ áp dụng cho giọng nói (options.allowDeletes). Từ điển VIẾT / sửa nhanh bỏ qua mục xoá vì người viết chủ động.
  if (options?.allowDeletes && deletes.length) result = applyDeletes(result, deletes);

  // Mục "bảo vệ" (giá trị = chính khóa, vd 'pháp luật': 'pháp luật'): khóa kết quả lại để các khóa NGẮN HƠN
  // chạy sau (vd 'luật' → 'Luật') không viết hoa nhầm bên trong cụm. Các mục sửa chính tả khác vẫn nối chuỗi như cũ.
  const locker = createLocker();
  const keepCase = !!options?.keepManualCase;

  // KÝ HIỆU VĂN BẢN (vd 12/QĐ-UBND, 305a/NĐ-CP, /CT-TTg): khóa nguyên cụm để các mục viết tắt ngắn trong từ điển
  // (vd 'qđ' → 'Quyết định', 'cp' → 'Chính phủ') không bóc ra thay giữa ký hiệu. Chỉ khóa khi phần chữ sau dấu "/"
  // là VIẾT HOA hoặc có gạch nối nối tiếp — nên khóa dài như "/Quyết định-UBND" (có dấu cách) vẫn khớp bình thường.
  result = result.replace(DOC_CODE_LOCK_RE, (m: string) => locker.lock(m));
  result = result.replace(DOC_CODE_UPPER_RE, (m: string) => locker.lock(m));

  // Chạy nhiều lượt để hỗ trợ thay thế NỐI CHUỖI (A → B rồi B → C):
  // vd 'bảo hiểm y tế' → 'BHYT', rồi 'BHYT cựu chiến binh' → câu dài.
  // Câu dài (>= 4 từ) và mục bảo vệ đã bị khóa bằng placeholder nên lượt sau không sửa ngược vào.
  const MAX_PASSES = 3;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const before = result;
    for (const vre of selfRefValueRes) {
      result = result.replace(vre, (m: string) => locker.lock(m));
    }
    for (const { re, reTight, tightLeft, tightRight, value, mode } of entries) {
      if (mode === 'self') {
        result = result.replace(re, (m: string) => locker.lock(m));
      } else if (reTight) {
        // ✅ Mục "sát": bỏ khoảng trắng đầu và/hoặc cuối của chỗ khớp, bên còn lại giữ nguyên như cũ.
        result = result.replace(reTight, (_m: string, lead: string, trail: string, ...rest: unknown[]) => {
          let v = keepCase ? preserveManualCase(_m.slice(lead.length, _m.length - trail.length), value) : value;
          v = dropDupLeadSlash(v, rest, lead === '' || tightLeft);
          return (tightLeft ? '' : lead) + (mode === 'lock' ? locker.lock(v) : v) + (tightRight ? '' : trail);
        });
      } else if (mode === 'lock') {
        // Giá trị là CÂU/CỤM DÀI (>= 4 từ): khóa lại để các khóa NGẮN HƠN chạy sau
        // (vd 'người có công' → 'NCC') không sửa ngược vào bên trong câu dài vừa thay.
        result = result.replace(re, (m: string, ...rest: unknown[]) => locker.lock(dropDupLeadSlash(keepCase ? preserveManualCase(m, value) : value, rest)));
      } else {
        // ✅ [FIX #9] Dùng hàm để giá trị được chèn NGUYÊN VĂN — nếu truyền chuỗi thì "$&", "$$", "$1", "$`"
        // bị hiểu là cú pháp đặc biệt ('usd' → 'US$&' ra "USusd", '$$' ra '$').
        result = result.replace(re, (m: string, ...rest: unknown[]) => dropDupLeadSlash(keepCase ? preserveManualCase(m, value) : value, rest));
      }
    }
    if (result === before) break;
  }
  return locker.restore(result);
}

// ============================================================
// ✅ CHUẨN HÓA ĐỊA DANH
// ============================================================
function normalizeAdministrativePlaces(input: string): string {
  let text = input;
  for (const [re, rep] of PLACE_MISHEAR_RULES) {
    text = text.replace(re, rep);
  }
  for (const place of ALL_ADMIN_PLACES) {
    const parts = place.split(/\s+/).map(escapeRegExp);
    const body = parts.join('\\s+');
    const re = getCachedRegex(`(^|[^\\p{L}\\p{N}_])(${body})(?=$|[^\\p{L}\\p{N}_])`, 'giu');
    text = text.replace(re, (_m, pre: string) => `${pre}${place}`);
  }
  // Từ chỉ cấp hành chính (xã, huyện, tỉnh, thành phố...) đứng trước tên riêng: viết thường
  // theo văn bản hành chính. Tên chính thức "Thành phố Hồ Chí Minh/Cần Thơ/Hải Phòng/Huế/Đà Nẵng"
  // đã được giữ viết hoa ở bước ALL_ADMIN_PLACES phía trên.
  text = text.replace(
    /(^|[^\p{L}\p{N}_])(Xã|Huyện|Phường|Thị\s+trấn|Thị\s+xã|Thành\s+phố|Tỉnh|Quận)(\s+)(?!Hồ\s+Chí\s+Minh|Cần\s+Thơ|Hải\s+Phòng|Huế|Đà\s+Nẵng)/gu,
    (_m, pre: string, unit: string, sp: string) => `${pre}${unit.toLowerCase()}${sp}`
  );
  return text.replace(/\s{2,}/g, ' ').trim();
}

// ============================================================
// ✅ VIẾT HOA TÊN NGƯỜI VN
// ============================================================
export function capitalizeWords(str: string): string {
  if (!str) return '';
  return str.split(/\s+/).map((w) => {
    if (!w) return '';
    const lower = w.toLowerCase();
    if (ADMIN_ABBREVIATIONS[lower]) return ADMIN_ABBREVIATIONS[lower];
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(' ');
}

// Họ đã được viết hoa sẵn (người dùng/lần định dạng trước đã xử lý).
const startsWithUpper = (w: string): boolean => /^\p{Lu}/u.test(w);

/**
 * Chạy các từ dẫn dắt (ông/bà/…/liệt sĩ/trẻ em…) trên `text`. Phần chữ đứng SAU tên được chạy lại đệ quy để
 * bắt tiếp tên thứ hai trong cùng câu ("liệt sĩ nguyễn văn a và liệt sĩ đỗ văn đình").
 */
function applyPersonIndicators(text: string, respectManualCase: boolean): string {
  if (!text) return '';
  const again = (rest: string) => applyPersonIndicators(rest, respectManualCase);
  for (const indicator of PERSON_INDICATORS) {
    const pattern = getCachedRegex(
      `(^|[^a-zA-Z0-9_à-ỹÀ-Ỹ])(${indicator})\\s+([a-zA-Zà-ỹÀ-Ỹ0-9\\s]{1,50})`,
      'gi'
    );
    text = text.replace(pattern, (match, prefix, indWord, afterText) => {
      const tokens = afterText.trim().split(/\s+/);
      if (tokens.length > 0) {
        const firstLower = tokens[0].toLowerCase();
        const trailingWs = afterText.match(/\s*$/)?.[0] ?? '';
        if (respectManualCase && startsWithUpper(tokens[0])) {
          // Tên đã viết hoa sẵn: giữ nguyên, nhưng vẫn xử lý tiếp phần chữ phía sau.
          const len = cutNameAtEndWord(tokens);
          const restTokens = tokens.slice(len);
          if (restTokens.length === 0) return match;
          return `${prefix}${indWord} ${tokens.slice(0, len).join(' ')} ${again(restTokens.join(' '))}${trailingWs}`;
        }
        if (VIETNAMESE_SURNAMES.has(firstLower) && startsWithPersonSurname(tokens)) {
          const nameLength = cutNameAtEndWord(tokens);
          const nameTokens = tokens.slice(0, nameLength);
          const restTokens = tokens.slice(nameLength);
          const formattedName = capitalizeWords(nameTokens.join(' '));
          const restStr = restTokens.length > 0 ? ' ' + again(restTokens.join(' ')) : '';
          // ✅ FIX DÍNH CHỮ: regex ở trên đã "ăn" luôn khoảng trắng đứng cuối đoạn khớp. Nếu không trả
          // lại thì chữ đứng sau (vd ô giữ chỗ \uE000n\uE001 của từ điển nói → "Dự án") bị dính vào
          // tên: "An TrongDự án".
          return `${prefix}${indWord} ${formattedName}${restStr}${trailingWs}`;
        }
      }
      return match;
    });
  }
  // Từ dẫn dắt YẾU (trẻ, liệt sĩ...): chỉ viết hoa khi phần sau đúng dạng tên người.
  for (const indicator of WEAK_PERSON_INDICATORS) {
    const pattern = getCachedRegex(
      `(^|[^a-zA-Z0-9_à-ỹÀ-Ỹ])(${indicator})\\s+([a-zA-Zà-ỹÀ-Ỹ0-9\\s]{1,50})`,
      'gi'
    );
    text = text.replace(pattern, (match, prefix, indWord, afterText) => {
      const tokens = afterText.trim().split(/\s+/);
      if (tokens.length === 0) return match;
      const trailingWs = afterText.match(/\s*$/)?.[0] ?? '';
      const nameLength = cutNameAtEndWord(tokens);
      const nameTokens = tokens.slice(0, nameLength);
      const restTokens = tokens.slice(nameLength);
      if (respectManualCase && startsWithUpper(tokens[0])) {
        if (restTokens.length === 0) return match;
        return `${prefix}${indWord} ${nameTokens.join(' ')} ${again(restTokens.join(' '))}${trailingWs}`;
      }
      if (!isLikelyPersonName(nameTokens)) return match;
      // Chữ đầu là danh xưng (đồng chí, ông, bà, hộ...) thì để nhánh từ dẫn dắt mạnh xử lý, không viết hoa danh xưng.
      if (PERSON_TITLE_WORDS.has(tokens[0].toLowerCase())) return match;
      const restStr = restTokens.length > 0 ? ' ' + again(restTokens.join(' ')) : '';
      return `${prefix}${indWord} ${capitalizeWords(nameTokens.join(' '))}${restStr}${trailingWs}`;
    });
  }
  return text;
}

// ============================================================
// ✅ CHỨC SẮC / CƠ SỞ TÔN GIÁO — viết hoa tên đứng SAU chức danh hoặc tên cơ sở
//   "linh mục đặng xuân hải" → "linh mục Đặng Xuân Hải";  "chùa phước hưng" → "chùa Phước Hưng"
// Muốn thêm chức danh / cơ sở mới: thêm vào các danh sách ngay dưới đây.
// ============================================================
/** Chức danh mà tên người đứng sau có thể là pháp danh / tên không họ (Diệu Hòa, Tịnh Liên...). */
const CLERGY_LOOSE_TITLES = [
  'đại lão hòa thượng', 'đại lão hoà thượng', 'tổng giám mục', 'giám mục', 'linh mục', 'hồng y', 'mục sư', 'truyền đạo',
  'thượng tọa', 'thượng toạ', 'hòa thượng', 'hoà thượng', 'đại đức', 'ni trưởng', 'ni sư', 'ni cô', 'sư cô', 'sư bà',
  'sư ông', 'sư thầy', 'đầu sư', 'chánh phối sư', 'phối sư', 'phó tế', 'phật tử',
];
/** Chức danh dễ trùng từ thường: chỉ viết hoa khi phần sau đúng dạng tên (họ quen, tên thánh, "Thích"). */
const CLERGY_STRICT_TITLES = ['giáo sư', 'giáo hữu', 'lễ sanh', 'chánh trị sự', 'phó trị sự', 'thông sự', 'nữ tu', 'cha'];
/** Tên cơ sở tôn giáo: các chữ đứng sau là tên riêng (tối đa 4 chữ, dừng ở từ thường / đơn vị hành chính). */
const WORSHIP_PLACE_TITLES = [
  'thánh thất', 'thánh tịnh', 'tịnh xá', 'tịnh thất', 'thiền viện', 'thiền tự', 'tu viện', 'nhà thờ', 'thánh đường',
  'giáo xứ', 'giáo họ', 'họ đạo', 'nhà nguyện', 'hội thánh', 'tổ đình', 'niệm phật đường', 'chùa', 'miếu',
];
/** Từ nối giữa chức danh và tên ("linh mục chánh xứ Nguyễn Văn A") — giữ nguyên chữ thường. */
const CLERGY_CHAIN_WORDS = new Set(['chánh', 'phó', 'xứ', 'sở', 'trụ', 'trì', 'quản', 'nhiệm', 'hạt', 'trưởng', 'dòng', 'đặc', 'trách']);
/** Tên thánh (công giáo) thường đứng đầu tên: "linh mục Giuse Nguyễn Văn A". */
const CHRISTIAN_FIRST_NAMES = new Set([
  'giuse', 'giu-se', 'phêrô', 'phê-rô', 'phaolô', 'phao-lô', 'anrê', 'an-rê', 'gioan', 'gio-an', 'tôma', 'tô-ma', 'phanxicô',
  'phan-xi-cô', 'micae', 'mi-ca-ê', 'augustinô', 'đaminh', 'đa-minh', 'antôn', 'an-tôn', 'luca', 'lu-ca', 'giacôbê', 'gioakim',
  'phaolo', 'phero', 'giuse', 'matthêu', 'mátthêu', 'máccô', 'inhaxiô', 'ignatiô', 'xaviê', 'sêbastianô', 'gabriel', 'raphael',
]);
const RELIGION_EXTRA_STOP = new Set([
  'chuyển', 'thực', 'tổ', 'chức', 'hoạt', 'động', 'trách', 'chủ', 'hướng', 'dẫn', 'hôn', 'táng', 'tịch', 'chúc', 'thọ', 'mừng',
  'hành', 'lễ', 'cầu', 'nguyện', 'xây', 'dựng', 'sửa', 'chữa', 'đăng', 'ký', 'nghị', 'giáo', 'họ', 'chùa', 'thánh', 'thất',
  'nhà', 'thờ', 'xá', 'thiền', 'ấp', 'khóm', 'trấn', 'thôn', 'mời', 'giấy', 'phép', 'xếp', 'hạng', 'tiếp', 'xác', 'kiểm', 'tra',
  'giải', 'quyết', 'tố', 'cáo', 'cũ', 'mới', 'này', 'kia', 'đó', 'nào', 'nơi', 'tu', 'bổ', 'cải', 'tạo', 'nâng', 'cấp', 'mở',
  'rộng', 'di', 'dời', 'đổi', 'nhận', 'hồ', 'định', 'kỷ', 'niệm',
  'thành', 'phố', 'tp', 'số', 'tờ', 'trang', 'bản', 'cơ', 'vật', 'đất', 'đai',
  'sử', 'dụng', 'hoặc', 'từ', 'tín', 'đồ',
  // Động từ / danh từ chung thường đứng ngay sau tên cơ sở trong trích yếu.
  'tranh', 'chấp', 'hỗ', 'trợ', 'hiến', 'khảo', 'sát', 'lập', 'vận', 'ủng', 'hộ', 'chăm', 'sóc', 'nuôi', 'dưỡng', 'trẻ', 'em',
  'phối', 'hợp', 'tặng', 'khen', 'quyền', 'kinh', 'phí', 'hạng', 'mục', 'tượng', 'tình', 'hình', 'liên', 'quan', 'việc', 'vụ',
  'nội', 'dung', 'kết', 'quả', 'báo', 'cáo', 'trình', 'quyết', 'rà', 'soát', 'giám', 'thanh', 'ban', 'bảo', 'tồn', 'phát', 'triển',
  'cho', 'xã', 'huyện', 'tỉnh', 'phường', 'quận', 'thị',
]);
// Tên đứng sau chức danh có thể có "thành/công/hội/..." làm tên đệm hoặc tên → các chữ này KHÔNG dừng tên người (chỉ dừng tên cơ sở).
const CLERGY_NAME_SAFE = new Set(['thành', 'phố', 'tp', 'hội', 'tịnh', 'phật', 'tử', 'tín', 'đồ', 'cơ', 'vật', 'sử', 'dụng', 'định', 'mới', 'cũ', 'nhận', 'đổi', 'bổ', 'cải', 'tạo', 'mở', 'rộng', 'di', 'cấp', 'nâng', 'tu', 'xá', 'linh', 'hòa', 'hoà']);
// Chỉ dừng tên NGƯỜI (tên cơ sở như "miếu Bà Chúa Xứ", "chùa Ông" có thể chứa ông/bà) + từ chỉ chức vụ đứng sau tên.
const CLERGY_PERSON_ONLY_STOP = new Set(['ông', 'bà', 'quy', 'trụ', 'trì', 'chánh', 'phó', 'xứ', 'quản', 'nhiệm', 'hạt', 'dòng', 'đặc']);
const RELIGION_RUN = '((?:\\s+[\\p{L}\\p{M}]+(?:-[\\p{L}\\p{M}]+)*){0,9})';
const RELIGION_RE = new RegExp(
  '(?<![\\p{L}\\p{N}_])(' +
    [...CLERGY_LOOSE_TITLES, ...CLERGY_STRICT_TITLES, ...WORSHIP_PLACE_TITLES]
      .sort((a, b) => b.length - a.length).map(escapeRegExp).join('|').replace(/ /g, '\\s+') +
    ')' + RELIGION_RUN,
  'giu'
);
const CLERGY_LOOSE_SET = new Set(CLERGY_LOOSE_TITLES);
const ANY_TITLE_SET = new Set([...CLERGY_LOOSE_TITLES, ...CLERGY_STRICT_TITLES, ...WORSHIP_PLACE_TITLES]);
/** Tại vị trí i có bắt đầu một chức danh / tên cơ sở khác (linh mục, thượng tọa, nhà thờ...) hoặc "viên tịch" không. */
function startsAnotherTitle(toks: string[], i: number): boolean {
  const a = toks[i]?.toLowerCase(), b = toks[i + 1]?.toLowerCase();
  if (!a) return false;
  if (a === 'viên' && b === 'tịch') return true;
  return !!b && ANY_TITLE_SET.has(`${a} ${b}`);
}
const CLERGY_STRICT_SET = new Set(CLERGY_STRICT_TITLES);

function applyReligiousNames(text: string, respectManualCase: boolean): string {
  if (!text) return text;
  return text.replace(RELIGION_RE, (m, titleRaw: string, run: string) => {
    if (!run) return m;
    const title = titleRaw.toLowerCase().replace(/\s+/g, ' ');
    const again = (r: string) => (r ? applyReligiousNames(r, respectManualCase) : '');
    const tokens = run.trim().split(/\s+/);
    const low = (t: string) => t.toLowerCase();
    const isPlace = !CLERGY_LOOSE_SET.has(title) && !CLERGY_STRICT_SET.has(title);
    let idx = 0;
    const chain: string[] = [];
    if (!isPlace) {
      while (idx < tokens.length - 1 && chain.length < 4 && CLERGY_CHAIN_WORDS.has(low(tokens[idx]))) chain.push(tokens[idx++]);
    }
    const cand = tokens.slice(idx);
    const head = `${titleRaw}${chain.length ? ' ' + chain.join(' ') : ''}`;
    const unchanged = () => `${titleRaw}${again(run)}`;
    if (cand.length === 0) return m;
    if (startsWithUpper(cand[0]) && respectManualCase) return `${head}${cand.length ? ' ' : ''}${cand.slice(0, 1).join(' ')}${again(cand.length > 1 ? ' ' + cand.slice(1).join(' ') : '')}`;

    let len = 0;
    if (isPlace) {
      const isStop = (t: string) => NAME_END_WORDS.has(low(t)) || RELIGION_EXTRA_STOP.has(low(t)) || /^(xã|huyện|tỉnh|phường|quận|thị)$/.test(low(t));
      while (len < Math.min(cand.length, 4) && !isStop(cand[len]) && !startsAnotherTitle(cand, len)) len++;
      if (len < 1) return unchanged();
    } else {
      const first = low(cand[0]);
      const christian = CHRISTIAN_FIRST_NAMES.has(first);
      const thich = first === 'thích';
      const surname = startsWithPersonSurname(cand);
      if (CLERGY_STRICT_SET.has(title) && !(christian || thich || (title !== 'cha' && surname))) return unchanged();
      if (title === 'cha' && !christian) return unchanged();
      const hard = (t: string) => CLERGY_PERSON_ONLY_STOP.has(low(t)) || (RELIGION_EXTRA_STOP.has(low(t)) && !CLERGY_NAME_SAFE.has(low(t)));
      let cut = cand.length;
      for (let i = 1; i < cand.length; i++) if (hard(cand[i]) || startsAnotherTitle(cand, i)) { cut = i; break; }
      if (!(christian || thich || surname) && hard(cand[0])) return unchanged();
      const pool = cand.slice(0, cut);
      if (christian || thich || surname) len = cutNameAtEndWord(pool);
      else {
        // Pháp danh / tên không họ: dừng ở từ thường, tối đa 4 chữ.
        while (len < Math.min(pool.length, 4) && !NAME_END_WORDS.has(low(pool[len]))) len++;
      }
      if (len < 2) return unchanged();
    }
    const nameStr = capitalizeWords(cand.slice(0, len).join(' '));
    const rest = cand.slice(len);
    return `${head} ${nameStr}${rest.length ? again(' ' + rest.join(' ')) : ''}`;
  });
}

export function formatPersonNamesInText(text: string, respectManualCase = false): string {
  if (!text) return '';
  text = applyPersonIndicators(text, respectManualCase);
  text = applyReligiousNames(text, respectManualCase);
  const allTokens = text.trim().split(/\s+/);
  if (allTokens.length >= 2 && allTokens.length <= 5) {
    // Chỉ coi cả dòng là TÊN NGƯỜI khi họ KHÔNG trùng từ thường (tránh "vi phạm", "hồ sơ", "đào tạo",
    // "lý do", "thái độ"... bị viết hoa thành Vi Phạm, Hồ Sơ, Đào Tạo...) — xem looksLikeWholeLineName.
    if (looksLikeWholeLineName(allTokens)) {
      if (respectManualCase && startsWithUpper(allTokens[0])) return text;
      const isPureAlpha = allTokens.every((w) => /^[a-zA-Zà-ỹÀ-Ỹ]+$/i.test(w));
      if (isPureAlpha) return capitalizeWords(text.trim());
    }
  }
  return text;
}

// ============================================================
// ✅ VIẾT HOA CHỮ CÁI ĐẦU TRONG CỤM DẤU NGOẶC KÉP
//   mục tiêu đề án "tăng cường ..."  →  mục tiêu đề án "Tăng cường ..."
// onlyClosing: chỉ xử lý cặp có dấu ĐÓNG ở vị trí này (hoặc nằm trong khoảng [từ, đến)) (dùng khi vừa gõ dấu đóng — không đụng cụm khác).
// Chỉ xử lý cặp ngoặc kép ĐỦ CẶP (mở + đóng), nhận cả "..." lẫn “...”.
// Bỏ qua: chữ đầu đã viết hoa, từ có chữ hoa lẫn bên trong (iPhone, eSign), dấu " là ký hiệu inch (5").
// ============================================================
export function capitalizeQuotedPhrases(text: string, onlyClosing?: number | [number, number], includeOpen?: boolean | 'complete'): string {
  if (!text || !/["“”]/.test(text)) return text;
  const chars = Array.from(text);
  let openIdx = -1;
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === '“') {
      openIdx = i;
    } else if (ch === '”') {
      if (openIdx >= 0) pairs.push([openIdx, i]);
      openIdx = -1;
    } else if (ch === '"') {
      // dấu " thẳng: số inch (5", 12") thì bỏ qua
      if (i > 0 && /\d/.test(chars[i - 1]) && (i === chars.length - 1 || /[\s.,;:)]/.test(chars[i + 1]))) continue;
      if (openIdx < 0) {
        openIdx = i;
      } else {
        pairs.push([openIdx, i]);
        openIdx = -1;
      }
    }
  }
  // Dấu mở chưa đóng (đang gõ dở): chữ đầu cụm cũng viết hoa ngay khi chữ đầu tiên đã gõ xong (sau nó có dấu cách / dấu câu)
  if (includeOpen && openIdx >= 0) {
    let k = openIdx + 1;
    while (k < chars.length && /\s/.test(chars[k])) k++;
    const inRange = !Array.isArray(onlyClosing) || (k >= onlyClosing[0] && k < onlyClosing[1]);
    if (inRange && k < chars.length && /^\p{Ll}$/u.test(chars[k])) {
      let e = k;
      while (e < chars.length && /[\p{L}\p{N}]/u.test(chars[e])) e++;
      // 'complete' (giọng nói): chữ ở cuối chuỗi cũng tính là xong — chữ tạm sẽ được tính lại ở lần sau.
      if ((e < chars.length || includeOpen === 'complete') && !/\p{Lu}/u.test(chars.slice(k, e).join(''))) chars[k] = chars[k].toLocaleUpperCase('vi-VN');
    }
  }
  for (const [open, close] of pairs) {
    if (typeof onlyClosing === 'number' && close !== onlyClosing) continue;
    if (Array.isArray(onlyClosing) && (close < onlyClosing[0] || close >= onlyClosing[1])) continue;
    let k = open + 1;
    while (k < close && /\s/.test(chars[k])) k++;
    if (k >= close || !/^\p{Ll}$/u.test(chars[k])) continue;
    // lấy nguyên từ đầu tiên: nếu có chữ hoa lẫn bên trong (iPhone, eSign) thì giữ nguyên
    let e = k;
    while (e < close && /[\p{L}\p{N}]/u.test(chars[e])) e++;
    const firstWord = chars.slice(k, e).join('');
    if (/\p{Lu}/u.test(firstWord)) continue;
    chars[k] = chars[k].toLocaleUpperCase('vi-VN');
  }
  return chars.join('');
}

// ============================================================
// ✅ SAU DẤU ":" CHỮ CÁI ĐẦU LUÔN VIẾT HOA
//   ghi chú: nội dung chi tiết  →  ghi chú: Nội dung chi tiết
// complete=false (đang gõ trong ô nhập): chỉ viết hoa khi chữ đó đã gõ xong (sau nó còn dấu cách / dấu câu). Mặc định true: cuối chuỗi cũng tính là xong (giọng nói, lúc bấm THÊM).
// Bỏ qua: không có dấu cách sau ":" (10:30, 1:2), email / địa chỉ web / đường dẫn, chữ có chữ hoa lẫn bên trong (iPhone). Chỉ đổi hoa/thường nên độ dài không đổi.
// ============================================================
export function capitalizeAfterColon(text: string, complete = true): string {
  if (!text || !text.includes(':')) return text;
  const chars = Array.from(text);
  const joined = text; // chỉ dùng để kiểm tra vùng bảo vệ; ký tự Việt dựng sẵn nên chỉ số trùng với chars
  let changed = false;
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] !== ':') continue;
    if (chars.length === joined.length && isProtectedToken(joined, i)) continue;
    let j = i + 1;
    if (j >= chars.length || !/[ \t\u00a0]/.test(chars[j])) continue;
    while (j < chars.length && /[ \t\u00a0]/.test(chars[j])) j++;
    if (j >= chars.length || !/^\p{Ll}$/u.test(chars[j])) continue;
    let e = j;
    while (e < chars.length && /[\p{L}\p{N}]/u.test(chars[e])) e++;
    if (e >= chars.length && !complete) continue; // chữ còn đang gõ dở
    if (/\p{Lu}/u.test(chars.slice(j, e).join(''))) continue;
    chars[j] = chars[j].toLocaleUpperCase('vi-VN');
    changed = true;
  }
  return changed ? chars.join('') : text;
}

/**
 * Viết hoa NGAY khi gõ trong ô sửa: chữ đầu cụm ngoặc kép (cả cụm còn đang mở) và chữ sau dấu ":" — nhưng CHỈ đoạn
 * nằm giữa dấu ngoặc/dấu ":" gần nhất phía trước con trỏ và con trỏ, để không đụng chữ người dùng cố ý viết thường ở chỗ khác.
 * Chỉ đổi hoa/thường nên độ dài không đổi.
 */
export function capitalizeNearCaret(text: string, caret: number): string {
  if (!text || !/["“”:]/.test(text)) return text;
  let cap = capitalizeQuotedPhrases(text, undefined, true);
  cap = capitalizeAfterColon(cap, false);
  if (cap === text) return text;
  let lo = -1;
  for (let i = Math.min(caret, text.length) - 1; i >= 0; i--) {
    if (/["“”:]/.test(text[i])) { lo = i; break; }
  }
  const a = Array.from(text);
  const b = Array.from(cap);
  if (a.length !== b.length) return text;
  const out = a.slice();
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i] && lo >= 0 && i > lo && i <= caret) out[i] = b[i];
  }
  return out.join('');
}

/** Cuối chuỗi `before` đang NẰM TRONG một cụm ngoặc kép chưa đóng? (dùng để quyết định thêm dấu cách khi chèn giọng nói) */
export function isInsideOpenQuote(before: string): boolean {
  let open = false;
  for (const ch of before) {
    if (ch === '“') open = true;
    else if (ch === '”') open = false;
    else if (ch === '"') open = !open;
  }
  return open;
}

/**
 * Ôm sát chữ bên trong dấu ngoặc kép của câu NÓI vừa nhận: `" tăng cường "` → `"tăng cường"`.
 * Cần khi dấu " đến từ CỤM THAY THẾ trong từ điển Nói (vd "mở ngoặc kép" → ") vì chỗ đó vẫn còn dấu cách hai bên.
 * `startInside`: ô nhập ngay trước chỗ chèn đang nằm TRONG một cụm chưa đóng (dấu " đầu tiên sẽ là dấu ĐÓNG).
 * Dấu " thẳng không phân biệt mở/đóng nên đếm theo thứ tự xuất hiện.
 */
export function tightenSpeechQuotes(text: string, startInside = false): string {
  if (!text || !/["“”]/.test(text)) return text;
  let open = startInside;
  let out = '';
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const isOpenMark = ch === '“' || (ch === '"' && !open);
    const isCloseMark = ch === '”' || (ch === '"' && open);
    if (isOpenMark) {
      out += ch;
      open = true;
      // bỏ dấu cách và dấu , ; : Google chèn thừa ngay sau dấu mở (cả khi dấu " đến từ từ điển Nói)
      while (i + 1 < chars.length && /[\s,;:]/.test(chars[i + 1])) i++;
    } else if (isCloseMark) {
      out = out.replace(/[\s,;:]+$/, '') + ch; // bỏ dấu cách và dấu , ; : thừa ngay trước dấu đóng
      open = false;
    } else {
      out += ch;
    }
  }
  return out;
}

// ============================================================
// ✅ ÁP DICT NGẦM
// ============================================================
function applyAdminAbbreviations(text: string): string {
  if (!text) return '';
  for (const [re, rep] of COMPOUND_ADMIN_CODES) text = text.replace(re, rep);
  const tokens = text.split(/(\s+|[,.;:()\-–/])/);
  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i];
    const lower = raw.toLowerCase();
    if (ADMIN_ABBREVIATIONS[lower]) {
      tokens[i] = ADMIN_ABBREVIATIONS[lower];
    } else if (/^(ii|iii|iv|vii|viii|ix|xii)$/.test(raw)) {
      // Chỉ các số La Mã KHÔNG trùng từ tiếng Việt. Các dạng mơ hồ (i, v, x, vi, xi — vd "vi phạm", "xi măng")
      // được xử lý theo ngữ cảnh ở normalizeRomanNumerals().
      tokens[i] = raw.toUpperCase();
    }
  }
  return tokens.join('');
}


// ============================================================
// ✅ CHỮ SỐ → SỐ (VD "mười hai" → 12, "ba tháng" → 3 tháng)
// ============================================================
// Quy tắc an toàn để không phá tên riêng / từ thường:
//  - Cụm nhiều từ ("mười hai", "hai mươi lăm", "ba trăm", "hai nghìn") → luôn đổi.
//  - "mười" đứng riêng → 10.
//  - Chữ số đơn (một..chín) chỉ đổi khi đứng sau từ chỉ thứ tự/đơn vị (số, điều, khoản, khóa, tháng, ngày...)
//    hoặc đứng trước đơn vị đo đếm (người, tuổi, tháng, hộ, đồng...).
//  - Không đổi khi sau chức danh/họ (anh Ba, chị Hai, Nguyễn Văn Ba), sau "ngã" (Ngã Bảy, Ngã Năm), sau "thứ" (thứ Hai).
//  - Từ viết hoa (Ba, Tư, Năm...) coi là tên riêng, không đổi.
const NUM_DIGIT: Record<string, number> = nullProto({
  không: 0, một: 1, mốt: 1, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, lăm: 5, nhăm: 5,
  sáu: 6, bảy: 7, tám: 8, chín: 9,
});
const NUM_BIG: Record<string, number> = nullProto({ nghìn: 1e3, ngàn: 1e3, triệu: 1e6, tỷ: 1e9, tỉ: 1e9 });
const NUM_WORDS = new Set<string>([
  ...Object.keys(NUM_DIGIT), ...Object.keys(NUM_BIG), 'mười', 'mươi', 'trăm', 'lẻ', 'linh',
]);
const NUM_CTX_PREV = new Set([
  'số', 'điều', 'khoản', 'điểm', 'tiết', 'mục', 'chương', 'phần', 'khóa', 'khoá', 'kỳ', 'quý', 'quí',
  'đợt', 'nhóm', 'tổ', 'lớp', 'hạng', 'cấp', 'loại', 'bậc', 'phường', 'ấp', 'khóm', 'quận', 'thôn',
  'tháng', 'ngày', 'lần', 'tầng', 'phòng', 'đoạn', 'bước',
]);
const NUM_UNIT_NEXT = new Set([
  'tuổi', 'người', 'hộ', 'đồng', 'ngày', 'tháng', 'tuần', 'giờ', 'phút', 'giây', 'quý', 'năm', 'tỷ', 'triệu',
  'nghìn', 'ngàn', 'km', 'mét', 'ha', 'tấn', 'kg', 'ký', 'lần', 'trang', 'bản', 'xã', 'huyện', 'phường',
  'trường', 'lớp', 'vụ', 'đợt', 'buổi', 'phòng', 'ban', 'nhóm', 'tổ', 'đội', 'ấp', 'tầng',
]);
const NUM_TIME_NEXT = new Set(['năm', 'tháng', 'ngày', 'tuần']);
const NUM_NOCONVERT_PREV = new Set([
  'anh', 'chị', 'chú', 'bác', 'cô', 'dì', 'ông', 'bà', 'cậu', 'mợ', 'thím', 'dượng', 'ngã', 'thứ', 'cụ', 'bé',
]);
// "tư" và "năm" rất dễ nhầm với từ thường (tư nhân, tư pháp, số năm công tác...) nên đòi ngữ cảnh chặt hơn.
const NUM_STRICT_PREV = new Set(['tháng', 'quý', 'quí', 'khóa', 'khoá', 'điều', 'khoản', 'điểm', 'chương', 'lớp', 'tầng', 'phường', 'quận']);

function parseVietnameseNumber(w: string[]): number | null {
  const n = w.length;
  if (!n || w[0] === 'không') return null;
  const isD = (x?: string) => x !== undefined && x in NUM_DIGIT;
  const nz = (x?: string) => isD(x) && NUM_DIGIT[x as string] > 0;
  let acc = 0;
  let i = 0;
  while (i < n) {
    let val = 0;
    let j = i;
    let hundred = false;
    if (isD(w[j]) && w[j + 1] === 'trăm') { val = NUM_DIGIT[w[j]] * 100; hundred = true; j += 2; }
    if (w[j] === 'lẻ' || w[j] === 'linh') {
      if (!nz(w[j + 1])) return null;
      val += NUM_DIGIT[w[j + 1]]; j += 2;
    } else if (w[j] === 'mười') {
      val += 10; j++;
      if (nz(w[j]) && w[j] !== 'mốt') { val += NUM_DIGIT[w[j]]; j++; }
    } else if (isD(w[j]) && w[j + 1] === 'mươi') {
      val += NUM_DIGIT[w[j]] * 10; j += 2;
      if (nz(w[j])) { val += NUM_DIGIT[w[j]]; j++; }
    } else if (isD(w[j])) {
      // "hai trăm năm" mơ hồ (205 hay 250?) → không đoán, để nguyên chữ.
      if (hundred) return null;
      if (['lăm', 'nhăm', 'mốt'].includes(w[j])) return null;
      val += NUM_DIGIT[w[j]]; j++;
    }
    if (j === i) return null;
    if (w[j] in NUM_BIG) {
      if (val === 0) return null;
      acc += val * NUM_BIG[w[j]];
      j++;
      i = j;
      continue;
    }
    if (j !== n) return null;
    acc += val;
    i = j;
  }
  return acc > 0 ? acc : null;
}

function formatConvertedNumber(v: number): string {
  return v >= 1000 ? String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : String(v);
}

function convertNumberWords(text: string): string {
  if (!text) return text;
  const parts = text.split(/(\s+)/);
  type Tok = { idx: number; pre: string; core: string; post: string };
  const toks: Tok[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const m = parts[i].match(/^([("“]*)([\p{L}]+)([.,;:!?)"”]*)$/u);
    toks.push(m ? { idx: i, pre: m[1], core: m[2], post: m[3] } : { idx: i, pre: '', core: '\u0000', post: '' });
  }
  const isNum = (k: number) => k >= 0 && k < toks.length && NUM_WORDS.has(toks[k].core);
  const coreOf = (k: number) => (k >= 0 && k < toks.length ? toks[k].core : '');
  const replace: Array<string | null> = new Array(toks.length).fill(undefined as unknown as null);
  let k = 0;
  while (k < toks.length) {
    if (!isNum(k) || toks[k].pre.includes('"')) { k++; continue; }
    // gom một chuỗi từ-số liên tiếp (dừng khi gặp dấu câu cuối từ)
    let e = k;
    while (e + 1 < toks.length && toks[e].post === '' && isNum(e + 1) && toks[e + 1].pre === '') e++;
    const run = toks.slice(k, e + 1).map((t) => t.core);
    const prevWord = coreOf(k - 1);
    let handled = false;
    // đọc từng chữ số: "không chín ba bảy ..." (>= 4 chữ số) → ghép liền (số điện thoại, số hiệu)
    if (run.length >= 4 && run.every((x) => x in NUM_DIGIT)) {
      const digits = run.map((x) => String(NUM_DIGIT[x])).join('');
      replace[e] = toks[k].pre + digits + toks[e].post;
      for (let q = k; q < e; q++) replace[q] = '';
      handled = true;
    }
    if (!handled) {
      let pos = 0;
      let lastConverted = false;
      while (pos < run.length) {
        let L = run.length - pos;
        let val: number | null = null;
        for (; L >= 1; L--) {
          val = parseVietnameseNumber(run.slice(pos, pos + L));
          if (val !== null) break;
        }
        if (val === null) { pos++; lastConverted = false; continue; }
        const start = k + pos;
        const end = start + L - 1;
        const word = run[pos];
        const prev = pos === 0 ? prevWord : coreOf(start - 1);
        const next = end + 1 <= toks.length - 1 ? coreOf(end + 1) : '';
        // "hai trăm năm" (200 năm? 205? 250?) → mơ hồ, để nguyên chữ.
        if (run[pos + L - 1] === 'trăm' && next in NUM_DIGIT) { pos = run.length; continue; }
        let ok = false;
        if (L >= 2) ok = true;
        else if (word === 'mười') ok = true;
        else if (word in NUM_DIGIT && word !== 'không' && !lastConverted && !NUM_NOCONVERT_PREV.has(prev)) {
          if (word === 'tư' || word === 'năm') {
            ok = NUM_STRICT_PREV.has(prev) || (word === 'năm' && NUM_UNIT_NEXT.has(next) && !NUM_TIME_NEXT.has(next));
          } else {
            const surnameNear = !NUM_CTX_PREV.has(prev) && (VIETNAMESE_SURNAMES.has(prev) || VIETNAMESE_SURNAMES.has(coreOf(start - 2)));
            ok = !surnameNear && (NUM_CTX_PREV.has(prev) || NUM_UNIT_NEXT.has(next));
          }
        }
        if (ok) {
          replace[end] = toks[start].pre + formatConvertedNumber(val) + toks[end].post;
          for (let q = start; q < end; q++) replace[q] = '';
          lastConverted = true;
        } else {
          lastConverted = false;
        }
        pos += L;
      }
    }
    k = e + 1;
  }
  // ghép lại, bỏ khoảng trắng thừa ở các từ đã gộp
  const out: string[] = [];
  for (let t = 0; t < toks.length; t++) {
    const r = replace[t];
    if (r === undefined || r === null) {
      out.push(parts[toks[t].idx]);
      if (t < toks.length - 1) out.push(parts[toks[t].idx + 1]);
    } else if (r === '') {
      // từ bị gộp: bỏ cả khoảng trắng đứng sau nó
    } else {
      out.push(r);
      if (t < toks.length - 1) out.push(parts[toks[t].idx + 1]);
    }
  }
  return out.join('').replace(/(\d)\s*phần\s+trăm(?![\p{L}])/gu, '$1%');
}

// ============================================================
// ✅ SỐ LA MÃ THEO NGỮ CẢNH
// ============================================================
function toRoman(n: number): string {
  const map: Array<[number, string]> = [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];
  let r = '';
  for (const [v, s] of map) while (n >= v) { r += s; n -= v; }
  return r;
}

// Chữ La Mã trùng từ tiếng Việt thường gặp: i, v, x, vi (vi phạm, vi mô), xi (xi măng).
const AMBIGUOUS_ROMAN = new Set(['i', 'v', 'x', 'vi', 'xi']);
// Từ tiếng Việt thường đứng NGAY SAU một số La Mã thật (khóa VI của..., chương VI và...). Các từ khác
// (phạm, mô, sinh, khuẩn, măng...) cho thấy "vi"/"xi" là một âm tiết của từ ghép → không phải số La Mã.
const ROMAN_NEXT_OK = new Set([
  'và', 'của', 'về', 'là', 'đến', 'tới', 'năm', 'theo', 'cho', 'trong', 'với', 'tại', 'do', 'ban', 'đã', 'sẽ', 'nhiệm', 'nhiệm kỳ',
]);
const ROMAN_PREFIX = 'quý|quí|tháng|chương|phần|mục|khoản|điều|khóa|khoá|kỳ|học kỳ|chiến dịch|giai đoạn|thế kỷ|đại hội|phụ lục';
// Tiền tố "mạnh": sau nó gần như chỉ có số La Mã (khóa XI, đại hội XIII, thế kỷ XX, quý II, chương V) nên "xi"/"vi"/"x"...
// nghe được từ giọng nói (Google hay nghe "mười một" thành "xi") vẫn được viết hoa, TRỪ khi đứng trước một từ ghép thật
// (xi măng, vi phạm, vi mô...). Tiền tố "yếu" (mục, phần, điều, khoản, tháng...) vẫn dùng danh sách từ cho phép ở trên.
const ROMAN_STRONG_PREFIX = new Set(['khóa', 'khoá', 'đại hội', 'thế kỷ', 'quý', 'quí', 'chương']);
const ROMAN_COMPOUND_NEXT = new Set([
  'măng', 'phạm', 'mô', 'sinh', 'khuẩn', 'trùng', 'rút', 'tính', 'sai', 'mạch', 'thể', 'lượng', 'tế', 'cá', 'điều', 'xử', 'khí',
  'lanh', 'phân', 'sóng', 'tảo', 'chip', 'xử lý', 'bằng', 'hiến', 'lợi',
]);
// "Khóa" có 2 nghĩa: khóa của cơ quan/đoàn thể (Quốc hội khóa XV, HĐND khóa X, Ban Chấp hành Trung ương khóa XIII → La Mã)
// và khóa học/khóa đào tạo (khóa 11, lớp khóa 5 → số thường). Dựa vào các từ khác trong câu để phân biệt.
const KHOA_EDU_CONTEXT = /(?<![\p{L}])(đào tạo|bồi dưỡng|tập huấn|huấn luyện|học viên|sinh viên|học sinh|lớp học|lớp đào tạo|lớp bồi dưỡng|trường học|trường đại học|trường cao đẳng|trường chính trị|tốt nghiệp|khai giảng|bế giảng|cao học|nghiên cứu sinh|đại học|cao đẳng|trung cấp|dạy nghề|sư phạm|học phí|thực tập)(?![\p{L}])/iu;
const KHOA_BODY_CONTEXT = /(?<![\p{L}])(quốc hội|hội đồng nhân dân|hđnd|đảng|ban chấp hành|trung ương|nhiệm kỳ|kỳ họp|đại biểu|bộ chính trị|ủy ban|uỷ ban|chính phủ|hội nghị|đại hội|đoàn thanh niên|công đoàn|mặt trận)(?![\p{L}])/iu;
const ROMAN_TO_NUM: Record<string, number> = nullProto({ i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12, xiii: 13 });
// Tiền tố mà số đi sau LUÔN viết bằng chữ số La Mã (khóa IX, chương III, quý II, thế kỷ XX, Đại hội XIII).
const ROMAN_FROM_DIGIT_PREFIX = 'khóa|khoá|chương|quý|quí|thế kỷ|đại hội';

// ✅ [FIX #6] Trần đổi Ả Rập → La Mã (trước đây chung 3999 nên "khóa 2024" → "khóa MMXXIV", "chương 1500" → "MD").
// Số vượt trần coi là số thường (năm, mã...) và giữ nguyên. Chỉ đổi khi 1 ≤ số ≤ 100; riêng quý chỉ có 4 quý.
const ROMAN_MAX_DEFAULT = 100;
const ROMAN_MAX_BY_PREFIX: Record<string, number> = nullProto({ 'quý': 4, 'quí': 4, 'thế kỷ': 30, 'đại hội': 30 });

// Chế độ sửa tay (respectManual): người dùng chủ động → KHÔNG tự đổi số Ả Rập sang La Mã (khóa 9, chương 424,
// quý 2... giữ nguyên). Vẫn viết hoa chữ La Mã đã gõ (ix → IX) vì "ix" không phải từ thường.
function normalizeRomanNumerals(input: string, respectManual = false): string {
  let text = input;
  // "khóa" trong ngữ cảnh học tập (khóa đào tạo, lớp khóa 11...) → giữ số thường, không đổi La Mã
  const khoaIsCourse = KHOA_EDU_CONTEXT.test(text) && !KHOA_BODY_CONTEXT.test(text);
  // 0) "Đại hội ... lần thứ 13" → "lần thứ XIII" (Đại hội Đảng, Đoàn, Công đoàn, Hội... luôn dùng La Mã). Hội nghị/kỳ họp "lần thứ 5" giữ số thường.
  if (!respectManual) text = text.replace(
    /(đại\s+hội(?:\s+(?!lần\s+thứ)[\p{L}\p{N}\/-]+){0,12}?\s+lần\s+thứ)(\s+)(\d{1,2})(?![\d])(?![.,]\d)/giu,
    (m: string, head: string, sp: string, num: string) => {
      const n = Number(num);
      return n >= 1 && n <= 30 ? `${head}${sp}${toRoman(n)}` : m;
    }
  );
  // 1) Chữ số Ả Rập → La Mã: "khóa 9" → "khóa IX", "quý 2/2025" → "quý II/2025"
  if (!respectManual) text = text.replace(
    new RegExp(`(?<![\\p{L}\\p{N}_])(${ROMAN_FROM_DIGIT_PREFIX})(\\s+)(\\d{1,4})(?![\\d])(?![.,]\\d)(?!-\\d)`, 'giu'),
    (m: string, prefix: string, sp: string, num: string) => {
      const n = Number(num);
      const key = prefix.toLowerCase();
      const max = ROMAN_MAX_BY_PREFIX[key] ?? ROMAN_MAX_DEFAULT;
      if (n < 1 || n > max) return m;                       // 2000, 2024... là năm/mã số → giữ nguyên
      if ((key === 'khóa' || key === 'khoá') && khoaIsCourse) return m;
      return `${prefix}${sp}${toRoman(n)}`;
    }
  );
  // 2) Chữ La Mã gõ/đọc bằng chữ thường sau tiền tố → viết hoa, nhưng chỉ khi đúng là số La Mã.
  text = text.replace(
    new RegExp(`(?<![\\p{L}\\p{N}_])(${ROMAN_PREFIX})(\\s+)(i{1,3}|iv|v|vi{0,3}|ix|x{1,3}|xi{0,3})(?![\\p{L}\\p{N}_])`, 'giu'),
    (m: string, prefix: string, sp: string, roman: string, offset: number, full: string) => {
      if (roman === roman.toUpperCase() && /^[IVX]+$/.test(roman)) return m; // đã viết hoa sẵn
      const pk = prefix.toLowerCase();
      // khóa học/khóa đào tạo: "khóa xi" là Google nghe nhầm "mười một" → số thường (khóa 11)
      if ((pk === 'khóa' || pk === 'khoá') && khoaIsCourse) {
        const num = ROMAN_TO_NUM[roman.toLowerCase()];
        return num ? `${prefix}${sp}${num}` : m;
      }
      if (AMBIGUOUS_ROMAN.has(roman.toLowerCase())) {
        const after = full.slice(offset + m.length);
        const nextWord = (after.match(/^\s+([\p{L}\p{N}/-]+)/u) || [])[1] || '';
        const atEnd = after.trim() === '' || /^\s*[.,;:)\/-]/.test(after);
        if (ROMAN_STRONG_PREFIX.has(pk)) {
          // tiền tố mạnh: viết hoa, trừ khi đứng trước từ ghép thật (xi măng, vi phạm...)
          if (!atEnd && ROMAN_COMPOUND_NEXT.has(nextWord.toLowerCase())) return m;
        } else {
          const nextOk = !nextWord || ROMAN_NEXT_OK.has(nextWord.toLowerCase()) || /^\d/.test(nextWord) || /^\p{Lu}/u.test(nextWord);
          if (!(atEnd || nextOk)) return m;
        }
      }
      return `${prefix}${sp}${roman.toUpperCase()}`;
    }
  );
  // 3) (i) (ii) (iii)... trong ngoặc: chỉ đổi dạng không mơ hồ
  text = text.replace(/\(\s*(ii|iii|iv|vii|viii|ix|xii)\s*\)/g, (_m, r: string) => `(${r.toUpperCase()})`);
  return text;
}

// ============================================================
// ✅ KHOẢNG TRẮNG QUANH NGOẶC ĐƠN ( ) VÀ NGOẶC KÉP " " (chuẩn văn bản hành chính VN)
// Chữ/số đứng TRƯỚC dấu mở và SAU dấu đóng phải cách 1 dấu cách: `đề án"tăng cường"và` → `đề án "tăng cường" và`.
// Chữ BÊN TRONG cặp dấu để nguyên (dính hay cách đều được). Dấu thẳng " chỉ xử lý khi số dấu chẵn (đủ cặp, không phải
// đoạn nói dở nằm giữa cụm) và bỏ qua ký hiệu inch (5"). Ô giữ chỗ của từ điển không phải chữ/số nên không bị đụng.
// ============================================================
const isWordChar = (c: string | undefined): boolean => !!c && /[\p{L}\p{N}]/u.test(c);

/**
 * Dấu câu theo văn bản hành chính: dính sát chữ đứng trước, cách chữ đứng sau.
 *  - Dấu phẩy , và chấm phẩy ; : luôn dính trước, cách sau (trừ số thập phân / hàng nghìn `1,5`).
 *  - Dấu hai chấm : giống dấu phẩy, riêng giờ / tỉ lệ giữa hai số (`10:30`, `1:2`) giữ nguyên.
 *  - Dấu chấm: dính trước; chữ đứng sau được viết hoa chữ đầu. Chỉ tự THÊM dấu cách sau dấu chấm khi chữ đứng trước
 *    là chữ có nghĩa (từ 3 chữ cái trở lên, không viết hoa toàn bộ): giữ nguyên `13.5`, `SLD.BCH`, `tp.hcm`, `v.v.`,
 *    đuôi file / tên miền, email và đường dẫn.
 */
const FILE_OR_DOMAIN_EXT_RE = /^(pdf|docx?|xlsx?|pptx?|jpe?g|png|zip|rar|txt|com|vn|org|net|gov|edu)$/i;

export function normalizePunctuationSpacing(text: string): string {
  if (!text) return text;
  // Dấu "/" luôn dính sát hai chữ bên cạnh (09 / QĐ-TTg → 09/QĐ-TTg)
  if (text.includes('/')) text = text.replace(/[ \t\u00a0]*\/[ \t\u00a0]*/g, '/');
  if (!/[,.;:]/.test(text)) return text;
  // Khoá email, đường dẫn, địa chỉ web để không bị đụng.
  // ⚠️ Dùng cặp ký tự RIÊNG (\uE002/\uE003), KHÔNG dùng \uE000/\uE001 của createLocker(): hàm này được gọi khi câu
  // đang chứa ô giữ chỗ của từ điển; nếu dùng chung, bước khôi phục ở cuối sẽ nuốt luôn ô của từ điển và thay bằng
  // locked[i] = undefined → chữ "undefined" (vd "tư vấn" + "chấm"/"phẩy").
  const locked: string[] = [];
  let s = text.replace(/\S*[@\\]\S*|\S*:\/\/\S*|\S*\/\S*\.\p{L}\S*|\bwww\.\S+|\bhttps?:\S+/giu, (m) => {
    locked.push(m);
    return `\uE002${locked.length - 1}\uE003`;
  });

  // Dấu phẩy, chấm phẩy: sát chữ trước, cách chữ sau (số liền số như 1,5 giữ nguyên).
  s = s.replace(/[ \t\u00a0]+([,;])/g, '$1');
  s = s.replace(/([,;])(?=\p{L})/gu, '$1 ').replace(/(?<=\D)([,;])(?=\d)/g, '$1 ');
  // Dấu hai chấm: như trên, trừ giờ / tỉ lệ giữa hai số.
  s = s.replace(/(\S)[ \t\u00a0]+:([ \t\u00a0]*)(\d?)/g, (m, prev: string, sp: string, d: string) =>
    /\d/.test(prev) && d ? m : `${prev}:${sp}${d}`
  );
  s = s.replace(/:(?=\p{L})/gu, ': ').replace(/(?<=\D):(?=\d)/g, ': ');

  // Dấu chấm.
  s = s.replace(
    /([\p{L}\p{N}][\p{L}\p{N}.]*)\.([ \t]*)(\p{L}[\p{L}\p{N}]*)/gu,
    (m, word: string, sp: string, next: string) => {
      const hasDot = word.includes('.');
      const meaningful = !hasDot && /^\p{L}{3,}$/u.test(word) && word !== word.toUpperCase();
      if (sp === '') {
        if (!meaningful || FILE_OR_DOMAIN_EXT_RE.test(next)) return m;
      } else if (hasDot) {
        return m;
      }
      const keepCase = /\p{Lu}/u.test(next) || !/^\p{Ll}/u.test(next);
      const cap = keepCase ? next : next[0].toLocaleUpperCase('vi-VN') + next.slice(1);
      return `${word}. ${cap}`;
    }
  );

  return s.replace(/\uE002(\d+)\uE003/g, (_m, i: string) => locked[Number(i)]);
}

/**
 * Tiêu đề biên mục không có dấu câu ngay trước dấu mở ngoặc: `nội dung, (lần thứ hai)` → `nội dung (lần thứ hai)`.
 * Giọng nói Google hay chèn dấu phẩy + dấu cách ở chỗ ngắt hơi. Dấu phẩy luôn bỏ; dấu chấm chỉ bỏ khi chữ đứng trước
 * dài từ 3 chữ, không có chấm bên trong và không viết hoa toàn bộ (giữ nguyên v.v. / TP. / tr. / số thứ tự).
 */
const stripPunctBeforeOpen = (out: string): string => {
  const m = out.match(/^([\s\S]*?[\p{L}\p{N}])[ \t\u00a0]*([,.])[ \t\u00a0]*$/u);
  if (!m) return out;
  const [, head, punct] = m;
  if (punct === '.') {
    const word = head.match(/[\p{L}\p{N}.]+$/u)?.[0] ?? '';
    if (word.length < 3 || word.includes('.') || /\d/.test(word) || word === word.toUpperCase()) return out;
  }
  return head;
};

export function spaceAroundBrackets(text: string): string {
  if (!text || !/[()“”"]/.test(text)) return text;
  const chars = Array.from(text);
  const isInch = (i: number) => /\d/.test(chars[i - 1] ?? '') && !isWordChar(chars[i + 1]);
  let straightCount = 0;
  for (let i = 0; i < chars.length; i++) if (chars[i] === '"' && !isInch(i)) straightCount++;
  const pairStraight = straightCount % 2 === 0;

  let out = '';
  let straightOpen = false;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    let role: 'open' | 'close' | null = null;
    if (ch === '(' || ch === '“') role = 'open';
    else if (ch === ')' || ch === '”') role = 'close';
    else if (ch === '"' && pairStraight && !isInch(i)) {
      role = straightOpen ? 'close' : 'open';
      straightOpen = !straightOpen;
    }
    // Sát bên trong: bỏ dấu cách ngay sau dấu mở và ngay trước dấu đóng.
    if (role === 'close') out = out.replace(/[ \t\u00a0]+$/, '');
    if (role === 'open') out = stripPunctBeforeOpen(out);
    if (role === 'open' && isWordChar(out[out.length - 1])) out += ' ';
    out += ch;
    if (role === 'open') while (i + 1 < chars.length && /[ \t\u00a0]/.test(chars[i + 1])) i++;
    // Dấu , . ; : sau dấu đóng viết sát vào dấu đóng (giọng nói hay chừa dấu cách ở giữa).
    if (role === 'close') while (i + 2 < chars.length && /[ \t\u00a0]/.test(chars[i + 1]) && /[,.;:]/.test(chars[i + 2])) i++;
    if (role === 'close' && isWordChar(chars[i + 1])) out += ' ';
  }
  return out;
}

/**
 * Bọc đoạn đang chọn bằng ngoặc đơn / ngoặc kép theo quy tắc: sát bên trong, cách bên ngoài; ngoặc kép luôn viết hoa
 * chữ đầu; ngoặc đơn giữ nguyên chữ. Không chọn gì thì chèn cặp rỗng (con trỏ nằm giữa).
 * Trả về văn bản mới và vùng bôi đen (gồm cả cặp ngoặc) / vị trí con trỏ.
 */
export function wrapSelection(
  value: string,
  start: number,
  end: number,
  open: string,
  close: string
): { text: string; selStart: number; selEnd: number; caret?: number } {
  const raw = value.slice(start, end);
  const inner = raw.trim();
  const lead = raw.slice(0, raw.indexOf(inner) >= 0 && inner ? raw.indexOf(inner) : 0);
  const trail = inner ? raw.slice(lead.length + inner.length) : '';
  const before = value.slice(0, start) + lead;
  const after = trail + value.slice(end);
  let wrapped = `${open}${inner}${close}`;
  if (open === '“') wrapped = capitalizeQuotedPhrases(wrapped);
  const spBefore = isWordChar(before[before.length - 1]) ? ' ' : '';
  const spAfter = isWordChar(after[0]) ? ' ' : '';
  const selStart = before.length + spBefore.length;
  const selEnd = selStart + wrapped.length;
  return {
    text: before + spBefore + wrapped + spAfter + after,
    selStart,
    selEnd,
    ...(inner ? {} : { caret: selStart + open.length }),
  };
}

// ============================================================
// ✅ PIPELINE GÕ TAY
// ============================================================
export interface FormatTypingOptions {
  /** Sửa tay có ưu tiên cao nhất: không viết hoa lại tên người đã viết hoa sẵn; giữ nguyên số Ả Rập sau "chương". */
  respectManualCase?: boolean;
}

export function formatForTyping(
  text: string,
  writeReplacements: Record<string, string>,
  options: FormatTypingOptions = {}
): string {
  if (!text) return '';
  const lines = text.split(/\r?\n/);
  if (lines.length === 1) return formatSingleLineForTyping(text, writeReplacements, options);
  return lines
    .map((ln) => formatSingleLineForTyping(ln, writeReplacements, options))
    .filter((ln) => ln !== '')
    .join('\n');
}

function formatSingleLineForTyping(
  text: string,
  writeReplacements: Record<string, string>,
  options: FormatTypingOptions = {}
): string {
  if (!text) return '';
  let result = text.normalize('NFC').trim();
  if (!result) return '';

  result = result.replace(/\s+/g, ' ');
  // Sửa tay (Sửa dòng): chữ đã chủ ý viết hoa không bị từ điển kéo về chữ thường.
  result = applyReplacements(result, writeReplacements, options.respectManualCase ? { keepManualCase: true } : undefined);

  // ✅ Từ điển VIẾT cao hơn mọi quy tắc tự động: khóa chữ do từ điển tạo ra.
  const dictValues = collectDictValues(writeReplacements);
  const lockA = createLocker();
  result = lockDictValues(result, dictValues, lockA);

  for (const [pattern, replacement] of SPELLING_CORRECTIONS) {
    result = result.replace(pattern, replacement);
  }

  result = applyAdminAbbreviations(result);

  // Trả chữ về để chữ→số / số La Mã còn thấy ngữ cảnh; chỉ khóa lại giá trị nào các bước sau sẽ làm đổi.
  result = lockA.restore(result);
  const manual = !!options.respectManualCase;
  const lockB = createLocker();
  result = lockDictValues(result, typingRiskFilter(result, dictValues, manual ? 'm' : ''), lockB);

  result = typingPostRules(result, manual ? 'm' : '');
  result = lockB.restore(result);
  return result;
}

/**
 * Ký hiệu văn bản (CT-TTg, QĐ-TTg, NĐ-CP, TT-BLĐTBXH, NQ-HĐND…) đứng sau một số thì phải sát nhau bằng dấu "/":
 * "09 CT-TTg", "09 /CT-TTg", "09/ CT-TTg" → "09/CT-TTg". Đã đúng dạng (có "/" sát) thì giữ nguyên.
 */
export function glueDocCodes(text: string): string {
  if (!text) return text;
  return text.replace(
    /(\d)[ \t]*\/?[ \t]*((?:[A-ZĐ]{1,5})(?:-[A-ZĐ][A-Za-zĐđ]{1,9}){1,3})(?![\p{L}\p{N}])/gu,
    (_m, d: string, code: string) => `${d}/${code}`
  );
}

/** Dãy 8 số liền (ddmmyyyy) là ngày hợp lệ → dd/mm/yyyy; không phải ngày hợp lệ thì giữ nguyên (số thường). */
export function compactDatesToSlash(text: string): string {
  return text.replace(/(?<![\d/.,\-–])(\d{2})(\d{2})(\d{4})(?![\d/]|[.,]\d)/g, (all, dd, mm, yyyy) => {
    const y = parseInt(yyyy, 10);
    if (y < 1900 || y > 2100) return all;
    if (validateDayMonth(dd, mm, yyyy)) return all;
    return `${dd}/${mm}/${yyyy}`;
  });
}

function typingPostRules(s: string, tag: string): string {
  const manual = tag === 'm';
  s = compactDatesToSlash(s);
  s = s.replace(/(\d)[ \t]+\/(?=\p{L})/gu, '$1/'); // "09 /CT-TTg" → "09/CT-TTg"
  s = glueDocCodes(s);
  s = normalizeRomanNumerals(convertNumberWords(s), manual);
  s = formatPersonNamesInText(s, manual);
  s = spaceAroundBrackets(s);
  s = normalizePunctuationSpacing(s);
  s = capitalizeQuotedPhrases(s);
  s = capitalizeAfterColon(s, true);
  return s;
}
const typingRiskFilter = makeRiskFilter(typingPostRules);

// ============================================================
// ✅ LỌC KÝ TỰ LẠ CỦA GIỌNG NÓI (chạy TRƯỚC từ điển)
// Dấu "," "." Google tự trả về được GIỮ NGUYÊN. Chỉ bỏ ký tự không dùng trong văn bản hành chính (~ ! ? * ^ _ | < > { } \ `,
// #, dấu ba chấm, biểu tượng cảm xúc...) và gộp khoảng trắng thừa. Đặt STRIP_ASR_PUNCTUATION = false để tắt.
// ============================================================
const STRIP_ASR_PUNCTUATION = true;
// Ký tự được phép: chữ, số, dấu kết hợp, khoảng trắng và các dấu hay dùng trong văn bản hành chính.
const NON_ADMIN_CHARS_RE = /[^\p{L}\p{N}\p{M}\s.,;:\-–—/()[\]"“”'‘’%&+=°@₫$€£¥±×≥≤§]/gu;
export function stripAsrPunctuation(input: string): string {
  if (!STRIP_ASR_PUNCTUATION || !input) return input;
  // Dấu "," "." Google tự trả về được GIỮ NGUYÊN (không xoá). Chỉ bỏ ký tự ngoài văn bản hành chính + gộp khoảng trắng.
  return input
    .replace(NON_ADMIN_CHARS_RE, ' ')
    .replace(/\.{2,}/g, ' ') // dấu ba chấm
    .replace(/([,;:])(?:[ \t]*\1)+/g, '$1') // dấu lặp do Google chèn: ,, → ,
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Dấu câu theo văn bản hành chính VN: , ; : . dính sát chữ đứng TRƯỚC, sau dấu có 1 dấu cách.
 * Chỉ sửa khi dấu bị cách ra phía trước VÀ sau nó là dấu cách/hết câu (vd từ điển "phẩy" → " , ", "chấm" → " . ").
 * Không đụng: số thập phân "1.5" / "1,5", giờ "10:30", viết tắt "tp.hcm", đuôi file ".pdf" (không có dấu cách phía trước/sau).
 * Chữ cái và khoảng cách của cụm thay thế thường KHÔNG bị ảnh hưởng.
 */
function tidyDictPunctuationSpacing(text: string): string {
  return text
    .replace(/(\d)[ \t]*:[ \t]*(\d)/g, '$1:$2')
    .replace(/[ \t]*\/[ \t]*/g, '/') // dấu / luôn dính sát hai bên: "09 / CT-TTg" → "09/CT-TTg"
    .replace(/[ \t]+([,;:.])(?=[ \t]|$)/g, '$1')
    .replace(/([,;:.])[ \t]{2,}/g, '$1 ')
    .replace(/^[ \t]+/, '')
    .replace(/[ \t]{2,}/g, ' ');
}

// ============================================================
// ✅ PIPELINE GIỌNG NÓI
// ============================================================
export function formatSpeechRecognitionText(
  rawSpeech: string,
  speechReplacements: Record<string, string>
): string {
  if (!rawSpeech) return '';
  // ✅ Chuẩn hoá NFC ngay từ đầu để mọi regex phía dưới (viết bằng chữ dựng sẵn) khớp cả khi nguồn là NFD.
  let text = rawSpeech.normalize('NFC').trim();
  text = text.toLowerCase();
  // Người dùng chủ ý nói "phẩy" → đọc liệt kê: KHÔNG nối ngày bằng gạch dù có dấu phẩy. Không nói "phẩy" mà vẫn có
  // dấu phẩy giữa hai ngày thì đó là Google tự chèn → nối bình thường.
  const allowDateComma = !/\bphẩy\b/i.test(text);
  // ✅ Bỏ dấu "," "." Google tự chèn + ký tự ngoài văn bản hành chính (dấu do người dùng nói/từ điển thêm vào ở bước sau).
  text = stripAsrPunctuation(text);
  text = convertSpokenYears(text);
  text = fixThousandSepYear(text);
  text = mergeSplitDigitRuns(text);
  text = fixDottedYear(text);
  text = text.replace(/[.,;]+$/, '').trim();

  text = text.replace(/\btrời\s+ơi\s+giúp\b/gi, 'trợ giúp');
  text = text.replace(/\btrời\s+ơi\b/gi, 'trợ');
  text = text.replace(/(?<![\p{L}\p{N}_])ấm\s+ngoặc\b/giu, 'đóng ngoặc');
  text = text.replace(/(?<![\p{L}\p{N}_])ám\s+ngoặc\b/giu, 'đóng ngoặc');
  text = text.replace(/(?<![\p{L}\p{N}_])ấm\s+ngoắt\b/giu, 'đóng ngoặc');
  text = text.replace(/(?<![\p{L}\p{N}_])đóng\s+ngoắt\b/giu, 'đóng ngoặc');
  text = text.replace(/\bmở\s+ngoắt\b/gi, 'mở ngoặc');
  text = text.replace(/(?<![\p{L}\p{N}_])ấm\s+nguặc\b/giu, 'đóng ngoặc');
  text = text.replace(/(?<![\p{L}\p{N}_])ấm\s+ngoặt\b/giu, 'đóng ngoặc');

  text = applyReplacements(text, speechReplacements, { allowDeletes: true });
  text = tidyDictPunctuationSpacing(text);

  const speechLocker = createLocker();
  // ✅ [FIX #8] Từ điển chưa nạp xong (undefined/null) không được làm sập nhận giọng nói.
  const sortedValues = collectDictValues(speechReplacements);
  // Mỗi chỗ khớp một ô giữ chỗ riêng; hàm thay thế nên giá trị chứa "$&" cũng an toàn.
  text = lockDictValues(text, sortedValues, speechLocker);

  // ✅ Đọc "mở ngoặc kép ... đóng ngoặc kép" → "..." (đặt TRƯỚC quy tắc ngoặc đơn để "mở ngoặc" không nuốt mất chữ "kép").
  // Đủ cặp trong 1 câu nói thì ôm sát chữ bên trong; nếu chỉ nói 1 dấu (cặp còn lại nói ở lần sau) thì chèn 1 dấu.
  const OPEN_Q = '(?<![\\p{L}\\p{N}_])mở\\s+ngoặc\\s+kép(?![\\p{L}\\p{N}_])';
  const CLOSE_Q = '(?<![\\p{L}\\p{N}_])(?:đóng|ấm|ám|đống)\\s+ngoặc\\s+kép(?![\\p{L}\\p{N}_])';
  // Google hay chèn dấu , ; : ở chỗ ngắt hơi sát chữ "ngoặc kép" ("mở ngoặc kép, tăng cường, đóng ngoặc kép") →
  // nuốt luôn các dấu đó để chữ đầu cụm đứng sát dấu ngoặc (mới viết hoa được) và không còn dấu thừa trong cụm.
  // Lúc này "phẩy"/"chấm" người dùng nói còn là CHỮ (đổi thành dấu ở bước sau) nên không bị nuốt nhầm.
  const QGAP = '[\\s,;:]*';
  text = text.replace(new RegExp(`${OPEN_Q}${QGAP}(.+?)${QGAP}${CLOSE_Q}`, 'giu'), '"$1"');
  text = text.replace(new RegExp(`${OPEN_Q}${QGAP}`, 'giu'), '"');
  text = text.replace(new RegExp(`${QGAP}${CLOSE_Q}`, 'giu'), '"');

  text = text.replace(/\bmở\s+ngoặc\s+đơn\b/gi, '(');
  text = text.replace(/(?<![\p{L}\p{N}_])đóng\s+ngoặc\s+đơn\b/giu, ')');
  text = text.replace(/\bmở\s+ngoặc\b/gi, '(');
  text = text.replace(/(?<![\p{L}\p{N}_])đóng\s+ngoặc\b/giu, ')');
  text = text.replace(/\bgạch\s+chéo\b/gi, '/');
  text = text.replace(/\bgạch\s+ngang\b/gi, '-');
  text = text.replace(/\bgạch\s+nối\b/gi, '-');
  text = text.replace(/\bxẹt\b/gi, '/');
  text = text.replace(/\bslash\b/gi, '/');
  text = text.replace(/\s*\bchấm\s+phẩy\b/gi, ';');
  text = text.replace(/\s*\bphẩy\b/gi, ',');
  // ✅ [FIX #2] Không đổi "chấm" thành dấu chấm khi nó là một phần của từ ghép (chấm dứt, chấm công, chấm điểm,
  // chấm bài, chấm thi, chấm hết, chấm chữa...). \b của JS không nhận dấu tiếng Việt nên phải kiểm bằng lookahead.
  text = text.replace(/(?<![\p{L}\p{N}_])chấm(?![\p{L}\p{N}_])(?=\s|$)(?!\s+(?:dứt|công|điểm|bài|thi|hết|chữa)(?![\p{L}\p{N}_]))/giu, '.');

  text = tidyDictPunctuationSpacing(text); // sau khi nói "chấm"/"phẩy" → dấu
  text = collapseMixedPunctuation(text); // ":." ":," ",." ",," ".." → dấu người dùng nói
  text = text.replace(/\.\s*\//g, '/');
  text = text.replace(/\/\s*\./g, '/');
  text = convertSpokenYears(text);
  text = fixThousandSepYear(text);
  text = mergeSplitDigitRuns(text);
  text = fixDottedYear(text);

  text = text.replace(/(?<![\p{L}\p{N}_])n\s*[\s./-]*\s*đ\s*[\s./-]*\s*c\s*[\s./-]*\s*p(?![\p{L}\p{N}_])/giu, 'NĐ-CP');
  text = text.replace(/(?<![\p{L}\p{N}_])n\s*đ\s*-\s*c\s*p(?![\p{L}\p{N}_])/giu, 'NĐ-CP');
  text = text.replace(/(?<![\p{L}\p{N}_])q\s*đ(?![\p{L}\p{N}_])/giu, 'QĐ');
  text = text.replace(/(?<![\p{L}\p{N}_])t\s*t(?![\p{L}\p{N}_])(?=\s|\/|-)/giu, 'TT');
  text = text.replace(/(?<![\p{L}\p{N}_])c\s*v(?![\p{L}\p{N}_])(?=\s|\/|-)/giu, 'CV');
  text = text.replace(/(?<![\p{L}\p{N}_])n\s*đ(?![\p{L}\p{N}_])/giu, 'NĐ');

  text = text.replace(
    /\b(số)\s+([a-zà-ỹ\s]+?)\s*\/\s*([a-zà-ỹ0-9\s]+?)\s*\/\s*(NĐ-CP|QĐ|TT|CV|NĐ|QPPL)\b/gi,
    (_m, _so, a, b, suffix) => {
      const num = spokenNumberToDigits(a);
      const year = spokenNumberToDigits(b);
      if (/^\d+$/.test(num) && /^\d+$/.test(year)) {
        return `số ${num}/${year}/${suffix.toUpperCase()}`;
      }
      return _m;
    }
  );

  const numWord = 'không|mốt|một|hai|ba|bốn|tư|năm|lăm|nhăm|sáu|bảy|tám|chín|mười|mươi|lẻ|trăm|nghìn|ngàn';
  text = text.replace(
    new RegExp(
      `\\bngày\\s+((?:(?:${numWord})\\s*)+)\\s*tháng\\s+((?:(?:${numWord})\\s*)+)\\s*năm\\s+((?:(?:${numWord})\\s*)+)`,
      'gi'
    ),
    (_m, d, mo, y) => {
      const day = spokenNumberToDigits(d);
      const month = spokenNumberToDigits(mo);
      const year = spokenNumberToDigits(y);
      if (/^\d+$/.test(day) && /^\d+$/.test(month) && /^\d+$/.test(year)) {
        return `ngày ${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year} `;
      }
      return _m;
    }
  );

  text = joinAdjacentYearRange(text, allowDateComma);

  for (const [pattern, replacement] of SPELLING_CORRECTIONS) {
    text = text.replace(pattern, replacement);
  }

  text = applyAdminAbbreviations(text);

  text = formatPersonNamesInText(text);
  text = normalizeAdministrativePlaces(text);

  // ✅ Chạy từ điển NÓI thêm 1 lượt SAU khi mọi bước chuẩn hóa viết tắt (QĐ, TT, NĐ-CP, applyAdminAbbreviations...) đã xong: lúc nghe, Google ghi
  // "qđ ttg" / "q đ ttg"... nên lượt đầu có thể không khớp, nhưng sau chuẩn hóa thành "QĐ-TTg" thì khớp. Trước đây phải bấm
  // chạy lại từ điển mới ra. Giá trị từ điển của lượt đầu vẫn đang bị khóa bằng ô giữ chỗ nên không bị thay lần hai.
  text = applyReplacements(text, speechReplacements);

  // ✅ [FIX #9] restore() trả giá trị NGUYÊN VĂN ("$&", "$$"... không bị diễn giải, không rò placeholder).
  text = speechLocker.restore(text);

  // Chữ→số và số La Mã chạy SAU khi trả lại các giá trị đã khóa (vd "quý", "khóa") để còn thấy được ngữ cảnh.
  // Từ điển NÓI cao hơn các quy tắc này: giá trị nào chúng sẽ làm đổi (số, giờ, ngày tháng, khoảng trắng, ngoặc kép...)
  // thì khóa lại, chạy xong trả nguyên văn. Chỉ thấp hơn sửa tay.
  const postLocker = createLocker();
  text = lockDictValues(text, speechRiskFilter(text, sortedValues), postLocker);
  text = speechPostRules(text, allowDateComma);
  text = padCountNumbers(text);
  text = postLocker.restore(text);
  return capitalizeAfterColon(collapseDoubleSlash(glueDocCodes(text)));
}

/**
 * Gộp dấu câu liền nhau do Google tự chèn (`:` `,` `;`) cộng với dấu người dùng chủ ý nói ("chấm" → `.`,
 * "phẩy" → `,`): DẤU CHỦ Ý NÓI (dấu đứng sau cùng) thắng dấu Google tự đoán.
 *   "nội dung:."  → "nội dung."     "nội dung:,"  → "nội dung,"
 *   "nội dung,."  → "nội dung."     "nội dung,,"  → "nội dung,"     "nội dung.." → "nội dung."
 * Chỉ gộp khi dấu ĐẦU là , ; : — nên "v.v.," / "TP.," (viết tắt có chấm rồi mới đến phẩy) không bị đụng. Dấu chấm
 * không gộp khi sau nó là chữ/số (đuôi file ":.pdf", số thập phân ",.5").
 * Hàm này chạy SAU khi nói "chấm"/"phẩy" đã thành dấu NHƯNG TRƯỚC khi trả giá trị từ điển về, lúc đó chữ do từ điển
 * tạo ra (vd 'gói thầu' → 'gói thầu:') còn đang được khóa nên không bao giờ bị gộp mất dấu.
 */
function collapseMixedPunctuation(text: string): string {
  if (!text || !/[,;:.][ \t]*[,;:.]/.test(text)) return text;
  return text
    .replace(/(?:[,;:][ \t]*)+([,;:])/g, '$1')
    .replace(/(?:[,;:][ \t]*)+\.(?![\p{L}\p{N}])/gu, '.')
    .replace(/\.{2,}(?![\p{L}\p{N}])/gu, '.');
}

/**
 * Tên lặp lại, chỉ khác số: "Thanh Bình 1 - Thanh Bình 2". Giọng nói hay ra "Thanh Bình, một Thanh Bình 2" /
 * "Thanh Bình một gạch Thanh Bình hai" → "Thanh Bình 1 - Thanh Bình 2". Chỉ đổi khi CÙNG một cụm chữ (1–3 chữ) lặp lại
 * hai lần với hai số khác nhau (0–99, hoặc chữ một…mười) nên "năm"/"một" thường gặp ở chỗ khác không bị đụng.
 */
const NUM_WORD_TO_DIGIT: Record<string, string> = {
  'không': '0', 'một': '1', 'mốt': '1', 'hai': '2', 'ba': '3', 'bốn': '4', 'tư': '4', 'năm': '5', 'lăm': '5',
  'sáu': '6', 'bảy': '7', 'bẩy': '7', 'tám': '8', 'chín': '9', 'mười': '10',
};
const NUMBERED_NAME_RE = new RegExp(
  '(?<![\\p{L}\\p{N}_])((?:\\p{L}+\\s+){0,2}\\p{L}+),?\\s+(\\d{1,2}|[\\p{L}]+)\\s*,?\\s*(?:-|–|gạch(?:\\s+ngang)?)?\\s*,?\\s*\\1,?\\s+(\\d{1,2}|[\\p{L}]+)(?![\\p{L}\\p{N}_])',
  'giu'
);
function joinNumberedNames(text: string): string {
  if (!text) return text;
  const toDigit = (w: string): string | null => /^\d{1,2}$/.test(w) ? w : (NUM_WORD_TO_DIGIT[w.toLowerCase()] ?? null);
  return text.replace(NUMBERED_NAME_RE, (m, name: string, n1: string, n2: string) => {
    const a = toDigit(n1), b = toDigit(n2);
    if (a === null || b === null || a === b) return m;
    return `${name} ${a} - ${name} ${b}`;
  });
}

/** Các quy tắc tự động chạy sau khi trả giá trị từ điển về (giọng nói). */
function speechPostRules(input: string, allowDateComma: boolean): string {
  let text = normalizeRomanNumerals(convertNumberWords(input));
  text = formatSpokenTimesToColon(text);

  text = text.replace(/\s*\/\s*/g, '/');
  // Chỉ gộp " - " thành "-" giữa số/chữ viết tắt (2015-2016, NĐ-CP); giữ nguyên "Thương binh - Liệt sĩ".
  // "Thanh Bình 1 - Thanh Bình 2", "TP - Hà Nội": một bên là TÊN (chữ hoa chữ đầu + chữ thường) → giữ " - ".
  text = text.replace(/([\p{L}\d]*[\d\p{Lu}])\s*-\s*([\d\p{Lu}][\p{L}\d]*)/gu, (m, a: string, b: string) =>
    /^[\p{Lu}\d]+$/u.test(a) && /^[\p{Lu}\d]+$/u.test(b) ? `${a}-${b}` : m
  );
  text = joinNumberedNames(text);
  text = spaceAroundBrackets(text);
  text = normalizePunctuationSpacing(text);
  text = text.replace(/\s{2,}/g, ' ').trim();
  text = capitalizeQuotedPhrases(text);
  text = capitalizeAfterColon(text, true);
  text = formatSpokenDatesToSlash(text);
  text = joinAdjacentDateRange(text, allowDateComma);
  return text;
}
const speechRiskFilter = makeRiskFilter((s) => speechPostRules(s, true));

/**
 * Dạng "dd/mm năm yyyy" (kể cả có dấu phẩy Google chèn: "05/06, năm 2012") → "dd/mm/yyyy" cho đồng bộ.
 * Chỉ đổi khi sau "năm" là một NĂM đủ 4 chữ số và trước ngày/tháng không dính số/dấu "/" khác.
 *   "05/06 năm 2012" → "05/06/2012"     "5/6, năm 2012" → "05/06/2012"
 * Ngày/tháng luôn 2 chữ số. Dạng "05/06/2012" có sẵn và "tháng 06/2012" không bị đụng.
 */
export function fixDayMonthYear(text: string): string {
  if (!text || !/năm/i.test(text)) return text;
  return text.replace(
    /(?<![\p{L}\p{N}/.-])(3[01]|[12]\d|0?[1-9])\/(1[0-2]|0?[1-9])(?![\p{N}/])\s*,?\s*năm\s+([12]\d{3})(?![\p{N}/])/giu,
    (_m, d: string, mo: string, y: string) =>
      `${String(parseInt(d, 10)).padStart(2, '0')}/${String(parseInt(mo, 10)).padStart(2, '0')}/${y}`
  );
}

/**
 * Đổi cách đọc ngày tháng (đã ra chữ số) sang dạng gạch chéo, ngày/tháng luôn 2 chữ số.
 * Chữ "ngày" được GIỮ khi chỉ đọc 1 mốc ("ngày 05/03"); nếu ≥2 mốc nối thành khoảng (a-b) thì bỏ (xem joinAdjacentDateRange).
 * CHỈ đổi khi đúng mẫu — các chỗ khác có chữ "ngày/tháng/năm" giữ nguyên:
 *   "ngày 1 tháng 2 năm 2013" / "1 tháng 2 năm 2013" → "01/02/2013"
 *   "ngày 5 tháng 3"          / "5 tháng 3"          → "05/03"
 *   "tháng 2 năm 2013"                               → "tháng 02/2013" (giữ chữ "tháng" nếu chỉ 1 mốc)
 * Không có chữ "ngày" đứng đầu thì số đầu tiên được hiểu là NGÀY. Riêng dạng "số tháng số"
 * KHÔNG có năm và KHÔNG có chữ "ngày" được chặn bớt ca dễ nhầm với khoảng thời gian
 * ("trong/sau/khoảng 6 tháng 3...", "6 tháng 2 lần").
 */
export function formatSpokenDatesToSlash(text: string): string {
  if (!text) return text;
  const DAY = '(3[01]|[12]\\d|0?[1-9])';
  const MON = '(1[0-2]|0?[1-9])';
  const YEAR = '([12]\\d{3})';
  const NOT_BEFORE = '(?<![\\p{L}\\p{N}/])';
  const NOT_AFTER = '(?![\\p{N}/])';
  const DURATION_BEFORE = '(?<!(?:trong|sau|hơn|gần|khoảng|dài|hạn|mỗi|cứ|được|đủ|quá|tròn)\\s+)';
  const UNIT_AFTER = '(?!\\s+(?:lần|đợt|kỳ|kì|năm)(?![\\p{L}\\p{N}]))';
  const p2 = (v: string) => String(parseInt(v, 10)).padStart(2, '0');

  let out = text;
  // 0) "(ngày) năm tháng M năm YYYY": chữ "năm" đầu là SỐ 5 (ngày mùng 5) — nhận ra nhờ "tháng M năm YYYY" theo sau.
  out = out.replace(
    new RegExp(`${NOT_BEFORE}(?<!(?:kết|trong|cả|hết|mỗi|từng|cuối|đầu|nửa|giữa|hằng|hàng|qua|sang|cùng|trước|sau|này|nay|ngoái)\\s+)(ngày\\s+)?năm\\s+tháng\\s+${MON}\\s*,?\\s*năm\\s+${YEAR}${NOT_AFTER}`, 'giu'),
    (_m, ngay, m, y) => `${ngay ? 'ngày ' : ''}05/${p2(m)}/${y}`
  );
  // 1) [ngày] D tháng M năm YYYY
  out = out.replace(
    new RegExp(`${NOT_BEFORE}(ngày\\s+)?${DAY}\\s+tháng\\s+${MON}\\s*,?\\s*năm\\s+${YEAR}${NOT_AFTER}`, 'giu'),
    (_m, ngay, d, m, y) => `${ngay ? 'ngày ' : ''}${p2(d)}/${p2(m)}/${y}`
  );
  // 2a) ngày D tháng M  (có chữ "ngày" → chắc chắn là ngày tháng)
  out = out.replace(
    new RegExp(`${NOT_BEFORE}ngày\\s+${DAY}\\s+tháng\\s+${MON}${NOT_AFTER}`, 'giu'),
    (_m, d, m) => `ngày ${p2(d)}/${p2(m)}`
  );
  // 2b) D tháng M  (không có chữ "ngày" → chặn thêm các ca dễ nhầm)
  out = out.replace(
    new RegExp(`${NOT_BEFORE}${DURATION_BEFORE}${DAY}\\s+tháng\\s+${MON}${NOT_AFTER}${UNIT_AFTER}`, 'giu'),
    (_m, d, m) => `${p2(d)}/${p2(m)}`
  );
  // 3) tháng M năm YYYY (không đứng ngay sau 1 con số)
  // Ngoại lệ: số đứng ngay trước là một NĂM ("tháng 7 năm 1945 tháng 7 năm 2012") thì vẫn đổi — đây là hai mốc liền nhau.
  out = out.replace(
    new RegExp(`${NOT_BEFORE}tháng\\s+${MON}\\s+năm\\s+${YEAR}${NOT_AFTER}`, 'giu'),
    (_m, m, y, offset: number, full: string) => {
      const before = full.slice(0, offset);
      if (/\p{N}\s+$/u.test(before) && !/(?<![\p{N}/])(?:19|20)\d{2}\s+$/u.test(before)) return _m;
      return `tháng ${p2(m)}/${y}`;
    }
  );
  // 4) "dd/mm năm yyyy" (ngày/tháng đã ra số) → "dd/mm/yyyy"
  return fixDayMonthYear(out);
}

// ============================================================
// ✅ HELPERS — số + ngày tháng
// ============================================================
const SPEECH_DIGIT_WORD: Record<string, string> = nullProto({
  không: '0', zero: '0', một: '1', mốt: '1', hai: '2', ba: '3',
  bốn: '4', tư: '4', năm: '5', lăm: '5', nhăm: '5', sáu: '6',
  bảy: '7', tám: '8', chín: '9', mười: '10',
  'mười một': '11', 'mười hai': '12', 'mười ba': '13', 'mười bốn': '14',
  'mười lăm': '15', 'mười sáu': '16', 'mười bảy': '17', 'mười tám': '18', 'mười chín': '19',
  'hai mươi': '20', 'hai mươi mốt': '21', 'hai mươi hai': '22', 'hai mươi ba': '23',
  'hai mươi bốn': '24', 'hai mươi lăm': '25', 'hai mươi sáu': '26', 'hai mươi bảy': '27',
  'hai mươi tám': '28', 'hai mươi chín': '29', 'ba mươi': '30', 'ba mươi mốt': '31',
});

const VN_WORD = 'A-Za-zÀ-ỹà-ỹ';

function spokenNumberToDigits(spoken: string): string {
  let s = spoken.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return '';

  s = s.replace(getCachedRegex(`(?<![${VN_WORD}])mốt(?![${VN_WORD}])`, 'g'), 'một');
  s = s.replace(getCachedRegex(`(?<![${VN_WORD}])tư(?![${VN_WORD}])`, 'g'), 'bốn');
  s = s.replace(getCachedRegex(`(?<![${VN_WORD}])nhăm(?![${VN_WORD}])`, 'g'), 'lăm');

  s = s.replace(
    getCachedRegex(`(?<![${VN_WORD}])([${VN_WORD}]+)\\s+(?:nghìn|ngàn)\\s*([${VN_WORD}\\s]*?)(?=$|[^${VN_WORD}\\s])`, 'g'),
    (_m, a, rest) => {
      const da = SPEECH_DIGIT_WORD[a];
      if (!da) return _m;
      const restTrim = String(rest).trim();
      if (!restTrim) return da + '000';
      const restDigits = spokenNumberToDigits(restTrim);
      if (/^\d+$/.test(restDigits) && restDigits.length <= 3) {
        return da + restDigits.padStart(3, '0');
      }
      return _m;
    }
  );

  s = s.replace(
    getCachedRegex(`(?<![${VN_WORD}])([${VN_WORD}]+)\\s+lẻ\\s+([${VN_WORD}]+)(?![${VN_WORD}])`, 'g'),
    (_m, a, b) => {
      const da = SPEECH_DIGIT_WORD[a];
      const db = SPEECH_DIGIT_WORD[b];
      if (da && db && da.length === 1 && db.length === 1) return da + '0' + db;
      return _m;
    }
  );

  s = s.replace(
    getCachedRegex(`(?<![${VN_WORD}])([${VN_WORD}]+)\\s+trăm\\s+lẻ\\s+([${VN_WORD}]+)(?![${VN_WORD}])`, 'g'),
    (_m, a, b) => {
      const da = SPEECH_DIGIT_WORD[a];
      const db = SPEECH_DIGIT_WORD[b];
      if (da && db) return da + '0' + db;
      return _m;
    }
  );
  s = s.replace(
    getCachedRegex(`(?<![${VN_WORD}])([${VN_WORD}]+)\\s+trăm\\s+([${VN_WORD}\\s]+?)(?![${VN_WORD}])`, 'g'),
    (_m, a, b) => {
      const da = SPEECH_DIGIT_WORD[a];
      const rest = String(b).trim();
      const db = SPEECH_DIGIT_WORD[rest] || SPEECH_DIGIT_WORD[rest.replace(/\s+/g, ' ')];
      if (da && db) {
        if (db.length === 1) return da + '0' + db;
        if (db.length === 2) return da + db;
      }
      return _m;
    }
  );

  const phrases = Object.keys(SPEECH_DIGIT_WORD).sort((a, b) => b.length - a.length);
  for (const phrase of phrases) {
    const escaped = phrase.replace(/\s+/g, '\\s+');
    const re = getCachedRegex(`(?<![${VN_WORD}])${escaped}(?![${VN_WORD}])`, 'gi');
    s = s.replace(re, SPEECH_DIGIT_WORD[phrase]);
  }

  s = s.replace(/(\d)\s+(?=\d)/g, '$1');
  const digitsOnly = s.replace(/[^\d]/g, '');
  return digitsOnly || s;
}

function mergeSplitDigitRuns(text: string): string {
  return text.replace(/\b\d{1,2}(?:\s+\d{1,2}){1,4}\b/g, (match) => {
    const groups = match.trim().split(/\s+/);
    const combined = groups.join('');
    const allSingleDigit = groups.every((g) => g.length === 1);
    if (combined.length === 4) {
      const yearNum = Number(combined);
      if (yearNum >= 1900 && yearNum <= 2099) return combined;
    }
    if (allSingleDigit && groups.length >= 3 && groups.length <= 6) {
      return combined;
    }
    return match;
  });
}

// Hai năm đọc liền nhau (VD "2012 2013") tự nối thành khoảng thời gian "2012-2013".
const YEAR_RANGE_MAX_GAP = 100;
const YEAR_PAT = '(?:19|20)\\d{2}';

// Chrome/Edge vi-VN hay trả số có dấu phân cách hàng nghìn: "2.015", "2,016", "2 015".
// Gỡ dấu đó khi kết quả là một năm hợp lệ (1900–2099).
function fixThousandSepYear(text: string): string {
  return text.replace(/(?<![\d.,])([12])\s*[.,\s]\s*(\d{3})(?![\d])/g, (m, a: string, b: string) => {
    const y = Number(a + b);
    return y >= 1900 && y <= 2099 ? a + b : m;
  });
}

// "hai nghìn không trăm mười lăm" → "2015" (khi Google trả về chữ thay vì số).
const SPOKEN_UNIT: Record<string, number> = nullProto({
  không: 0, một: 1, mốt: 1, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, lăm: 5, nhăm: 5,
  sáu: 6, bảy: 7, tám: 8, chín: 9,
});
// Đọc phần chục + đơn vị (≤ 2 chữ số) từ danh sách từ, trả về [giá trị, số từ đã dùng] hoặc null.
function parseSpokenTens(w: string[]): [number, number] | null {
  if (!w.length) return null;
  if (w[0] === 'mười') {
    if (w.length > 1 && w[1] in SPOKEN_UNIT && SPOKEN_UNIT[w[1]] > 0) return [10 + SPOKEN_UNIT[w[1]], 2];
    return [10, 1];
  }
  if (w[0] in SPOKEN_UNIT && w[1] === 'mươi') {
    let used = 2;
    let v = SPOKEN_UNIT[w[0]] * 10;
    if (w[2] && w[2] in SPOKEN_UNIT && SPOKEN_UNIT[w[2]] > 0) { v += SPOKEN_UNIT[w[2]]; used = 3; }
    return [v, used];
  }
  if (w[0] === 'lẻ' && w[1] in SPOKEN_UNIT && SPOKEN_UNIT[w[1]] > 0) return [SPOKEN_UNIT[w[1]], 2];
  return null;
}
// "hai nghìn không trăm mười lăm" → [2015, 6 từ]; "một nghìn chín trăm chín mươi" → [1990, ...]
function parseSpokenYear(words: string[]): [number, number] | null {
  const head = words[0];
  if (!(head === 'hai' || head === 'một') || !/^(nghìn|ngàn)$/.test(words[1] || '')) return null;
  let year = head === 'hai' ? 2000 : 1000;
  let i = 2;
  const hundreds = words[i];
  if (hundreds in SPOKEN_UNIT && words[i + 1] === 'trăm') {
    year += SPOKEN_UNIT[hundreds] * 100;
    i += 2;
    const tens = parseSpokenTens(words.slice(i));
    if (tens) { year += tens[0]; i += tens[1]; }
    else if (words[i] in SPOKEN_UNIT && SPOKEN_UNIT[words[i]] > 0 && words[i + 1] !== 'trăm') {
      // "hai nghìn không trăm năm" (đọc bỏ "lẻ")
      year += SPOKEN_UNIT[words[i]]; i += 1;
    }
  } else {
    return null;
  }
  return year >= 1900 && year <= 2099 ? [year, i] : null;
}
// "hai nghìn không trăm mười lăm" → "2015" (khi Google trả về chữ thay vì số).
function convertSpokenYears(text: string): string {
  const re = getCachedRegex(`(?<![${VN_WORD}])(?:hai|một)\\s+(?:nghìn|ngàn)(?![${VN_WORD}])[^.,;:!?()\\d]*`, 'gi');
  return text.replace(re, (m: string) => {
    const words = m.trim().toLowerCase().split(/\s+/);
    const r = parseSpokenYear(words);
    if (!r) return m;
    const rest = words.slice(r[1]).join(' ');
    return rest ? `${r[0]} ${rest}` : String(r[0]);
  });
}

// ------------------------------------------------------------
// Hai MỐC THỜI GIAN cùng loại đọc liền nhau → nối thành khoảng (giống cách nối năm):
//   "27/07/1947 27/07/2017"  → "27/07/1947-27/07/2017"   (ngày/tháng/năm)
//   "27/07 30/07/2021"       → "27/07-30/07/2021"        (ngày/tháng + ngày/tháng/năm)
//   "03/2015 05/2015"        → "03/2015-05/2015"         (tháng/năm)
//   "05/03 07/03"            → "05/03-07/03"             (ngày/tháng, không năm)
//   "8:00 10:00"             → "8:00-10:00"              (giờ)
// Chỉ nối khi: hai mốc hợp lệ, mốc sau LỚN HƠN mốc trước, chỉ cách nhau bởi khoảng trắng
// (hoặc dấu gạch có sẵn, hoặc dấu phẩy do Google tự chèn — xem allowComma), và KHÔNG phải
// dãy ≥ 3 mốc (liệt kê). Có chữ nối giữa hai mốc ("và", "đến", "tới", "ngày"...) thì KHÔNG đụng vào.
// ------------------------------------------------------------
// Câu có dấu hiệu liệt kê ngay trước hai mốc ("trong các năm ...", "những ngày ...", "lần lượt ...", "bao gồm ...")
// → hai mốc đứng cạnh nhau là các phần tử riêng lẻ, KHÔNG nối thành khoảng.
const LIST_CUE_RE = new RegExp(
  "(?<![\\p{L}\\p{N}])(?:(?:các|những|mọi|nhiều)\\s+(?:năm|ngày|tháng|quý|mốc|thời\\s+điểm|dịp|lần|kỳ|kì|đợt)|lần\\s+lượt|lượt\\s+là|bao\\s+gồm|gồm\\s+(?:các|những|có)?|cụ\\s+thể\\s+là|tương\\s+ứng)(?![\\p{L}\\p{N}])",
  "iu"
);
function hasListCueBefore(prefix: string): boolean {
  let w = prefix.slice(-48);
  const cut = Math.max(w.lastIndexOf("."), w.lastIndexOf(";"), w.lastIndexOf("!"), w.lastIndexOf("?"));
  if (cut >= 0) w = w.slice(cut + 1);
  return LIST_CUE_RE.test(w);
}

const DATE_RANGE_SEP = '-';
const D_DAY = '(?:3[01]|[12]\\d|0?[1-9])';
const D_MON = '(?:1[0-2]|0?[1-9])';
const D_YEAR = '(?:19|20)\\d{2}';
const T_HOUR = '(?:[01]?\\d|2[0-3])';
const P_FULL = `${D_DAY}/${D_MON}/${D_YEAR}`;
const P_MONYEAR = `${D_MON}/${D_YEAR}`;
const P_DAYMON = `${D_DAY}/${D_MON}`;
const P_TIME = `${T_HOUR}:[0-5]\\d`;
// Bất kỳ mốc nào — dùng để nhận ra dãy liệt kê ≥ 3 mốc.
const P_ANY_DATE = `(?:${P_FULL}|${P_MONYEAR}|${P_DAYMON})`;

const keyFull = (t: string): number | null => {
  const [d, m, y] = t.split('/').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return y * 10000 + m * 100 + d;
};
const keyMonYear = (t: string): number | null => {
  const [m, y] = t.split('/').map(Number);
  return y * 100 + m;
};
const keyDayMon = (t: string): number | null => {
  const [d, m] = t.split('/').map(Number);
  const dt = new Date(2000, m - 1, d); // 2000 = năm nhuận → cho phép 29/02
  if (dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return m * 100 + d;
};
// Mốc ngày/tháng của một ngày/tháng/năm (để so với ngày/tháng đứng trước nó).
const keyFullAsDayMon = (t: string): number | null => {
  if (keyFull(t) === null) return null;
  const [d, m] = t.split('/').map(Number);
  return m * 100 + d;
};
const keyTime = (t: string): number | null => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
const pad2 = (v: string) => (v.length < 2 ? '0' + v : v);
// Chuẩn hóa ngày/tháng về 2 chữ số ("27/7/2021" → "27/07/2021"); giờ giữ nguyên.
const padDateTok = (t: string): string => {
  if (t.includes(':')) return t;
  const parts = t.split('/');
  return parts.map((p) => (p.length === 4 ? p : pad2(p))).join('/');
};

interface RangeKind {
  patA: string;
  patB: string;
  keyA: (tok: string) => number | null;
  keyB: (tok: string) => number | null;
  wrap?: boolean; // true = mốc đầu (thiếu năm) có thể thuộc năm TRƯỚC → không cần nhỏ hơn mốc sau (25/12 - 01/01/2024)
  allowComma: boolean; // true = chấp nhận dấu phẩy giữa hai mốc (khi được phép)
  anyPat: string; // mẫu "một mốc" để phát hiện dãy liệt kê
  pre: string;
  post: string;
}
const DATE_PRE = '(?<![\\d/])';
const DATE_POST = '(?![\\d/])';
const RANGE_KINDS: RangeKind[] = [
  { patA: P_FULL, patB: P_FULL, keyA: keyFull, keyB: keyFull, allowComma: true, anyPat: P_ANY_DATE, pre: DATE_PRE, post: DATE_POST },
  // "27/07 30/07/2021": mốc đầu thiếu năm, lấy năm của mốc sau. Chạy TRƯỚC ngày/tháng thuần.
  { patA: P_DAYMON, patB: P_FULL, keyA: keyDayMon, keyB: keyFullAsDayMon, wrap: true, allowComma: true, anyPat: P_ANY_DATE, pre: DATE_PRE, post: DATE_POST },
  { patA: P_MONYEAR, patB: P_MONYEAR, keyA: keyMonYear, keyB: keyMonYear, allowComma: true, anyPat: P_ANY_DATE, pre: DATE_PRE, post: DATE_POST },
  // "05/03, 07/03" nhiều khả năng là liệt kê → ngày/tháng thuần không nhận dấu phẩy.
  { patA: P_DAYMON, patB: P_DAYMON, keyA: keyDayMon, keyB: keyDayMon, allowComma: false, anyPat: P_ANY_DATE, pre: DATE_PRE, post: DATE_POST },
  { patA: P_TIME, patB: P_TIME, keyA: keyTime, keyB: keyTime, allowComma: false, anyPat: P_TIME, pre: '(?<![\\d/:])', post: '(?![\\d/:])' },
];

interface RangeMatcher {
  kind: RangeKind;
  /** Biểu thức tìm cặp mốc liền nhau, 2 bản: có / không chấp nhận dấu phẩy giữa hai mốc. */
  pair: { withComma: RegExp; withoutComma: RegExp };
  /** Văn bản đứng trước / sau cặp mốc kết thúc / bắt đầu bằng thêm 1 mốc cùng loại → đây là danh sách ≥ 3 mốc. */
  before: RegExp;
  after: RegExp;
}

function buildRangeMatcher(kind: RangeKind): RangeMatcher {
  // "ngày"/"tháng" đứng trước mốc chỉ được giữ khi là 1 mốc đơn; khi nối thành khoảng (2 mốc) thì bỏ.
  const prefix = kind.patA === P_MONYEAR ? '(?:tháng\\s+)?' : '(?:ngày\\s+)?';
  const pairRegExp = (sep: string) =>
    new RegExp(`${kind.pre}${prefix}(${kind.patA})${sep}${prefix}(${kind.patB})${kind.post}`, 'giu');
  return {
    kind,
    pair: {
      withComma: pairRegExp('(?:\\s*,\\s*|\\s+|\\s*[-–]\\s*)'),
      withoutComma: pairRegExp('(?:\\s+|\\s*[-–]\\s*)'),
    },
    before: new RegExp(`${kind.pre}${kind.anyPat}\\s*,?\\s*$`),
    after: new RegExp(`^\\s*,?\\s*${prefix}${kind.anyPat}${kind.post}`, 'iu'),
  };
}

// Dựng 1 lần khi nạp module (hàm bên dưới chạy sau mỗi lần nói, không nên dựng lại regex mỗi lần).
const RANGE_MATCHERS = RANGE_KINDS.map(buildRangeMatcher);

/**
 * Google đôi khi trả ngày đủ ở dạng "27.07.1945" / "27-07-1945". Chỉ khi có HAI ngày như vậy đứng liền nhau
 * (khả năng cao là khoảng thời gian) mới đổi về dạng gạch chéo để các bước nối khoảng phía sau nhận ra.
 * Một ngày đơn lẻ giữ nguyên.
 */
const DOTTED_DATE_PAIR_RE = new RegExp(
  `(?<![\\d./-])(${D_DAY})([.-])(${D_MON})\\2(${D_YEAR})` +
    `(\\s*[,;]\\s*|\\s*\\.\\s+|\\s*[-–]\\s*|\\s+)` +
    `(${D_DAY})([.-])(${D_MON})\\7(${D_YEAR})(?![\\d./-])`,
  'g'
);
function normalizeDottedDatePairs(text: string): string {
  if (!/\d[.-]\d{1,2}[.-](?:19|20)\d{2}/.test(text)) return text;
  return text.replace(DOTTED_DATE_PAIR_RE, (m, d1, _s1, m1, y1, gap, d2, _s2, m2, y2) => {
    const a = `${d1}/${m1}/${y1}`;
    const b = `${d2}/${m2}/${y2}`;
    if (keyFull(a) === null || keyFull(b) === null) return m;
    return `${padDateTok(a)}${gap}${padDateTok(b)}`;
  });
}

/**
 * @param allowComma  true = dấu phẩy giữa hai ngày/tháng/năm (hoặc tháng/năm) được coi là do Google tự chèn
 *   khi nhận giọng → vẫn nối. Phải để false khi người dùng ĐÃ NÓI "phẩy" (đọc liệt kê chủ ý) hoặc khi
 *   nối ở ranh giới giữa hai lần nói (dấu phẩy ở đó không phải do Google chèn).
 */
export function joinAdjacentDateRange(text: string, allowComma = false): string {
  if (!text) return text;
  text = normalizeDottedDatePairs(text);
  if (!/[\/:]/.test(text)) return text;
  for (const { kind, pair, before, after } of RANGE_MATCHERS) {
    const re = kind.allowComma && allowComma ? pair.withComma : pair.withoutComma;
    text = text.replace(re, (m, a: string, b: string, offset: number, full: string) => {
      const ka = kind.keyA(a);
      const kb = kind.keyB(b);
      if (ka === null || kb === null || (kb <= ka && !kind.wrap)) return m;
      // Dãy ≥ 3 mốc → là danh sách, không phải khoảng.
      if (before.test(full.slice(0, offset)) || after.test(full.slice(offset + m.length))) return m;
      // Chữ "ngày"/"tháng" đứng ngay trước mốc đầu cũng nằm trong `m` → tính cả vào văn bản đứng trước,
      // để cụm "những ngày …", "các tháng …" vẫn được nhận ra là liệt kê.
      if (hasListCueBefore(full.slice(0, offset + m.indexOf(a)))) return m;
      return `${padDateTok(a)}${DATE_RANGE_SEP}${padDateTok(b)}`;
    });
  }
  return text;
}

// Khoảng THỜI LƯỢNG (không phải giờ trên đồng hồ): "trong 2 giờ", "làm việc 8 giờ", "8 giờ/ngày"...
const TIME_DURATION_BEFORE =
  '(?<!(?:trong|sau|hơn|gần|mất|dài|mỗi|cứ|được|đủ|quá|tròn|khoảng|tối đa|tối thiểu|ít nhất|làm việc|làm|học)\\s+)';
const TIME_DURATION_AFTER =
  '(?!\\s*(?:/\\s*ngày|đồng\\s+hồ|liên\\s+tục|trở\\s+lên|trở\\s+xuống|một\\s+ngày|mỗi\\s+ngày|làm|học|bay|chạy|cao\\s+điểm|nghỉ|lao\\s+động|hành\\s+chính))';
const SPOKEN_TIME_RE = new RegExp(
  `(?<![\\p{L}\\p{N}:/.,])${TIME_DURATION_BEFORE}(${T_HOUR})\\s*(?:giờ|h)` +
    `(?:\\s*(rưỡi)|\\s*(\\d{1,2})(?!\\d)(?!\\s*(?:giờ|h(?![\\p{L}\\p{N}]))))?` +
    `(?:\\s*phút)?(?:\\s+(sáng|trưa|chiều|tối|đêm))?(?![\\p{L}\\p{N}])${TIME_DURATION_AFTER}`,
  'giu'
);
const NOT_MINUTES_AFTER_RE = /^\s+(?:người|hộ|lần|em|cái|con|bạn|đồng|phần|%)/i;
const DAYPART_KEEP_AFTER_RE = /^\s+(?:nay|mai|qua|hôm|ngày|thứ|này)(?![\p{L}])/iu;

/**
 * Đọc giờ → chuẩn 24h "H:MM". Đọc "xx giờ" không nói phút thì phút = 00.
 *   "8 giờ" → "8:00"   "8 giờ 30" / "8 giờ rưỡi" → "8:30"   "3 giờ 15 phút chiều" → "15:15"
 *   "7 giờ tối" → "19:00"   "12 giờ đêm" → "0:00"   "8h30" → "8:30"
 * Bỏ qua khoảng thời lượng ("trong 2 giờ", "làm việc 8 giờ", "24 giờ", "8 giờ/ngày"...).
 */
export function formatSpokenTimesToColon(text: string): string {
  if (!text) return text;
  return text.replace(SPOKEN_TIME_RE, (m: string, h: string, half: string, mn: string, part: string, offset: number, full: string) => {
    let hour = Number(h);
    let minute = 0;
    if (half) minute = 30;
    else if (mn !== undefined) {
      minute = Number(mn);
      if (minute > 59) return m;
      // "3 giờ 15 người" → số đó không phải phút.
      if (NOT_MINUTES_AFTER_RE.test(full.slice(offset + m.length))) return m;
    }
    const daypart = part?.toLowerCase();
    if (daypart === 'trưa' && hour >= 1 && hour <= 4) hour += 12;
    else if (daypart === 'chiều' && hour >= 1 && hour <= 11) hour += 12;
    else if (daypart === 'tối') hour = hour >= 1 && hour <= 11 ? hour + 12 : hour === 12 ? 0 : hour;
    else if (daypart === 'đêm') hour = hour >= 6 && hour <= 11 ? hour + 12 : hour === 12 ? 0 : hour;
    const time = `${hour}:${String(minute).padStart(2, '0')}`;
    // "chiều nay / sáng mai / tối qua / sáng ngày..." → giữ lại từ chỉ buổi vì còn mang nghĩa ngày.
    const keepPart = part && DAYPART_KEEP_AFTER_RE.test(full.slice(offset + m.length));
    return keepPart ? `${time} ${part}` : time;
  });
}

// Google hay chèn dấu phẩy giữa hai năm đọc liền nhau ("2012, 2015") → cũng coi là khoảng năm
const YEAR_RANGE_RE = new RegExp(`(?<![\\d/-])(${YEAR_PAT})\\s*(?:[-–]\\s*|,\\s*)?(?:năm\\s+)?(${YEAR_PAT})(?![\\d/-])`, 'g');
const YEAR_BEFORE_RE = new RegExp(`(?<!\\d)${YEAR_PAT}(?:\\s*,\\s*|\\s+)(?:năm\\s+)?$`);
const YEAR_AFTER_RE = new RegExp(`^(?:\\s*,\\s*|\\s+(?:và\\s+)?)(?:năm\\s+)?${YEAR_PAT}(?!\\d)`);

export function joinAdjacentYearRange(text: string, allowDateComma = false): string {
  text = fixDayMonthYear(text);
  text = joinAdjacentDateRange(text, allowDateComma);
  // Google tách đôi từng năm: "20 15 20 16" → "2015 2016"
  text = text.replace(/(?<![\d/-])((?:19|20))\s(\d{2})\s((?:19|20))\s(\d{2})(?![\d/-])/g, '$1$2 $3$4');
  return text.replace(YEAR_RANGE_RE, (m, a: string, b: string, offset: number, full: string) => {
    // Phải có ít nhất 1 khoảng trắng hoặc dấu gạch giữa hai năm (tránh nối "20152016" lạ).
    if (!/[\s\-–,]/.test(m)) return m;
    const gap = Number(b) - Number(a);
    if (gap <= 0 || gap > YEAR_RANGE_MAX_GAP) return m;
    // Dãy 3 năm trở lên (2012 2013 2014) thường là danh sách, không phải khoảng.
    if (YEAR_BEFORE_RE.test(full.slice(0, offset)) || YEAR_AFTER_RE.test(full.slice(offset + m.length))) return m;
    if (hasListCueBefore(full.slice(0, offset))) return m;
    return `${a}-${b}`;
  });
}

/**
 * Nối năm-năm ở RANH GIỚI chỗ vừa chèn câu nói vào ô nhập.
 * Mỗi lần nói là một kết quả riêng ("2015" rồi "2016"), nên phải nhìn cả phần chữ
 * đứng trước/sau chỗ chèn mới nối được. Chỉ xử lý đoạn quanh ranh giới, không đụng phần chữ cũ ở xa.
 */
export function joinYearRangeAtJunction(before: string, inserted: string, after: string): { text: string; caret: number } {
  const bStart = (() => {
    const i = before.lastIndexOf(' ', Math.max(0, before.length - 26));
    return i < 0 ? 0 : i + 1;
  })();
  const aEnd = (() => {
    const i = after.indexOf(' ', 25);
    return i < 0 ? after.length : i;
  })();
  const head = before.slice(0, bStart);
  const bTail = before.slice(bStart);
  const aHead = after.slice(0, aEnd);
  const tail = after.slice(aEnd);
  const joined = joinAdjacentYearRange(bTail + inserted + aHead, true);
  // Con trỏ đặt ngay sau phần đã chèn (tính theo chiều dài sau khi nối).
  const joinedBefore = joinAdjacentYearRange(bTail + inserted, true);
  const caret = head.length + joinedBefore.length;
  return { text: head + joined + tail, caret: Math.min(caret, head.length + joined.length) };
}

// ✅ [FIX #5] Trước đây "ngày 20.10.2024" → "2010.2024" và "giá 19,99 đồng" → "1999 đồng". Nay bỏ qua khi:
//  - dính tiếp một nhóm số khác ("20.10.2024", "19,99,5"): đó là ngày dd.mm.yyyy / số nhiều nhóm, không phải năm;
//  - đứng sau "ngày/mùng/mồng" (ngày 20.10);
//  - đứng trước đơn vị/tiền tệ ("19,99 đồng", "19.5 tấn", "20,15%").
const DOTTED_YEAR_UNIT_AFTER = '(?!\\s*(?:%|đồng|đ(?![\\p{L}\\p{N}_])|vnđ|vnd|usd|đô|triệu|tỷ|tỉ|nghìn|ngàn|tấn|tạ|kg|km|ha|m2|m²|mét|độ|phần))';
const DOTTED_YEAR_RE = new RegExp(
  `(?<![\\d.,])(?<!(?:ngày|mùng|mồng)\\s)(\\d{2})\\s*[.,]\\s*(\\d{2})(?!\\d|\\s*[.,]\\s*\\d)${DOTTED_YEAR_UNIT_AFTER}`,
  'giu'
);
function fixDottedYear(text: string): string {
  return text.replace(DOTTED_YEAR_RE, (match, a: string, b: string) => {
    const yearNum = Number(a + b);
    if (yearNum >= 1900 && yearNum <= 2099) return a + b;
    return match;
  });
}

// ============================================================
// ✅ PUBLIC HELPERS
// ============================================================
export function extractLeadingNumber(str: string | undefined | null): number | null {
  const s = String(str ?? '').trim();
  const m = s.match(/^(\d+)/);
  if (!m) return null;
  return parseInt(m[1], 10);
}

export function padZero(val: string | number, minDigits: number = 2): string {
  const str = String(val).trim();
  if (!str) return '';
  if (/^\d+$/.test(str)) {
    return str.padStart(minDigits, '0');
  }
  return str;
}

export function formatFullDocCode(numPart: string, suffixPart: string): string {
  const num = numPart.trim();
  let suffix = suffixPart.trim();
  if (!suffix) return num;
  if (!suffix.startsWith('/') && !suffix.startsWith('-')) {
    suffix = '/' + suffix;
  }
  return `${num}${suffix}`;
}

/** Chuẩn hoá để so sánh: NFC, đổi khoảng trắng không ngắt (\u00A0 từ Excel/Word) thành dấu cách thường. */
function normSpaces(x: string): string {
  return (x || '').normalize('NFC').replace(/[\u00A0\u2007\u202F]/g, ' ');
}

/**
 * Tách tiền tố "Loại văn bản" (vd "Công văn v/v") ra khỏi đầu một tiêu đề đầy đủ — kiểu khớp
 * NGUYÊN CỤM loại VB (kể cả "v/v") ở đầu chuỗi. Không phân biệt hoa/thường, ưu tiên loại dài nhất.
 * Trả về null nếu không có loại VB nào khớp.
 */
export function splitTemplatePrefix(
  title: string,
  templates: string[]
): { tpl: string; rest: string } | null {
  const t = normSpaces(title).replace(/^\s+/, '');
  if (!t) return null;
  const lower = t.toLowerCase();
  const sorted = Array.from(new Set(templates.map((x) => normSpaces(x).trim()).filter(Boolean)))
    .sort((a, b) => b.length - a.length);
  for (const tpl of sorted) {
    if (!lower.startsWith(tpl.toLowerCase())) continue;
    const next = t.charAt(tpl.length);
    if (next && !/\s/.test(next)) continue;
    return { tpl, rest: t.slice(tpl.length).replace(/^\s+/, '') };
  }
  return null;
}

/**
 * ✅ Tách TIÊU ĐỀ đầy đủ thành Loại VB + (v/v) + Trích yếu, theo cách: CẮT TẠI CHỮ "v/v",
 * lấy phần đứng TRƯỚC (vd "Công văn") so với danh mục Loại VB (bỏ đuôi "v/v" của mục danh mục khi so).
 *  - Mục danh mục có sẵn "v/v" (vd "Công văn v/v"): tpl = mục đó, fix = '', rest = nội dung sau "v/v".
 *  - Mục danh mục KHÔNG có "v/v" (vd "Công văn"): tpl = mục đó, fix = 'v/v' (để tiêu đề ghép lại
 *    vẫn có "v/v"), rest = nội dung sau "v/v".
 *  - Không có "v/v" trong tiêu đề → thử khớp nguyên cụm loại VB ở đầu chuỗi (splitTemplatePrefix).
 * Trích yếu (rest) KHÔNG còn lặp chữ Loại VB. Không khớp loại nào → null (giữ nguyên).
 */
export function splitTitleByVv(
  title: string,
  templates: string[]
): { tpl: string; fix: string; rest: string } | null {
  const t = normSpaces(title).replace(/^\s+/, '');
  if (!t) return null;

  const key = (x: string) => normSpaces(x).replace(/\s+/g, ' ').trim().toLowerCase();
  const hasVv = (x: string) => /(^|\s)v\/v\s*$/i.test(normSpaces(x).trim());
  const baseKey = (x: string) => key(normSpaces(x).trim().replace(/\s*v\/v\s*$/i, ''));

  const m = /(^|\s)v\/v(?=\s|$)/i.exec(t);
  if (m) {
    const head = t.slice(0, m.index).trim();
    if (head) {
      const headKey = key(head);
      const cands = Array.from(new Set(templates.map((x) => normSpaces(x).trim()).filter(Boolean)))
        .filter((tpl) => baseKey(tpl) === headKey);
      if (cands.length > 0) {
        const chosen = cands.find(hasVv) || cands[0];
        return {
          tpl: chosen,
          fix: hasVv(chosen) ? '' : 'v/v',
          rest: t.slice(m.index + m[0].length).replace(/^\s+/, ''),
        };
      }
    }
  }

  const sp = splitTemplatePrefix(t, templates);
  return sp ? { tpl: sp.tpl, fix: '', rest: sp.rest } : null;
}

/**
 * Tìm đúng mã ký hiệu trong danh mục (vd "/CV-SLĐTBXH") ứng với ký hiệu đọc từ Excel
 * (vd "CV-SLĐTBXH" — đã mất dấu "/" đầu) trong CÙNG Loại VB. Không thấy → null.
 */
export function findSuffixCodeInTemplate(
  suffix: string,
  tpl: string,
  suffixItems: { code: string; templateRef: string }[]
): string | null {
  const strip = (x: string) => normalizeSuffix(x).replace(/^\/+/, '');
  const target = strip(suffix);
  if (!target) return null;
  const hit = suffixItems.find((s) => s.templateRef === tpl && strip(s.code) === target);
  return hit ? hit.code : null;
}

export function formatCombinedTitle(template: string, fixPart: string, namePart: string): string {
  const parts: string[] = [];
  if (template?.trim()) parts.push(template.trim());
  if (fixPart?.trim()) parts.push(fixPart.trim());
  if (namePart?.trim()) parts.push(namePart.trim());
  // Không có Loại VB (và không có "v/v") → trích yếu đứng đầu nên viết hoa chữ cái đầu cho đẹp.
  // Có Loại VB thì giữ nguyên (vd "Quyết định v/v ...").
  if (!template?.trim() && !fixPart?.trim() && parts.length === 1) {
    const chars = Array.from(parts[0]);
    chars[0] = chars[0].toLocaleUpperCase('vi');
    parts[0] = chars.join('');
  }
  return parts.join(' ')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .trim();
}

// ============================================================
// ✅ RÀNG BUỘC NGÀY THÁNG
// ============================================================
export function getDaysInMonthOf(month: number, yearStr?: string): number {
  const yearNum = parseInt((yearStr || '').trim(), 10);
  const y = !isNaN(yearNum) && yearNum > 0 ? yearNum : 2000;
  return new Date(y, month, 0).getDate();
}

export function validateDayMonth(day: string, month: string, yearStr?: string): string {
  const d = parseInt(String(day).trim(), 10);
  const m = parseInt(String(month).trim(), 10);
  if (isNaN(d) || isNaN(m)) return 'Ngày và tháng phải là số.';
  // Văn bản không rõ ngày/tháng: "00/mm/yyyy" (không rõ ngày) và "00/00/yyyy" (không rõ ngày lẫn tháng) là hợp lệ
  if (d === 0 && m === 0) return '';
  if (m === 0) return `Tháng "${month}" chỉ được là 00 khi Ngày cũng là 00 (dạng 00/00/yyyy).`;
  if (m < 1 || m > 12) return `Tháng "${month}" không hợp lệ (chỉ từ 01 đến 12).`;
  if (d === 0) return '';
  const max = getDaysInMonthOf(m, yearStr);
  if (d < 1 || d > max) return `Ngày "${day}" không hợp lệ — tháng ${padZero(m, 2)} chỉ có ${max} ngày.`;
  return '';
}

export function validateDateString(dateStr: string): string {
  const t = (dateStr || '').trim();
  if (!t) return '';
  // ✅ Cho phép thiếu Ngày/Năm: "yyyy", "mm/yyyy", "mm" (do composeDateString tạo ra khi bỏ trống)
  if (/^\d{4}$/.test(t)) return '';
  if (/^\d{1,2}$/.test(t)) {
    const mo = parseInt(t, 10);
    return mo >= 1 && mo <= 12 ? '' : `Tháng "${t}" không hợp lệ (chỉ từ 01 đến 12).`;
  }
  const my = t.match(/^(\d{1,2})\s*[\/\-.]\s*(\d{4})$/);
  if (my) {
    const mm = parseInt(my[1], 10);
    return mm >= 1 && mm <= 12 ? '' : `Tháng "${my[1]}" không hợp lệ (chỉ từ 01 đến 12).`;
  }
  const m = t.match(/^(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?:\s*[\/\-.]\s*(\d{2,4}))?$/);
  if (!m) return 'Ngày tháng phải có dạng dd/mm/yyyy (vd 05/03/2024).';
  return validateDayMonth(m[1], m[2], m[3] || '2000');
}

// ============================================================
// ✅ NGÀY/THÁNG ĐƯỢC PHÉP THIẾU — không bắt buộc phải có đủ Ngày.
// Quy tắc: có thể chỉ có Tháng + Năm (không rõ Ngày). Nếu đã nhập Ngày
// thì BẮT BUỘC phải có Tháng đi kèm (không có "Ngày" đứng một mình vì
// không xác định được tháng nào). Không nhập gì cả (cả Ngày lẫn Tháng)
// vẫn hợp lệ — coi như văn bản không rõ ngày tháng.
// ============================================================
export function validatePartialDate(day: string, month: string, year: string): string {
  const d = (day || '').trim();
  const m = (month || '').trim();
  const y = (year || '').trim();

  if (d && !m) {
    return 'Đã nhập Ngày thì phải có Tháng đi kèm (không thể có Ngày mà thiếu Tháng).';
  }
  // ✅ Năm KHÔNG bắt buộc (để trống = không hiện năm); đã nhập thì phải đủ 4 chữ số.
  if (y && !/^\d{4}$/.test(y)) {
    return 'Năm phải gồm 4 chữ số (vd 2024).';
  }
  if (!m) return '';
  // ✅ Thứ bậc: Ngày dựa vào Tháng, Tháng dựa vào Năm.
  if (!y) {
    return 'Đã nhập Tháng thì phải có Năm đi kèm (có thể bỏ trống cả Ngày, Tháng, Năm).';
  }
  if (d) {
    return validateDayMonth(d, m, y);
  }
  const mm = parseInt(m, 10);
  if (isNaN(mm) || mm < 1 || mm > 12) {
    return `Tháng "${m}" không hợp lệ (chỉ từ 01 đến 12).`;
  }
  return '';
}

/**
 * ✅ Ghép chuỗi ngày tháng để LƯU + HIỂN THỊ + XUẤT FILE — cho phép
 * thiếu Ngày, và cả thiếu Tháng (chỉ còn Năm). CHỈ ra chuỗi rỗng khi
 * CẢ 3 (Ngày, Tháng, Năm) đều trống — không phải chỉ vì thiếu Ngày.
 * - Đủ Ngày + Tháng + Năm     → "dd/mm/yyyy"
 * - Chỉ có Tháng + Năm        → "mm/yyyy"
 * - Chỉ có Năm (không Ngày/Tháng) → "yyyy"
 * - Trống cả 3                → ""
 */
export function composeDateString(day: string, month: string, year: string): string {
  const d = (day || '').trim();
  const m = (month || '').trim();
  const y = (year || '').trim();
  // ✅ Ngày / Tháng / Năm đều được để trống — ô nào trống thì không hiện ô đó
  // (cả 3 trống → '' = văn bản không có ngày tháng năm).
  if (d && m) return y ? `${padZero(d, 2)}/${padZero(m, 2)}/${y}` : `${padZero(d, 2)}/${padZero(m, 2)}`;
  if (m) return y ? `${padZero(m, 2)}/${y}` : padZero(m, 2);
  return y;
}

/** Tự chèn dấu "/" khi gõ ngày: 25051999 → 25/05/1999 (tối đa dd/mm/yyyy). */
export function maskDateInput(raw: string): string {
  const d = (raw || '').replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/**
 * Chuẩn hoá ô "Đến ngày" (tuỳ chọn). Chấp nhận dd/mm/yyyy, dd/mm (lấy năm mặc định),
 * mm/yyyy hoặc yyyy. Trả về chuỗi đã chuẩn hoá hoặc thông báo lỗi.
 */
export function resolveEndDate(text: string, defaultYear: string): { value: string; error: string } {
  const t = (text || '').trim();
  if (!t) return { value: '', error: '' };
  let v = t;
  const dm = t.match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/);
  if (dm && /^\d{4}$/.test(defaultYear || '')) v = `${padZero(dm[1], 2)}/${padZero(dm[2], 2)}/${defaultYear}`;
  const p = parseDateParts(v);
  if (!p.year && !p.month) return { value: '', error: 'Ngày kết thúc phải có dạng dd/mm/yyyy (vd 25/05/1999).' };
  const err = validateDateString(v);
  if (err) return { value: '', error: err };
  return { value: composeDateString(p.day, p.month, p.year), error: '' };
}

/**
 * ✅ Phân tích lại chuỗi ngày tháng đã lưu (item.date) thành 3 phần
 * {day, month, year}, hỗ trợ CẢ dạng đủ "dd/mm/yyyy" LẪN dạng thiếu
 * Ngày "mm/yyyy" hoặc chỉ có Năm "yyyy". Dùng khi mở lại dòng để sửa
 * hoặc khi lấy ngày dòng liền trước làm gợi ý cho dòng mới.
 */
export function parseDateParts(dateStr: string): { day: string; month: string; year: string } {
  const s = (dateStr || '').trim();
  if (!s) return { day: '', month: '', year: '' };

  let m = s.match(/^(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4})$/);
  if (m) return { day: padZero(m[1], 2), month: padZero(m[2], 2), year: m[3] };

  m = s.match(/^(\d{1,2})\s*[\/\-.]\s*(\d{4})$/);
  if (m) return { day: '', month: padZero(m[1], 2), year: m[2] };

  m = s.match(/^(\d{4})$/);
  if (m) return { day: '', month: '', year: m[1] };

  // Dạng thiếu Năm: "dd/mm" hoặc chỉ "mm"
  m = s.match(/^(\d{1,2})\s*[\/\-.]\s*(\d{1,2})$/);
  if (m) return { day: padZero(m[1], 2), month: padZero(m[2], 2), year: '' };

  m = s.match(/^(\d{1,2})$/);
  if (m) return { day: '', month: padZero(m[1], 2), year: '' };

  return { day: '', month: '', year: '' };
}

export function formatPageDisplay(ps: string, pe: string): string {
  const cleanStart = ps?.trim() || '';
  const cleanEnd = pe?.trim() || '';
  if (!cleanStart && !cleanEnd) return '';

  const start = padZero(cleanStart, 2);
  const end = padZero(cleanEnd, 2);

  if (!end || start === end) return start;
  return `${start}\u00A0-\u00A0${end}`;
}

// ============================================================
// ✅ TỜ SỐ — PARSE + VALIDATE
// ============================================================
export interface PageToken {
  prefix: string;
  num: number;
  width: number;
  suffix: string;
}

export function parsePageToken(value: string | undefined | null): PageToken | null {
  const s = String(value ?? '').trim();
  const m = s.match(/^(\D*)(\d+)(\D*)$/);
  if (!m) return null;
  return { prefix: m[1], num: parseInt(m[2], 10), width: m[2].length, suffix: m[3] };
}

const hasLetterChar = (s: string) => /[A-Za-zÀ-ỹà-ỹĐđ]/.test(s);
export const tokenHasLetter = (t: PageToken | null) => !!t && (hasLetterChar(t.prefix) || hasLetterChar(t.suffix));

function letterOf(t: PageToken | null): string {
  if (!t) return '';
  return (t.prefix + t.suffix).trim().toLowerCase();
}

/**
 * ✅ Kiểm tra cặp Tờ đầu / Tờ cuối.
 */
export function validatePageRange(ps: string, pe: string): string {
  const s = String(ps ?? '').trim();
  const e = String(pe ?? '').trim();
  if (!e) return '';
  const st = parsePageToken(s);
  const et = parsePageToken(e);
  if (!st) return '';
  if (!et) return 'Trang cuối phải có chứa số (vd 06, 03a).';

  if (et.num - st.num > MAX_PAGE_SPAN) {
    return `Dải trang quá lớn (${s} → ${e}): tối đa ${MAX_PAGE_SPAN} tờ cho một dòng.`;
  }
  if (et.num > st.num) return '';
  if (et.num < st.num) {
    return `Trang cuối (${e}) phải LỚN HƠN hoặc BẰNG Trang đầu (${s}) — không được nhỏ hơn.`;
  }
  if (et.num === st.num && e !== s && (tokenHasLetter(et) || tokenHasLetter(st))) return '';
  if (et.num === st.num && e === s) {
    return `Trang đầu và Trang cuối trùng nhau (${s}). Nếu chỉ 1 tờ thì để trống Trang cuối.`;
  }
  return `Trang cuối (${e}) không hợp lệ so với Trang đầu (${s}).`;
}

// ============================================================
// ✅ PHÂN TÍCH 1 DÒNG → DẢI CÁC TỜ
// ============================================================
interface PageRangeInfo {
  /** Tờ đầu (chỉ số) */
  startNum: number;
  /** Tờ cuối (chỉ số) */
  endNum: number;
  /** Có chữ cái ở p_s hoặc p_e không */
  hasLetter: boolean;
  /** Chữ cái của tờ đầu */
  startLetter: string;
  /** Chữ cái của tờ cuối */
  endLetter: string;
}

/**
 * ✅ Đọc 1 dòng → dải tờ.
 *  - p_s trống → null.
 *  - p_e trống → dải chỉ có [p_s].
 *  - p_e < p_s → coi như p_e = p_s (không vượt qua được validate, nhưng an toàn).
 *  - ✅ [FIX #7] Dải quá dài (> MAX_PAGE_SPAN) KHÔNG còn bị liệt kê từng số: trước đây chỉ có trường `numbers` bị
 *    cắt ở 500 (mà không nơi nào dùng) còn buildPageRowKeys vẫn lặp hết dải → "1-3000000" treo ~3,3 giây,
 *    "1-99999999" cạn RAM. Nay endNum giữ nguyên giá trị thật (cho kiểm tra NGƯỢC/LỖ HỔNG chính xác) và việc
 *    liệt kê khóa trùng bị chặn trần trong buildPageRowKeys; validatePageRange chặn dải quá lớn ngay từ lúc nhập.
 */
/** Số tờ tối đa trong MỘT dòng (dải p_s–p_e). Vượt quá → validatePageRange báo lỗi; kiểm tra trùng chỉ liệt kê tới trần này. */
export const MAX_PAGE_SPAN = 2000;

function readPageRange(item: { p_s: string; p_e: string }): PageRangeInfo | null {
  const st = parsePageToken(item.p_s);
  if (!st) return null;
  const et = parsePageToken(item.p_e);

  const startNum = st.num;
  let endNum = startNum;
  if (et && et.num >= st.num) {
    endNum = et.num;
  }

  return {
    startNum,
    endNum,
    hasLetter: tokenHasLetter(st) || tokenHasLetter(et),
    startLetter: letterOf(st),
    endLetter: et ? letterOf(et) : letterOf(st),
  };
}

// ============================================================
// ✅ CẢNH BÁO TỜ SỐ
// ============================================================
export type PageNumDupLevel = 'page-dup';
export type PageNumReverseLevel = 'page-reverse';

/**
 * ✅ TRÙNG TỜ SỐ — mỗi số (base) + chữ chỉ được xuất hiện DUY NHẤT 1 LẦN
 * trên toàn bộ bảng, dù ở p_s hay p_e, dù nằm trong DẢI của dòng nào.
 *
 * ⚠️ Lưu ý quan trọng: TRÙNG ở đây xét cả SỐ trong DẢI, KHÔNG chỉ p_s/p_e.
 *  - Dòng A: `10`, dòng B: `11-15` → không trùng.
 *  - Sửa A thành `12` → TRÙNG (12 nằm trong dải 11-15 của B).
 *  - Dòng A: `99-100`, dòng B: `100` → TRÙNG (100 ở p_e của A và p_s của B).
 *  - Dòng A: `99-100a`, dòng B: `100b` → KHÔNG trùng (a ≠ b).
 *
 * Chỉ đánh dấu khi CÙNG base + CÙNG chữ. Chữ khác → không trùng.
 */
/**
 * ✅ Gom 1 dòng (dải tờ) thành danh sách key (num + chữ) để so trùng.
 *  - 1 tờ, không chữ hoặc có chữ: 1 key duy nhất.
 *  - Dải khác base (vd `11-15`): tờ đầu mang chữ p_s, tờ cuối mang chữ p_e,
 *    các tờ giữa chữ rỗng.
 *  - ✅ Dải CÙNG base nhưng 2 đầu KHÁC chữ (vd `10a-10c`) — trước đây chỉ
 *    tính key theo chữ đầu (`10__a`), bỏ sót chữ cuối (`10__c`) khiến 1 dòng
 *    khác chỉ ghi đúng `10c` sẽ không bị phát hiện trùng. Giờ tính đủ CẢ 2 key.
 */
function buildPageRowKeys(info: PageRangeInfo): string[] {
  const keys: string[] = [];
  const startLetter = info.startLetter;
  const endLetter = info.endLetter;

  if (info.startNum === info.endNum) {
    keys.push(`${info.startNum}__${startLetter}`);
    if (endLetter !== startLetter) keys.push(`${info.endNum}__${endLetter}`);
  } else {
    keys.push(`${info.startNum}__${startLetter}`);
    const midEnd = Math.min(info.endNum, info.startNum + MAX_PAGE_SPAN + 1);
    for (let n = info.startNum + 1; n < midEnd; n++) {
      keys.push(`${n}__`);
    }
    keys.push(`${info.endNum}__${endLetter}`);
  }
  return keys;
}

export function computePageNumberDuplicateFlags(
  items: { p_s: string; p_e: string }[]
): (PageNumDupLevel | null)[] {
  const flags: (PageNumDupLevel | null)[] = new Array(items.length).fill(null);

  // Bước 1: với mỗi dòng, gom các key (num + chữ) của p_s và p_e (xem buildPageRowKeys).
  const rowKeys: string[][] = items.map((item) => {
    const info = readPageRange(item);
    return info ? buildPageRowKeys(info) : [];
  });

  // Bước 2: đếm
  const keyCount = new Map<string, number>();
  for (const keys of rowKeys) {
    for (const k of keys) {
      keyCount.set(k, (keyCount.get(k) || 0) + 1);
    }
  }

  // Bước 3: dòng nào có key xuất hiện ≥ 2 lần → đánh dấu
  rowKeys.forEach((keys, i) => {
    if (keys.some((k) => (keyCount.get(k) || 0) >= 2)) {
      flags[i] = 'page-dup';
    }
  });

  return flags;
}

/**
 * ✅ NGƯỢC TỜ SỐ — p_s của dòng N < MAX(endNum) của TẤT CẢ dòng trước.
 *  - Xét cả DẢI (p_e) của các dòng trước.
 *  - Cùng base + khác chữ (`17` vs `17a`) → KHÔNG ngược.
 *  - VD: dòng trên `02-06`, dòng này `05` → NGƯỢC (5 < 6).
 *  - VD: dòng trên `02-06`, dòng này `06` → không ngược (bằng max) — nhưng sẽ
 *    bị bắt ở hàm dup nếu trùng cả chữ.
 *  - VD: dòng trên `02-06`, dòng này `07` → OK.
 */
export function computePageNumberReverseFlags(
  items: { p_s: string; p_e: string }[]
): (PageNumReverseLevel | null)[] {
  const flags: (PageNumReverseLevel | null)[] = new Array(items.length).fill(null);
  let peakBase: number | null = null;

  items.forEach((item, i) => {
    const info = readPageRange(item);
    if (!info) return;
    if (peakBase !== null && info.startNum < peakBase) {
      flags[i] = 'page-reverse';
    } else if (peakBase === null || info.endNum > peakBase) {
      peakBase = Math.max(peakBase ?? 0, info.endNum);
    }
  });

  return flags;
}

/**
 * ✅ LỖ HỔNG TỜ SỐ — mỗi phần tử là ranh giới giữa dòng N và dòng N+1.
 * `result[i] = true` khi p_s của dòng i+1 > endNum của dòng i + 1 (tức có
 * ít nhất 1 tờ bị thiếu giữa 2 dòng liền kề).
 *
 *  - Dòng 0 luôn false (không có gì phía trước).
 *  - Dòng có p_s trống → false (không thể xét).
 */
export function computePageNumberGapFlags(
  items: { p_s: string; p_e: string }[]
): boolean[] {
  const flags: boolean[] = new Array(items.length).fill(false);

  for (let i = 1; i < items.length; i++) {
    const prev = readPageRange(items[i - 1]);
    const cur = readPageRange(items[i]);
    if (!prev || !cur) continue;
    if (cur.startNum > prev.endNum + 1) {
      flags[i] = true;
    }
  }

  return flags;
}

// ============================================================
// ✅ NGÀY THÁNG — cảnh báo THỤT LÙI (nhẹ)
// ============================================================
export type DateOrderLevel = 'date-back';

interface ParsedDate {
  y: number;
  /** 0 = không có tháng (chỉ năm) */
  mo: number;
  /** 0 = không có ngày (mm/yyyy hoặc yyyy) */
  d: number;
  /** Có ghi năm trong chuỗi gốc không (dd/mm không năm → mượn năm của mốc trước) */
  hasYear: boolean;
}

/**
 * ✅ [FIX #10] Đọc đủ các dạng composeDateString có thể tạo ra: dd/mm/yyyy, dd/mm (không năm), mm/yyyy, yyyy.
 * Trước đây "mm/yyyy" và "yyyy" trả null (bị bỏ khỏi kiểm tra thứ tự) còn dd/mm không năm bị tính năm = 0.
 */
function parseDateParts3(dateStr: string): ParsedDate | null {
  const t = String(dateStr ?? '').trim();
  if (!t) return null;
  let m = t.match(/^(\d{4})$/);
  if (m) return { y: parseInt(m[1], 10), mo: 0, d: 0, hasYear: true };
  m = t.match(/^(\d{1,2})\s*[\/\-.]\s*(\d{4})$/);
  if (m) {
    const mo = parseInt(m[1], 10);
    return mo >= 1 && mo <= 12 ? { y: parseInt(m[2], 10), mo, d: 0, hasYear: true } : null;
  }
  m = t.match(/^(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?:\s*[\/\-.]\s*(\d{2,4}))?$/);
  if (!m) return null;
  let y = m[3] ? parseInt(m[3], 10) : 0;
  if (y > 0 && y < 100) y += 2000;
  return { y, mo: parseInt(m[2], 10), d: parseInt(m[1], 10), hasYear: !!m[3] };
}

/** So sánh theo độ chính xác CHUNG của hai mốc: thiếu ngày → so tháng; thiếu tháng → so năm. */
function compareDateParts(a: ParsedDate, b: ParsedDate): number {
  if (a.y !== b.y) return a.y < b.y ? -1 : 1;
  if (a.mo === 0 || b.mo === 0) return 0;
  if (a.mo !== b.mo) return a.mo < b.mo ? -1 : 1;
  if (a.d === 0 || b.d === 0) return 0;
  if (a.d !== b.d) return a.d < b.d ? -1 : 1;
  return 0;
}

/**
 * ✅ Phát hiện NGÀY THỤT LÙI (dòng sau có ngày SỚM HƠN dòng liền trước).
 *  - Chỉ xét dòng liền kề.
 *  - Dòng thiếu ngày / ngày sai format → bỏ qua (không đánh dấu).
 *  - Ngày BẰNG nhau → OK (nhiều văn bản cùng ngày).
 *  - Ngày TĂNG (dù nhảy cóc) → OK.
 *  - Dạng không đủ (mm/yyyy, yyyy) chỉ so tới mức chính xác chung với mốc kia (05/2021 sau 15/05/2021 → OK).
 *  - dd/mm không có năm → coi như CÙNG NĂM với mốc có năm gần nhất phía trên.
 */
export function computeDateOrderFlags(
  items: { date: string }[]
): (DateOrderLevel | null)[] {
  const flags: (DateOrderLevel | null)[] = new Array(items.length).fill(null);
  let prev: ParsedDate | null = null;

  items.forEach((item, i) => {
    const parsed = parseDateParts3(item.date);
    if (parsed === null) {
      // Không reset prev khi gặp dòng trống — giữ nguyên dòng có ngày gần nhất
      return;
    }
    const cur: ParsedDate = !parsed.hasYear && prev && prev.y > 0 ? { ...parsed, y: prev.y } : parsed;
    if (prev !== null && compareDateParts(cur, prev) < 0) {
      flags[i] = 'date-back';
    }
    // Mốc kém chính xác hơn mà ngang bằng mốc trước thì giữ mốc chính xác hơn làm chuẩn so sánh tiếp theo.
    const lessPrecise = prev !== null && (cur.mo === 0 || cur.d === 0) && compareDateParts(cur, prev) === 0 && prev.d !== 0 && cur.d === 0;
    if (!lessPrecise) prev = cur;
  });

  return flags;
}

// ============================================================
// ✅ CHECK KHI NHẬP (FastInputBar + EditRowModal)
// ============================================================

/**
 * ✅ CHẶN TRÙNG khi nhập mới / sửa.
 * Mở rộng dải của p_s/p_e mới thành từng số, so với dải của TẤT CẢ dòng khác.
 *
 * @param excludeIndex Bỏ qua dòng này (dùng cho EditRowModal)
 */
export function checkPageDuplicateOnInput(
  newPs: string,
  newPe: string,
  existingItems: { p_s: string; p_e: string }[],
  excludeIndex: number = -1
): string {
  const myInfo = readPageRange({ p_s: newPs, p_e: newPe });
  if (!myInfo) return '';

  const myKeys = buildPageRowKeys(myInfo);

  for (let i = 0; i < existingItems.length; i++) {
    if (i === excludeIndex) continue;
    const otherInfo = readPageRange(existingItems[i]);
    if (!otherInfo) continue;

    const otherKeys = new Set(buildPageRowKeys(otherInfo));

    for (const k of myKeys) {
      if (otherKeys.has(k)) {
        const [numStr, letter] = k.split('__');
        const displayVal = letter ? `${numStr}${letter}` : numStr;
        return `Tờ ${displayVal} đã tồn tại ở dòng STT ${i + 1} (đang dùng tờ ${existingItems[i].p_s}${
          existingItems[i].p_e ? ' - ' + existingItems[i].p_e : ''
        })!`;
      }
    }
  }
  return '';
}

/**
 * ✅ CHẶN NGƯỢC khi nhập — p_s mới < MAX(endNum) của các dòng xét.
 *
 * @param compareAll true  → so với TẤT CẢ (thêm mới cuối danh sách)
 *                   false → so với các dòng index < beforeIndex (đang sửa dòng đó)
 */
export function checkPageReverseOnInput(
  newPs: string,
  existingItems: { p_s: string; p_e: string }[],
  beforeIndex: number,
  compareAll: boolean = false
): string {
  const st = parsePageToken(newPs);
  if (!st) return '';
  const myBase = st.num;

  const limit = compareAll ? existingItems.length : Math.min(beforeIndex, existingItems.length);
  let peak: number | null = null;
  let peakItem: { p_s: string; p_e: string } | null = null;

  for (let i = 0; i < limit; i++) {
    const info = readPageRange(existingItems[i]);
    if (!info) continue;
    if (peak === null || info.endNum > peak) {
      peak = info.endNum;
      peakItem = existingItems[i];
    }
  }

  if (peak !== null && myBase < peak) {
    return `Tờ số ${st.num} bị NGƯỢC — phải LỚN HƠN hoặc BẰNG tờ cuối của dòng phía trên${
      peakItem ? ` (đang kết thúc ở tờ ${peak})` : ''
    }.`;
  }
  return '';
}

// ============================================================
// ✅ SỐ VB — CẢNH BÁO TRÙNG / NGƯỢC (giữ nguyên logic cũ)
// ============================================================
export function normalizeSuffix(s: string | undefined | null): string {
  return String(s ?? '').trim().toLowerCase().replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ');
}

export type NumPartDupLevel = 'dup-strong' | 'dup-soft';
export type NumPartReverseLevel = 'reverse-strong' | 'reverse-soft';

export function computeNumPartDuplicateFlags(
  items: { num_part: string; suffix_part: string }[]
): (NumPartDupLevel | null)[] {
  const flags: (NumPartDupLevel | null)[] = new Array(items.length).fill(null);
  const rank: Record<NumPartDupLevel, number> = { 'dup-soft': 1, 'dup-strong': 2 };
  const byKey = new Map<string, { index: number; suffix: string }[]>();

  items.forEach((item, i) => {
    const tok = parsePageToken(item.num_part);
    if (!tok) return;
    const letter = (tok.prefix + tok.suffix).trim().toLowerCase();
    const suffix = normalizeSuffix(item.suffix_part);
    const key = `${tok.num}__${letter}`;

    const bucket = byKey.get(key) || [];
    for (const prev of bucket) {
      const sameSuffix = prev.suffix === suffix;
      const level: NumPartDupLevel = sameSuffix ? 'dup-strong' : 'dup-soft';
      if (!flags[i] || rank[level] > rank[flags[i]!]) flags[i] = level;
      if (!flags[prev.index] || rank[level] > rank[flags[prev.index]!]) flags[prev.index] = level;
    }
    bucket.push({ index: i, suffix });
    byKey.set(key, bucket);
  });

  return flags;
}

export function computeNumPartReverseFlags(
  items: { num_part: string; suffix_part?: string }[]
): (NumPartReverseLevel | null)[] {
  const flags: (NumPartReverseLevel | null)[] = new Array(items.length).fill(null);
  let peak: { num: number; suffix: string } | null = null;
  items.forEach((item, i) => {
    const tok = parsePageToken(item.num_part);
    if (!tok) return;
    const suffix = normalizeSuffix(item.suffix_part);
    if (peak !== null && tok.num < peak.num) {
      flags[i] = suffix === peak.suffix ? 'reverse-strong' : 'reverse-soft';
    } else if (peak === null || tok.num > peak.num) {
      peak = { num: tok.num, suffix };
    }
  });
  return flags;
}

/**
 * ✅ Gợi ý SỐ TỜ KẾ TIẾP cho vị trí `beforeIndex` (chèn/thêm dòng mới ngay
 * TRƯỚC vị trí này, hoặc gợi ý cho chính dòng `beforeIndex` nếu đang để trống).
 * Duyệt NGƯỢC từ dòng `beforeIndex - 1`: nếu gặp dòng TRỐNG (không có Tờ số)
 * thì vẫn coi dòng đó đã "chiếm" 1 số dù không hiển thị, tiếp tục lùi cho đến
 * khi gặp dòng có Tờ số thật → số gợi ý = (Tờ cuối của dòng đó) + 1 + (số dòng
 * trống đã bỏ qua). Trả về null nếu phía trên không có dòng nào có Tờ số.
 *
 * VD: STT10 = "10-11", STT11 để trống → gợi ý cho STT12 = 11 + 1 + 1 = 13.
 */
export function getSuggestedNextPage(
  items: { p_s: string; p_e: string }[],
  beforeIndex: number
): number | null {
  let blankStreak = 0;
  for (let i = beforeIndex - 1; i >= 0; i--) {
    const info = readPageRange(items[i]);
    if (info) return info.endNum + 1 + blankStreak;
    blankStreak += 1;
  }
  return null;
}

// ============================================================
// ✅ PROTECT PHRASE BREAKS
// ============================================================
export function protectPhraseBreaks(text: string): string {
  if (!text) return '';
  let s = text;
  const pairs = [
    'công chức', 'viên chức', 'công chức viên chức',
    'văn bản', 'trích yếu', 'ký hiệu',
    'nghỉ hưu', 'trước tuổi', 'chính sách',
    'Nghị định', 'Thông tư', 'Quyết định', 'Công văn',
    'Chính phủ', 'Thủ tướng',
    'bổ nhiệm', 'miễn nhiệm', 'điều động',
    'thanh tra', 'kiểm tra', 'công tác',
    'an toàn', 'vệ sinh', 'lao động',
    'doanh nghiệp', 'viên chức',
    'khiếu nại', 'tố cáo', 'xác minh',
    'tuyển dụng', 'thẩm định', 'xét duyệt',
    'Thương binh', 'Xã hội', 'Lao động',
    'và xã',
  ];
  const sorted = [...pairs].sort((a, b) => b.length - a.length);
  for (const phrase of sorted) {
    const parts = phrase.split(/\s+/);
    if (parts.length < 2) continue;
    const re = getCachedRegex(parts.map(escapeRegExp).join('\\s+'), 'gi');
    s = s.replace(re, (m) => m.replace(/ +/g, '\u00A0'));
  }
  s = s.replace(/Sở\s+Lao\s+Động\s*-\s*Thương\s+Binh\s+và\s+Xã\s+Hội/gi,
    'Sở\u00A0Lao\u00A0Động\u00A0-\u00A0Thương\u00A0Binh\u00A0và\u00A0Xã\u00A0Hội');
  s = s.replace(/Nghị\s+định\s+số/gi, 'Nghị\u00A0định\u00A0số');
  s = s.replace(/(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})/g, '$1/$2/$3');
  return s;
}
/**
 * ✅ KHÁC THỂ LOẠI VĂN BẢN — phát hiện dòng có thể loại (tpl_part) khác với thể loại chiếm ĐA SỐ trong hồ sơ.
 * Ví dụ: đa số là "Báo cáo" nhưng có 1 "Công văn" xen vào → dòng "Công văn" bị báo.
 *
 *  - So sánh không phân biệt hoa/thường, gộp khoảng trắng; dòng không có thể loại tính là "(không có loại)".
 *  - Chỉ báo khi hồ sơ có từ 4 dòng trở lên VÀ thể loại đa số chiếm từ 60% trở lên
 *    (hồ sơ hỗn hợp nhiều thể loại, không có đa số rõ ràng → không báo gì để tránh báo tràn lan).
 */
export function computeTplMismatchFlags(
  items: { tpl_part: string }[]
): { flags: boolean[]; majorityLabel: string } {
  const norm = (s: string) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const flags: boolean[] = new Array(items.length).fill(false);
  if (items.length < 4) return { flags, majorityLabel: '' };

  const counts = new Map<string, { n: number; label: string }>();
  items.forEach((it) => {
    const k = norm(it.tpl_part);
    const cur = counts.get(k);
    if (cur) cur.n++;
    else counts.set(k, { n: 1, label: (it.tpl_part || '').replace(/\s+/g, ' ').trim() || '(không có loại)' });
  });
  if (counts.size < 2) return { flags, majorityLabel: '' };

  let topKey = '';
  let top = { n: 0, label: '' };
  counts.forEach((v, k) => {
    if (v.n > top.n) { top = v; topKey = k; }
  });
  if (top.n / items.length < 0.6) return { flags, majorityLabel: '' };

  items.forEach((it, i) => {
    if (norm(it.tpl_part) !== topKey) flags[i] = true;
  });
  return { flags, majorityLabel: top.label.replace(/\s*v\/v\s*$/i, '').trim() || top.label };
}


/** Xóa khoảng trắng thừa: chỉ giữ 1 dấu cách giữa các chữ, bỏ dấu cách ở đầu. Trả về chữ mới và vị trí con trỏ tương ứng. */
export function tidySpaces(text: string, caret: number): { text: string; caret: number } {
  const tidy = (t: string) => t.replace(/[ \t\u00a0]{2,}/g, ' ').replace(/^[ \t\u00a0]+/, '');
  const out = tidy(text);
  return { text: out, caret: Math.min(out.length, tidy(text.slice(0, caret)).length) };
}


/** Có phải chữ cần giữ nguyên (email, địa chỉ web, đường dẫn tệp) quanh vị trí idx. */
function isProtectedToken(t: string, idx: number): boolean {
  let a = idx; let b = idx;
  while (a > 0 && !/\s/.test(t[a - 1])) a--;
  while (b < t.length && !/\s/.test(t[b])) b++;
  const tok = t.slice(a, b);
  return /[@\\]/.test(tok) || /^(www\.|https?:|ftp:)/i.test(tok) || /:\/\//.test(tok);
}

/** Bỏ khoảng trắng hai bên dấu "/" (09 / QĐ-TTg → 09/QĐ-TTg). Trả về chữ mới và vị trí con trỏ tương ứng. */
export function tidySlash(text: string, caret: number): { text: string; caret: number } {
  if (!text || !text.includes('/')) return { text, caret };
  const tidy = (t: string) => t.replace(/[ \t\u00a0]*\/[ \t\u00a0]*/g, '/');
  const out = tidy(text);
  return { text: out, caret: Math.min(out.length, tidy(text.slice(0, caret)).length) };
}

/**
 * Dấu "," ";" ":" luôn sát chữ trước và cách chữ sau (số liền số như 1,5 và giờ 10:30 giữ nguyên; email / địa chỉ web / đường dẫn không đụng).
 * Trả về chữ mới và vị trí con trỏ tương ứng.
 */
export function tidyCommaSemicolon(text: string, caret: number): { text: string; caret: number } {
  if (!text || !/[,;:]/.test(text)) return { text, caret };
  const protectedAt = isProtectedToken;
  let t = text;
  let c = caret;
  // 0) gõ lặp dấu (,,, ;; ::) → chỉ giữ một
  for (let guard = 0; guard < 50; guard++) {
    const m = /([,;:])\1+/.exec(t);
    if (!m || protectedAt(t, m.index)) break;
    const extra = m[0].length - 1;
    t = t.slice(0, m.index + 1) + t.slice(m.index + m[0].length);
    if (c > m.index + 1) c -= Math.min(extra, c - (m.index + 1));
  }
  // 1) bỏ dấu cách đứng trước , ; :
  for (let guard = 0; guard < 50; guard++) {
    const m = /[ \t\u00a0]+([,;:])/.exec(t);
    if (!m) break;
    const idx = m.index;
    const len = m[0].length - 1;
    if (protectedAt(t, idx + len)) break;
    t = t.slice(0, idx) + t.slice(idx + len);
    if (c > idx) c -= Math.min(len, c - idx);
  }
  // 2) thêm 1 dấu cách sau , ; : khi liền chữ (hoặc liền số mà trước dấu không phải số)
  let out = '';
  for (let i = 0; i < t.length; i++) {
    out += t[i];
    if ((t[i] === ',' || t[i] === ';' || t[i] === ':') && i + 1 < t.length) {
      const nx = t[i + 1];
      const prevDigit = i > 0 && /\d/.test(t[i - 1]);
      if ((/\p{L}/u.test(nx) || (/\d/.test(nx) && !prevDigit)) && !protectedAt(t, i)) {
        out += ' ';
        if (c > i) c += 1;
      }
    }
  }
  return { text: out, caret: Math.min(out.length, Math.max(0, c)) };
}

/** Dọn dấu cách thừa + dấu , ; : và / trong ô nhập (một lượt). */
export function tidyTyping(text: string, caret: number): { text: string; caret: number } {
  const a = tidySpaces(text, caret);
  const b = tidySlash(a.text, a.caret);
  return tidyCommaSemicolon(b.text, b.caret);
}
