# ShanFlow

[English](README.md) · Tiếng Việt

**Không gian làm việc yên tĩnh trên desktop cho Claude Code, Codex và Antigravity.** Giao việc thật cho agent lập trình,
chạy nhiều agent cùng lúc và vẫn giữ được sự tập trung trong khi chúng làm việc.

Miễn phí, dành cho macOS và Windows. **[Tải về tại shanflow.dev](https://shanflow.dev)** Trên Linux, hãy [build từ mã
nguồn](#build-từ-mã-nguồn).

Nếu ShanFlow có ích với bạn, hãy tặng một sao để người khác dễ tìm thấy ứng dụng hơn.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/demo-ink.webp">
  <img alt="Một phiên Claude thêm rate limiting cho route đăng nhập, bảng Thay đổi hiển thị diff, rồi công việc được tiếp tục trong Codex" src=".github/assets/demo-paper.webp">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-ink.webp">
  <img alt="ShanFlow với các phiên Claude, Codex và Antigravity nằm cạnh nhau trong cùng một thanh bên" src=".github/assets/hero-paper.webp">
</picture>

## ShanFlow làm được gì

ShanFlow chạy Claude Code, Codex và Antigravity của Google bằng chính tài khoản của bạn, cạnh nhau trong một ứng dụng.

- **Ba engine, một không gian làm việc.** Chọn Claude, Codex hoặc Antigravity cho từng phiên. ShanFlow cài những gì
  engine cần và giúp bạn đăng nhập; Antigravity chạy qua `agy` của Google bằng tài khoản Google của bạn. Các phiên có
  thể nhắn tin cho nhau và tự bắt đầu các phiên lồng nhau.
- **Sắp xếp theo đúng công việc.** Dự án, phiên, phiên lồng nhau, worktree và nhóm nằm chung trong một thanh bên, kèm
  tìm kiếm trong mọi phiên.
- **Xem lại rồi mới tin.** Bảng Thay đổi hiển thị mọi chỗ sửa cùng bối cảnh git (diff, lịch sử, commit) ngay cạnh luồng
  hội thoại. Bảng Tệp cho phép bạn duyệt dự án và so sánh với một branch mà không cần rời ứng dụng.
- **Đặt bảng ở nơi bạn muốn.** Cho Thay đổi, Tệp và các bảng khác nổi trên luồng (Float), gắn cạnh luồng (Dock) hoặc
  chiếm toàn bộ phần giữa cửa sổ (Full). Phần lớn các bảng còn mở được trong cửa sổ riêng (Window).
- **Smart Run.** Khởi động các lệnh chạy và test của dự án ngay từ ứng dụng, có agent đọc được đầu ra của chúng.
- **Chat phụ.** Hỏi nhanh một câu bên cạnh luồng mà không làm gián đoạn công việc.
- **Nắm rõ giới hạn của bạn.** Giới hạn gói Claude, Codex hoặc Antigravity hiện ngay trên thanh bên, còn Thống kê cho
  biết token của bạn được dùng vào đâu.
- **⌘K cho mọi thứ.** Một bảng lệnh cho mọi thao tác.
- **Mang theo lịch sử của bạn.** Các phiên Claude Code, Codex và Antigravity bạn đã có sẽ hiện trong ứng dụng.

## Không máy chủ ShanFlow nào đọc được nội dung công việc của bạn

Mã nguồn và prompt của bạn đi thẳng từ máy tính tới nhà cung cấp bạn đã chọn (Anthropic, OpenAI hoặc Google), giống như
khi bạn tự chạy Claude Code, Codex hoặc Antigravity. Không máy chủ ShanFlow nào đọc được mã nguồn, prompt, tên tệp hay
đường dẫn của bạn. Ứng dụng gửi cho chúng tôi yêu cầu kiểm tra cập nhật và dữ liệu sử dụng; bạn có thể tắt dữ liệu sử
dụng trong Cài đặt › Quyền riêng tư.

Tính năng theo dõi phiên từ điện thoại tắt cho đến khi bạn bật. Khi đó, phiên sẽ tới điện thoại của bạn qua ứng dụng
Claude của Anthropic, ứng dụng ChatGPT của OpenAI, hoặc ShanFlow Mobile, vốn đi qua máy chủ chuyển tiếp của chúng tôi và
được mã hóa để máy chủ này không đọc được.

## Giấy phép

Mã nguồn của ShanFlow được công khai để bạn có thể đọc và kiểm tra xem ứng dụng làm gì với mã nguồn và key của bạn. Mã
nguồn ShanFlow được cấp phép theo [PolyForm Strict License 1.0.0](LICENSE.md), kèm một quyền bổ sung cho việc sử dụng cá
nhân và nội bộ:

- Bạn được sử dụng và sửa đổi phần mềm cho mục đích cá nhân, và cho mục đích nội bộ trong tổ chức của bạn.
- Bạn không được phân phối phần mềm hay bất kỳ phiên bản sửa đổi nào của phần mềm. Ngoại lệ duy nhất: bạn được sửa đổi
  để đề xuất chính những thay đổi đó cho ShanFlow qua pull request.

Một số phần giữ giấy phép riêng của chúng; xem [LICENSE.md](LICENSE.md) và `build/THIRD-PARTY-NOTICES.txt`. Giấy phép
không trao bất kỳ quyền nào đối với tên hay logo ShanFlow. Văn bản giấy phép có hiệu lực là bản tiếng Anh.

Tên và logo của Claude, Codex và Antigravity là nhãn hiệu của Anthropic PBC, OpenAI và Google, và không được cấp phép ở
đây.

## Góp ý và đóng góp

Bạn gặp lỗi hoặc có ý tưởng? [Hãy mở một issue](https://github.com/thebigseadev/shanflow/issues).

Chúng tôi cũng hoan nghênh pull request. Repository này là bản sao được công khai của mã nguồn ứng dụng, nên pull request
không được merge trực tiếp ở đây: nếu nhận thay đổi của bạn, chúng tôi sẽ tự đưa nó vào ứng dụng và ghi công bạn. Khi mở
pull request, bạn đồng ý rằng thay đổi của mình có thể được dùng trong ShanFlow và được phát hành theo bất kỳ giấy phép
nào.

## Build từ mã nguồn

Bạn cần Node.js 20.19 trở lên, cùng với Claude Code, Codex hoặc `agy` của Google (Antigravity) đã được cài đặt và đăng
nhập.

```sh
npm install
npm run dev     # chạy từ mã nguồn
npm run build   # build bản production vào out/
```

`npm run build` biên dịch main process thành V8 bytecode, nên có hai điều cần lưu ý. Thứ nhất, máy phải đang mở một phiên
làm việc desktop: lệnh này chạy chính Electron, nên sẽ không hoàn tất qua một shell SSH không có giao diện đồ họa. Thứ
hai, bản build chỉ chạy được trên đúng kiến trúc CPU của máy đã build. Hãy build trên kiến trúc mà bạn định chạy.

Trên Linux, `npm run appimage` tạo một AppImage trong `release/shanflow/`. Bản Linux chưa được kiểm thử, và ShanFlow
không thể cài Codex giúp bạn trên hệ điều hành này, nên bạn cần tự cài. Để lưu key trong ShanFlow, máy cần có một
keyring, chẳng hạn GNOME Keyring hoặc KWallet.

Required Notice: Copyright 2026 Mai Hữu Lợi
