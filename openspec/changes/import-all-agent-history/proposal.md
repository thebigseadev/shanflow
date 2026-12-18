# Proposal: Đồng bộ toàn bộ dự án và lịch sử agent khi mở app

Trạng thái: **Chờ duyệt** · Ngày: 2026-12-16 · Nhánh dự kiến: `feat/import-all-agent-history`

## 1. Vấn đề

Đo trên máy dev (Windows 11): `~/.claude/projects/` có 4 thư mục dự án, ShanFlow 2.1.16 không hiện dự án nào cho tới khi người dùng bấm "Add folder" từng thư mục.

Code hiện tại (đã đọc):

- `src/main/history/session-import.ts:52` `importProjectSessions` và `:64` `importExternalSessions` chỉ quét **dự án đã có trong `projectStore`**. Không có bước nào liệt kê `~/.claude/projects/*`, `~/.codex/sessions/**` để tạo dự án mới.
- `src/main/session/project-admin.ts:122` `unknownFolder(cwd)` khi watcher thấy session ở thư mục lạ chỉ gọi `reconcileAll()` (đối chiếu worktree), không đề xuất thêm dự án.
- `src/main/transcript/location.ts:10` `encodeProjectDir` thay mọi ký tự ngoài `[a-zA-Z0-9]` bằng `-`. Phép này **mất thông tin**: `C:\Users\AnThanh\Dự án` thành `C--Users-AnThanh-D---n`. Không thể suy ngược tên thư mục ra đường dẫn thật; phải đọc trường `cwd` trong file `.jsonl` (đã xác nhận: dòng đầu có `"cwd":"D:\\Works"`).
- `src/main/history/transcripts.ts:113` bỏ qua session không có tiêu đề hoặc không có lượt hội thoại (`!info.hasContent || !title`). Đây là một ứng viên cho triệu chứng "session bị trắng"; chưa tái hiện được, xem §5.

## 2. Mục tiêu

1. Lần đầu mở app (hoặc lần đầu sau khi cập nhật lên bản có tính năng này): hỏi một lần "Tìm thấy N dự án, M phiên từ Claude Code / Codex. Đồng bộ vào ShanFlow?" với danh sách chọn/bỏ từng dự án.
2. Người dùng đồng ý: tạo dự án, import toàn bộ session (dùng lại `importProjectSessions` + `importExternalSessions`).
3. Mỗi lần mở app sau đó: quét nền, tự thêm dự án mới phát hiện (nếu người dùng bật "Tự đồng bộ"), không hỏi lại.
4. Dự án người dùng đã xóa khỏi ShanFlow không bị thêm lại.

## 3. Ngoài phạm vi

- Chuyển session Claude sang Codex (đã có tính năng fork, `src/main/session/cross-agent/`).
- Ghi hay sửa file `.jsonl` của Claude/Codex. Tính năng chỉ **đọc**.
- Đồng bộ giữa nhiều máy.
- Antigravity: `discoverLocal` hiện gắn với đường dẫn dự án; chỉ được import session khi dự án đã được tạo từ nguồn Claude/Codex. Không quét toàn cục agy ở bản này.

## 4. Phương án

| # | Phương án | Trước -> Sau | Cải tiến / Đánh đổi |
|---|---|---|---|
| 1 | **Hộp thoại đồng bộ một lần + quét nền mỗi lần mở** (đề xuất) | Thêm tay từng folder -> 1 lần bấm, sau đó tự động | Giống ChatGPT. Thêm 1 màn hình, 1 setting, 1 bảng "đã bỏ qua" |
| 2 | Tự thêm mọi thư mục, không hỏi | -> Sidebar có thể ngập thư mục rác (`/tmp`, thư mục đã xóa) | Ít UI hơn nhưng mất quyền kiểm soát; dễ bị chê |
| 3 | Chỉ thêm nút "Import all" trong Settings | -> Người dùng phải tự tìm | Ít code nhất, không giải quyết đúng yêu cầu "khi cài mới hỏi luôn" |

Đề xuất **phương án 1**.

## 5. Rủi ro và điểm cần xác nhận

- **Giấy phép**: repo theo PolyForm Strict 1.0.0. Chỉ được sửa code để **gửi PR ngược về ShanFlow**; không được phân phối bản build đã sửa. Kế hoạch này giả định đích cuối là PR tới `thebigseadev/shanflow` (README nói họ tự đưa vào app, không merge trực tiếp).
- **Repo công khai thiếu thư mục `test/`** dù `package.json` có `lint:arch` trỏ vào `test/unit/*.test.ts`. Ta phải tự thêm `vitest.config.ts` + `test/unit/`; script `lint:arch` có sẵn sẽ vẫn lỗi vì thiếu các file của tác giả, không thuộc phạm vi.
- **"Session bị trắng"**: cần bạn gửi 1 ảnh chụp hoặc mô tả: dự án hiện ra nhưng không có session, hay session có tên nhưng mở ra trống? Hai trường hợp có nguyên nhân khác nhau (lọc ở `transcripts.ts:113` vs đọc transcript). Kế hoạch có bước tái hiện riêng (T1) trước khi sửa.
- Quét `~/.claude/projects` trên máy nhiều lịch sử: có thể hàng nghìn file. Chỉ đọc **dòng có `cwd` đầu tiên** của file mới nhất mỗi thư mục, có trần `MAX_DIRS = 500`, `MAX_HEAD_BYTES = 64 KiB`.
- `npm run build` cần phiên desktop (chạy Electron); trên Windows chạy được, CI headless thì không.
