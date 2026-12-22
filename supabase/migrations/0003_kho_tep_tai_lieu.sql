-- Kho tệp nhận thêm PDF, Word, PowerPoint, Excel.
update storage.buckets set allowed_mime_types = array['image/jpeg','image/png','image/gif','image/webp','audio/mpeg','audio/mp4','audio/x-m4a','audio/aac','audio/ogg','audio/wav','audio/x-wav','audio/webm','video/mp4','video/webm','video/quicktime','video/ogg','application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
where id = 'tep';
