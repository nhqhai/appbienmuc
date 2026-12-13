import { NORTH_CENTRAL_PROVINCES, DISTRICTS_NORTH_CENTRAL } from './administrativePlacesNorth';

/**
 * Danh sách địa danh hành chính Việt Nam (đủ 63 tỉnh/thành trước sáp nhập; chi tiết nhất là miền Nam).
 * Dùng để chuẩn hóa giọng nói + viết hoa đúng.
 * Cập nhật đến năm 2025 — bao gồm cả đơn vị hành chính cũ (trước sáp nhập) và mới (sau sáp nhập).
 */

// ============================================================
// 1. TỈNH / THÀNH PHỐ TRỰC THUỘC TW (miền Nam)
// Bao gồm tên cũ + tên mới sau sáp nhập 2025
// ============================================================
export const SOUTHERN_PROVINCES: string[] = [
  // ===== Thành phố trực thuộc TW =====
  'Đà Nẵng', 'TP. Hồ Chí Minh', 'Thành phố Hồ Chí Minh', 'Hồ Chí Minh', 'Sài Gòn', 'Sài Gòn - Gia Định',
  'Cần Thơ', 'Thành phố Cần Thơ',

  // ===== Tỉnh miền Trung - Tây Nguyên (phía Nam) =====
  'Quảng Nam', 'Quảng Ngãi', 'Bình Định', 'Phú Yên', 'Khánh Hòa',
  'Ninh Thuận', 'Bình Thuận',
  'Kon Tum', 'Gia Lai', 'Đắk Lắk', 'Đắk Nông', 'Lâm Đồng',

  // ===== Tỉnh Đông Nam Bộ =====
  'Bình Phước', 'Tây Ninh', 'Bình Dương', 'Đồng Nai',
  'Bà Rịa - Vũng Tàu', 'Bà Rịa Vũng Tàu', 'BRVT', 'Bà Rịa',

  // ===== Tỉnh Đồng bằng sông Cửu Long (tên cũ) =====
  'Long An', 'Tiền Giang', 'Bến Tre', 'Trà Vinh', 'Vĩnh Long', 'Đồng Tháp',
  'An Giang', 'Kiên Giang', 'Hậu Giang', 'Sóc Trăng', 'Bạc Liêu', 'Cà Mau',

  // ===== Tên tỉnh mới sau sáp nhập 2025 =====
  'Tây Ninh', // Tây Ninh + Long An (một phần)
  'Đồng Nai', // Đồng Nai + Bình Phước
  'Vĩnh Long', // Vĩnh Long + Bến Tre + Trà Vinh
  'Đồng Tháp', // Đồng Tháp + Tiền Giang
  'An Giang', // An Giang + Kiên Giang
  'Cà Mau', // Cà Mau + Bạc Liêu
  'TP. Hồ Chí Minh', // TP.HCM + Bình Dương + Bà Rịa - Vũng Tàu
  'Cần Thơ', // Cần Thơ + Hậu Giang + Sóc Trăng
  'Huế', 'Thành phố Huế',
];

