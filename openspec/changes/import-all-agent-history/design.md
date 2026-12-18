# Design: import-all-agent-history

## 1. Luồng tổng thể

```mermaid
sequenceDiagram
  participant R as Renderer
  participant M as Main (ProjectAdmin)
  participant S as HistoryCatalog (mới)
  participant FS as ~/.claude, ~/.codex
  participant ST as projectStore / settings

  M->>S: scan() lúc boot, sau khi engine sẵn sàng
  S->>FS: liệt kê thư mục + đọc cwd (đọc 64 KiB đầu)
  S-->>M: Candidate[] (path, engines, sessionCount, lastActiveAt, exists)
  M->>ST: đọc historySync.mode, dismissedPaths
  alt mode = 'unset' và có candidate chưa thêm
    M-->>R: event history.syncOffer {candidates}
    R->>M: historySync.apply {paths, autoSync}
    M->>ST: addProject(path) cho từng path, lưu mode
    M->>M: importProjectSessions + importExternalSessions
    M-->>R: sessions.refreshed + history.syncDone {added, sessions}
  else mode = 'auto'
    M->>M: thêm candidate mới (bỏ qua dismissed, path không tồn tại)
    M-->>R: toast "Đã thêm N dự án"
  else mode = 'off'
    M-->>M: không làm gì
  end
```

## 2. Module và ranh giới (bản đã triển khai)

| File | Loại | Trách nhiệm |
|---|---|---|
| `src/main/history/claude-cwd.ts` | mới | Đọc `cwd` đầu tiên trong 64 KiB đầu của file `.jsonl` Claude. |
| `src/main/history/history-catalog.ts` | mới | Quét `~/.claude/projects` + `~/.codex/sessions`, gộp theo `samePath`, trả `HistoryCandidate[]`. Chỉ đọc. Trần `MAX_CLAUDE_DIRS=500`, `MAX_CLAUDE_DIRS_LISTED=5000`, `MAX_ROLLOUTS=5000`, đọc song song tối đa 8. |
| `src/main/session/history-sync.ts` | mới | Quyết định hỏi / tự thêm / bỏ. Validate Zod ở `apply`. Mọi thao tác chạy tuần tự qua một hàng đợi promise để không thêm trùng. |
| `src/main/store/history-sync-store.ts`, `src/main/ports/history-sync-state.ts` | mới | Lưu `{ mode, dismissed[] }` trong `app.json` (khóa `historySync`), trần 1000 path bỏ qua. |
| `src/main/session/project-admin.ts` | sửa | Tạo `HistorySync`; `removeProject` ghi vào danh sách bỏ qua; `unknownTranscriptDir` đọc `cwd` của thư mục transcript lạ rồi báo `noticeFolder`. |
| `src/main/session/session-collaborators.ts` | sửa | Watcher gọi `unknownTranscriptDir` thay `unknownFolder` (vẫn giữ hành vi cũ bên trong). |
| `src/main/index.ts` | sửa | Khi có `projects.synced`: `mcp.primeApproval` + `reconcileLocalHistory`, giống luồng Add folder. |
| `src/main/ipc/handlers/projects.ts`, `src/preload/projects.ts` | sửa | 5 lệnh IPC: `checkHistorySync`, `scanHistory`, `applyHistorySync`, `getHistorySyncMode`, `setHistorySyncMode`. |
| `src/shared/protocol/history-sync.ts` | mới | Kiểu dùng chung. Thêm event `projects.synced` vào `agent-event.ts`. |
| `src/renderer/src/store/slices/history-sync.ts` | mới | State hộp thoại, xử lý `projects.synced` (nạp lại danh sách dự án, mở rộng, chuyển khỏi màn FirstRun). |
| `src/renderer/src/components/history-sync/*` | mới | `HistorySyncSheet` (hiện sau khi có engine sẵn sàng) và `preselect.ts`. |
| `src/renderer/src/components/settings/HistorySyncRow.tsx` | mới | Công tắc "Tự thêm" + nút "Tìm dự án ngay" trong Settings > General. |
| `src/shared/i18n/catalog/{en,vi}/{chrome,settings}.json` | sửa | 18 chuỗi mỗi ngôn ngữ. |

Khác với bản thiết kế ban đầu: không tạo file handler IPC riêng (gộp vào `projects.ts` cho ít điểm chạm), Zod đặt trong service để test trực tiếp được.

## 3. Contract

