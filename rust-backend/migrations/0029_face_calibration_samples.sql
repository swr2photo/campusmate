-- Score samples for calibrating automatic face-verification thresholds.
--
-- The decision policy runs in manual mode until thresholds come from real,
-- consented attempts. Each decided attempt leaves its two AWS scores here with
-- no user id. The sample points at its attempt only until a reviewer approves
-- or rejects it; the decision becomes the label and the link is dropped, so
-- labelled samples cannot be traced back to a person. Scores never leave the
-- server except as aggregate counts in the admin calibration report.
CREATE TABLE face_calibration_samples (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id uuid UNIQUE REFERENCES face_verification_attempts(id) ON DELETE SET NULL,
    policy_version text NOT NULL,
    challenge text NOT NULL,
    liveness real NOT NULL CHECK (liveness >= 0 AND liveness <= 100),
    similarity real CHECK (similarity >= 0 AND similarity <= 100),
    system_outcome text NOT NULL,
    label text CHECK (label IN ('APPROVED', 'REJECTED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    labeled_at timestamptz,
    purge_after timestamptz NOT NULL DEFAULT now() + interval '180 days',
    CHECK ((label IS NULL) = (labeled_at IS NULL)),
    CHECK (label IS NULL OR attempt_id IS NULL)
);

CREATE INDEX face_calibration_samples_purge ON face_calibration_samples(purge_after);
