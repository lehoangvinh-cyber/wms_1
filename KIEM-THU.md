# Kết quả kiểm thử KhoBAP 3.1

Ngày bàn giao: 30/12/2026.

## Kết quả

Bổ sung màn hình đăng nhập, mục Tài khoản và nút tạo tài khoản trên thanh trên cùng: kiểm tra tạo quản trị đầu tiên, tạo người dùng, chặn trùng tên, đăng xuất, đăng nhập lại, giữ tài khoản sau tải trang, phân quyền trang Tài khoản và bố cục 390 px. Bộ trình duyệt hiện có 32 tests đạt trên source và HTML một file (28 kịch bản cũ, 3 nhóm bao ngoài và 1 luồng tài khoản tích hợp).

| Nhóm | Kết quả |
| --- | --- |
| Kiểm thử nghiệp vụ / lưu trữ / quản trị / mẫu in / phiếu nhiều món | 55/55 bài đạt |
| Kịch bản trình duyệt trên source index.html | 28/28 kịch bản đạt |
| Kịch bản trình duyệt trên KhoBAP.html một file | 28/28 kịch bản đạt |
| Lỗi JavaScript chưa xử lý trong các luồng kiểm thử | 0 |
| Yêu cầu tải tài nguyên HTTP/HTTPS khi chạy ứng dụng | 0 |
| Màn hình 390 × 844 | Không tràn chiều rộng trang; menu và biểu mẫu dùng được |
| Xuất thử phiếu PDF A4 | 1 trang, kích thước khoảng 595 × 842 pt |
| Xuất thử báo cáo A4 29 SKU | 2 trang |

Bộ chạy Node đếm thêm ba bài bao ngoài cho ba nhóm trình duyệt nên hiển thị 31 tests; trong đó có 28 kịch bản chức năng.

## Phiếu nhiều món

- Phiếu nhập/xuất nhiều SKU có một số chứng từ, tồn kho cập nhật từng SKU.
- Thêm/xóa món giữ nguyên các ô đã nhập; không xóa được món cuối cùng.
- Một món thiếu tồn, nhập sai hoặc lỗi ghi dữ liệu sẽ không lưu bất kỳ phần nào của phiếu.
- Chọn trùng SKU kiểm tra tổng số lượng; phiếu lùi ngày kiểm tra tồn theo lịch sử.
- Lưu nháp nhiều món và mở lại sau tải trang; tương thích bản nháp cũ một món.
- Giao hàng và bản in A4 lấy đủ các món theo cùng chứng từ.
- Hủy từng món hoàn đúng tồn; hủy hết món mới hủy chứng từ; sao lưu giữ liên kết và bản nháp.
- Kiểm tra thêm/xóa món ở chiều rộng 390 px: không tràn cửa sổ phiếu.

## Kiểm thử font và quản trị mới

- Arial mặc định; chuyển Arial / Times New Roman, đổi cỡ chữ, lưu và tải lại.
- Đổi số dòng mặc định, ngưỡng sản phẩm mới, người ký; áp dụng thông tin đơn vị trên phiếu in.
- Thiết lập quản trị viên đầu tiên, thêm ba vai trò khác và kiểm tra quyền tương ứng.
- Đăng nhập sai, đổi mật khẩu cá nhân, khóa tài khoản, từ chối tài khoản đã khóa.
- Chặn thay đổi khiến không còn quản trị viên hoạt động; chặn khóa chính tài khoản đang đăng nhập.
- Tài khoản Chỉ xem bị chặn sửa cả tại lớp lưu dữ liệu, không chỉ ẩn nút.
- Nhân viên giao hàng tạo giao hàng được, không tạo phiếu xuất hoặc sửa danh mục.
- Nhật ký có tài khoản thực hiện, xuất CSV; cấu hình và tài khoản trong sao lưu được kiểm tra cấu trúc.
- Phục hồi giữ tài khoản đang sử dụng; lỗi lưu khi tạo tài khoản đầu tiên không bật đăng nhập nửa chừng.
- Tải lại yêu cầu đăng nhập; thông tin tài khoản và cấu hình vẫn được giữ.
- Màn hình quản trị kiểm tra ở chiều rộng 390 px.

