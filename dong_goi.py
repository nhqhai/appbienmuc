#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Đóng gói app thành 1 file .exe (chạy trên Windows có Python 3 + Node.js 20).
Kết quả: App_exe\\AppBienMuc_Mini.exe — copy sang máy khách, nhấp đúp là chạy, không cần mạng."""
import os, sys, shutil, subprocess

BASE = os.path.dirname(os.path.abspath(__file__))
EXE_NAME = "AppBienMuc_Mini"
SHELL = os.name == 'nt'


def run(cmd, **kw):
    print('  >', cmd if isinstance(cmd, str) else ' '.join(cmd))
    return subprocess.run(cmd, cwd=BASE, shell=isinstance(cmd, str), **kw).returncode == 0


def main():
    print('=' * 66, '\n   ĐÓNG GÓI PHẦN MỀM TẠO BIÊN MỤC THÀNH FILE .EXE\n', '=' * 66, sep='')
    if not shutil.which('npm'):
        sys.exit('[LỖI] Chưa cài Node.js (https://nodejs.org, bản 20 trở lên).')

    print('\n[1/3] Build giao diện web...')
    shutil.rmtree(os.path.join(BASE, 'dist'), ignore_errors=True)
    if not os.path.isdir(os.path.join(BASE, 'node_modules')):
        if not run('npm ci'):
            sys.exit('[LỖI] npm ci thất bại.')
    if not run('npm run build') or not os.path.exists(os.path.join(BASE, 'dist', 'index.html')):
        sys.exit('[LỖI] Build giao diện thất bại.')

    print('\n[2/3] Kiểm tra PyInstaller...')
    try:
        import PyInstaller  # noqa: F401
    except ImportError:
        if not run([sys.executable, '-m', 'pip', 'install', 'pyinstaller']):
            sys.exit('[LỖI] Không cài được PyInstaller.')

    print('\n[3/3] Đóng gói .exe (1–2 phút)...')
    out = os.path.join(BASE, 'App_exe')
    os.makedirs(out, exist_ok=True)
    sep = ';' if SHELL else ':'
    cmd = [sys.executable, '-m', 'PyInstaller', '--noconfirm', '--clean', '--onefile', '--windowed',
           '--name', EXE_NAME, '--distpath', out, '--workpath', os.path.join(BASE, 'build'),
           '--specpath', os.path.join(BASE, 'build'),
           '--add-data', f"{os.path.join(BASE, 'dist')}{sep}dist",
           os.path.join(BASE, 'run_app.py')]
    if not run(cmd):
        sys.exit('[LỖI] PyInstaller thất bại.')

    exe = os.path.join(out, EXE_NAME + ('.exe' if SHELL else ''))
    print('\n' + '=' * 66)
    print('  XONG!  File thành phẩm:', exe)
    print('  Copy đúng 1 file này sang máy khách (Windows 10/11, không cần mạng).')
    print('=' * 66)


if __name__ == '__main__':
    main()
