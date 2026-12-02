-- Persisted JSON contracts now support section-specific catalogue configuration
-- and source-scoped single-entry embeddings. Older runtimes reject those fields.
-- Record a compatibility boundary so image-only rollback cannot serve incompatible documents.
INSERT INTO settings(key,value) VALUES('editorial-presentation-version','1')
ON CONFLICT(key) DO UPDATE SET value=excluded.value;