// ============================================================
// 2. HUYỆN / THỊ XÃ / THÀNH PHỐ CẤP TỈNH
// Bao gồm cả đơn vị cũ (trước sáp nhập) — dùng để tra cứu hồ sơ cũ
// ============================================================
export const DISTRICTS_BY_PROVINCE: Record<string, string[]> = {
  // ==================== ĐÀ NẴNG ====================
  'Đà Nẵng': [
    'Hải Châu', 'Thanh Khê', 'Sơn Trà', 'Ngũ Hành Sơn', 'Liên Chiểu', 'Cẩm Lệ',
    'Hòa Vang', 'Hoàng Sa',
    'Hòa Khánh', 'Hòa Khánh Bắc', 'Hòa Khánh Nam', 'Hòa Hiệp Bắc', 'Hòa Hiệp Nam',
    'Hòa Minh', 'Hòa Phát', 'Hòa An', 'Hòa Thọ Đông', 'Hòa Thọ Tây',
    'Hòa Xuân', 'Hòa Quý', 'Khuê Mỹ', 'Mỹ An', 'Bắc Mỹ An', 'Bắc Mỹ Phú',
    'Thọ Quang', 'Nại Hiên Đông', 'An Hải Bắc', 'An Hải Đông', 'An Hải Tây',
    'Phước Mỹ', 'Mân Thái', 'Vĩnh Trung', 'Tân Chính', 'Chính Gián',
    'Thạc Gián', 'Thanh Bình', 'Thuận Phước', 'Xuân Hà', 'Tam Thuận',
    'An Khê', 'Hòa Phú', 'Hòa Sơn', 'Hòa Liên', 'Hòa Ninh', 'Hòa Nhơn',
  ],

  // ==================== QUẢNG NAM ====================
  'Quảng Nam': [
    'Tam Kỳ', 'Hội An', 'Điện Bàn',
    'Đại Lộc', 'Duy Xuyên', 'Quế Sơn', 'Thăng Bình', 'Tiên Phước',
    'Bắc Trà My', 'Nam Trà My', 'Núi Thành', 'Phước Sơn',
    'Hiệp Đức', 'Nông Sơn', 'Đông Giang', 'Tây Giang', 'Nam Giang', 'Phú Ninh',
    'Thành phố Tam Kỳ', 'Thành phố Hội An', 'Thị xã Điện Bàn',
  ],

  // ==================== QUẢNG NGÃI ====================
  'Quảng Ngãi': [
    'Quảng Ngãi', 'Lý Sơn', 'Bình Sơn', 'Trà Bồng', 'Tây Trà',
    'Sơn Tịnh', 'Tư Nghĩa', 'Sơn Hà', 'Sơn Tây', 'Minh Long',
    'Nghĩa Hành', 'Mộ Đức', 'Đức Phổ', 'Ba Tơ',
  ],

  // ==================== BÌNH ĐỊNH ====================
  'Bình Định': [
    'Quy Nhơn', 'An Nhơn', 'Hoài Nhơn', 'An Lão', 'Hoài Ân',
    'Phù Mỹ', 'Vĩnh Thạnh', 'Tây Sơn', 'Vân Canh', 'Phù Cát', 'Tuy Phước',
  ],

  // ==================== PHÚ YÊN ====================
  'Phú Yên': [
    'Tuy Hòa', 'Sông Cầu', 'Đông Hòa', 'Tây Hòa', 'Phú Hòa',
    'Đồng Xuân', 'Tuy An', 'Sơn Hòa', 'Sông Hinh',
    'Thị xã Sông Cầu', 'Thị xã Đông Hòa',
  ],

  // ==================== KHÁNH HÒA ====================
  'Khánh Hòa': [
    'Nha Trang', 'Cam Ranh', 'Ninh Hòa', 'Cam Lâm', 'Vạn Ninh',
    'Diên Khánh', 'Khánh Sơn', 'Khánh Vĩnh', 'Trường Sa',
    'Thị xã Ninh Hòa',
  ],

  // ==================== NINH THUẬN ====================
  'Ninh Thuận': [
    'Phan Rang - Tháp Chàm', 'Phan Rang Tháp Chàm', 'Bác Ái',
    'Ninh Sơn', 'Ninh Hải', 'Ninh Phước', 'Thuận Bắc', 'Thuận Nam',
  ],

  // ==================== BÌNH THUẬN ====================
  'Bình Thuận': [
    'Phan Thiết', 'La Gi', 'Tuy Phong', 'Bắc Bình',
    'Hàm Thuận Bắc', 'Hàm Thuận Nam', 'Tánh Linh', 'Đức Linh',
    'Hàm Tân', 'Phú Quý',
  ],

  // ==================== KON TUM ====================
  'Kon Tum': [
    'Kon Tum', 'Đắk Hà', 'Ngọc Hồi', 'Đắk Tô', 'Kon Plông',
    'Kon Rẫy', 'Đắk Glei', 'Sa Thầy', 'Tu Mơ Rông', "Ia H'Drai",
  ],

  // ==================== GIA LAI ====================
  'Gia Lai': [
    'Pleiku', 'An Khê', 'Ayun Pa', 'Đức Cơ', 'Chư Prông',
    'Chư Sê', 'Đắk Đoa', 'Ia Grai', 'Kbang', 'Kông Chro',
    'Krông Pa', 'Mang Yang', 'Phú Thiện', 'Chư Păh', 'Chư Pưh',
    'Ia Pa', 'Đak Pơ',
  ],

  // ==================== ĐẮK LẮK ====================
  'Đắk Lắk': [
    'Buôn Ma Thuột', 'Buôn Hồ', "Ea H'leo", 'Ea Súp',
    'Krông Năng', 'Krông Búk', 'Krông Pắc', 'Krông Ana',
    'Krông Bông', 'Lắk', "M'Đrắk", "Cư M'gar", 'Cư Kuin', 'Ea Kar',
  ],

  // ==================== ĐẮK NÔNG ====================
  'Đắk Nông': [
    'Gia Nghĩa', 'Đắk Mil', 'Krông Nô', 'Đắk Song',
    "Đắk R'lấp", 'Tuy Đức', 'Cư Jút', 'Đắk Glong',
  ],

  // ==================== LÂM ĐỒNG ====================
  'Lâm Đồng': [
    'Đà Lạt', 'Bảo Lộc', 'Lạc Dương', 'Đơn Dương', 'Đức Trọng',
    'Di Linh', 'Bảo Lâm', 'Đạ Huoai', 'Đạ Tẻh', 'Cát Tiên', 'Lâm Hà',
    'Đam Rông',
  ],

  // ==================== BÌNH PHƯỚC ====================
  'Bình Phước': [
    'Đồng Xoài', 'Bình Long', 'Phước Long', 'Chơn Thành',
    'Bù Đăng', 'Bù Đốp', 'Bù Gia Mập', 'Đồng Phú',
    'Hớn Quản', 'Lộc Ninh', 'Phú Riềng',
    'Thị xã Bình Long', 'Thị xã Phước Long', 'Thị xã Chơn Thành',
  ],

  // ==================== TÂY NINH ====================
  'Tây Ninh': [
    'Tây Ninh', 'Hòa Thành', 'Trảng Bàng', 'Bến Cầu',
    'Châu Thành', 'Dương Minh Châu', 'Gò Dầu', 'Tân Biên', 'Tân Châu',
    'Thị xã Hòa Thành', 'Thị xã Trảng Bàng',
  ],

  // ==================== BÌNH DƯƠNG ====================
  'Bình Dương': [
    'Thủ Dầu Một', 'Thuận An', 'Dĩ An', 'Tân Uyên', 'Bến Cát',
    'Bàu Bàng', 'Bắc Tân Uyên', 'Dầu Tiếng', 'Phú Giáo',
    'Thành phố Thuận An', 'Thành phố Dĩ An', 'Thành phố Tân Uyên',
    'Thành phố Bến Cát',
  ],

  // ==================== ĐỒNG NAI ====================
  'Đồng Nai': [
    'Biên Hòa', 'Long Khánh', 'Long Thành', 'Nhơn Trạch',
    'Trảng Bom', 'Thống Nhất', 'Vĩnh Cửu', 'Xuân Lộc',
    'Định Quán', 'Tân Phú', 'Cẩm Mỹ',
    'Thành phố Long Khánh',
  ],

  // ==================== BÀ RỊA - VŨNG TÀU ====================
  'Bà Rịa - Vũng Tàu': [
    'Vũng Tàu', 'Bà Rịa', 'Phú Mỹ', 'Châu Đức',
    'Côn Đảo', 'Đất Đỏ', 'Long Điền', 'Xuyên Mộc',
    'Thành phố Bà Rịa', 'Thị xã Phú Mỹ',
  ],

  // ==================== TP. HỒ CHÍ MINH ====================
  'TP. Hồ Chí Minh': [
    // Quận cũ (trước sáp nhập)
    'Quận 1', 'Quận 2', 'Quận 3', 'Quận 4', 'Quận 5',
    'Quận 6', 'Quận 7', 'Quận 8', 'Quận 9', 'Quận 10',
    'Quận 11', 'Quận 12', 'Thủ Đức', 'Gò Vấp', 'Bình Thạnh',
    'Tân Bình', 'Tân Phú', 'Phú Nhuận', 'Bình Tân',
    'Nhà Bè', 'Hóc Môn', 'Củ Chi', 'Bình Chánh', 'Cần Giờ',
    // Tên mới sau sáp nhập 2025
    'Sài Gòn', 'Tân Định', 'Bến Thành', 'Cầu Ông Lãnh', 'Cầu Kho',
    'Nguyễn Cư Trinh', 'Phạm Ngũ Lão', 'Bàn Cờ', 'Xuân Hòa',
    'Vườn Lài', 'Hòa Hưng', 'Minh Phụng', 'Nhiêu Lộc',
    'Bình Thọ', 'Tam Bình', 'Linh Xuân', 'Long Bình', 'Long Phước',
    'Hiệp Bình', 'Thạnh Mỹ Tây', 'Bình Quới', 'Gia Định',
    'Thông Tây Hội', 'An Nhơn', 'Gò Vấp', 'Hạnh Thông',
    'An Hội Đông', 'An Hội Tây', 'Bình Hòa', 'Bình Lợi Trung',
    'Thạnh Mỹ Tây', 'Tân Sơn Nhì', 'Tây Thạnh', 'Phú Thọ Hòa',
    'Tân Phú', 'Phú Thạnh', 'Tân Quý', 'Sơn Kỳ',
    'Tân Hưng Thuận', 'Đông Hưng Thuận', 'Trung Mỹ Tây',
    'Tân Thới Hiệp', 'Tân Thới Nhất', 'Đông Hưng Thuận',
    'Bình Trị Đông', 'Bình Hưng Hòa', 'Bình Tân',
    'An Lạc', 'Tân Tạo', 'Tân Tạo A', 'Bình Trị Đông A', 'Bình Trị Đông B',
    'Phú Định', 'Phú Thọ', 'Phú Trung', 'Phú Thạnh',
    'Hiệp Tân', 'Hòa Thạnh', 'Tân Thới Hòa', 'Tân Quý',
    'Bảy Hiền', 'Tân Sơn Hòa', 'Tân Sơn Nhất', 'Tân Hòa',
    'Phú Nhuận', 'Đức Nhuận', 'Cầu Kiệu', 'Gia Định',
    'Bình Thạnh', 'Bình Lợi', 'Thạnh Mỹ Tây', 'Bình Quới',
    'Thạnh Lộc', 'An Phú Đông', 'Tân Thới Hiệp', 'Hiệp Thành',
    'Thới An', 'Trung Mỹ Tây', 'Đông Hưng Thuận', 'Tân Chánh Hiệp',
    'Thạnh Xuân', 'Thạnh Lộc', 'Thới An', 'Tân Thới Hiệp',
    'Bình Hưng Hòa', 'Bình Trị Đông', 'Tân Tạo', 'An Lạc',
    'Nhà Bè', 'Hiệp Phước', 'Phú Xuân', 'Long Thới', 'Nhơn Đức',
    'Bình Khánh', 'An Thới Đông', 'Tam Thôn Hiệp', 'Lý Nhơn',
    'Thạnh An', 'Cần Giờ',
  ],

  // ==================== LONG AN ====================
  'Long An': [
    'Tân An', 'Kiến Tường', 'Bến Lức', 'Đức Hòa', 'Đức Huệ',
    'Thủ Thừa', 'Tân Trụ', 'Cần Đước', 'Cần Giuộc',
    'Châu Thành', 'Tân Hưng', 'Vĩnh Hưng', 'Mộc Hóa',
    'Tân Thạnh', 'Thạnh Hóa', 'Thanh Hóa',
    'Thị xã Kiến Tường',
  ],

  // ==================== TIỀN GIANG ====================
  'Tiền Giang': [
    'Mỹ Tho', 'Gò Công', 'Cai Lậy', 'Châu Thành', 'Chợ Gạo',
    'Gò Công Đông', 'Gò Công Tây', 'Tân Phước', 'Cái Bè', 'Tân Phú Đông',
    'Thành phố Mỹ Tho', 'Thị xã Gò Công', 'Thị xã Cai Lậy',
  ],

  // ==================== BẾN TRE ====================
  'Bến Tre': [
    'Bến Tre', 'Ba Tri', 'Bình Đại', 'Châu Thành',
    'Chợ Lách', 'Giồng Trôm', 'Mỏ Cày Bắc', 'Mỏ Cày Nam', 'Thạnh Phú',
    'Thành phố Bến Tre',
  ],

  // ==================== TRÀ VINH ====================
  'Trà Vinh': [
    'Trà Vinh', 'Duyên Hải', 'Càng Long', 'Châu Thành',
    'Tiểu Cần', 'Cầu Kè', 'Cầu Ngang', 'Trà Cú',
    'Thị xã Duyên Hải',
  ],

  // ==================== VĨNH LONG ====================
  'Vĩnh Long': [
    'Vĩnh Long', 'Bình Minh', 'Long Hồ', 'Mang Thít',
    'Vũng Liêm', 'Tam Bình', 'Trà Ôn', 'Bình Tân',
    'Thị xã Bình Minh',
  ],

  // ==================== ĐỒNG THÁP ====================
  'Đồng Tháp': [
    'Cao Lãnh', 'Sa Đéc', 'Hồng Ngự', 'Tân Hồng',
    'Tam Nông', 'Thanh Bình', 'Tháp Mười', 'Lấp Vò',
    'Lai Vung', 'Châu Thành',
    'Thành phố Cao Lãnh', 'Thành phố Sa Đéc', 'Thành phố Hồng Ngự',
  ],

  // ==================== AN GIANG ====================
  'An Giang': [
    'Long Xuyên', 'Châu Đốc', 'Tân Châu', 'An Phú',
    'Phú Tân', 'Châu Phú', 'Tịnh Biên', 'Tri Tôn',
    'Châu Thành', 'Thoại Sơn', 'Chợ Mới',
    'Thành phố Long Xuyên', 'Thành phố Châu Đốc', 'Thị xã Tân Châu',
    'Thị xã Tịnh Biên',
  ],

  // ==================== KIÊN GIANG ====================
  'Kiên Giang': [
    'Rạch Giá', 'Hà Tiên', 'Phú Quốc', 'Kiên Lương',
    'Hòn Đất', 'Tân Hiệp', 'Châu Thành', 'Giồng Riềng',
    'Gò Quao', 'An Biên', 'An Minh', 'Vĩnh Thuận',
    'U Minh Thượng', 'Giang Thành', 'Kiên Hải',
    'Thành phố Rạch Giá', 'Thành phố Hà Tiên', 'Thành phố Phú Quốc',
    'Huyện đảo Kiên Hải', 'Huyện đảo Phú Quốc',
  ],

  // ==================== CẦN THƠ ====================
  'Cần Thơ': [
    'Ninh Kiều', 'Bình Thủy', 'Cái Răng', 'Ô Môn',
    'Thốt Nốt', 'Vĩnh Thạnh', 'Cờ Đỏ', 'Phong Điền', 'Thới Lai',
    'Thành phố Cần Thơ', 'Quận Ninh Kiều', 'Quận Bình Thủy',
    'Quận Cái Răng', 'Quận Ô Môn', 'Quận Thốt Nốt',
  ],

  // ==================== HẬU GIANG ====================
  'Hậu Giang': [
    'Vị Thanh', 'Ngã Bảy', 'Long Mỹ', 'Châu Thành',
    'Châu Thành A', 'Phụng Hiệp', 'Vị Thủy',
    'Thành phố Vị Thanh', 'Thành phố Ngã Bảy', 'Thị xã Long Mỹ',
  ],

  // ==================== SÓC TRĂNG ====================
  'Sóc Trăng': [
    'Sóc Trăng', 'Vĩnh Châu', 'Ngã Năm', 'Châu Thành',
    'Mỹ Tú', 'Mỹ Xuyên', 'Thạnh Trị', 'Long Phú',
    'Cù Lao Dung', 'Kế Sách', 'Trần Đề',
    'Thành phố Sóc Trăng', 'Thị xã Vĩnh Châu', 'Thị xã Ngã Năm',
  ],

  // ==================== BẠC LIÊU ====================
  'Bạc Liêu': [
    'Bạc Liêu', 'Giá Rai', 'Hồng Dân', 'Phước Long',
    'Vĩnh Lợi', 'Đông Hải', 'Hòa Bình',
    'Thành phố Bạc Liêu', 'Thị xã Giá Rai',
  ],

  // ==================== CÀ MAU ====================
  'Cà Mau': [
    'Cà Mau', 'U Minh', 'Thới Bình', 'Trần Văn Thời',
    'Cái Nước', 'Đầm Dơi', 'Năm Căn', 'Phú Tân', 'Ngọc Hiển',
    'Thành phố Cà Mau',
  ],

  // ==================== HUẾ ====================
  'Huế': [
    'Phú Xuân', 'Kim Long', 'Vỹ Dạ', 'Thuận Hòa', 'Hương Sơ',
    'An Cựu', 'Thủy Biều', 'Hương Thủy', 'Hương Trà',
    'Phong Điền', 'Quảng Điền', 'Phú Vang', 'Phú Lộc',
    'Nam Đông', 'A Lưới', 'Bình Điền', 'Hóa Châu',
  ],
};

