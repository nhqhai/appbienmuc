/**
 * inputFocus — xử lý hành vi khi 1 ô nhập liệu NHẬN FOCUS.
 *
 * Trước đây mọi ô số đều gọi `e.target.select()` trong onFocus → click chuột vào
 * giữa ô cũng bị BÔI ĐEN TOÀN BỘ nội dung, gõ 1 phím là mất sạch số cũ, muốn sửa
 * 1 ký tự phải click thêm lần nữa.
 *
 * Quy tắc mới:
 *  - Focus do CLICK CHUỘT  → giữ nguyên con trỏ ngay chỗ vừa bấm (không select).
 *  - Focus do BÀN PHÍM (Tab/Enter/chuyển ô bằng code) → vẫn bôi đen toàn bộ để
 *    gõ đè nhanh như cũ (giữ nguyên luồng nhập liệu tốc độ cao).
 *
 * Cách nhận biết: ghi lại phần tử vừa được pointerdown (chuột/cảm ứng/bút) kèm
 * mốc thời gian; nếu ô sắp focus CHÍNH LÀ phần tử đó và mới xảy ra trong vòng
 * 700ms thì coi như focus bằng chuột.
 */

let lastPointerTarget: EventTarget | null = null;
let lastPointerTime = 0;

if (typeof document !== 'undefined') {
  document.addEventListener(
    'pointerdown',
    (e) => {
      lastPointerTarget = e.target;
      lastPointerTime = Date.now();
    },
    true, // capture: chạy trước mọi handler khác, kể cả handler có stopPropagation
  );
}

/** true nếu focus hiện tại của `el` đến từ một cú click chuột (không phải Tab/Enter). */
export function isPointerFocus(el: Element): boolean {
  return lastPointerTarget === el && Date.now() - lastPointerTime < 700;
}

/**
 * Bôi đen toàn bộ nội dung CHỈ KHI focus không phải do click chuột.
 * Trả về true nếu đã select (tiện cho nơi cần biết).
 */
export function selectAllIfKeyboardFocus(
  el: HTMLInputElement | HTMLTextAreaElement | null | undefined,
): boolean {
  if (!el) return false;
  if (isPointerFocus(el)) return false; // click chuột → để con trỏ đúng chỗ bấm
  try {
    el.select();
  } catch {
    /* một số input type không hỗ trợ select() — bỏ qua */
  }
  return true;
}

/**
 * Bôi đen toàn bộ nội dung MỌI LẦN focus, kể cả khi vừa click chuột vào ô.
 *
 * Dùng cho các ô SỐ NGẮN mà người dùng gần như luôn muốn GÕ ĐÈ toàn bộ chứ
 * không sửa từng ký tự: Ngày / Tháng / Năm, Tờ số (trang đầu — trang cuối)…
 * Ngược lại với `selectAllIfKeyboardFocus`, hàm này KHÔNG phân biệt click hay
 * Tab/Enter — luôn select hết, vì bản chất các ô này chỉ có 1-2 chữ số nên
 * "click để đặt con trỏ giữa số" gần như không có tác dụng thực tế, còn
 * "click để gõ đè nhanh" thì cần thiết liên tục khi nhập một mạch nhiều dòng.
 *
 * Trình duyệt gọi `focus` TRƯỚC khi xử lý xong click chuột (đặt vị trí con
 * trỏ), nên phải hoãn việc select() sang microtask kế tiếp — nếu không thao
 * tác đặt con trỏ của trình duyệt sẽ chạy SAU và huỷ mất phần đã bôi đen.
 */
export function forceSelectAllOnFocus(
  el: HTMLInputElement | HTMLTextAreaElement | null | undefined,
): void {
  if (!el) return;
  requestAnimationFrame(() => {
    try {
      // đảm bảo ô vẫn đang được focus (người dùng có thể đã chuyển đi rất nhanh)
      if (document.activeElement === el) el.select();
    } catch {
      /* bỏ qua nếu input type không hỗ trợ select() */
    }
  });
}
