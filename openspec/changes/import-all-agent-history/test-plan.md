# Test plan: import-all-agent-history

Công cụ: `vitest` 4.1 (đã có trong devDependencies), `fast-check` cho property test, `@playwright/test` + Electron cho E2E. Repo công khai không có thư mục `test/`, nên thêm `vitest.config.ts` và `test/unit/history-sync/`.

Nguyên tắc: chỉ giả lập thư mục `~/.claude` và `~/.codex` bằng thư mục tạm thật (`fs.mkdtemp`) và biến `CLAUDE_CONFIG_DIR`, `CODEX_HOME` (code đã đọc 2 biến này: `transcript/location.ts:6`, `codex/rollout-watch.ts:14`). Không mock hàm đang test. Dữ liệu giả bằng UUID ngẫu nhiên và đường dẫn tạm, không dùng dữ liệu thật của máy.

## 1. Unit: `claude-cwd.ts`

| ID | Đầu vào | Kỳ vọng |
|---|---|---|
| U1 | Dòng 1 `queue-operation` không có cwd, dòng 3 có `"cwd":"D:\\Works"` | `D:\Works` |
| U2 | File rỗng | `undefined` |
| U3 | Dòng JSON hỏng xen giữa | bỏ dòng hỏng, vẫn lấy được cwd |
| U4 | cwd nằm sau 64 KiB | `undefined` (đúng trần) |
| U5 | cwd chứa Unicode `C:\Users\AnThanh\Dự án` | trả nguyên Unicode |
| U6 | File không đọc được (EACCES) | `undefined`, không ném lỗi |

## 2. Unit: `history-catalog.ts`

| ID | Kịch bản | Kỳ vọng |
|---|---|---|
| C1 | 3 thư mục Claude, 2 rollout Codex cùng cwd với 1 thư mục Claude | 3 candidate, 1 cái có `engines=['claude','codex']` |
| C2 | Tên thư mục bị mã hóa mất ký tự (`D---n`) | path lấy từ `cwd`, không suy từ tên |
| C3 | `D:\Works` và `d:\works` (Windows) | gộp làm 1 |
| C4 | cwd trỏ tới thư mục đã xóa | `exists=false` |
| C5 | Chỉ có file `agent-*.jsonl` | không tạo candidate |
| C6 | 600 thư mục | trả tối đa 500, ưu tiên mtime mới |
| C7 | `~/.claude` không tồn tại | `[]`, không lỗi |
| C8 | Path đã là project | `alreadyAdded=true` |
| C9 | Path nằm trong `dismissedPaths` | bị lọc |
| C10 | Property (fast-check): mọi tập thư mục ngẫu nhiên | không có 2 candidate cùng `samePath` |

## 3. Unit: `history-sync.ts`

| ID | Kịch bản | Kỳ vọng |
|---|---|---|
| S1 | mode `unset`, có candidate mới | phát `history.syncOffer`, không tự thêm |
| S2 | mode `unset`, không có candidate mới | không phát offer |
| S3 | `apply(paths, 'auto')` | thêm đúng các path, import session, lưu mode `auto` |
| S4 | `apply` gọi 2 lần cùng input | lần 2 `added=0`, không nhân đôi session (idempotent) |
| S5 | mode `auto`, khởi động lại có 1 thư mục mới | tự thêm 1, phát `history.syncDone` |
| S6 | mode `off` | không quét, không phát gì |
| S7 | Người dùng xóa dự án rồi mở lại app (mode `auto`) | không thêm lại |
| S8 | `apply` với 501 path | Zod từ chối, không thêm gì |
| S9 | `apply` với path không tồn tại | bỏ qua path đó, các path khác vẫn thêm |
| S10 | Lỗi đọc giữa chừng 1 thư mục | các thư mục khác vẫn xử lý, lỗi ghi log |

## 4. Tích hợp (main process, store thật trên thư mục tạm)

| ID | Kịch bản | Kỳ vọng |
|---|---|---|
| I1 | Fixture 2 dự án x 3 session Claude có hội thoại | sau `apply`: 2 project, 6 session, tiêu đề đúng `firstPrompt` |
| I2 | Session chỉ có `queue-operation`, không có lượt user | không import (giữ hành vi `transcripts.ts:113`) |
| I3 | Watcher báo cwd lạ khi mode `auto` | dự án được thêm trong <= 1 chu kỳ |

## 5. E2E (Playwright + Electron, chạy local Windows)

| ID | Kịch bản | Kỳ vọng |
|---|---|---|
| E1 | Profile mới, `CLAUDE_CONFIG_DIR` trỏ fixture | sau đăng nhập hiện hộp thoại, đủ số dự án |
| E2 | Bấm "Đồng bộ" | sidebar có đủ dự án, mở 1 session thấy nội dung (kiểm tra "không bị trắng") |
| E3 | Đóng, mở lại app | không hiện hộp thoại lần 2 |
| E4 | "Không, cảm ơn" | sidebar trống, Settings hiện mode `off` |
| E5 | Ảnh chụp màn hình hộp thoại ở theme sáng và tối | lưu vào `test-results/`, soi bằng mắt |

E2E cần đăng nhập engine thật nên không chạy trên CI. Nếu không đăng nhập được trên máy test, E1/E2 chuyển thành kiểm tra tay có ảnh chụp.

## 6. Lệnh kiểm chứng trước khi báo xong

```powershell
npm run typecheck
npx vitest run test/unit/history-sync
npx playwright test test/e2e/history-sync.spec.ts
```

`npm run lint:arch` sẽ lỗi do thiếu các test file gốc của tác giả (không có trong repo công khai); sẽ ghi rõ trong báo cáo, không sửa.
