# Tasks: import-all-agent-history

Chỉ bắt đầu sau khi `proposal.md` được duyệt.

## 0. Chuẩn bị
- [x] 0.1 `npm install` (cần mạng, cài ~600 MB node_modules + Electron), chạy `npm run typecheck` lấy mốc. Ghi chú: postinstall rebuild `node-pty` lỗi vì máy chưa có Visual Studio Build Tools; typecheck và vitest không bị ảnh hưởng
- [x] 0.2 Tạo nhánh `feat/import-all-agent-history`
- [x] 0.3 Thêm `vitest.config.ts` (alias `@shared`, `@main`) và `test/unit/`

## 1. Tái hiện "session bị trắng" (RCA trước khi sửa)
- [x] 1.1 Chạy `npm run dev` với profile app riêng (`--user-data-dir`) và lịch sử thật. Sau khi thêm dự án ở trạng thái mới cài, sidebar trống, trong khi store có đủ 3 dự án và 50 session. Mở session cũ thì nội dung hiện đủ, không trống.
- [x] 1.2 Nguyên nhân: cờ `firstRun` (`store/slices/workspace.ts:147`) ẩn danh sách dự án (`components/Sidebar.tsx:109`). Cờ chỉ được tắt khi bắt đầu session mới (`store/slices/session-lifecycle.ts:114`).
- [x] 1.3 Test đỏ `test/unit/history-sync/synced-event.test.ts`, sửa handler `projects.synced` để tắt `firstRun`, test xanh. Còn mở: thêm folder bằng tay ở trạng thái mới cài (`listed()` trong `workspace.ts`) vẫn giữ cờ `firstRun`. Đây là code gốc của tác giả, chờ bạn quyết có sửa không.

## 2. Main: quét (TDD)
- [x] 2.1 Test U1-U6 đỏ -> viết `history/claude-cwd.ts` -> xanh
- [x] 2.2 Test C1-C10 đỏ -> viết `history/history-catalog.ts` -> xanh

## 3. Main: quyết định + lưu trạng thái
- [x] 3.1 Thêm `historySync` vào settings store + migration mặc định `unset`
- [x] 3.2 Test S1-S10 đỏ -> viết `session/history-sync.ts` -> xanh
- [x] 3.3 `ProjectAdmin.removeProject` ghi `dismissedPaths`; `unknownFolder` gọi `noticeFolder`
- [x] 3.4 Kích hoạt: renderer gọi `checkHistorySync` khi có engine sẵn sàng (thay cho hook `onEngineAvailable` ở main, vì hook đó chỉ bắn cho engine ngoài như Codex)

## 4. Contract + IPC
- [x] 4.1 Kiểu trong `shared/protocol/history-sync.ts`, event mới
- [x] 4.2 `ipc/handlers/history-sync.ts` + Zod, preload expose

## 5. Renderer
- [x] 5.1 `HistorySyncDialog.tsx` + store slice
- [x] 5.2 Mục trong Settings
- [x] 5.3 Chuỗi `en` + `vi`

## 6. Kiểm chứng
- [x] 6.1 Test tích hợp I1-I3
- [ ] 6.2 E2E E1-E5 (hoặc kiểm tra tay có ảnh). Đã kiểm tay có ảnh: E1 (hộp thoại khi mới cài, thêm 3 dự án, sidebar hiện, mở session có nội dung) và mục Cài đặt. Chưa kiểm: mở lại app ở chế độ tự động, xóa dự án rồi quét lại, chế độ tắt.
- [x] 6.3 `npm run typecheck`, `npx vitest run`, báo exit code và phần chưa kiểm được
- [x] 6.4 Dọn code chết, không để TODO

## 7. Bàn giao
- [ ] 7.1 Commit lên nhánh local; hỏi bạn trước khi push hay mở PR tới `thebigseadev/shanflow`. Đã commit local, chưa push.
- [ ] 7.2 Ghi Lesson nếu RCA ở bước 1 qua >= 2 vòng

