"""Nội dung mục 4 (các giai đoạn) của LoTrinh_PhatTrien_MazGeter.docx.

Đây là bản gốc để sửa. Sửa xong chạy: python docs/generate_roadmap.py
"""

RULES = [
    ("Đọc trước: ", "README.md, electron/main.ts, electron/types.ts, rồi đúng giai đoạn được giao."),
    ("Ranh giới các lớp: ", "Giao diện (src/) chỉ gọi qua window API khai báo trong electron/preload.ts. Mọi việc với file, mạng, tiến trình nằm ở electron/. Thêm chức năng thì sửa đủ bốn chỗ: electron/types.ts, src/types.ts, preload.ts, main.ts."),
    ("Mỗi lần một bước: ", "Sau mỗi bước chạy npm run typecheck, npm test (có từ bước 2.5.1) và mở app thử đúng tình huống."),
    ("Chỉ làm phần được giao: ", "Lỗi ngoài phạm vi thì ghi lại và báo. Không commit, push, phát hành khi chủ dự án chưa yêu cầu."),
    ("Mã lỗi G1 đến G27: ", "Xem chi tiết trong E:\\ProfileGit\\BaoCao_Loi_Va_LoHong_ProfileGit.docx, mục MazGeter."),
    ("Khi thử: ", "Dùng cổng và thư mục tạm riêng, không dùng %APPDATA%\\MazGeter thật. Chỉ tắt tiến trình do bài thử mở, theo PID."),
    ("Khi xong: ", "Sửa trang_thai trong docs/roadmap_phases.py, thêm dòng Changelog trong docs/generate_roadmap.py, chạy lại script. Chỉ ghi HOÀN THÀNH khi mọi mục Xong khi đã kiểm chứng."),
]

OVERVIEW = [
    ("1. Khung, lõi kép, cắt sóng âm", "HOÀN THÀNH", "Không", "App chạy được đủ chức năng chính (còn lỗi, sửa ở 2.5)"),
    ("2. Đóng gói Windows", "HOÀN THÀNH", "1", "v1.1.0 dạng cài đặt và dạng nén, có link trên cổng tải"),
    ("2.5. Vá an toàn và lỗi sai kết quả", "ĐÃ SỬA, CHỜ PHÁT HÀNH", "2", "v1.1.1, thay bản đang phát hành"),
    ("3A. Tự cập nhật yt-dlp", "TIẾP THEO", "2.5", "v1.2, tải lại được khi trang video đổi cách hoạt động"),
    ("3B. Nhận link từ trình duyệt", "CHƯA LÀM", "2.5", "v1.3, chuột phải trên link là gửi sang app"),
]

