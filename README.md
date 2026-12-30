# KhoBAP 3.1

Ứng dụng quản lý kho đồng phục chạy trên trình duyệt, dùng được khi không có Internet. Bản nâng cấp từ source HTML người dùng cung cấp. File gốc trong Downloads được giữ nguyên.

## Mở ứng dụng

- Dùng ngay: mở file KhoBAP.html đi kèm bằng Edge hoặc Chrome.
- Phát triển source: mở index.html trong thư mục này. Giữ app.css và thư mục js cùng vị trí.
- Ứng dụng không cần cài thư viện, chạy máy chủ hay tải CSS/font từ mạng.
- Chọn một bản và một đường dẫn cố định để sử dụng hằng ngày. Mỗi đường dẫn hoặc trình duyệt có thể có vùng lưu trữ riêng.

## Dữ liệu cũ

Bản mới đọc các khóa khobap_inventory_v2, khobap_debts_v1 và khobap_deliveries_v2 khi chưa có dữ liệu v3. Các khóa cũ không bị xóa hoặc sửa. Danh sách rỗng được giữ nguyên, không tự nạp lại dữ liệu mẫu.

Trình duyệt có thể tách vùng lưu trữ của các file HTML nằm ở đường dẫn khác nhau. Vì vậy, mở file mới ở thư mục khác có thể chỉ thấy dữ liệu mẫu; điều đó không có nghĩa dữ liệu cũ đã mất.

Để dùng dữ liệu đang lưu theo đường dẫn file cũ:

1. Đóng các tab đang mở bản cũ.
2. Sao chép file HTML gốc sang nơi khác để giữ source dự phòng.
3. Sao chép nội dung file KhoBAP.html mới vào file HTML tại đúng đường dẫn cũ. Giữ nguyên tên và vị trí file đó.
4. Mở lại đường dẫn cũ bằng đúng trình duyệt / hồ sơ đã sử dụng.
5. Kiểm tra số lượng sản phẩm, tồn kho, nợ và giao hàng; sau đó tải một bản sao lưu JSON.

Nếu có dữ liệu JSON cũ, có thể nhập tại Sao lưu & phục hồi. Hỗ trợ các cấu trúc: database v3; gói KhoBAP-backup; object inventory/debts/deliveries; object products/inbound/outbound; và object chứa ba khóa localStorage cũ. Trường hợp chỉ nhập products/inbound/outbound thì tệp đó không chứa nợ và giao hàng.

Các khoản nợ cũ chỉ được gắn SKU khi nhận diện đủ chắc chắn. Khoản không xác định được mã sẽ có nhãn Chưa gắn SKU, cần người dùng đối chiếu. Số đã trả theo dữ liệu cũ nhưng không có phiếu xuất được giữ riêng, không tự tạo giao dịch trừ kho.

Nếu dữ liệu cũ có lỗi cấu trúc hoặc tồn kho âm theo lịch sử, ứng dụng khóa ghi, giữ nguyên dữ liệu cũ và cho tải dữ liệu thô. Cần sửa bản JSON hoặc phục hồi bản hợp lệ rồi nhập lại; ứng dụng không tự thay bằng dữ liệu mẫu.

## Luồng sử dụng

1. Danh mục & tồn kho: mỗi sản phẩm / size có một SKU riêng. Có ngưỡng cảnh báo riêng, tìm kiếm không dấu và ngừng sử dụng sản phẩm mà vẫn giữ lịch sử.
2. Nhập kho: nhập ngày và nhà cung cấp, chọn SKU / size và số lượng cho từng món. Nhấn **+ Thêm món** để nhập nhiều món vào cùng một phiếu (tối đa 200 món). Có thể xóa món và lưu nháp toàn bộ phiếu để tiếp tục sau khi đóng trang.
3. Nợ đồng phục: chọn SKU, cơ sở, người nhận và tổng số lượng. Trả từng phần hoặc trả đủ; mỗi lần trả tạo phiếu xuất và chứng từ tương ứng.
4. Xuất kho: ghi nhận xuất trực tiếp cho một cơ sở, nhấn **+ Thêm món** để thêm các SKU / size khác nhau trên cùng số phiếu. Nếu bất kỳ món nào sai hoặc thiếu tồn theo ngày, toàn bộ phiếu chưa được ghi kho và nội dung đang nhập được giữ lại. Nếu chọn trùng SKU ở nhiều dòng, hệ thống kiểm tra tổng số lượng xuất của SKU đó. Không nhập thêm phiếu xuất cho cùng lần trả nợ đã tạo tự động.
5. Chứng từ & in A4: xem phiếu đã lưu, bổ sung người giao / người nhận, in A4. Tên hàng và số lượng trên phiếu được chụp tại thời điểm tạo.
6. Giao hàng: tạo từ phiếu xuất để tự lấy cơ sở và nội dung hàng; bổ sung địa chỉ và liên hệ. Có thể lưu thông tin địa chỉ chưa liên kết phiếu, sau đó liên kết lại. Một phiếu xuất có tối đa một giao hàng còn hiệu lực.
7. Báo cáo theo kỳ: chọn ngày bắt đầu / kết thúc, nhóm và tìm kiếm. Báo cáo tính tồn đầu kỳ, nhập, xuất, tồn cuối kỳ; tổng hợp riêng theo đơn vị tính. CSV gồm toàn bộ kết quả đang lọc, không chỉ trang hiện tại.
8. Danh mục cơ sở: nhấn **Xuất CSV** để tải mã cơ sở, tên cơ sở, hệ thống, địa chỉ, người nhận/liên hệ, điện thoại và điện thoại dự phòng. Tệp gồm toàn bộ kết quả tìm kiếm trên tất cả các trang; xóa ô tìm kiếm để xuất toàn bộ danh mục. CSV dùng UTF-8 có BOM để đọc tiếng Việt trong Excel.