// ============================================================
// 3. XÃ / PHƯỜNG / THỊ TRẤN — Bến Tre (chi tiết đầy đủ)
// Bao gồm cả tên cũ (trước sáp nhập) và tên mới (sau sáp nhập 2025)
// ============================================================
export const COMMUNES_BEN_TRE: string[] = [
  // ===== Tên mới sau sáp nhập 2025 (48 đơn vị) =====
  // Thành phố Bến Tre
  'An Hội', 'Phú Khương', 'Bến Tre', 'Sơn Đông', 'Phú Tân',
  // Huyện Châu Thành
  'Phú Túc', 'Giao Long', 'Tiên Thủy', 'Tân Phú',
  // Huyện Giồng Trôm
  'Hưng Nhượng', 'Giồng Trôm', 'Tân Hòa', 'Phước Long', 'Lương Phú', 'Châu Hòa', 'Lương Hòa',
  // Huyện Mỏ Cày Bắc
  'Phú Phụng', 'Chợ Lách', 'Vĩnh Thành', 'Hưng Khánh Trung',
  // Huyện Mỏ Cày Nam
  'Phước Mỹ Trung', 'Tân Thành Bình', 'Nhuận Phú Tân', 'Đồng Khởi', 'Mỏ Cày', 'Thành Thới', 'An Định', 'Hương Mỹ',
  // Huyện Thạnh Phú
  'Đại Điền', 'Quới Điền', 'Thạnh Phú', 'An Qui', 'Thạnh Hải', 'Thạnh Phong',
  // Huyện Ba Tri
  'Tân Thủy', 'Bảo Thạnh', 'Ba Tri', 'Tân Xuân', 'Mỹ Chánh Hòa', 'An Ngãi Trung', 'An Hiệp', 'Tân Hào',
  // Huyện Bình Đại
  'Thới Thuận', 'Thạnh Phước', 'Bình Đại', 'Thạnh Trị', 'Lộc Thuận', 'Châu Hưng', 'Phú Thuận',

  // ===== Tên cũ đầy đủ (trước sáp nhập 2025 — 148 đơn vị) =====
  // Thành phố Bến Tre
  'Phường 1', 'Phường 2', 'Phường 3', 'Phường 4', 'Phường 5', 'Phường 6',
  'Phường 7', 'Phường 8', 'Phường Phú Khương', 'Phường Phú Tân', 'Phường An Hội',
  'Xã Sơn Đông', 'Xã Phú Hưng', 'Xã Nhơn Thạnh', 'Xã Bình Phú', 'Xã Mỹ Thạnh An',
  'Xã Phú Nhuận', 'Xã Sơn Phú', 'Xã Hữu Định', 'Xã Phước Thạnh', 'Xã Tam Phước',
  // Huyện Châu Thành
  'Thị trấn Châu Thành', 'Xã Tân Thạch', 'Xã Tường Đa', 'Xã An Phước', 'Xã Quới Sơn',
  'Thị trấn Tiên Thủy', 'Xã Thành Triệu', 'Xã Quới Thành', 'Xã Phú Đức', 'Xã Tiên Long',
  'Xã An Hóa', 'Xã An Khánh', 'Xã An Phước', 'Xã Giao Hòa', 'Xã Giao Long',
  'Xã Hữu Định', 'Xã Mỹ Thành', 'Xã Phú An Hòa', 'Xã Phú Đức', 'Xã Phú Túc',
  'Xã Phước Thạnh', 'Xã Quới Sơn', 'Xã Quới Thành', 'Xã Sơn Hòa',
  'Xã Tam Phước', 'Xã Tân Phú', 'Xã Tân Thạch', 'Xã Thành Triệu',
  'Xã Tiên Long', 'Xã Tường Đa',
  // Huyện Chợ Lách
  'Thị trấn Chợ Lách', 'Xã Hòa Nghĩa', 'Xã Hưng Khánh Trung A', 'Xã Hưng Khánh Trung B',
  'Xã Long Thới', 'Xã Phú Phụng', 'Xã Phú Sơn', 'Xã Sơn Định', 'Xã Tân Thiềng',
  'Xã Vĩnh Bình', 'Xã Vĩnh Thành', 'Xã Phước Mỹ Trung',
  // Huyện Mỏ Cày Bắc
  'Thị trấn Mỏ Cày', 'Xã Bình Hòa', 'Xã Bình Thành', 'Xã Châu Bình', 'Xã Châu Hòa',
  'Xã Hưng Lễ', 'Xã Hưng Nhượng', 'Xã Hưng Phong', 'Xã Long Mỹ', 'Xã Lương Hòa',
  'Xã Lương Phú', 'Xã Lương Quới', 'Xã Phong Mỹ', 'Xã Phong Nẫm', 'Xã Phước Long',
  'Xã Sơn Phú', 'Xã Tân Hào', 'Xã Tân Lợi Thạnh', 'Xã Tân Thanh', 'Xã Thạnh Phú Đông',
  'Xã Thuận Điền', 'Xã Tân Bình', 'Xã Tân Phú Tây', 'Xã Tân Thành Bình',
  'Xã Thành An', 'Xã Thạnh Ngãi', 'Xã Thạnh Phong',
  // Huyện Mỏ Cày Nam
  'Thị trấn Mỏ Cày', 'Xã An Định', 'Xã An Thạnh', 'Xã An Thới', 'Xã Bình Khánh',
  'Xã Định Thủy', 'Xã Hương Mỹ', 'Xã Minh Đức', 'Xã Ngãi Đăng', 'Xã Phước Hiệp',
  'Xã Tân Trung', 'Xã Thành Thới A', 'Xã Thành Thới B', 'Xã Đa Phước Hội',
  'Xã Hòa Lộc', 'Xã Khánh Thạnh Tân', 'Xã Nhuận Phú Tân', 'Xã Phú Mỹ',
  'Xã Tân Bình', 'Xã Tân Phú Tây', 'Xã Tân Thành Bình', 'Xã Thành An',
  'Xã Thạnh Ngãi', 'Xã Thạnh Phong',
  // Huyện Giồng Trôm
  'Thị trấn Giồng Trôm', 'Xã Bình Hòa', 'Xã Bình Thành', 'Xã Châu Bình', 'Xã Châu Hòa',
  'Xã Hưng Lễ', 'Xã Hưng Nhượng', 'Xã Hưng Phong', 'Xã Long Mỹ', 'Xã Lương Hòa',
  'Xã Lương Phú', 'Xã Lương Quới', 'Xã Phong Mỹ', 'Xã Phong Nẫm', 'Xã Phước Long',
  'Xã Sơn Phú', 'Xã Tân Hào', 'Xã Tân Lợi Thạnh', 'Xã Tân Thanh', 'Xã Thạnh Phú Đông',
  'Xã Thuận Điền',
  // Huyện Ba Tri
  'Thị trấn Ba Tri', 'Xã An Bình Tây', 'Xã An Đức', 'Xã An Hiệp', 'Xã An Hòa Tây',
  'Xã An Ngãi Tây', 'Xã An Ngãi Trung', 'Xã An Phú Trung', 'Xã An Thủy',
  'Xã Bảo Thạnh', 'Xã Bảo Thuận', 'Xã Mỹ Chánh', 'Xã Mỹ Hòa', 'Xã Mỹ Nhơn',
  'Xã Mỹ Thạnh', 'Xã Phú Lễ', 'Xã Phú Ngãi', 'Xã Phước Ngãi', 'Xã Phước Tuy',
  'Xã Tân Hưng', 'Xã Tân Mỹ', 'Xã Tân Thủy', 'Xã Tân Xuân', 'Xã Vĩnh An',
  'Xã Vĩnh Hòa', 'Xã Tiệm Tôm', 'Xã Tiên Thủy',
  // Huyện Thạnh Phú
  'Thị trấn Thạnh Phú', 'Xã An Điền', 'Xã An Nhơn', 'Xã An Quy', 'Xã An Thuận',
  'Xã Bình Thạnh', 'Xã Đại Điền', 'Xã Giao Thạnh', 'Xã Hòa Lợi', 'Xã Mỹ An',
  'Xã Mỹ Hưng', 'Xã Phú Khánh', 'Xã Quới Điền', 'Xã Tân Phong', 'Xã Thạnh Hải',
  'Xã Thới Thạnh',
  // Huyện Bình Đại
  'Thị trấn Bình Đại', 'Xã Bình Thắng', 'Xã Bình Thới', 'Xã Châu Hưng', 'Xã Đại Hòa Lộc',
  'Xã Định Trung', 'Xã Lộc Thuận', 'Xã Phú Long', 'Xã Phú Thuận', 'Xã Phú Vang',
  'Xã Tam Hiệp', 'Xã Thạnh Phước', 'Xã Thạnh Trị', 'Xã Thới Lai',
  'Xã Thới Thuận', 'Xã Thừa Đức', 'Xã Vang Quới Đông', 'Xã Vang Quới Tây',
];