PHASES = [
    {
        "ten": "Giai đoạn 1 (MVP) — Khung AIO, lõi kép và bộ cắt sóng âm",
        "trang_thai": "HOÀN THÀNH",
        "muc_tieu": "Một app Windows tải được file, torrent, video, cắt đoạn âm thanh theo sóng âm và chuyển định dạng.",
        "file": "electron/main.ts, aria2Engine.ts, mediaEngine.ts, binResolver.ts, store.ts; src/components/TimelineTrimmer.tsx, AddTaskModal.tsx, TaskList.tsx, MediaToolsView.tsx, SettingsView.tsx.",
        "buoc": [
            ("Lõi tải kép: ", "aria2c qua JSON-RPC cho file, magnet, torrent; yt-dlp và FFmpeg cho trang video."),
            ("Quản lý tác vụ: ", "Hàng đợi, mở file và thư mục, công cụ chuyển đổi, tách nhạc, cắt video."),
            ("Cắt theo sóng âm: ", "Hiện sau khi phân tích link, kéo đầu và cuối, cuộn chuột phóng 1x đến 20x."),
            ("Vận hành: ", "Một phiên duy nhất, đóng cửa sổ là thoát, có icon riêng."),
        ],
        "tranh": ["Các chức năng trên chạy được nhưng còn lỗi đã xác nhận (G1, G2, G11). Đừng coi hành vi hiện tại là đúng khi viết test; làm theo Giai đoạn 2.5."],
    },
    {
        "ten": "Giai đoạn 2 — Đóng gói phát hành Windows",
        "trang_thai": "HOÀN THÀNH",
        "muc_tieu": "Người khác tải về là chạy, không phải cài Python, aria2 hay FFmpeg.",
        "file": "package.json (mục build), resources/bin/, release/.",
        "buoc": [
            ("Kèm sẵn công cụ: ", "aria2c.exe, yt-dlp.exe, ffmpeg.exe, ffprobe.exe trong resources/bin/, electron-builder chép vào bộ cài."),
            ("Hai dạng phát hành: ", "MazGeter-Setup-1.1.0.exe (NSIS) và MazGeter-1.1.0-win.zip, tạo bằng npm run dist:win."),
            ("Cổng tải: ", "Link bản Windows đã có trên mazdownloader.vercel.app."),
        ],
        "tranh": [
            "Bản v1.1.0 đang phát hành có lỗi G11. Khi có v1.1.1 phải đổi link trên cổng tải (MazDownloader/frontend/data/releases.ts) và ghi rõ nên cập nhật.",
            "Chưa có ghi nhận đã thử trên máy Windows sạch. Làm việc này ở bước 2.5.10.",
        ],
    },
    {
        "ten": "Giai đoạn 2.5 — Bản vá v1.1.1: an toàn và đúng kết quả",
        "trang_thai": "ĐÃ SỬA, CHỜ PHÁT HÀNH",
        "muc_tieu": "Không để trang web lạ điều khiển phần tải, không mất tác vụ, cắt ra đúng độ dài. Không thêm tính năng.",
        "dieu_kien": "Code đã sửa xong ngày 25/12/2026 và bộ cài 1.1.1 đã tạo trong release/. Còn lại của bước 2.5.10: thử bộ cài trên Windows sạch, thử cài đè lên 1.1.0, chủ dự án duyệt, đưa lên GitHub, đổi link cổng tải.",
        "file": "electron/aria2Engine.ts, mediaEngine.ts, main.ts, store.ts, binResolver.ts, src/components/SettingsView.tsx, AddTaskModal.tsx, MediaToolsView.tsx, Start-MazGeter.bat. Tạo mới: electron/lib/aria2Args.ts, electron/lib/trimArgs.ts, electron/lib/waveform.ts, electron/lib/atomicJson.ts, electron/lib/mediaArgs.ts, electron/lib/processUtils.ts, tests/.",
        "quyet_dinh": [
            ("Tách hàm dựng tham số ra khỏi lớp chạy tiến trình. ", "Hai lỗi nặng nhất (G1, G2) là lỗi sai tham số dòng lệnh. Hàm thuần nhận dữ liệu, trả mảng tham số thì test được mà không cần Electron."),
            ("Giữ đóng là thoát. ", "Lộ trình cũ đã chốt không chạy ngầm. Vì vậy xóa closeToTray khỏi cấu hình thay vì làm thêm khay hệ thống."),
        ],
        "buoc": [
            ("2.5.1 Cài vitest. ", "Thêm script npm test. Viết test thất bại trước cho G1, G2 rồi mới sửa."),
            ("2.5.2 Khóa cổng aria2 (G11). ", "Bỏ --rpc-allow-origin-all. Mỗi lần chạy: tìm cổng trống bằng net.createServer().listen(0, '127.0.0.1'), tạo mật khẩu randomBytes(32) dạng hex. Ghi rpc-secret vào file cấu hình tạm trong userData, truyền --conf-path, xóa file sau khi RPC trả lời. Cổng bị chiếm thì thử lại tối đa 3 lần."),
            ("2.5.3 Giới hạn luồng (G1). ", "split trong 1 đến 64; max-connection-per-server = Math.min(16, split). Áp ở ba nơi: lúc khởi động, lúc thêm tác vụ, lúc đọc cấu hình cũ. aria2 thoát trước khi sẵn sàng thì lấy dòng lỗi cuối và hiện trên giao diện kèm nút Thử lại."),
            ("2.5.4 Cắt đúng độ dài (G2, G3, G26). ", "parseTime() nhận giây, mm:ss, hh:mm:ss.mmm. buildTrimArgs() đặt -ss và -to trước -i. Kết thúc phải lớn hơn bắt đầu và không quá thời lượng thật (ffprobe). Có hai chế độ: Nhanh (-c copy, ghi chú có thể lệch vài giây) và Chính xác (mã hóa lại), mặc định Chính xác. Trùng tên thì thêm (1), (2); bỏ -y. Đoạn cắt khi tải có mốc trong tên file, vì trùng tên với bản đầy đủ thì yt-dlp bỏ qua mà vẫn báo xong."),
            ("2.5.5 Một phiên đúng cách (G9, G12). ", "Bản thứ hai gọi app.quit() ngay. Bản đầu nhận second-instance thì hiện và đưa cửa sổ lên trước. Phần đọc argv để lại cho Giai đoạn 3B. Bỏ ba dòng taskkill trong Start-MazGeter.bat."),
            ("2.5.6 Thoát an toàn (G10). ", "before-quit: chặn thoát một lần, dừng nhận tác vụ, chờ saveSession, gửi shutdown, chờ tiến trình thoát tối đa 3 giây, rồi mới kill đúng PID."),
            ("2.5.7 Hủy, tạm dừng, xếp hàng với yt-dlp (G7, G8, G17). ", "Lưu payload cùng tác vụ. Tạm dừng: tắt cả cây tiến trình bằng taskkill /PID <pid> /T /F và giữ .part; tiếp tục: chạy lại với --continue. Hàng đợi theo maxConcurrentDownloads. Truyền --limit-rate. Khi mở lại app, tác vụ dở hiện ở trạng thái Tạm dừng."),
            ("2.5.8 Sóng âm đúng vị trí (G5, G6). ", "waveform.ts nhận mẫu và số ô, chia theo floor(b*n/bars). Trả kèm decodedSeconds; phần chưa có dữ liệu vẽ màu xám và ghi Chưa quét. Phản hồi 200 cho yêu cầu Range thì hủy các yêu cầu còn lại, dùng một bản."),
            ("2.5.9 Lỗi nhỏ (G13, G14, G18, G25, G27, G4). ", "Bỏ --no-check-certificates; chỉ nhận http, https và thêm --; chỉnh âm lượng bằng bước FFmpeg riêng; ghi JSON qua file tạm kèm .bak; đường dẫn E:\\ProfileGit\\Enviroment chỉ dùng khi chưa đóng gói; phần trăm lấy từ -progress."),
            ("2.5.10 Phát hành. ", "Tăng lên 1.1.1, npm run dist:win, thử bộ cài trên máy ảo Windows sạch (Windows Sandbox là đủ), thử cài đè lên 1.1.0. Chủ dự án duyệt rồi mới đưa lên GitHub và đổi link."),
        ],
        "hop_dong": [
            "buildAria2Args({ port, confPath, sessionFile, settings }): string[]",
            "clampThreads(n: unknown): { split: number; perServer: number }      // perServer luôn trong 1..16",
            "buildTrimArgs({ input, output, start, end, mode: 'nhanh'|'chinh_xac', format, bitrate }): string[]",
            "",
            "// mazgeter-store.json, thêm:",
            "{ \"schemaVersion\": 2,",
            "  \"pendingMedia\": [{ \"id\": \"...\", \"payload\": {}, \"status\": \"paused|queued\", \"partPath\": \"...\", \"createdAt\": 0 }] }",
        ],
        "kiem_thu": [
            "clampThreads với 0, 1, 16, 17, 64, \"abc\", null. Chạy aria2c thật với tham số cho 64 luồng, phải sống quá 1,5 giây.",
            "RPC: yêu cầu có Origin lạ không được nhận header Access-Control-Allow-Origin; mật khẩu cũ mazgeter-rpc-secret bị từ chối.",
            "Tạo video 30 giây bằng FFmpeg testsrc, cắt 00:10 đến 00:15. Chế độ chính xác phải ra 5 giây, sai không quá 0,1.",
            "Ghi store bị ngắt giữa chừng (giả lập file dở): app mở lại bằng .bak.",
            "Bằng tay: tải một video, hủy giữa chừng, xem Task Manager không còn yt-dlp hay ffmpeg của app.",
        ],
        "xong_khi": [
            "Mọi test trên đều qua và typecheck sạch.",
            "Mở MazGeter hai lần khi đang tải: chỉ có một cửa sổ, việc tải không ngắt.",
            "Đặt 64 luồng, đóng mở lại, vẫn tải được file trực tiếp.",
            "Bộ cài 1.1.1 chạy trên Windows sạch: phân tích một link, tải một file, cắt một đoạn.",
        ],
        "tranh": [
            "Không truyền mật khẩu RPC trên dòng lệnh: chương trình khác đọc được dòng lệnh của tiến trình.",
            "Bỏ --rpc-allow-origin-all không ảnh hưởng app, vì lời gọi đi từ tiến trình chính chứ không từ trang.",
            "Mục 3 của tài liệu ghi 32 luồng. Đúng ra là tối đa 16 kết nối tới một máy chủ, dù chia bao nhiêu phần.",
        ],
        "ngoai": ["Đổi giao diện, thêm định dạng, tải phụ đề."],
    },
    {
        "ten": "Giai đoạn 3A — Tự cập nhật yt-dlp (v1.2)",
        "trang_thai": "TIẾP THEO",
        "muc_tieu": "Khi trang video đổi cách hoạt động, người dùng bấm một nút là tải lại được, không phải chờ bản MazGeter mới.",
        "dieu_kien": "Giai đoạn 2.5 xong.",
        "file": "electron/binResolver.ts, main.ts, preload.ts, types.ts, src/components/SettingsView.tsx. Tạo mới: electron/ytDlpUpdater.ts.",
        "quyet_dinh": [
            ("Để bản mới trong userData/bin. ", "Thư mục cài đặt có thể không ghi được, và gỡ cài đặt sẽ xóa sạch. Bản kèm theo app giữ nguyên để quay lại khi cần."),
            ("Không dùng yt-dlp -U. ", "Tự tải thì mới kiểm được mã băm, giữ bản cũ và hiện tiến độ."),
        ],
        "buoc": [
            ("3A.1 Thứ tự tìm. ", "resolveBinary('yt-dlp.exe') tìm trong userData/bin trước, rồi resources/bin, rồi đường dẫn dành cho máy phát triển. Các công cụ khác giữ như cũ."),
            ("3A.2 Kiểm bản mới. ", "Hỏi bản phát hành mới nhất của kho yt-dlp/yt-dlp trên GitHub. Tự kiểm tối đa một lần mỗi 24 giờ, lỗi mạng thì im lặng. So phiên bản theo dạng ngày năm.tháng.ngày, không so chuỗi."),
            ("3A.3 Tải và kiểm. ", "Tải yt-dlp.exe và SHA2-256SUMS cùng một bản phát hành vào yt-dlp.exe.new. Mã băm phải khớp. Chạy --version có hạn chờ 15 giây, phải trả đúng phiên bản."),
            ("3A.4 Thay thế. ", "Chờ các tác vụ yt-dlp xong, hoặc hỏi người dùng có tạm dừng không. Đổi bản cũ thành .old, bản mới thành tên thật. Lỗi ở bước nào cũng trả lại bản cũ."),
            ("3A.5 Giao diện. ", "Cài đặt hiện phiên bản đang dùng, nguồn (kèm app hay đã cập nhật), nút Kiểm tra, Cập nhật, Dùng lại bản kèm app. Khi yt-dlp báo lỗi phân tích, gợi ý cập nhật ngay trong thông báo lỗi."),
        ],
        "hop_dong": [
            "ipc 'ytdlp:check'   -> { current: string; latest: string; source: 'bundled'|'updated'; updateAvailable: boolean }",
            "ipc 'ytdlp:update'  -> { ok: true; version: string } | { ok: false; code: 'NETWORK'|'HASH'|'RUN_FAILED'|'BUSY'; message: string }",
            "ipc 'ytdlp:restore' -> { version: string }",
            "event 'ytdlp:progress' { percent: number }",
        ],
        "kiem_thu": [
            "Máy chủ giả trong test: mã băm sai, tải đứt giữa chừng, file không chạy được, mất mạng. Cả bốn trường hợp bản cũ vẫn dùng được.",
            "So phiên bản: 2026.9.5 nhỏ hơn 2026.10.1.",
        ],
        "xong_khi": [
            "Đặt một bản yt-dlp cũ vào userData/bin, bấm Cập nhật, phân tích link chạy với bản mới.",
            "Đang tải video mà bấm Cập nhật thì việc tải không hỏng.",
            "Bấm Dùng lại bản kèm app hoạt động khi không có mạng.",
        ],
        "tranh": [
            "Windows không cho ghi đè file exe đang chạy; phải đổi tên.",
            "Mã băm lấy cùng nơi với file chỉ chống tải hỏng. Luôn dùng HTTPS và cố định đúng tên kho.",
        ],
        "ngoai": ["Tự cập nhật chính MazGeter, cập nhật FFmpeg và aria2."],
    },
    {
        "ten": "Giai đoạn 3B — Nhận link từ trình duyệt (v1.3)",
        "trang_thai": "CHƯA LÀM",
        "muc_tieu": "Chuột phải vào link hoặc trang video trong Chrome, Edge, Cốc Cốc, chọn Tải bằng MazGeter, app mở ra với link điền sẵn.",
        "dieu_kien": "Bước 2.5.5 xong. Nếu chưa, mỗi lần bấm link sẽ tắt app đang tải.",
        "file": "electron/main.ts, preload.ts, src/App.tsx, src/components/AddTaskModal.tsx, package.json. Tạo mới: electron/lib/deepLink.ts, extension/ (manifest.json, background.js, icon).",
        "quyet_dinh": [
            ("Dùng liên kết mazgeter://, không mở thêm cổng mạng. ", "Cổng nội bộ chính là nguồn gốc lỗi G11. Liên kết thì trình duyệt tự hỏi người dùng và không cần khóa bí mật."),
            ("App luôn hỏi trước khi tải. ", "Bất kỳ trang web nào cũng gọi được mazgeter://. Vì vậy liên kết chỉ được điền sẵn ô nhập, không được tự tải, không được chọn thư mục hay tên file."),
        ],
        "buoc": [
            ("3B.1 Đọc liên kết. ", "parseDeepLink() chỉ nhận mazgeter://add với tham số url. Giải mã bằng URL và URLSearchParams. Chỉ http, https, magnet; dài tối đa 2.048 ký tự; có tham số lạ thì bỏ qua tham số đó."),
            ("3B.2 Đăng ký với Windows. ", "Khi đã đóng gói, gọi app.setAsDefaultProtocolClient('mazgeter'). Gỡ cài đặt phải xóa khóa đăng ký (thêm vào script NSIS)."),
            ("3B.3 Hai đường vào. ", "App chưa mở: đọc process.argv. App đang mở: đọc argv trong second-instance. Cửa sổ chưa sẵn sàng thì giữ trong hàng đợi, gửi khi giao diện báo ready."),
            ("3B.4 Giao diện. ", "Hiện form Thêm tác vụ với link điền sẵn và dòng Link gửi từ trình duyệt. Đang nhập dở thì hỏi trước khi thay."),
            ("3B.5 Tiện ích. ", "Manifest V3, quyền chỉ gồm contextMenus và activeTab. Menu cho link, video, âm thanh và trang. Bấm thì mở mazgeter://add?url=... bằng encodeURIComponent. Không đọc cookie, không gửi dữ liệu đi đâu."),
            ("3B.6 Hướng dẫn cài. ", "Trang hướng dẫn cài tiện ích dạng thư mục cho ba trình duyệt. Đưa lên cửa hàng là quyết định riêng của chủ dự án."),
        ],
        "hop_dong": [
            "mazgeter://add?url=<encodeURIComponent(link)>",
            "parseDeepLink(raw: string): { url: string } | null",
            "event 'deeplink:add' { url: string }        // main -> giao diện",
            "ipc   'renderer:ready'                      // giao diện -> main, xả hàng đợi",
        ],
        "kiem_thu": [
            "parseDeepLink với: file:///, javascript:, link có & và tiếng Việt, tham số dir=C:\\..., chuỗi 10.000 ký tự, dấu nháy kép.",
            "Bằng tay: app đóng, app mở, app đang tải; trên Chrome, Edge, Cốc Cốc.",
        ],
        "xong_khi": [
            "Cả ba trình duyệt gửi được link, app hiện form và chỉ tải khi người dùng bấm.",
            "Một trang HTML thử gọi mazgeter:// với tham số thư mục không tạo được tác vụ nào.",
            "Gỡ MazGeter xong, bấm link không còn mở chương trình.",
        ],
        "tranh": [
            "Trên Windows, liên kết đến dưới dạng tham số dòng lệnh. Không ghép nó vào bất kỳ lệnh nào khác.",
            "Video cần đăng nhập sẽ không tải được vì không gửi cookie. Đây là chủ ý, ghi rõ trong hướng dẫn.",
        ],
        "ngoai": ["Tự bắt mọi lượt tải của trình duyệt, gửi cookie, nút nổi trên trang."],
    },
]


