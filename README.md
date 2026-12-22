# TNTT giáo xứ Phù Sa

Trang giáo lý và sinh hoạt Thiếu Nhi Thánh Thể: bài giảng, bài tập, trò chơi, sự kiện, bảng tin, điểm danh, chấm điểm, báo cáo và quản lý tài khoản theo 16 lớp.

> **GitHub chỉ giữ mã nguồn.** Trang có đăng nhập và dữ liệu chung nên phải chạy trên một máy chủ có Node.js. GitHub Pages không chạy được trang này.

## Chạy thử trên máy tính

1. Cài [Node.js](https://nodejs.org) từ bản 22.13 trở lên.
2. Mở cửa sổ dòng lệnh trong thư mục này rồi chạy:

   ```
   npm start
   ```

3. Lần đầu chạy, cửa sổ hiện **mật khẩu tạm của `admin01`**. Mở http://localhost:3000, đăng nhập và đặt mật khẩu mới.

Không cần `npm install` vì trang không dùng thư viện ngoài.

## Đưa lên máy chủ

Máy chủ cần có Node.js hoặc Docker, **ổ đĩa lưu lâu dài** và **HTTPS**. Nhiều gói miễn phí xoá ổ đĩa mỗi khi khởi động lại, dùng những gói đó sẽ mất dữ liệu.

```
docker build -t tntt-phu-sa .
docker run -d --name tntt --restart unless-stopped -p 127.0.0.1:3000:3000 -v tntt-data:/data -e TRUST_PROXY=1 tntt-phu-sa
docker logs tntt
```

Lệnh cuối cho xem mật khẩu tạm của `admin01`. Đặt một máy chủ trung gian có HTTPS (Caddy, Nginx hoặc phần có sẵn của nhà cung cấp) phía trước cổng 3000.

| Biến môi trường | Ý nghĩa | Mặc định |
|---|---|---|
| `PORT` | Cổng chạy trang | `3000` |
| `DATA_DIR` | Thư mục chứa dữ liệu | `./data` |
| `ADMIN_PASSWORD` | Mật khẩu `admin01` ở lần chạy đầu tiên. Bỏ trống thì trang tự tạo | trống |
| `TRUST_PROXY` | Đặt `1` khi chạy sau máy chủ trung gian có HTTPS. Không đặt khi trang mở thẳng ra mạng | trống |
| `COOKIE_SECURE` | Đặt `1` để chỉ cho đăng nhập qua HTTPS | trống |
| `TZ` | Múi giờ | `Asia/Ho_Chi_Minh` |

Không ghi mật khẩu vào mã nguồn hoặc đưa lên GitHub.

## Chuyển dữ liệu từ bản chạy thử

1. Ở bản chạy thử, đăng nhập `admin01`, vào **Quản lý > Cài đặt > Tải tệp sao lưu**.
2. Ở trang mới, vào **Quản lý > Cài đặt > Chọn tệp sao lưu**.

Tài khoản cũ giữ nguyên mật khẩu. Riêng `admin01` dùng mật khẩu của trang mới.

## Sao lưu

- Trang tự sao lưu cơ sở dữ liệu mỗi ngày vào `DATA_DIR/backups`, giữ 14 bản. Bản này không gồm hình, âm thanh và video.
- Nên tải tệp sao lưu đầy đủ trong mục Cài đặt mỗi tuần và cất ở nơi khác. Tệp có thông tin cá nhân của các em, đừng đưa lên GitHub.

## Quên mật khẩu admin01

Dừng trang, chạy lệnh dưới đây rồi mở lại trang. Mật khẩu tạm mới sẽ hiện ra.

```
npm run dat-lai-admin
```

Với Docker: `docker stop tntt`, rồi `docker run --rm -v tntt-data:/data tntt-phu-sa node server.js dat-lai-admin`, rồi `docker start tntt`.

## Cấu trúc

- `server.js`: máy chủ, phân quyền, lưu dữ liệu bằng SQLite
- `public/`: giao diện
- `test/`: kiểm thử, chạy bằng `npm test`

Phông chữ Baloo 2 và Be Vietnam Pro dùng giấy phép SIL Open Font License, xem trong `public/fonts`.