// ============================================================
// 4. XÃ / PHƯỜNG / THỊ TRẤN — Cà Mau (chi tiết đầy đủ)
// Bao gồm cả tên cũ và tên mới sau sáp nhập 2025 (hợp nhất với Bạc Liêu)
// ============================================================
export const COMMUNES_CA_MAU: string[] = [
  // ===== Tên mới sau sáp nhập 2025 (64 đơn vị) =====
  // Thành phố Cà Mau — 4 phường
  'An Xuyên', 'Lý Văn Lâm', 'Tân Thành', 'Hòa Thành',
  // Huyện Đầm Dơi — 7 xã
  'Tân Thuận', 'Tân Tiến', 'Tạ An Khương', 'Trần Phán',
  'Thanh Tùng', 'Đầm Dơi', 'Quách Phẩm',
  // Huyện U Minh
  'U Minh', 'Nguyễn Phích', 'Khánh Lâm', 'Khánh An',
  // Huyện Thới Bình
  'Thới Bình', 'Trí Phải', 'Tân Lộc', 'Hồ Thị Kỷ', 'Biển Bạch',
  // Huyện Trần Văn Thời
  'Trần Văn Thời', 'Sông Đốc', 'Đá Bạc', 'Khánh Hưng', 'Khánh Bình',
  // Huyện Cái Nước
  'Cái Nước', 'Lương Thế Trân', 'Hưng Mỹ', 'Đông Hưng', 'Tân Hưng',
  // Huyện Phú Tân
  'Phú Tân', 'Phú Mỹ', 'Nguyễn Việt Khái', 'Tân Phú',
  // Huyện Năm Căn
  'Năm Căn', 'Đất Mới', 'Tam Giang', 'Cái Đôi Vàm',
  // Huyện Ngọc Hiển
  'Ngọc Hiển', 'Đất Mũi', 'Viên An', 'Phan Ngọc Hiển',

  // ===== Tên cũ đầy đủ (trước sáp nhập) =====
  // Thành phố Cà Mau
  'Phường 1', 'Phường 2', 'Phường 4', 'Phường 5', 'Phường 6', 'Phường 7',
  'Phường 8', 'Phường 9', 'Phường Tân Xuyên', 'Phường Tân Thành',
  'Xã An Xuyên', 'Xã Định Bình', 'Xã Hòa Tân', 'Xã Hòa Thành', 'Xã Lý Văn Lâm',
  'Xã Tắc Vân', 'Xã Tân Thành', 'Xã Tân Xuyên',
  // Huyện U Minh
  'Thị trấn U Minh', 'Xã Khánh An', 'Xã Khánh Bình', 'Xã Khánh Bình Đông',
  'Xã Khánh Bình Tây', 'Xã Khánh Bình Tây Bắc', 'Xã Khánh Hải', 'Xã Khánh Hưng',
  'Xã Khánh Hội', 'Xã Khánh Lâm', 'Xã Khánh Lộc', 'Xã Khánh Thuận', 'Xã Khánh Tiến',
  'Xã Nguyễn Phích', 'Xã U Minh',
  // Huyện Thới Bình
  'Thị trấn Thới Bình', 'Xã Biển Bạch', 'Xã Biển Bạch Đông', 'Xã Tân Bằng',
  'Xã Trí Lực', 'Xã Trí Phải', 'Xã Tân Lộc', 'Xã Tân Lộc Bắc', 'Xã Tân Lộc Đông',
  'Xã Tân Phú', 'Xã Thới Bình',
  // Huyện Trần Văn Thời
  'Thị trấn Trần Văn Thời', 'Thị trấn Sông Đốc', 'Xã Khánh Bình', 'Xã Khánh Bình Đông',
  'Xã Khánh Bình Tây', 'Xã Khánh Bình Tây Bắc', 'Xã Khánh Hải', 'Xã Khánh Hưng',
  'Xã Khánh Lâm', 'Xã Khánh Lộc', 'Xã Lợi An', 'Xã Phong Điền', 'Xã Phong Lạc',
  'Xã Trần Hợi', 'Xã Sông Đốc',
  // Huyện Cái Nước
  'Thị trấn Cái Nước', 'Xã Đông Hưng', 'Xã Đông Hưng A', 'Xã Đông Hưng B',
  'Xã Đông Thới', 'Xã Hòa Mỹ', 'Xã Hưng Mỹ', 'Xã Lương Thế Trân', 'Xã Phú Hưng',
  'Xã Tân Hưng', 'Xã Tân Hưng Đông', 'Xã Thạnh Phú', 'Xã Trần Thới',
  // Huyện Đầm Dơi
  'Thị trấn Đầm Dơi', 'Xã Nguyễn Huân', 'Xã Ngọc Chánh', 'Xã Quách Phẩm',
  'Xã Quách Phẩm Bắc', 'Xã Tạ An Khương', 'Xã Tạ An Khương Đông', 'Xã Tạ An Khương Nam',
  'Xã Tân Dân', 'Xã Tân Duyệt', 'Xã Tân Đức', 'Xã Tân Thuận', 'Xã Tân Tiến',
  'Xã Tân Trung', 'Xã Thanh Tùng', 'Xã Trần Phán',
  // Huyện Năm Căn
  'Thị trấn Năm Căn', 'Xã Đất Mới', 'Xã Hàm Rồng', 'Xã Hàng Vịnh', 'Xã Hiệp Tùng',
  'Xã Lâm Hải', 'Xã Tam Giang', 'Xã Tam Giang Đông',
  // Huyện Ngọc Hiển
  'Thị trấn Ngọc Hiển', 'Xã Đất Mũi', 'Xã Tam Giang Tây', 'Xã Tân Ân',
  'Xã Tân Ân Tây', 'Xã Viên An', 'Xã Viên An Đông', 'Xã Rạch Gốc',
  'Xã Phan Ngọc Hiển', 'Xã Nguyễn Việt Khái', 'Xã Phú Mỹ', 'Xã Phú Thuận',
  'Xã Rạch Chèo', 'Xã Việt Thắng', 'Xã Việt Khái', 'Xã Cái Đôi Vàm',
  // Huyện Phú Tân
  'Thị trấn Cái Đôi Vàm', 'Xã Nguyễn Việt Khái', 'Xã Phú Mỹ', 'Xã Phú Tân',
  'Xã Phú Thuận', 'Xã Rạch Chèo', 'Xã Tân Hưng Tây', 'Xã Việt Thắng',
];

