/**
 * Bổ sung địa danh cho các tỉnh/thành miền Bắc + Bắc Trung Bộ (theo đơn vị hành chính TRƯỚC sáp nhập 2025).
 * Gồm đủ các tỉnh/thành còn thiếu để cùng với SOUTHERN_PROVINCES tạo thành đủ 63 tỉnh/thành,
 * kèm thành phố/thị xã/huyện tiêu biểu của từng tỉnh.
 */
export const NORTH_CENTRAL_PROVINCES: string[] = [
  'Hà Nội', 'Thủ đô Hà Nội', 'Hải Phòng', 'Thành phố Hải Phòng',
  'Hà Giang', 'Cao Bằng', 'Bắc Kạn', 'Tuyên Quang', 'Lào Cai', 'Điện Biên',
  'Lai Châu', 'Sơn La', 'Yên Bái', 'Hòa Bình', 'Thái Nguyên', 'Lạng Sơn',
  'Quảng Ninh', 'Bắc Giang', 'Phú Thọ', 'Vĩnh Phúc', 'Bắc Ninh', 'Hải Dương',
  'Hưng Yên', 'Thái Bình', 'Hà Nam', 'Nam Định', 'Ninh Bình',
  'Thanh Hóa', 'Nghệ An', 'Hà Tĩnh', 'Quảng Bình', 'Quảng Trị',
  'Thừa Thiên Huế', 'Thừa Thiên - Huế',
];

