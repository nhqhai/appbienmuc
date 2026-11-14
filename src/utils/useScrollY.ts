import { useEffect, useState } from 'react';

/**
 * Trả về vị trí scroll dọc hiện tại của trang (window.scrollY),
 * được throttle bằng requestAnimationFrame để không gây giật khi scroll.
 */
export function useScrollY(): number {
  const [scrollY, setScrollY] = useState<number>(() =>
    typeof window !== 'undefined' ? window.scrollY : 0
  );

  useEffect(() => {
    let ticking = false;

    const measure = () => {
      setScrollY(window.scrollY);
      ticking = false;
    };

    const onScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(measure);
        ticking = true;
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    // Đo lần đầu (trường hợp trang mở sẵn ở vị trí scroll khác 0)
    measure();

    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return scrollY;
}

/**
 * Trả về khoảng cách (px) từ đáy khung nhìn (viewport) hiện tại
 * đến đáy thật sự của trang (document). Giá trị càng lớn nghĩa là
 * càng còn nhiều nội dung bị che phía dưới chưa cuộn tới.
 * Được throttle bằng requestAnimationFrame, cập nhật cả khi scroll và resize.
 */
export function useDistanceFromBottom(): number {
  const getDistance = () => {
    if (typeof window === 'undefined') return 0;
    const doc = document.documentElement;
    const docHeight = Math.max(doc.scrollHeight, document.body.scrollHeight);
    return docHeight - (window.scrollY + window.innerHeight);
  };

  const [distance, setDistance] = useState<number>(getDistance);

  useEffect(() => {
    let ticking = false;

    const measure = () => {
      setDistance(getDistance());
      ticking = false;
    };

    const onUpdate = () => {
      if (!ticking) {
        window.requestAnimationFrame(measure);
        ticking = true;
      }
    };

    window.addEventListener('scroll', onUpdate, { passive: true });
    window.addEventListener('resize', onUpdate);
    // Đo lần đầu, và đo lại sau khi layout ổn định (trường hợp danh sách dài ra do dữ liệu load sau)
    measure();
    const t = window.setTimeout(measure, 300);

    // ✅ Bắt cả trường hợp CHIỀU CAO TRANG đổi mà KHÔNG có sự kiện scroll/resize
    // nào xảy ra — ví dụ khi lọc/tìm kiếm làm danh sách rút ngắn lại ngay tại
    // chỗ đang đứng. Không có ResizeObserver thì nút "xuống cuối" có thể vẫn
    // hiện dù thực ra đã ở cuối trang (do state cũ chưa kịp cập nhật).
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => onUpdate());
      ro.observe(document.body);
    }

    return () => {
      window.removeEventListener('scroll', onUpdate);
      window.removeEventListener('resize', onUpdate);
      window.clearTimeout(t);
      ro?.disconnect();
    };
  }, []);

  return distance;
}