// ============================================================
// 5. QUY TẮC SỬA LỖI NGHE NHẦM — ĐỊA DANH
// ============================================================
export const PLACE_MISHEAR_RULES: Array<[RegExp, string]> = [
  // ===== Bến Tre =====
  [/\b3\s*tri\b/gi, 'Ba Tri'],
  [/\bba\s*tri\b/gi, 'Ba Tri'],
  [/\bbá\s*tri\b/gi, 'Ba Tri'],
  [/\bbà\s*tri\b/gi, 'Ba Tri'],
  [/\bmỏ\s*cày\s*bắc\b/gi, 'Mỏ Cày Bắc'],
  [/\bmỏ\s*cày\s*nam\b/gi, 'Mỏ Cày Nam'],
  [/\bmò\s*cày\b/gi, 'Mỏ Cày'],
  [/\bmỏ\s*cài\b/gi, 'Mỏ Cày'],
  [/\bgiồng\s*trôm\b/gi, 'Giồng Trôm'],
  [/\bgiồng\s*trom\b/gi, 'Giồng Trôm'],
  [/\bdồng\s*trôm\b/gi, 'Giồng Trôm'],
  [/\bchợ\s*lách\b/gi, 'Chợ Lách'],
  [/\bbình\s*đại\b/gi, 'Bình Đại'],
  [/\bthạnh\s*phú\b/gi, 'Thạnh Phú'],
  [/\bbến\s*tre\b/gi, 'Bến Tre'],

  // ===== Cà Mau =====
  [/\bcà\s*mau\b/gi, 'Cà Mau'],
  [/\bca\s*mau\b/gi, 'Cà Mau'],
  [/\bgà\s*mau\b/gi, 'Cà Mau'],
  [/\bđầm\s*dơi\b/gi, 'Đầm Dơi'],
  [/\bdam\s*dơi\b/gi, 'Đầm Dơi'],
  [/\bnăm\s*căn\b/gi, 'Năm Căn'],
  [/\bnam\s*căn\b/gi, 'Năm Căn'],
  [/\bngọc\s*hiển\b/gi, 'Ngọc Hiển'],
  [/\bu\s*minh\b/gi, 'U Minh'],
  [/\bthới\s*bình\b/gi, 'Thới Bình'],
  [/\btrần\s*văn\s*thời\b/gi, 'Trần Văn Thời'],
  [/\bcái\s*nước\b/gi, 'Cái Nước'],
  [/\bsông\s*đốc\b/gi, 'Sông Đốc'],
  [/\bcái\s*đôi\s*vàm\b/gi, 'Cái Đôi Vàm'],
  [/\brạch\s*gốc\b/gi, 'Rạch Gốc'],
  [/\bđất\s*mũi\b/gi, 'Đất Mũi'],
  [/\bphú\s*tân\b/gi, 'Phú Tân'],

  // ===== Các tỉnh khác =====
  [/\btrà\s*vinh\b/gi, 'Trà Vinh'],
  [/\bvĩnh\s*long\b/gi, 'Vĩnh Long'],
  [/\bsóc\s*trăng\b/gi, 'Sóc Trăng'],
  [/\bbạc\s*liêu\b/gi, 'Bạc Liêu'],
  [/\bđồng\s*tháp\b/gi, 'Đồng Tháp'],
  [/\ban\s*giang\b/gi, 'An Giang'],
  [/\bkiên\s*giang\b/gi, 'Kiên Giang'],
  [/\bhậu\s*giang\b/gi, 'Hậu Giang'],
  [/\bcần\s*thơ\b/gi, 'Cần Thơ'],
  [/\blong\s*an\b/gi, 'Long An'],
  [/\btiền\s*giang\b/gi, 'Tiền Giang'],
  [/\bbình\s*dương\b/gi, 'Bình Dương'],
  [/\bđồng\s*nai\b/gi, 'Đồng Nai'],
  [/\bbình\s*phước\b/gi, 'Bình Phước'],
  [/\btây\s*ninh\b/gi, 'Tây Ninh'],
  [/\bbà\s*rịa\b/gi, 'Bà Rịa'],
  [/\bvũng\s*tàu\b/gi, 'Vũng Tàu'],
  [/\bđà\s*nẵng\b/gi, 'Đà Nẵng'],
  [/\bquảng\s*nam\b/gi, 'Quảng Nam'],
  [/\bquảng\s*ngãi\b/gi, 'Quảng Ngãi'],
  [/\bbình\s*định\b/gi, 'Bình Định'],
  [/\bphú\s*yên\b/gi, 'Phú Yên'],
  [/\bkhánh\s*hòa\b/gi, 'Khánh Hòa'],
  [/\bninh\s*thuận\b/gi, 'Ninh Thuận'],
  [/\bbình\s*thuận\b/gi, 'Bình Thuận'],
  [/\bkon\s*tum\b/gi, 'Kon Tum'],
  [/\bgia\s*lai\b/gi, 'Gia Lai'],
  [/\bđắk\s*lắk\b/gi, 'Đắk Lắk'],
  [/\bđắk\s*nông\b/gi, 'Đắk Nông'],
  [/\blâm\s*đồng\b/gi, 'Lâm Đồng'],
  [/\bđà\s*lạt\b/gi, 'Đà Lạt'],
  [/\bbảo\s*lộc\b/gi, 'Bảo Lộc'],
  [/\bphan\s*thiết\b/gi, 'Phan Thiết'],
  [/\bnha\s*trang\b/gi, 'Nha Trang'],
  [/\bcam\s*ranh\b/gi, 'Cam Ranh'],
  [/\bquy\s*nhơn\b/gi, 'Quy Nhơn'],
  [/\btuy\s*hòa\b/gi, 'Tuy Hòa'],
  [/\bpleiku\b/gi, 'Pleiku'],
  [/\bbuôn\s*ma\s*thuột\b/gi, 'Buôn Ma Thuột'],
  [/\bbuôn\s*hồ\b/gi, 'Buôn Hồ'],
  [/\bđồng\s*xoài\b/gi, 'Đồng Xoài'],
  [/\bthủ\s*dầu\s*một\b/gi, 'Thủ Dầu Một'],
  [/\bbiên\s*hòa\b/gi, 'Biên Hòa'],
  [/\blong\s*khánh\b/gi, 'Long Khánh'],
  [/\bvũng\s*tàu\b/gi, 'Vũng Tàu'],
  [/\bcôn\s*đảo\b/gi, 'Côn Đảo'],
  [/\bphú\s*quốc\b/gi, 'Phú Quốc'],
  [/\brạch\s*giá\b/gi, 'Rạch Giá'],
  [/\bhà\s*tiên\b/gi, 'Hà Tiên'],
  [/\blong\s*xuyên\b/gi, 'Long Xuyên'],
  [/\bchâu\s*đốc\b/gi, 'Châu Đốc'],
  [/\bcao\s*lãnh\b/gi, 'Cao Lãnh'],
  [/\bsa\s*đéc\b/gi, 'Sa Đéc'],
  [/\bmỹ\s*tho\b/gi, 'Mỹ Tho'],
  [/\bgò\s*công\b/gi, 'Gò Công'],
  [/\bcai\s*lậy\b/gi, 'Cai Lậy'],
  [/\btân\s*an\b/gi, 'Tân An'],
  [/\bkiến\s*tường\b/gi, 'Kiến Tường'],
  [/\bvị\s*thanh\b/gi, 'Vị Thanh'],
  [/\bngã\s*bảy\b/gi, 'Ngã Bảy'],
  [/\blong\s*mỹ\b/gi, 'Long Mỹ'],
  [/\bvĩnh\s*châu\b/gi, 'Vĩnh Châu'],
  [/\bngã\s*năm\b/gi, 'Ngã Năm'],
  [/\bgiá\s*rai\b/gi, 'Giá Rai'],
  [/\bphước\s*long\b/gi, 'Phước Long'],

  // ===== ĐƠN VỊ HÀNH CHÍNH CHUNG (dễ nghe nhầm khi đọc) =====
  [/(?<![\p{L}\p{N}])ủy\s*ban\s*nhân\s*dân(?![\p{L}\p{N}])/giu, 'Ủy ban nhân dân'],
  [/(?<![\p{L}\p{N}])y\s*ban\s*nhân\s*dân(?![\p{L}\p{N}])/giu, 'Ủy ban nhân dân'],
  [/\bhội\s*đồng\s*nhân\s*dân\b/gi, 'Hội đồng nhân dân'],
  [/\bấp\b/gi, 'ấp'],
  [/\bkhu\s*phố\b/gi, 'khu phố'],
  [/\btổ\s*dân\s*phố\b/gi, 'tổ dân phố'],
  [/\bthị\s*trấn\b/gi, 'thị trấn'],
  [/\bthị\s*xã\b/gi, 'thị xã'],
  [/\bthành\s*phố\b/gi, 'thành phố'],
];

