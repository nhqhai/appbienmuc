#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
================================================================================
   PHẦN MỀM TẠO BIÊN MỤC VĂN BẢN, TÀI LIỆU — bản chạy OFFLINE trên Windows
   Tác giả: nhqhai@gmail.com - 0345.1001.93
================================================================================
   Cách hoạt động (không cần Internet, không cần cài thêm gì):
   1. Chạy một máy chủ web nhỏ ngay trong máy (127.0.0.1) phục vụ thư mục "dist"
      đã được nhúng sẵn trong file .exe.
   2. Mở Microsoft Edge (hoặc Chrome) ở chế độ --app: không thanh địa chỉ, không tab,
      trông như một phần mềm riêng. Edge có sẵn trên Windows 10/11.
   3. Dữ liệu người dùng (localStorage) nằm ở %LOCALAPPDATA%\\App_Tao_Bien_Muc,
      dùng cổng CỐ ĐỊNH nên tắt/mở lại vẫn còn nguyên dữ liệu.

   Chạy thử bằng Python:  python run_app.py          (cần thư mục dist đã build)
   Chỉ chạy máy chủ:      python run_app.py --server-only
================================================================================
"""
import os
import sys
import time
import socket
import threading
import mimetypes
import http.server

APP_TITLE = "Phần mềm tạo biên mục - Mini"
FIXED_PORT = 47895           # Giữ nguyên cổng => giữ nguyên "địa chỉ gốc" => giữ dữ liệu giữa các lần mở.
DATA_DIRNAME = "App_Tao_Bien_Muc"

mimetypes.init()
for _ext, _type in (('.js', 'application/javascript'), ('.mjs', 'application/javascript'),
                    ('.css', 'text/css'), ('.html', 'text/html'), ('.svg', 'image/svg+xml'),
                    ('.json', 'application/json'), ('.webp', 'image/webp'), ('.wasm', 'application/wasm')):
    mimetypes.add_type(_type, _ext)


def message_box(text, title=APP_TITLE):
    """Hiện hộp thoại báo lỗi (exe chạy không có cửa sổ console nên không dùng print/input)."""
    try:
        if sys.platform == 'win32':
            import ctypes
            ctypes.windll.user32.MessageBoxW(0, text, title, 0x10)
            return
    except Exception:
        pass
    print(text)


def find_dist_dir():
    """Tìm thư mục dist (có index.html) — cả khi chạy bằng .exe lẫn bằng python."""
    candidates = []
    if getattr(sys, 'frozen', False):
        meipass = getattr(sys, '_MEIPASS', '')
        if meipass:
            candidates += [os.path.join(meipass, 'dist'), meipass]
        exe_dir = os.path.dirname(os.path.abspath(sys.executable))
        candidates += [os.path.join(exe_dir, 'dist'), exe_dir]
    script_dir = os.path.dirname(os.path.abspath(__file__))
    candidates += [os.path.join(script_dir, 'dist'), script_dir, os.path.join(os.getcwd(), 'dist')]
    for c in candidates:
        if c and os.path.exists(os.path.join(c, 'index.html')):
            return os.path.abspath(c)
    return None


def get_data_dir():
    """Thư mục dữ liệu CỐ ĐỊNH (không nằm trong thư mục tạm _MEIPASS đổi mới mỗi lần chạy)."""
    base = os.environ.get('LOCALAPPDATA') or os.environ.get('APPDATA') or os.path.expanduser('~')
    path = os.path.join(base, DATA_DIRNAME, 'webview_data')
    try:
        os.makedirs(path, exist_ok=True)
    except Exception:
        path = os.path.join(os.path.expanduser('~'), '.app_tao_bien_muc_data')
        os.makedirs(path, exist_ok=True)
    return path


def port_in_use(port):
    try:
        with socket.create_connection(('127.0.0.1', port), timeout=0.3):
            return True
    except OSError:
        return False


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, directory=None, **kwargs):
        super().__init__(*args, directory=directory, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate')
        super().end_headers()

    def log_message(self, *args):
        pass


def start_server(dist_dir):
    """Trả về cổng đang phục vụ. Nếu cổng cố định đã có một bản app khác đang chạy
    thì dùng lại luôn (không tạo cổng ngẫu nhiên, để không bị mất dữ liệu do đổi địa chỉ gốc)."""
    if port_in_use(FIXED_PORT):
        return FIXED_PORT, False

    def make_handler(*a, **kw):
        return Handler(*a, directory=dist_dir, **kw)

    try:
        server = http.server.ThreadingHTTPServer(('127.0.0.1', FIXED_PORT), make_handler)
        port = FIXED_PORT
    except OSError:
        # Cổng bị chương trình khác chiếm (rất hiếm): đành dùng cổng tạm, dữ liệu sẽ ở "địa chỉ" khác.
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), make_handler)
        port = server.server_address[1]
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return port, True


def find_browser():
    """Tìm Edge (ưu tiên) hoặc Chrome thật trên máy."""
    if sys.platform != 'win32':
        import shutil
        for name in ('microsoft-edge', 'google-chrome', 'chromium-browser', 'chromium'):
            p = shutil.which(name)
            if p:
                return p
        return None
    pf = os.environ.get('ProgramFiles', r'C:\Program Files')
    pf86 = os.environ.get('ProgramFiles(x86)', r'C:\Program Files (x86)')
    la = os.environ.get('LOCALAPPDATA', '')
    cands = [
        os.path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        os.path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        os.path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        os.path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ]
    if la:
        cands.append(os.path.join(la, 'Google', 'Chrome', 'Application', 'chrome.exe'))
    for p in cands:
        if os.path.exists(p):
            return p
    try:
        import winreg
        for hive in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
            for exe in ('msedge.exe', 'chrome.exe'):
                try:
                    with winreg.OpenKey(hive, r'SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\\' + exe) as k:
                        v, _ = winreg.QueryValueEx(k, None)
                        if v and os.path.exists(v):
                            return v
                except OSError:
                    continue
    except ImportError:
        pass
    return None


def launch_app_window(browser, url, data_dir):
    import subprocess
    profile = os.path.join(data_dir, 'browser_profile')
    os.makedirs(profile, exist_ok=True)
    args = [
        browser, f'--app={url}', f'--user-data-dir={profile}', '--window-size=1380,850',
        '--no-first-run', '--no-default-browser-check', '--lang=vi',
        '--disable-features=Translate,TranslateUI', '--disable-translate',
    ]
    flags = getattr(subprocess, 'CREATE_NO_WINDOW', 0) if sys.platform == 'win32' else 0
    subprocess.Popen(args, creationflags=flags).wait()   # giữ máy chủ sống tới khi đóng cửa sổ


def main():
    dist_dir = find_dist_dir()
    if not dist_dir:
        message_box("Không tìm thấy giao diện (thư mục dist/index.html).\n"
                    "Nếu chạy bằng Python, hãy build trước: npm run build.")
        sys.exit(1)

    port, owns_server = start_server(dist_dir)
    url = f'http://127.0.0.1:{port}/index.html'

    if '--server-only' in sys.argv:
        print('Server:', url)
        while True:
            time.sleep(1)

    browser = find_browser()
    if browser:
        try:
            launch_app_window(browser, url, get_data_dir())
            return
        except Exception as e:
            print('Không mở được Edge/Chrome:', e)

    # Dự phòng: trình duyệt mặc định của hệ thống (có thanh địa chỉ), giữ máy chủ sống.
    import webbrowser
    webbrowser.open(url)
    if owns_server:
        message_box("Không tìm thấy Microsoft Edge / Google Chrome nên app mở bằng trình duyệt mặc định.\n"
                    "Hãy GIỮ cửa sổ này mở trong lúc dùng; bấm OK khi muốn thoát app.", APP_TITLE)


if __name__ == '__main__':
    main()
