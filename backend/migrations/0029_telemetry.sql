-- Operational measurements belong to a private source, never a page revision.
CREATE TABLE telemetry_settings (
  resource_id uuid PRIMARY KEY REFERENCES app_resources(id) ON DELETE CASCADE,
  document jsonb NOT NULL,
  revision bigint NOT NULL CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE telemetry_samples (
  resource_id uuid NOT NULL REFERENCES app_resources(id) ON DELETE CASCADE,
  reporter text NOT NULL,
  external_id text NOT NULL,
  revision bigint NOT NULL CHECK (revision > 0),
  bucket_start timestamptz NOT NULL,
  document jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (resource_id, reporter, external_id)
);
CREATE INDEX telemetry_window ON telemetry_samples(resource_id, bucket_start);
CREATE UNIQUE INDEX telemetry_partition ON telemetry_samples(
  resource_id, reporter, bucket_start,
  (document->>'audienceId'), (document->>'edgeId'), (document->>'cdnId'),
  (document->>'serviceId'), (document->>'cohortId'), (document->>'synthetic')
);
