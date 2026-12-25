# MazGeter

> An all-in-one download manager and media toolkit for Windows.

[![Release](https://img.shields.io/github/v/release/AkaiZed/MazGeter)](https://github.com/AkaiZed/MazGeter/releases/latest)
![Electron](https://img.shields.io/badge/Electron-35-47848F?logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Platform](https://img.shields.io/badge/Windows-x64-0078D6)

[English](#english) · [Tiếng Việt](#tiếng-việt)

## English

A multi-connection file, torrent, video and audio downloader for Windows, with local tools to trim and convert media. The interface is in Vietnamese.

### Download

Get it from the **[Releases page](https://github.com/AkaiZed/MazGeter/releases/latest)**. These builds include aria2c, yt-dlp, FFmpeg and FFprobe, so nothing else needs installing.

| File | Choose it for |
| --- | --- |
| `MazGeter-Setup-1.1.0.exe` | A normal install with shortcuts and an uninstaller |
| `MazGeter-1.1.0-win.zip` | A portable copy you extract and run |

### Features

**Files and torrents**, powered by `aria2c`
- HTTP, HTTPS and FTP with up to 16 connections per server
- Magnet links and `.torrent` files
- Pause, resume and saved sessions

**Video and audio**, powered by `yt-dlp`
- MP4, MKV, MP3, M4A and WAV output
- Playlist support; quality depends on the source

**Waveform trimmer**
- Shows the real waveform, making silences easy to spot when splitting sentences for listening practice
- Drag start and end markers with 0.1-second precision
- Zoom the timeline up to 20x and preview before trimming

**Media Tools**, powered by `ffmpeg`
- Convert formats, extract audio and trim video offline

MazGeter runs directly on your PC with no intermediary server.

### Development

```powershell
npm install
npm run dev          # development
npm run typecheck    # type checking
npm test             # automated tests
npm run dist:win     # build the installer and zip into release/
```

> [!IMPORTANT]
> Executables are not tracked by Git. When running from source, put `aria2c.exe`, `yt-dlp.exe`, `ffmpeg.exe` and `ffprobe.exe` in `resources/bin/` or on your `PATH`. To bundle them with a release, they must be in `resources/bin/`.

```text
electron/          Main process; controls aria2c, yt-dlp and FFmpeg
src/components/    React interface
resources/         Icons and the executables folder
```

Project roadmap (Vietnamese): [LoTrinh_PhatTrien_MazGeter.docx](./LoTrinh_PhatTrien_MazGeter.docx)

### Responsible use

Only download content you have the right to use, and follow the source platform's terms.

### Built with

[aria2](https://github.com/aria2/aria2) · [yt-dlp](https://github.com/yt-dlp/yt-dlp) · [FFmpeg](https://ffmpeg.org)

---

## Tiếng Việt

Trình tải file đa luồng, torrent, video và âm thanh cho Windows, kèm công cụ cắt và chuyển đổi media ngay trên máy.

### Tải về

Tải tại **[trang Releases](https://github.com/AkaiZed/MazGeter/releases/latest)**. Các bản này có sẵn aria2c, yt-dlp, FFmpeg và FFprobe, không cần cài thêm.

| File | Dùng khi |
| --- | --- |
| `MazGeter-Setup-1.1.0.exe` | Muốn cài đặt, có shortcut và trình gỡ cài đặt |
| `MazGeter-1.1.0-win.zip` | Muốn giải nén và chạy ngay |

### Tính năng

**Tải file và torrent**, dùng `aria2c`
- HTTP, HTTPS, FTP với tối đa 16 kết nối mỗi máy chủ
- Magnet link và file `.torrent`
- Tạm dừng, tiếp tục và lưu phiên tải

**Tải video và âm thanh**, dùng `yt-dlp`
- Xuất MP4, MKV, MP3, M4A, WAV
- Hỗ trợ playlist; chất lượng tùy theo nguồn

**Cắt theo sóng âm**
- Hiển thị sóng âm thật, dễ thấy khoảng lặng để tách câu khi luyện nghe
- Kéo mốc đầu và cuối với độ chính xác 0,1 giây
- Phóng to trục thời gian tới 20 lần và nghe thử trước khi cắt

**Media Tools**, dùng `ffmpeg`
- Chuyển đổi định dạng, tách âm thanh và cắt video ngoại tuyến

MazGeter chạy trực tiếp trên máy và không cần máy chủ trung gian.

### Phát triển

```powershell
npm install
npm run dev          # chạy thử
npm run typecheck    # kiểm tra kiểu
npm test             # automated tests
npm run dist:win     # đóng gói bản cài đặt và bản zip vào release/
```

> [!IMPORTANT]
> Git không theo dõi các file thực thi. Khi chạy từ mã nguồn, hãy đặt `aria2c.exe`, `yt-dlp.exe`, `ffmpeg.exe` và `ffprobe.exe` vào `resources/bin/` hoặc thêm chúng vào `PATH`. Để đóng gói kèm bản phát hành, chúng phải nằm trong `resources/bin/`.

```text
electron/          Tiến trình chính, điều khiển aria2c, yt-dlp và FFmpeg
src/components/    Giao diện React
resources/         Icon và thư mục chứa file thực thi
```

Lộ trình dự án: [LoTrinh_PhatTrien_MazGeter.docx](./LoTrinh_PhatTrien_MazGeter.docx)

### Lưu ý

Chỉ tải nội dung mà bạn có quyền sử dụng và tuân thủ điều khoản của nền tảng nguồn.

### Dự án sử dụng

[aria2](https://github.com/aria2/aria2) · [yt-dlp](https://github.com/yt-dlp/yt-dlp) · [FFmpeg](https://ffmpeg.org)