def render(doc, heading, bullet, table):
    """In mục 4 vào file Word. heading(text), bullet(đậm, thường), table(cột, dòng) do generate_roadmap.py đưa vào."""
    from docx.shared import Pt

    def label(text):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(6)
        p.paragraph_format.space_after = Pt(2)
        p.paragraph_format.keep_with_next = True
        p.add_run(text).bold = True

    def code(lines):
        for line in lines:
            p = doc.add_paragraph()
            p.paragraph_format.space_before = p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.left_indent = Pt(14)
            r = p.add_run(line)
            r.font.name = "Consolas"
            r.font.size = Pt(8.5)

    def head(text):
        heading(text)
        doc.paragraphs[-1].paragraph_format.keep_with_next = True

    head("4.0. Cách dùng phần này (đọc trước khi làm)")
    for lead, body in RULES:
        bullet(lead, body)
    label("Trạng thái và thứ tự")
    table(["Giai đoạn", "Trạng thái", "Phụ thuộc", "Kết quả khi xong"], [list(row) for row in OVERVIEW])
    # Bảng nhỏ: giữ cả bảng trên một trang
    for row in doc.tables[-1].rows[:-1]:
        for cell in row.cells:
            for p in cell.paragraphs:
                p.paragraph_format.keep_with_next = True

    for ph in PHASES:
        head(f"{ph['ten']} [{ph['trang_thai']}]")
        bullet("Mục tiêu: ", ph["muc_tieu"])
        if ph.get("dieu_kien"):
            bullet("Điều kiện bắt đầu: ", ph["dieu_kien"])
        if ph.get("file"):
            bullet("File liên quan: ", ph["file"])
        steps = "Đã làm" if ph["trang_thai"] == "HOÀN THÀNH" else "Các bước, làm theo thứ tự"
        for key, title in (("quyet_dinh", "Quyết định đã chốt và lý do"), ("buoc", steps)):
            if ph.get(key):
                label(title)
                for lead, body in ph[key]:
                    bullet(lead, body)
        if ph.get("hop_dong"):
            label("Hợp đồng dữ liệu (giữ đúng tên trường)")
            code(ph["hop_dong"])
        for key, title in (
            ("kiem_thu", "Kiểm thử"),
            ("xong_khi", "Xong khi (phải đạt hết)"),
            ("tranh", "Bẫy cần tránh"),
            ("ngoai", "Không làm trong giai đoạn này"),
        ):
            if ph.get(key):
                label(title)
                for text in ph[key]:
                    bullet("", text)
