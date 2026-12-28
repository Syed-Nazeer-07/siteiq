-- SiteIQ Migration 0004: what each screenshot shows (page URL, title and the element acted on).
-- The app keeps working without this column; the live view then omits those details.

ALTER TABLE execution_steps ADD COLUMN IF NOT EXISTS meta_json jsonb;