// ============================================================
// 6. TÊN ẤP / KHU PHỐ TIÊU BIỂU — BẾN TRE (một số xã/phường chính)
// Dùng để chuẩn hóa giọng nói khi đọc địa chỉ chi tiết đến cấp ấp.
// Không đầy đủ 100% do số lượng ấp rất lớn (~hàng nghìn), chỉ liệt kê
// các ấp/khu phố thường gặp nhất trong hồ sơ hành chính.
// ============================================================
export const HAMLETS_BEN_TRE: string[] = [
  // Thành phố Bến Tre
  'Khu phố 1', 'Khu phố 2', 'Khu phố 3', 'Khu phố 4', 'Khu phố 5',
  'Ấp Phú Tự', 'Ấp Sơn Đông', 'Ấp Phú Nhuận', 'Ấp Bình Nguyên',
  // Ba Tri
  'Ấp Tân Thời', 'Ấp An Thuận', 'Ấp An Bình', 'Ấp Tân Điền', 'Ấp Tân Hội',
  'Ấp Vĩnh Lộc', 'Ấp Vĩnh Bình', 'Ấp Thới Hòa', 'Ấp Thới Thạnh',
  // Giồng Trôm
  'Ấp Bình Chiến', 'Ấp Bình Thới', 'Ấp Bình An', 'Ấp Phong Điền',
  'Ấp Phong Thạnh', 'Ấp Lộc Thạnh', 'Ấp Lộc Thuận',
  // Mỏ Cày Nam / Mỏ Cày Bắc
  'Ấp An Hòa', 'Ấp An Thới', 'Ấp Phước Hậu', 'Ấp Phước Hòa', 'Ấp Tân Hòa',
  'Ấp Tân Thạnh', 'Ấp Tân Phú', 'Ấp Thanh Trung',
  // Châu Thành
  'Ấp Phú Ninh', 'Ấp An Thạnh', 'Ấp Phước Định', 'Ấp Tân An',
  // Chợ Lách
  'Ấp Vĩnh Nam', 'Ấp Vĩnh Bắc', 'Ấp Tân Thới', 'Ấp Long Hiệp',
  // Bình Đại
  'Ấp Tân Thủy', 'Ấp Phú Hòa', 'Ấp Thới Lợi', 'Ấp Thới An',
  // Thạnh Phú
  'Ấp Thạnh Hòa', 'Ấp Thạnh Lợi', 'Ấp An Thạnh', 'Ấp An Quy',
];

