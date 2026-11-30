# Kiểm thử app và script

Các test được gộp theo chức năng, không tạo một file mới cho mỗi lỗi nhỏ.
Mỗi khối `describe` vẫn chỉ rõ nhóm kiểm tra; lỗi Jest ghi tên tình huống và dòng lỗi.
Các file ở đây không tự chạy cùng app; chúng được chạy bởi Jest hoặc CI.

## Tìm test cần sửa

| File/nhóm                                                                          | Nội dung                                                                                 |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `clientUtilities.test.ts`                                                          | Số điện thoại, UUID, khóa onboarding, hiển thị trạng thái xác minh tài khoản             |
| `rescueLifecycle.test.ts`                                                          | Trạng thái ca, thanh tiến trình, dòng sự kiện, quyền thao tác, hủy ca và vị trí bản đồ    |
| `providerPolicies.test.ts`                                                         | Điều kiện bật/tắt nhận ca, khung giờ làm việc, độ mới và độ chính xác GPS                |
| `interfaces.test.ts`                                                               | Phân tách trang theo vai trò, duyệt cứu hộ viên, đánh giá/báo cáo, thống kê              |
| `databaseSchema.test.ts`                                                           | Cấu trúc và bảo mật SQL, lịch sử migration, phạm vi phục vụ và vị trí cửa hàng           |
| `projectIntegrity.test.ts`                                                         | Cấu hình dự án, tài liệu màn hình, chính sách dependency/CI, cấu hình chạy trên mạng LAN |
| `operationalScripts.test.ts`, `testAccountSetup.test.ts`, `databaseBackup.test.ts` | An toàn bộ cài SQL, tạo tài khoản demo, sao lưu/diễn tập khôi phục                       |
| Các file Auth, API, bản đồ, vị trí và gửi yêu cầu còn lại                          | Giữ riêng để cô lập mock dịch vụ, timer, mạng hoặc lưu trữ                               |

Không gộp tùy tiện các file có `jest.mock`, `beforeEach`, fake timer hoặc thay đổi
`global.fetch`: cùng tên module nhưng mock khác có thể làm test ảnh hưởng lẫn nhau.
Ưu tiên bổ sung tình huống vào nhóm hiện có; chỉ tách file khi khác môi trường/mock
hoặc nhóm đã khó đọc, không ép mọi test vào một file khổng lồ.

## Chạy tại thư mục gốc dự án

```powershell
node node_modules/jest/bin/jest.js --runInBand --cacheDirectory=.tmp/jest-map
```

Chỉ kiểm tra một nhóm:

```powershell
node node_modules/jest/bin/jest.js --runInBand --cacheDirectory=.tmp/jest-map --runTestsByPath __tests__/rescueLifecycle.test.ts
```

Chạy riêng toàn bộ Jest bằng `npm run test:ci`. GitHub Actions dùng `npm run check` để chạy cùng các bước định dạng, lint, TypeScript, Jest và kiểm tra Expo như ở máy phát triển.

## Kết quả test chứng minh được gì?

- Test gọi hàm kiểm tra hành vi trong môi trường giả lập, không phải thao tác trên điện thoại thật.
- Các kiểm tra đọc code rồi `toContain`/regex là kiểm tra tĩnh. Chúng phát hiện thiếu
  ràng buộc hoặc nối sai thành phần, không chứng minh phân quyền/database/giao diện chạy đúng thực tế.
- Test bản đồ ở đây không chứng minh server OSRM đang hoạt động. Test backup dùng
  archive/công cụ giả, không chứng minh đã khôi phục PostgreSQL/PostGIS thật.
- Test backend nằm trong `backend/src/test`. Các test tích hợp chạy migration, kiểm tra quyền, khóa đồng thời và điều phối bằng PostgreSQL/PostGIS riêng. [Hướng dẫn chạy](../backend/TESTING.md)
- `operationalScripts.test.ts` đối chiếu từng migration với bộ SQL cài đặt. `DatabaseMigrationIntegrationTest` kiểm tra việc chuyển tài khoản điều phối cũ sang quản trị viên bằng dữ liệu thật trong cơ sở dữ liệu thử nghiệm.
