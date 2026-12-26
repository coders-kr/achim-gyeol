-- Keep complete before/after versions of a 1,200-character article body.
ALTER TABLE story_corrections ALTER COLUMN before_text SET DATA TYPE VARCHAR(1200);
ALTER TABLE story_corrections ALTER COLUMN after_text SET DATA TYPE VARCHAR(1200);
CREATE INDEX IF NOT EXISTS idx_story_edition_order ON news_stories(edition_id, display_order);
CREATE INDEX IF NOT EXISTS idx_story_source_order ON news_sources(story_id, id);
CREATE INDEX IF NOT EXISTS idx_story_claim_order ON news_claims(story_id, display_order);