## Sáu lỗi hồi quy

1. Giao hàng rỗng không nạp lại 19 dòng mẫu sau tải lại, cả khi chuyển từ dữ liệu cũ và khi dùng v3.
2. Khoản nợ gắn đúng SKU/size. Không lấy hàng size khác để thay thế.
3. Hủy phiếu nhập hoặc sửa tồn ban đầu làm âm lịch sử bị chặn; trạng thái đã lưu vẫn giữ nguyên.
4. Lỗi ghi localStorage không thay đổi dữ liệu ứng dụng, không báo thành công và không đóng biểu mẫu.
5. Sửa địa chỉ giao hàng vẫn giữ hệ thống, điện thoại dự phòng và đồng phục.
6. Bảng nợ dashboard vẫn cập nhật khi mọi sản phẩm đủ tồn.

## Các luồng được kiểm tra

- Mở toàn bộ màn hình, tìm kiếm tiếng Việt không dấu, chuyển trang và đổi bộ lọc.
- Tạo SKU, nhập kho, tạo chứng từ và xem bản in từ số liệu đã lưu.
- Ghi nợ, trả từng phần, tạo phiếu xuất, tạo giao hàng từ đúng phiếu xuất.
- Hủy giao hàng trước khi hủy phiếu xuất; tính lại tồn kho và số còn nợ.
- Xuất CSV thật qua trình duyệt, giữ BOM UTF-8 và xuống dòng chuẩn.
- Tải JSON thật, xem trước phục hồi, phục hồi dữ liệu và từ chối JSON lỗi.
- Lưu nháp rồi tải lại; xóa kho rồi tải lại.
- Chặn ghi từ tab cũ, kiểm tra cấu trúc dữ liệu và các liên kết không tồn tại.
- Báo cáo tính tồn trước kỳ, hai mốc ngày trong kỳ và bỏ giao dịch đã hủy.
- Giữ lịch sử đã trả của dữ liệu cũ khi không có phiếu xuất đối chiếu.
- Kiểm tra chế độ in A4 bằng xuất PDF từ Chromium và đọc số trang/kích thước PDF.

## Phạm vi

Kiểm thử dùng hồ sơ trình duyệt biệt lập và dữ liệu thử; không truy cập kho dữ liệu trong hồ sơ trình duyệt người dùng. Source HTML gốc trong Downloads không bị sửa.

Đã kiểm tra bằng Edge chạy Chromium trên Windows. Chưa kiểm thử máy in vật lý, Safari/Firefox, đồng bộ máy chủ hoặc vận hành nhiều người dùng trên nhiều máy. Tài khoản/phân quyền là kiểm soát thao tác trong bản offline, không phải bảo vệ dữ liệu trước người có quyền sửa file hoặc dùng công cụ lập trình trình duyệt. Ứng dụng lưu cục bộ; khả năng dùng chung vùng lưu trữ giữa các file HTML phụ thuộc trình duyệt và đường dẫn. Xem README.md để chuyển dữ liệu cũ.

## Bổ sung xuất danh mục cơ sở (30/12/2026)

- 49/49 bài kiểm tra nghiệp vụ, quản trị và hai mẫu phiếu in đạt.
- Kiểm tra tải CSV thực tế đạt trên source và HTML một file: UTF-8 BOM, tiếng Việt, xuất 13 cơ sở qua nhiều trang, tìm kiếm không dấu, kết quả rỗng, dấu phẩy/ngoặc kép/xuống dòng và đủ hai trường điện thoại.
- Không có lỗi JavaScript trong hai lượt kiểm tra CSV. Hồ sơ trình duyệt kiểm thử riêng, không dùng dữ liệu đang vận hành.

Màn hình đăng nhập tối giản: đã kiểm tra trên source và HTML một file. Khi chưa đăng nhập, chỉ hiện khung đăng nhập căn giữa, ẩn sidebar/header/footer/thông báo; sau đăng nhập hiện lại giao diện kho. Kiểm tra bố cục desktop và điện thoại 390 px đều đạt.
