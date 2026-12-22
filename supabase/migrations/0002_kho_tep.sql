-- Kho tệp riêng tư: chỉ mở được bằng liên kết tạm do máy chủ cấp.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tep', 'tep', false, 50000000, array['image/jpeg','image/png','image/gif','image/webp','audio/mpeg','audio/mp4','audio/x-m4a','audio/aac','audio/ogg','audio/wav','audio/x-wav','audio/webm','video/mp4','video/webm','video/quicktime','video/ogg'])
on conflict (id) do nothing;