```ts
// src/shared/protocol/history-sync.ts
export interface HistoryCandidate {
  path: string              // realpath, đã chuẩn hóa bằng samePath
  name: string              // basename
  engines: Array<'claude' | 'codex'>
  sessionCount: number      // số file .jsonl không rỗng, không phải agent-*
  lastActiveAt: number      // mtime mới nhất
  exists: boolean           // thư mục còn trên đĩa
  alreadyAdded: boolean
}

export type HistorySyncMode = 'unset' | 'auto' | 'off'

// IPC (Zod validate ở main)
scan(): Promise<HistoryCandidate[]>
apply(input: { paths: string[] /* max 500 */; mode: 'auto' | 'off' }): Promise<{ added: number; sessions: number }>
setMode(mode: HistorySyncMode): Promise<void>
```

## 4. Thuật toán quét

1. Claude: `readdir(projectsRoot())`, lấy tối đa 500 thư mục, sắp theo mtime giảm dần. Mỗi thư mục: chọn file `.jsonl` mới nhất không bắt đầu bằng `agent-`, đọc `cwd` bằng `claude-cwd.ts`. Không có `cwd` -> bỏ, ghi `log.debug`.
2. Codex: duyệt `codexSessionsDir()` theo năm/tháng/ngày giảm dần, tối đa 5000 file rollout, dùng lại `rolloutCwd` (`src/main/codex/rollout-watch.ts:20`). Gom theo `cwd`.
3. Gộp theo `samePath` (`src/main/platform/path-key`), chuẩn hóa `realpath`. Windows: so sánh không phân biệt hoa thường.
4. Lọc: bỏ path không tồn tại (`exists=false` vẫn trả về để UI hiện mờ, mặc định không chọn), bỏ `os.tmpdir()` con, bỏ path trong `dismissedPaths`.
5. Đánh dấu `alreadyAdded` qua `projectStore.findProjectByPath`.

Chi phí ước tính: 500 thư mục x 64 KiB = 32 MiB đọc tối đa, thực tế chỉ vài trăm KiB vì `cwd` nằm trong vài dòng đầu. Chạy trong main process bằng `fs/promises`, không chặn UI; chạy sau `onEngineAvailable` để không cạnh tranh lúc boot.

## 5. Idempotency và an toàn

- `addProject` đã idempotent theo path (`project-admin.ts:101`). `upsertDiscovered` đã khử trùng theo `agentSessionId` (`session-import.ts:79`). Gọi `apply` 2 lần cho kết quả giống nhau.
- Chỉ đọc file người dùng; không ghi vào `~/.claude` hay `~/.codex`. Lưu ý: `discoverSessions` hiện có xóa file `.jsonl` rỗng cũ hơn 60 giây (`transcripts.ts:76`). Hành vi đó có sẵn, không mở rộng.
- Dự án bị xóa thủ công -> vào `dismissedPaths`, không tự thêm lại. Người dùng bấm "Quét lại" trong Settings sẽ thấy lại và có thể chọn.
- Không gửi dữ liệu ra ngoài. Sự kiện `usage.count('history.synced', {added})` chỉ có số đếm, giống `session.imported` hiện có.

## 6. Hành vi UI

- Hộp thoại hiện **sau** khi đăng nhập xong engine (sau `FirstRun`), không chặn luồng đăng nhập.
- Mặc định chọn sẵn mọi dự án `exists=true`, không xét lần dùng cuối. Dự án người dùng bỏ chọn được ghi vào `dismissed`, để chế độ `auto` không thêm lại. (Bản đầu chỉ chọn sẵn dự án dùng trong 90 ngày, nhưng `auto` vẫn thêm nốt phần còn lại ở lần mở sau, nên lựa chọn đó không có tác dụng.)
- Nút: "Đồng bộ N dự án" (chính), "Để sau" (giữ `unset`, hỏi lại lần mở sau), "Không, cảm ơn" (`off`).
- Checkbox "Tự thêm dự án mới mỗi lần mở app", mặc định bật.
- Với >50 ứng viên: có ô tìm kiếm và "Chọn tất cả / Bỏ chọn".

## 7. Quyết định cần bạn chốt

1. Mặc định checkbox "Tự đồng bộ" bật hay tắt? Đề xuất: **bật** (đúng mô tả "mỗi lần mở đều quét và đồng bộ").
2. Ngưỡng "hoạt động gần đây" để chọn sẵn: đã bỏ, chọn sẵn tất cả (xem mục chọn sẵn).
3. Có hiện lại hộp thoại cho người dùng cũ (đã có dự án) khi cập nhật lên bản này không? Đề xuất: **có**, một lần, chỉ liệt kê dự án chưa thêm.