Đánh dấu đã giao không trừ tồn kho lần nữa; kho đã được trừ khi ghi phiếu xuất. Muốn hủy phiếu xuất có chuyến giao, hủy chuyến giao trước rồi hủy phiếu và nhập lý do. Số còn nợ được tính lại từ các phiếu còn hiệu lực.

Một phiếu nhiều món có một số chứng từ; mỗi món có một dòng giao dịch kho. Ở danh sách Nhập/Xuất kho, **Hủy món** chỉ hoàn tồn món đang chọn, các món còn lại giữ nguyên. Hủy hết các món thì chứng từ chuyển sang đã hủy. Bản in thể hiện các món đã hủy; nội dung giao hàng mới chỉ lấy những món còn hiệu lực. Các phiếu và bản nháp một món đã lưu từ phiên bản trước vẫn sử dụng được.

Ứng dụng kiểm tra tồn không âm theo ngày và thứ tự tạo giao dịch. Hủy phiếu nhập, sửa tồn ban đầu hoặc nhập phiếu lùi ngày sẽ bị chặn nếu khiến lịch sử kho âm. Size và đơn vị tính của SKU có lịch sử kho/nợ không được đổi; tạo SKU mới cho biến thể khác.

## Quản trị, tài khoản và font chữ

Trên thanh trên cùng có **Đăng nhập** và **Tạo tài khoản** khi chưa thiết lập người dùng. Nhấn **Tạo tài khoản** để tự đặt quản trị viên đầu tiên (mật khẩu tối thiểu 10 ký tự). Sau khi thiết lập, quản trị viên dùng nút **Tạo tài khoản** hoặc mục **Tài khoản → + Thêm tài khoản** để thêm người dùng và chọn vai trò. Tài khoản thường không tự tạo thêm tài khoản.

Khi đã đăng nhập, thanh trên cùng hiển thị họ tên, vai trò, **Đổi mật khẩu** và **Đăng xuất**. Đăng xuất chuyển về màn hình đăng nhập; khi tải lại trang cũng cần đăng nhập lại. Mục **Tài khoản** dành cho quản trị viên để sửa thông tin, đặt lại mật khẩu, khóa hoặc mở khóa. Các tài khoản lưu trong trình duyệt hiện tại, chưa đồng bộ giữa các máy.

Mở mục Quản trị ở menu bên trái. Trước khi thiết lập tài khoản đầu tiên, ứng dụng vẫn sử dụng như bản cũ. Chọn Thiết lập quản trị viên, tự đặt tên đăng nhập và mật khẩu từ 10 đến 128 ký tự. Không có tài khoản hay mật khẩu mặc định. Sau khi tạo, ứng dụng yêu cầu đăng nhập mỗi lần tải lại trang.

| Vai trò | Quyền |
| --- | --- |
| Quản trị viên | Toàn bộ nghiệp vụ, tài khoản, cấu hình, sao lưu và phục hồi |
| Nhân viên kho | Danh mục, nhập/xuất, nợ, cơ sở, giao hàng, chứng từ và báo cáo; không quản lý tài khoản hay phục hồi dữ liệu |
| Nhân viên giao hàng | Xem tổng quan/cơ sở/chứng từ, tạo/sửa và cập nhật giao hàng |
| Chỉ xem | Xem nghiệp vụ, in, báo cáo và xuất CSV; không thay đổi nghiệp vụ |

Quản trị viên thêm/sửa tài khoản, đặt lại mật khẩu, khóa/mở khóa người dùng. Hệ thống chặn khóa tài khoản đang đăng nhập và chặn mọi thay đổi khiến không còn quản trị viên hoạt động. Mỗi người dùng có thể tự đổi mật khẩu bằng mật khẩu hiện tại. Sau năm lần đăng nhập sai trên cùng tab, chờ 30 giây để thử tiếp.

Phân quyền này là kiểm soát thao tác trong ứng dụng offline; không bảo vệ dữ liệu trước người có quyền truy cập file hoặc công cụ lập trình của trình duyệt. Muốn xác thực và phân quyền thực sự giữa nhiều máy cần máy chủ. Tài khoản nằm trong trình duyệt đang dùng, chưa đồng bộ sang máy khác.

Quên mật khẩu: nhờ quản trị viên khác đặt lại. Hãy giữ thông tin của ít nhất một quản trị viên. Không có đường đăng nhập dự phòng bằng mật khẩu mặc định.