export const DISTRICTS_NORTH_CENTRAL: Record<string, string[]> = {
  'Hà Nội': [
    'Ba Đình', 'Hoàn Kiếm', 'Tây Hồ', 'Long Biên', 'Cầu Giấy', 'Đống Đa', 'Hai Bà Trưng',
    'Hoàng Mai', 'Thanh Xuân', 'Nam Từ Liêm', 'Bắc Từ Liêm', 'Hà Đông', 'Sơn Tây',
    'Ba Vì', 'Phúc Thọ', 'Đan Phượng', 'Hoài Đức', 'Quốc Oai', 'Thạch Thất', 'Chương Mỹ',
    'Thanh Oai', 'Thường Tín', 'Phú Xuyên', 'Ứng Hòa', 'Mỹ Đức', 'Gia Lâm', 'Đông Anh',
    'Sóc Sơn', 'Thanh Trì', 'Mê Linh',
  ],
  'Hải Phòng': [
    'Hồng Bàng', 'Ngô Quyền', 'Lê Chân', 'Hải An', 'Kiến An', 'Đồ Sơn', 'Dương Kinh',
    'Thủy Nguyên', 'An Dương', 'An Lão', 'Kiến Thụy', 'Tiên Lãng', 'Vĩnh Bảo', 'Cát Hải', 'Bạch Long Vĩ',
  ],
  'Hà Giang': ['Đồng Văn', 'Mèo Vạc', 'Yên Minh', 'Quản Bạ', 'Vị Xuyên', 'Bắc Mê', 'Hoàng Su Phì', 'Xín Mần', 'Bắc Quang', 'Quang Bình'],
  'Cao Bằng': ['Bảo Lâm', 'Bảo Lạc', 'Hà Quảng', 'Trùng Khánh', 'Hạ Lang', 'Quảng Hòa', 'Hòa An', 'Nguyên Bình', 'Thạch An'],
  'Bắc Kạn': ['Pác Nặm', 'Ba Bể', 'Ngân Sơn', 'Bạch Thông', 'Chợ Đồn', 'Chợ Mới', 'Na Rì'],
  'Tuyên Quang': ['Lâm Bình', 'Na Hang', 'Chiêm Hóa', 'Hàm Yên', 'Yên Sơn', 'Sơn Dương'],
  'Lào Cai': ['Sa Pa', 'Bát Xát', 'Mường Khương', 'Si Ma Cai', 'Bắc Hà', 'Bảo Thắng', 'Bảo Yên', 'Văn Bàn'],
  'Điện Biên': ['Điện Biên Phủ', 'Mường Lay', 'Mường Nhé', 'Mường Chà', 'Tủa Chùa', 'Tuần Giáo', 'Điện Biên Đông', 'Mường Ảng', 'Nậm Pồ'],
  'Lai Châu': ['Tam Đường', 'Mường Tè', 'Sìn Hồ', 'Phong Thổ', 'Than Uyên', 'Tân Uyên', 'Nậm Nhùn'],
  'Sơn La': ['Quỳnh Nhai', 'Thuận Châu', 'Mường La', 'Bắc Yên', 'Phù Yên', 'Mộc Châu', 'Yên Châu', 'Mai Sơn', 'Sông Mã', 'Sốp Cộp', 'Vân Hồ'],
  'Yên Bái': ['Nghĩa Lộ', 'Lục Yên', 'Văn Yên', 'Mù Cang Chải', 'Trấn Yên', 'Trạm Tấu', 'Văn Chấn', 'Yên Bình'],
  'Hòa Bình': ['Đà Bắc', 'Lương Sơn', 'Kim Bôi', 'Cao Phong', 'Tân Lạc', 'Mai Châu', 'Lạc Sơn', 'Yên Thủy', 'Lạc Thủy'],
  'Thái Nguyên': ['Sông Công', 'Phổ Yên', 'Định Hóa', 'Phú Lương', 'Võ Nhai', 'Đại Từ', 'Đồng Hỷ', 'Phú Bình'],
  'Lạng Sơn': ['Tràng Định', 'Bình Gia', 'Văn Lãng', 'Cao Lộc', 'Văn Quan', 'Bắc Sơn', 'Hữu Lũng', 'Chi Lăng', 'Lộc Bình', 'Đình Lập'],
  'Quảng Ninh': ['Hạ Long', 'Móng Cái', 'Cẩm Phả', 'Uông Bí', 'Quảng Yên', 'Đông Triều', 'Bình Liêu', 'Tiên Yên', 'Đầm Hà', 'Hải Hà', 'Ba Chẽ', 'Vân Đồn', 'Hoành Bồ', 'Cô Tô'],
  'Bắc Giang': ['Việt Yên', 'Hiệp Hòa', 'Yên Dũng', 'Tân Yên', 'Lạng Giang', 'Lục Nam', 'Lục Ngạn', 'Sơn Động', 'Yên Thế'],
  'Phú Thọ': ['Việt Trì', 'Đoan Hùng', 'Hạ Hòa', 'Thanh Ba', 'Phù Ninh', 'Yên Lập', 'Cẩm Khê', 'Tam Nông', 'Lâm Thao', 'Thanh Sơn', 'Thanh Thủy', 'Tân Sơn'],
  'Vĩnh Phúc': ['Vĩnh Yên', 'Phúc Yên', 'Lập Thạch', 'Tam Dương', 'Tam Đảo', 'Bình Xuyên', 'Yên Lạc', 'Vĩnh Tường', 'Sông Lô'],
  'Bắc Ninh': ['Từ Sơn', 'Yên Phong', 'Quế Võ', 'Tiên Du', 'Thuận Thành', 'Gia Bình', 'Lương Tài'],
  'Hải Dương': ['Chí Linh', 'Kinh Môn', 'Nam Sách', 'Thanh Hà', 'Kim Thành', 'Gia Lộc', 'Tứ Kỳ', 'Cẩm Giàng', 'Bình Giang', 'Thanh Miện', 'Ninh Giang'],
  'Hưng Yên': ['Mỹ Hào', 'Văn Lâm', 'Văn Giang', 'Yên Mỹ', 'Khoái Châu', 'Ân Thi', 'Kim Động', 'Tiên Lữ', 'Phù Cừ'],
  'Thái Bình': ['Quỳnh Phụ', 'Hưng Hà', 'Đông Hưng', 'Thái Thụy', 'Tiền Hải', 'Kiến Xương', 'Vũ Thư'],
  'Hà Nam': ['Phủ Lý', 'Duy Tiên', 'Kim Bảng', 'Thanh Liêm', 'Bình Lục', 'Lý Nhân'],
  'Nam Định': ['Vụ Bản', 'Mỹ Lộc', 'Ý Yên', 'Nghĩa Hưng', 'Nam Trực', 'Trực Ninh', 'Xuân Trường', 'Giao Thủy', 'Hải Hậu'],
  'Ninh Bình': ['Tam Điệp', 'Nho Quan', 'Gia Viễn', 'Hoa Lư', 'Yên Khánh', 'Kim Sơn', 'Yên Mô'],
  'Thanh Hóa': [
    'Bỉm Sơn', 'Sầm Sơn', 'Nghi Sơn', 'Mường Lát', 'Quan Hóa', 'Bá Thước', 'Quan Sơn', 'Lang Chánh',
    'Ngọc Lặc', 'Cẩm Thủy', 'Thạch Thành', 'Hà Trung', 'Vĩnh Lộc', 'Yên Định', 'Thọ Xuân', 'Thường Xuân',
    'Triệu Sơn', 'Thiệu Hóa', 'Hoằng Hóa', 'Hậu Lộc', 'Nga Sơn', 'Như Xuân', 'Như Thanh', 'Nông Cống',
    'Đông Sơn', 'Quảng Xương', 'Tĩnh Gia',
  ],
  'Nghệ An': [
    'Thành phố Vinh', 'Cửa Lò', 'Thái Hòa', 'Hoàng Mai', 'Quế Phong', 'Quỳ Châu', 'Kỳ Sơn', 'Tương Dương',
    'Nghĩa Đàn', 'Quỳ Hợp', 'Quỳnh Lưu', 'Con Cuông', 'Tân Kỳ', 'Anh Sơn', 'Diễn Châu', 'Yên Thành',
    'Đô Lương', 'Thanh Chương', 'Nghi Lộc', 'Nam Đàn', 'Hưng Nguyên',
  ],
  'Hà Tĩnh': ['Hồng Lĩnh', 'Kỳ Anh', 'Hương Sơn', 'Đức Thọ', 'Vũ Quang', 'Nghi Xuân', 'Can Lộc', 'Hương Khê', 'Thạch Hà', 'Cẩm Xuyên', 'Lộc Hà'],
  'Quảng Bình': ['Đồng Hới', 'Ba Đồn', 'Minh Hóa', 'Tuyên Hóa', 'Quảng Trạch', 'Bố Trạch', 'Quảng Ninh', 'Lệ Thủy'],
  'Quảng Trị': ['Đông Hà', 'Vĩnh Linh', 'Gio Linh', 'Cam Lộ', 'Triệu Phong', 'Hải Lăng', 'Hướng Hóa', 'Đakrông', 'Cồn Cỏ'],
  'Thừa Thiên Huế': ['Phong Điền', 'Quảng Điền', 'Phú Vang', 'Hương Thủy', 'Hương Trà', 'Phú Lộc', 'A Lưới', 'Nam Đông', 'Thuận Hóa', 'Phú Xuân'],
};