// ============================================================
// 7. TÊN ẤP / KHÓM / KHU PHỐ TIÊU BIỂU — CÀ MAU (một số xã/phường chính)
// ============================================================
export const HAMLETS_CA_MAU: string[] = [
  // Thành phố Cà Mau
  'Khóm 1', 'Khóm 2', 'Khóm 3', 'Khóm 4', 'Khóm 5', 'Khóm 6', 'Khóm 7',
  'Ấp Tân Hóa', 'Ấp Bình Thành', 'Ấp Bà Điều',
  // Đầm Dơi
  'Ấp Tân Điền', 'Ấp Tân Long', 'Ấp Thanh Tùng', 'Ấp Tân Hòa',
  'Ấp Ngọc Tuấn', 'Ấp Tân Phú',
  // Cái Nước
  'Ấp Đông Hưng', 'Ấp Sở Tại', 'Ấp Lương Thế Trân', 'Ấp Hưng Hòa',
  // Trần Văn Thời
  'Ấp Kênh Dài', 'Ấp Đá Bạc', 'Ấp Sào Lưới', 'Ấp Cơi 5', 'Ấp Cơi 6',
  // U Minh
  'Ấp 1', 'Ấp 2', 'Ấp 3', 'Ấp 4', 'Ấp 5', 'Ấp 6', 'Ấp 7', 'Ấp 8', 'Ấp 9', 'Ấp 10',
  // Năm Căn
  'Ấp Trại Lưới', 'Ấp Cái Su', 'Ấp Ông Do', 'Ấp Sào Lưới A',
  // Ngọc Hiển
  'Ấp Rạch Tàu', 'Ấp Kinh Đào', 'Ấp Ông Trang', 'Ấp Cồn Mũi',
  // Phú Tân
  'Ấp Cái Đôi Nhỏ', 'Ấp Kinh Ngang', 'Ấp Tân Hưng',
  // Thới Bình
  'Ấp 1', 'Ấp 2', 'Ấp 3', 'Ấp Cơi Nước', 'Ấp Đường Đào',
];// ============================================================
// 7b. HUYỆN MỎ CÀY BẮC — BẾN TRE (TRƯỚC SÁP NHẬP 2025)
// Thành lập 03/2009 (Nghị định 08/NĐ-CP) từ huyện Mỏ Cày; huyện lỵ: thị trấn Phước Mỹ Trung.
// 13 đơn vị cấp xã: 1 thị trấn + 12 xã. Ấp/khu phố: chỉ ghi những tên đã có nguồn xác nhận (xem ghi chú).
// ============================================================
export const MO_CAY_BAC_DISTRICT: string[] = ['Huyện Mỏ Cày Bắc', 'Mỏ Cày Bắc'];

