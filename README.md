# TNTT giáo xứ Phù Sa

Trang giáo lý và sinh hoạt Thiếu Nhi Thánh Thể: bài giảng, bài tập, trò chơi, sự kiện, bảng tin, điểm danh, chấm điểm, báo cáo và quản lý tài khoản theo 16 lớp.

- **Giao diện** (`docs/`) chạy trên GitHub Pages: https://zickyy-s.github.io/tntt-phu-sa/
- **Tài khoản và dữ liệu** nằm trên Supabase, dự án `tntt-phu-sa` tại Singapore.

Kho mã nguồn này công khai. Không đưa mật khẩu, khoá bí mật của Supabase hoặc tệp sao lưu lên đây.

## Bật trang lần đầu

1. Trên GitHub: **Settings > Pages**, mục **Branch** chọn `main` và thư mục `/docs`, bấm **Save**. Chờ khoảng một phút.
2. Tạo mật khẩu cho `admin01`: mở dự án trên Supabase, vào **SQL Editor**, chạy

   ```sql
   select app.dat_lai_admin();
   ```

   Kết quả là một mật khẩu tạm. Đăng nhập trên trang bằng `admin01` và đặt mật khẩu mới. Sau này quên mật khẩu `admin01` cũng làm như vậy.

## Chuyển dữ liệu từ bản chạy thử

1. Ở bản chạy thử, đăng nhập `admin01`, vào **Quản lý > Cài đặt > Tải tệp sao lưu**.
2. Ở trang này, vào **Quản lý > Cài đặt > Chọn tệp sao lưu**.

Các tài khoản cũ giữ nguyên mật khẩu, riêng `admin01` dùng mật khẩu của trang này.

## Giới hạn của gói miễn phí

- Tổng tệp đính kèm khoảng 1 GB, mỗi tệp tối đa 50 MB. Video nên đăng YouTube rồi dán liên kết.
- Supabase tạm dừng dự án khi khoảng một tuần không có ai dùng. Vào Supabase bấm **Restore** để mở lại.
- Trang tự giữ 7 bản sao dữ liệu gần nhất, nhưng vẫn nằm trong cùng dự án. Nên tải tệp sao lưu trong mục Cài đặt mỗi tuần và cất ở nơi khác.

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `docs/` | Giao diện |
| `supabase/functions/api/luat.js` | Luật phân quyền: ai xem, ai sửa được gì |
| `supabase/functions/api/app.js` | Đăng nhập, đồng bộ, tài khoản, tệp, sao lưu |
| `supabase/migrations/` | Bảng dữ liệu và kho tệp |
| `test/` | Kiểm thử, chạy `npm install` rồi `npm test` |

Phông chữ Baloo 2 và Be Vietnam Pro dùng giấy phép SIL Open Font License, xem trong `docs/fonts`.