Font giao diện mặc định là Arial, cỡ 15; biểu mẫu và bảng dữ liệu dùng cùng hệ font. Bản in mặc định Times New Roman. Có thể chọn Arial hoặc Times New Roman, cỡ chữ 14/15/16/18, số dòng mặc định 10/25/50/100. Không cần tải font Internet.

Cấu hình quản trị còn có tên ứng dụng, đơn vị, kho, địa chỉ, điện thoại, người giao/người nhận mặc định và ngưỡng cảnh báo cho sản phẩm mới. Cấu hình đơn vị xuất hiện trên phiếu in. Ngưỡng mặc định không thay đổi các sản phẩm đã có. Nhật ký có người thao tác, thời điểm, nội dung, tìm kiếm, lọc ngày, phân trang và xuất CSV.

## Sao lưu và phục hồi

- Tải JSON định kỳ và trước khi đổi máy, trình duyệt hoặc đường dẫn file.
- Phục hồi có bước xem trước; chỉ dữ liệu hợp lệ mới được áp dụng. Trước khi thay thế hoặc xóa kho, ứng dụng tải bản sao lưu hiện tại. Hãy kiểm tra tệp đã được lưu vào Downloads.
- Tệp nhập tối đa 20 MB. Bản sao lưu có định dạng và phiên bản riêng để kiểm tra trước khi nhập.
- Khi lưu thất bại, dữ liệu hiện tại trong ứng dụng được giữ nguyên và biểu mẫu còn mở. Tải sao lưu rồi kiểm tra dung lượng / quyền lưu trữ của trình duyệt.
- Nếu tab khác thay đổi dữ liệu, tải lại trước khi sửa tiếp để tránh ghi đè.
- Dữ liệu nằm trong trình duyệt trên máy; bản này chưa có máy chủ đồng bộ nhiều người dùng. Nhật ký mới ghi tên tài khoản thực hiện; các dòng cũ hiển thị Cục bộ.
- Sao lưu JSON bao gồm cấu hình và thông tin kiểm tra mật khẩu của tài khoản, không lưu mật khẩu nguyên văn. Giữ bản sao lưu ở nơi phù hợp.
- Nếu hệ thống đã có tài khoản, phục hồi hoặc xóa kho sẽ giữ tài khoản hiện tại để tránh mất quyền truy cập. Kho trống và dữ liệu mẫu giữ cấu hình hiện tại. Khi phục hồi trên trình duyệt chưa có tài khoản, tài khoản trong bản sao lưu được đưa vào và cần đăng nhập bằng mật khẩu tương ứng.
- Báo cáo quản lý số lượng. Source ban đầu không có giá vốn / doanh thu nên bản này không tạo báo cáo tài chính.

## Cấu trúc source

| Tệp | Trách nhiệm |
| --- | --- |
| js/seed.js | Dữ liệu mẫu lấy từ source gốc |
| js/core.js | SKU, nghiệp vụ kho, nợ, giao hàng, chứng từ và kiểm tra dữ liệu |
| js/storage.js | Lưu v3, chuyển dữ liệu cũ, giao dịch, sao lưu, phục hồi, phát hiện tab cũ |
| js/ui.js | Thành phần giao diện, phân trang, xuất CSV, hộp thoại |
| js/admin.js | Tài khoản, đăng nhập, vai trò, kiểm tra quyền và cấu hình |
| js/admin-ui.js | Màn hình quản trị, biểu mẫu tài khoản, đăng nhập và tùy chọn font |
| js/views.js | Các màn hình và bộ lọc |
| js/forms.js | Biểu mẫu và mẫu in |
| js/app.js | Điều phối thao tác và sự kiện |
| app.css | Giao diện máy tính / điện thoại và in A4 |
| build.cjs | Gộp source thành một file KhoBAP.html dùng ngay |
| tests/ | Kiểm thử nghiệp vụ và trình duyệt |

Các module dùng script thông thường để mở trực tiếp qua file HTML, không cần máy chủ. Không còn hàm populateSelects trùng hoặc các thao tác nghiệp vụ trong thuộc tính onclick.

## Kiểm thử và build

Cần Node.js 18 trở lên để chạy các lệnh sau trong thư mục source. Việc sử dụng ứng dụng không yêu cầu Node.js.

    npm test
    npm run build

Bộ kiểm thử trình duyệt cần Playwright và trình duyệt Chromium đã có trên máy:

    npm run test:browser

Có thể cung cấp biến môi trường PLAYWRIGHT_MODULE trỏ đến package Playwright, BROWSER_PATH trỏ đến file chạy trình duyệt, và KHOBAP_URL trỏ đến bản HTML cần kiểm tra. Mọi dữ liệu kiểm thử được tạo trong hồ sơ trình duyệt riêng.

Sau khi sửa source, chạy build để cập nhật file dist/KhoBAP.html. Mở index.html để chạy source hoặc dist/KhoBAP.html để chạy bản một file. Kết quả kiểm thử bàn giao nằm trong KIEM-THU.md.