## 8. Hội thoại trùng và biểu tượng nền tảng (nhánh `fix/sidebar-duplicates-engine-icons`)
RCA:
- Rewind hoặc tiếp tục sau khi nén ngữ cảnh: Claude Code tạo file `.jsonl` mới và ghi dòng `derived-from` (`via: "fork"`) trỏ về file cũ. Mỗi file thành một dòng trên sidebar.
- Ứng dụng Codex nhập hội thoại Claude thành thread Codex (lượt `external-import-turn-N`). ShanFlow nhập cả bản gốc lẫn bản sao.
- Biểu tượng nền tảng ẩn khi mở app: lúc khởi động chỉ đọc trạng thái engine (`'read'`) nên Codex và Antigravity giữ `unknown`.
- [x] 8.1 Bộ quét transcript đọc `derived-from` (SCAN_FORMAT 4). `discoverSessions` chỉ giữ file mới nhất của mỗi chuỗi.
- [x] 8.2 Khi nhập, các dòng cũ của cùng chuỗi được gộp vào dòng mới nhất (giữ id, tên tự đặt, ghim). Dòng đang chạy không bị đụng.
- [x] 8.3 Thread Codex được đánh dấu `copyOfClaude` khi có trong `externalAgentConfig/import/readHistories`, file Claude gốc còn trên đĩa và lượt mới nhất vẫn là lượt nhập. Bản sao không được thêm, bản sao cũ bị gỡ.
- [x] 8.4 Mặc định `sessionEngineIcons` là `always`. Lựa chọn `hover` đã lưu vẫn được giữ.
- [x] 8.5 Sau lần đọc nhanh lúc khởi động, engine nào còn `unknown` được kiểm tra đầy đủ.
- [x] 8.6 Test: `duplicates.test.ts`, `thread-catalog.test.ts`, `engine-icons.test.ts`. 12 test fail khi chưa có phần sửa, pass khi có. Kiểm tra tay trong app: hết trùng, biểu tượng hiện ngay khi mở app.
- [x] 8.7 Codex nén rollout cũ thành `.jsonl.zst`. Trước đây bộ quét chỉ nhận `.jsonl`, nên bỏ sót 17/24 rollout và 4 project. Bộ quét giờ đọc cả `.jsonl.zst`: chỉ giải nén dòng đầu (tối đa 64 KB) để lấy `cwd`, file hỏng thì bỏ qua (`codex-rollout-head.ts`). Test: `compressed-rollouts.test.ts`, fail khi chưa có phần sửa, pass khi có. Kiểm tra trong app: thêm được cả 4 dự án trước đó bị sót.
- [x] 8.8 Bảng nhập chỉ chọn sẵn dự án dùng trong 90 ngày, nên 4 dự án cũ hơn 90 ngày không được đánh dấu. Ở chế độ `auto`, lần mở sau vẫn thêm các dự án bị bỏ chọn. Giờ bảng chọn sẵn mọi dự án còn trên máy, và `applyHistorySync(paths, mode, skipped)` ghi dự án bị bỏ chọn vào `dismissed`. Test: `preselect.test.ts`, `history-sync.test.ts` S7b.
- [x] 8.9 Antigravity là nguồn tìm dự án thứ ba. Bộ quét đọc `conversation_summaries.db` ở `~/.gemini/antigravity` (app desktop) và `~/.gemini/antigravity-cli`, chỉ lấy hội thoại gốc có bước, gộp theo `conversation_id`, tối đa 5000 dòng mỗi kho (`antigravity-history.ts`). Test: `antigravity-history.test.ts` A1, A3.
- [x] 8.10 URI dạng `file:///d%3A%5CWorks` làm `fileURLToPath` báo lỗi, nên các hội thoại Antigravity đó bị bỏ qua. `agyFolderOf` giải mã dạng này (`summaries.ts`). Test: A2.
- [x] 8.11 Trước đây phiên Antigravity chỉ được nhập từ kho CLI, nên dự án chỉ có hội thoại trong Antigravity desktop hiện 0 phiên. `agyHistoryDirs` trả về cả kho CLI và kho desktop (khi trùng id thì ưu tiên CLI, dev override thì chỉ dùng kho override). `AgySummaries`, `AgyImports` (liệt kê, mở, theo dõi) và bộ quét dự án đều dùng hàm này. Hạn chế: gõ tiếp vào hội thoại chỉ có ở desktop thì CLI không nạp lại được, ShanFlow sẽ mở phiên mới. Test: `antigravity-stores.test.ts` D1–D4. Kiểm tra trong app: 20/20 dự án có phiên, tổng số phiên tăng từ 77 lên 140.
- [x] 8.12 Bản cũ lưu toàn bộ cài đặt, kể cả `sessionEngineIcons: 'hover'` là mặc định cũ, nên sau khi đổi mặc định thành `always`, app đã cài vẫn ẩn biểu tượng engine. Cờ nội bộ `sessionEngineIconsChosen` chỉ được bật khi người dùng tự chọn chế độ trong Cài đặt. Nếu không có cờ này, giá trị `hover` đã lưu được coi là `always`. Test: `engine-icons.test.ts`.
- [x] 8.13 Fork hoặc rewind một phiên Antigravity vừa nhập (chưa gửi tin nào trong ShanFlow) trước đây tạo ra phiên trống. Nguyên nhân: phiên nhập mới chỉ được chép vào bản ghi riêng của ShanFlow (`adopt`) khi gửi tin đầu tiên. Nay `AcpHandoffs.forkBefore` và `rewindBefore` gọi `adopt` trước khi cắt lịch sử. Test: `agy-imported-fork.test.ts` F1.
- [x] 8.14 Menu `/` của Antigravity chỉ hiện skill trong `.agents/skills` của project và skill của plugin. Nay đọc thêm các thư mục skill dùng chung toàn máy theo tài liệu Antigravity: `~/.gemini/config/skills`, `~/.gemini/antigravity-cli/skills`, `~/.gemini/skills` và thư mục cũ `~/.gemini/antigravity/skills`. Khi trùng tên, skill của project được ưu tiên. `frontmatterField` cũng nhận xuống dòng CRLF; trước đây file SKILL.md lưu bằng CRLF bị bỏ qua ở mọi engine. Test: `agy-global-skills.test.ts` G1–G2.
- [x] 8.15 Fork sang engine khác dễ chọn nhầm engine hiện tại. Trước đây chọn `/fork` trong menu gợi ý (Enter) là chạy ngay thành fork cùng engine, không kịp gõ `claude` hay `codex`; menu của nút fork cũng đặt engine hiện tại ở đầu và chọn sẵn. Nay chọn `/fork` trong menu chỉ điền `/fork ` để gõ tiếp tên engine (`pickCompletes`), còn menu nút fork đặt các engine khác lên trước (`forkChoices`). Test: `fork-to-engine.test.ts` E1–E2. Kiểm tra trong app: `/fork` Enter `codex` Enter tạo phiên Codex mang 3 lượt hỏi đáp.
- [x] 8.16 Gõ `/` giữa câu (sau dấu cách) mở menu skill và agent; chọn thì chèn `/tên-skill` tại chỗ, không chạy lệnh nào. Menu đầu câu giữ nguyên. Menu giữa câu cũng tự cập nhật khi danh sách lệnh nạp xong. Test: `inline-slash.test.ts` I1–I3.
- [x] 8.17 Menu phiên (nút ⋮ cạnh tiêu đề và chuột phải ở sidebar) có thêm mục "Phân nhánh sang" liệt kê các engine khác đang dùng được. Chọn một engine sẽ fork cả phiên sang engine đó.
- [x] 8.18 Hook chỉ in JSON rỗng (`{}`, `[]`) thì thẻ hook không hiện phần in ra và không mở rộng được. Trước đây hook SessionStart in `{}` làm thẻ hiện "{}". Test: `hook-text.test.ts` H1–H2.
- [x] 8.19 Menu phiên có "Mở trong {engine}": mở terminal tại thư mục dự án (hoặc worktree) và chạy `claude --resume <id>`, `codex resume <thread>` hay `agy --resume <uuid>` để tiếp tục phiên trong app gốc. Có thêm "Hiện file phiên" để mở thư mục chứa transcript (Claude `.jsonl`, rollout Codex, file `.db` của Antigravity). Đường dẫn và lệnh được tính ở tiến trình main từ id phiên. Id chỉ được nhận nếu gồm ký tự an toàn. Mã `acp_<hex>` được đổi sang UUID của agy. Codex tìm rollout trong tối đa 400 thư mục ngày. Test thật phát hiện 3 lỗi và đã sửa: (1) `codex.exe` của app desktop cần thêm `--no-daemon` khi resume; (2) lệnh mở bị treo vì terminal mới giữ stdio, nay spawn tách rời; (3) agy CLI chỉ resume được hội thoại trong kho `antigravity-cli`, còn hội thoại của IDE chỉ hiện file. Test: `native-home.test.ts` N1–N7. Kiểm tra thật: agy mở lại đúng lượt cũ trong thư mục dự án; Codex nhận mã thread thật (mã giả báo "No saved session found") rồi dừng ở màn hỏi tin hook của người dùng.
- [x] 8.20 Phiên gốc hiện dòng "Đã phân nhánh sang" ở cuối luồng chat. Dòng này liệt kê các phiên fork sang engine khác kèm thời điểm hoạt động gần nhất; bấm vào để mở phiên đó. Dữ liệu chỉ lấy từ ShanFlow (`carried.sessionId`) và không ghi vào app khác. Test: `fork-report.test.ts` R4.
- [x] 8.21 Phiên fork có thêm mục "Gửi kết quả về “{phiên gốc}”". Mục này gom các lượt hỏi đáp sau mốc chuyển thành một tin (tối đa 12k ký tự, bỏ các lượt cũ trước), rồi gửi vào phiên gốc qua luồng gửi thường của ShanFlow. Mục bị tắt khi fork chưa có câu trả lời mới. Lưu ý: gửi là một lượt thật nên tốn quota của engine gốc. Test: `fork-report.test.ts` R1–R3.
- [x] 8.22 Gõ `@` trong ô nhập (cả phiên mới) hiện nhóm "Hội thoại" phía trên nhóm tệp, gồm tối đa 6 phiên khớp từ khoá (không phân biệt dấu, bỏ phiên đang mở và phiên đã lưu trữ), mỗi dòng có tên dự án nếu khác dự án hiện tại, thời gian và dấu nền tảng. Chọn một phiên thì ô nhập có chip `.cref`. Khi gửi, renderer đọc lịch sử phiên đó và nối khối `<conversation-ref>` (tối đa 24k ký tự, mỗi lượt tối đa 6k, bỏ các lượt cũ trước) vào cuối tin, đánh dấu đây là dữ liệu chứ không phải lệnh. Cách này chạy được với mọi engine vì chỉ là văn bản trong prompt. Lúc đọc lại lịch sử, khối này được bóc ra nên bong bóng chỉ còn câu gốc. Test: `conversation-ref.test.ts` C1–C4, cùng một lần thử thật trên app dev (menu, chip, đoạn trích 18 mục từ một phiên Antigravity).
- [x] 8.23 Menu `@` có thêm nhóm "Dự án" (tối đa 4 dự án ShanFlow khác, tìm không dấu theo tên hoặc tên thư mục, dự án dùng gần nhất đứng trước). Chọn một dự án thì ô nhập có chip thư mục trỏ tới đường dẫn tuyệt đối (`@D:/Works/rd_chatbot/`). Gõ `@` mà chưa có từ khoá thì thư mục được xếp trước tệp. Sửa lỗi có sẵn: với thư mục không có git trên Windows, `walk()` trả đường dẫn dùng `\` nên không sinh ra thư mục nào, và duyệt theo chiều sâu nên khi chạm trần 4.000 tệp thì mất các thư mục cấp đầu. Giờ `walk()` duyệt theo tầng, dùng `/` và ghi nhận mọi thư mục gặp trên đường. Test: `at-projects.test.ts` P1–P3, `at-walk-folders.test.ts` W1–W2, cùng một lần thử thật trên `D:\Works`.
