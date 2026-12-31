# KhoBAP dùng chung với Supabase

Mỗi dự án Supabase phục vụ một kho. Trang web chỉ hiện khung đăng nhập. Trình duyệt giữ phiên trong bộ nhớ, tải lại trang cần đăng nhập lại. Các máy kiểm tra phiên bản kho mỗi 30 giây khi mở trang. Nếu có thay đổi khi đang sửa phiếu, hãy ghi lại phần cần giữ, đóng phiếu và chọn **Cập nhật kho** trước khi nhập lại. Nếu mất mạng lúc lưu, kiểm tra danh sách chứng từ trước khi thử lại.

## Cài lần đầu

1. Tạo một dự án Supabase trống. Tắt **Allow new users to sign up** trong Authentication. Trong SQL Editor chạy một lần [migration](supabase/migrations/202612310001_warehouse.sql). Nếu dùng CLI để chạy migration thì bỏ qua thao tác bằng SQL Editor.
2. Trong Authentication → Users, tự tạo và xác nhận tài khoản `admin@users.khobap.invalid`, đặt mật khẩu riêng. Đây là định danh nội bộ cho tên đăng nhập `admin`. Dùng UUID của chính tài khoản vừa tạo thay cho `REPLACE_WITH_AUTH_USER_UUID` trong bản sao [bootstrap.sql](supabase/bootstrap.sql) rồi chạy bản sao trong SQL Editor. Không cấp quyền theo thứ tự đăng ký. Tài khoản tiếp theo do quản trị viên tạo trong mục **Tài khoản**. Tên đăng nhập cố định, mật khẩu do Supabase Auth quản lý.
3. Cài phụ thuộc bằng `npm ci`. Chạy `node cloud-build.cjs --backend` để ghép mã nghiệp vụ và hàm máy chủ. Đăng nhập CLI bằng `npx supabase login` rồi chạy `npx supabase functions deploy warehouse --project-ref PROJECT_REF --use-api`. Thay PROJECT_REF bằng mã dự án. Nếu dùng trình soạn thảo trên Dashboard, dán bản đã ghép từ `supabase/functions/warehouse/index.ts` vào hàm warehouse. Cấu hình verify_jwt trong config.toml dành cho hàm tự xác thực bằng Auth.getUser với từng request. Chỉ máy chủ dùng SUPABASE_SERVICE_ROLE_KEY.
4. Khai báo biến môi trường SUPABASE_URL (https://PROJECT_REF.supabase.co) và SUPABASE_PUBLISHABLE_KEY (bắt đầu bằng sb_publishable_) cho lệnh `npm run build:cloud`. Chỉ xuất bản nội dung thư mục public-cloud lên GitHub Pages sau khi thử đăng nhập. File index.html ở gốc mã nguồn, npm run build và dist/KhoBAP.html phục vụ bản offline. Không đưa khóa bí mật, tệp .env hay bản sao lưu kho vào GitHub.

## Chuyển dữ liệu

Từ đúng trình duyệt chứa kho cũ, vào **Sao lưu & phục hồi → Tải bản sao lưu JSON** trước khi chuyển trang. Giữ tệp gốc ở nơi riêng tư. Trên web mới, đăng nhập quản trị viên, chọn tệp trong **Sao lưu & phục hồi**, đối chiếu số lượng và xác nhận một lần. Thao tác thay thế dữ liệu nghiệp vụ của kho chung. Tài khoản, mật khẩu và nhật ký cũ không được nhập. Nhật ký máy chủ được giữ lại. Nếu nhiều máy có dữ liệu khác nhau, cần đối chiếu để chọn bộ dữ liệu chính trước khi phục hồi. Không nạp nối tiếp các tệp để gộp kho.

## Kiểm tra

- npm test và npm run test:browser kiểm tra bản offline.
- npm run test:cloud chạy migration trên PostgreSQL nhúng (PGlite), giả lập bảng Auth cùng các vai trò Supabase. npm run test:cloud-browser dùng SDK thực và dịch vụ HTTP giả lập. Kiểm thử trình duyệt dùng Playwright hoặc đường dẫn PLAYWRIGHT_MODULE và BROWSER_PATH.
- Khi có dự án thật, kiểm tra hai phiên đăng nhập riêng, quyền nhân viên, phiếu nhiều món, khóa tài khoản và đối chiếu tồn kho trước khi nhập dữ liệu thật.

## Giới hạn

Máy chủ đọc trạng thái kho cho mỗi lần ghi và khóa phiên bản toàn kho khi cập nhật. Cách này phù hợp cho một kho nhỏ. Hai người sửa các mục khác nhau cùng lúc vẫn có thể cần cập nhật lại. Mỗi lần đọc đầy đủ trả tối đa 5.000 mục nhật ký gần nhất cho quản trị viên. Bản nháp dùng chung cho quản trị và nhân viên kho. Nhân viên giao hàng dùng cơ sở đã có, không nhận danh sách nợ hoặc nhật ký. Bản web không ghi dữ liệu kho vào localStorage.
