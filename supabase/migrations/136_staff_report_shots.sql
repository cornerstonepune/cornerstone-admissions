-- ADR 0058: Report a problem. A screenshot sent with a report is kept here, never on GitHub (the repository is public and
-- a screen of the portal shows families' names and phones). Private, 3 MB, pictures only. No policy for `authenticated`:
-- only the server (service role) writes and reads it, and its route opens a picture to admins of the account.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('staff-report-shots', 'staff-report-shots', false, 3145728, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;