export const MO_CAY_BAC_COMMUNES: string[] = [
  'Thị trấn Phước Mỹ Trung',
  'Xã Phú Mỹ', 'Xã Hưng Khánh Trung A', 'Xã Thanh Tân', 'Xã Thạnh Ngãi', 'Xã Tân Phú Tây',
  'Xã Tân Thành Bình', 'Xã Thành An', 'Xã Hòa Lộc', 'Xã Tân Thanh Tây', 'Xã Tân Bình',
  'Xã Nhuận Phú Tân', 'Xã Khánh Thạnh Tân',
  // Tên trần (không kèm "xã"/"thị trấn") — để nhận diện khi người nói chỉ đọc tên
  'Phước Mỹ Trung', 'Phú Mỹ', 'Hưng Khánh Trung A', 'Thanh Tân', 'Thạnh Ngãi', 'Tân Phú Tây',
  'Tân Thành Bình', 'Thành An', 'Hòa Lộc', 'Tân Thanh Tây', 'Tân Bình', 'Nhuận Phú Tân', 'Khánh Thạnh Tân',
];

// Ấp/khu phố đã đối chiếu được từ nguồn công khai (văn bản hành chính, Wikipedia, địa chỉ pháp lý của đơn vị…).
// Huyện có 97 ấp + 5 khu phố nên danh sách CÓ THỂ CHƯA ĐỦ — bổ sung thêm khi có bản chính thức từng xã.
export const MO_CAY_BAC_HAMLETS: string[] = [
  // Thị trấn Phước Mỹ Trung — 5 khu phố (chuyển từ 5 ấp năm 2023)
  'Khu phố Phước Trung', 'Khu phố Phước Hậu', 'Khu phố Phước Khánh', 'Khu phố Phước Lý', 'Khu phố Thanh Hòa',
  // Xã Tân Thành Bình — 9 ấp
  'Ấp Chợ Xếp', 'Ấp Tân Long I', 'Ấp Tân Long II', 'Ấp Tân Long III', 'Ấp Tân Long 1', 'Ấp Tân Long 2', 'Ấp Tân Long 3',
  'Ấp Thanh Bình I', 'Ấp Thanh Bình II', 'Ấp Thanh Bình 1', 'Ấp Thanh Bình 2',
  'Ấp Thành Hóa I', 'Ấp Thành Hóa II', 'Ấp Thành Hóa 1', 'Ấp Thành Hóa 2', 'Ấp Tân Thiện',
  // Xã Tân Bình — 7 ấp
  'Ấp Tân Thạnh', 'Ấp Tân Mỹ', 'Ấp Tân An', 'Ấp Tân Đức A', 'Ấp Tân Đức B', 'Ấp Tân Thuận', 'Ấp Tân Hòa',
  // Xã Thanh Tân — 12 ấp (mới xác nhận một phần)
  'Ấp Tân Thông I', 'Ấp Tân Thông II', 'Ấp Tân Thông 1', 'Ấp Tân Thông 2',
  'Ấp Thanh Sơn I', 'Ấp Thanh Sơn 1', 'Ấp Thanh Sơn 3',
  // Xã Thành An
  'Ấp Đông Lợi', 'Ấp Đông Thành', 'Ấp Đông Trị', 'Ấp Đông Thuận', 'Ấp Thanh Hòa',
  // Xã Hòa Lộc
  'Ấp Hưng Long', 'Ấp Hòa Thuận 2', 'Ấp Hòa Bình',
  // Xã Phú Mỹ
  'Ấp Kinh Gãy', 'Ấp Phú Thuận',
  // Xã Hưng Khánh Trung A
  'Ấp Hưng Nhơn', 'Ấp Gia Phước', 'Ấp Tân Hưng', 'Ấp Tân Nhơn', 'Ấp Cái Tắc',
  // Xã Thạnh Ngãi
  'Ấp Tân Ngãi', 'Ấp Gia Thạnh',
  // Xã Khánh Thạnh Tân
  'Ấp Tài Đại', 'Ấp Tích Khánh',
  // Xã Nhuận Phú Tân
  'Ấp Tân Nhuận', 'Ấp Giồng Chùa',
  // Xã Tân Phú Tây
  'Ấp Tân Lợi',
];

// Sông, cầu, đường chính trên địa bàn
export const MO_CAY_BAC_GEO: string[] = [
  'sông Hàm Luông', 'sông Cái Cấm', 'cù lao Thanh Tân', 'cầu Hàm Luông', 'cầu Cái Cấm', 'Quốc lộ 60',
];

// ============================================================
// 8. GOM TẤT CẢ ĐỊA DANH
// ============================================================
// Từ chỉ cấp hành chính đứng TRƯỚC tên riêng: theo văn bản hành chính viết thường
// ("xã Tân Phú", "huyện Cái Nước", "thành phố Cà Mau", "ấp Tân Hòa"...).
// Ngoại lệ: tên chính thức của thành phố trực thuộc TW / Thủ đô thì viết hoa ("Thành phố Hồ Chí Minh", "Thủ đô Hà Nội").
const UNIT_PREFIX_RE = /^(Xã|Phường|Thị trấn|Thị xã|Thành phố|Huyện|Quận|Tỉnh|Ấp|Khu phố|Khóm|Thôn|Bản)\s+/;
const KEEP_CAPITAL_PREFIX = new Set([
  'Thành phố Hồ Chí Minh', 'Thành phố Cần Thơ', 'Thành phố Hải Phòng', 'Thành phố Huế', 'Thành phố Đà Nẵng',
]);
function normalizeUnitPrefix(place: string): string {
  if (KEEP_CAPITAL_PREFIX.has(place)) return place;
  return place.replace(UNIT_PREFIX_RE, (m) => m.charAt(0).toLowerCase() + m.slice(1));
}

export const ALL_ADMIN_PLACES: string[] = (() => {
  const set = new Set<string>();
  const add = (p: string) => set.add(normalizeUnitPrefix(p));
  SOUTHERN_PROVINCES.forEach(add);
  NORTH_CENTRAL_PROVINCES.forEach(add);
  Object.values(DISTRICTS_BY_PROVINCE).forEach(list => list.forEach(add));
  Object.values(DISTRICTS_NORTH_CENTRAL).forEach(list => list.forEach(add));
  COMMUNES_BEN_TRE.forEach(add);
  COMMUNES_CA_MAU.forEach(add);
  HAMLETS_BEN_TRE.forEach(add);
  HAMLETS_CA_MAU.forEach(add);
  MO_CAY_BAC_DISTRICT.forEach(add);
  MO_CAY_BAC_COMMUNES.forEach(add);
  MO_CAY_BAC_HAMLETS.forEach(add);
  MO_CAY_BAC_GEO.forEach(add);
  return [...set].sort((a, b) => b.length - a.length);
})();
