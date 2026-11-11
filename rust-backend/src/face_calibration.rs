//! Score samples for calibrating automatic face-verification thresholds.
//!
//! Manual mode sends every confirmed attempt to a reviewer. Each decided
//! attempt leaves its two AWS scores in `face_calibration_samples` with no user
//! id (migration 0029). A sample sent to review keeps a link to its attempt
//! only until the reviewer decides; the decision becomes the label and the
//! link is dropped. Admins see aggregate counts only, never a sample.
use serde_json::{json, Value};
use sqlx::{PgConnection, PgPool, Row};
use uuid::Uuid;

use crate::error::ApiError;

/// Scores AWS returned for one attempt: liveness confidence and, when a face
/// was compared, similarity to the pinned profile photo (both 0 to 100), with
/// the challenge the attempt was judged as.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Scores {
    pub liveness: f32,
    pub similarity: Option<f32>,
    pub challenge: &'static str,
}

impl Scores {
    pub fn new(
        liveness: Option<f32>,
        similarity: Option<f32>,
        challenge: &'static str,
    ) -> Option<Self> {
        let valid = |value: f32| value.is_finite() && (0.0..=100.0).contains(&value);
        let liveness = liveness.filter(|value| valid(*value))?;
        Some(Self {
            liveness,
            similarity: similarity.filter(|value| valid(*value)),
            challenge,
        })
    }
}

/// Candidate thresholds the report evaluates, for liveness and similarity.
const GRID: [f32; 11] = [50.0, 60.0, 70.0, 80.0, 85.0, 90.0, 95.0, 97.0, 98.0, 99.0, 99.5];
/// A review left undecided this long loses its link; the sample stays unlabelled.
const LINK_DAYS: i32 = 30;

/// Record one decided attempt inside the transaction that persists the
/// decision. Only a sample sent to review keeps its attempt link. A failed
/// insert is rolled back to a savepoint and logged: bookkeeping must never
/// block or undo a verification decision.
pub async fn record(
    tx: &mut PgConnection,
    attempt_id: Uuid,
    policy_version: &str,
    scores: Scores,
    outcome: &str,
    review: bool,
) -> Result<(), sqlx::Error> {
    sqlx::query("SAVEPOINT face_calibration")
        .execute(&mut *tx)
        .await?;
    let inserted = sqlx::query(
        "INSERT INTO face_calibration_samples(attempt_id,policy_version,challenge,liveness,similarity,system_outcome)
         VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(attempt_id) DO NOTHING",
    )
    .bind(review.then_some(attempt_id))
    .bind(policy_version)
    .bind(scores.challenge)
    .bind(scores.liveness)
    .bind(scores.similarity)
    .bind(outcome)
    .execute(&mut *tx)
    .await;
    if inserted.is_err() {
        tracing::warn!("face calibration sample was not recorded");
        sqlx::query("ROLLBACK TO SAVEPOINT face_calibration")
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query("RELEASE SAVEPOINT face_calibration")
        .execute(&mut *tx)
        .await?;
    Ok(())
}

/// Copy reviewers' decisions onto their samples and drop every link that is
/// no longer needed, then delete samples past retention. Rejections count only
/// when the reviewer opened the evidence; approvals always require that.
pub async fn sweep(db: &PgPool) -> Result<(), sqlx::Error> {
    let mut tx = db.begin().await?;
    sqlx::query(
        "UPDATE face_calibration_samples s SET label=r.status,labeled_at=now(),attempt_id=NULL
         FROM identity_review_requests r
         WHERE s.attempt_id=r.attempt_id AND s.label IS NULL
           AND (r.status='APPROVED' OR (r.status='REJECTED' AND r.viewed_by IS NOT NULL))",
    )
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "UPDATE face_calibration_samples s SET attempt_id=NULL
         WHERE s.attempt_id IS NOT NULL AND (s.created_at<now()-make_interval(days=>$1)
           OR NOT EXISTS(SELECT 1 FROM identity_review_requests r
                         WHERE r.attempt_id=s.attempt_id AND r.status='OPEN'))",
    )
    .bind(LINK_DAYS)
    .execute(&mut *tx)
    .await?;
    sqlx::query("DELETE FROM face_calibration_samples WHERE purge_after<now()")
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(())
}

/// Aggregate report for choosing `FACE_LIVENESS_MIN` / `FACE_SIMILARITY_MIN`.
/// For each pair of candidate thresholds it counts labelled light-challenge
/// samples a reviewer approved that the pair would still send to review, and
/// samples a reviewer rejected that the pair would have approved. Only the
/// light challenge can be approved automatically, so only it is evaluated.
pub async fn report(db: &PgPool) -> Result<Value, ApiError> {
    sweep(db).await?;
    let totals = sqlx::query(
        "SELECT challenge,
           count(*) FILTER (WHERE label='APPROVED') AS approved,
           count(*) FILTER (WHERE label='REJECTED') AS rejected,
           count(*) FILTER (WHERE label IS NULL AND attempt_id IS NOT NULL) AS awaiting_review,
           count(*) FILTER (WHERE label IS NULL AND attempt_id IS NULL) AS unlabelled,
           min(created_at) AS since
         FROM face_calibration_samples GROUP BY challenge ORDER BY challenge",
    )
    .fetch_all(db)
    .await?;
    let totals: Vec<Value> = totals
        .iter()
        .map(|row| {
            json!({
                "challenge": row.get::<String, _>("challenge"),
                "approved": row.get::<i64, _>("approved"),
                "rejected": row.get::<i64, _>("rejected"),
                "awaitingReview": row.get::<i64, _>("awaiting_review"),
                "unlabelled": row.get::<i64, _>("unlabelled"),
                "since": row.get::<Option<chrono::DateTime<chrono::Utc>>, _>("since"),
            })
        })
        .collect();
    let grid = sqlx::query(
        "WITH t(v) AS (SELECT unnest($1::real[])),
              g AS (SELECT l.v AS liveness,s.v AS similarity FROM t l CROSS JOIN t s),
              x AS (SELECT liveness,similarity,label FROM face_calibration_samples
                    WHERE label IS NOT NULL AND challenge='FACE_MOVEMENT_AND_LIGHT')
         SELECT g.liveness,g.similarity,
           count(x.*) FILTER (WHERE x.label='APPROVED' AND (x.liveness<g.liveness
             OR x.similarity IS NULL OR x.similarity<g.similarity)) AS approved_to_review,
           count(x.*) FILTER (WHERE x.label='REJECTED' AND x.liveness>=g.liveness
             AND x.similarity>=g.similarity) AS rejected_auto_approved
         FROM g LEFT JOIN x ON true
         GROUP BY g.liveness,g.similarity ORDER BY g.liveness,g.similarity",
    )
    .bind(GRID.to_vec())
    .fetch_all(db)
    .await?;
    let grid: Vec<Value> = grid
        .iter()
        .map(|row| {
            json!({
                "livenessMin": row.get::<f32, _>("liveness"),
                "similarityMin": row.get::<f32, _>("similarity"),
                "approvedSentToReview": row.get::<i64, _>("approved_to_review"),
                "rejectedAutoApproved": row.get::<i64, _>("rejected_auto_approved"),
            })
        })
        .collect();
    Ok(json!({
        "totals": totals,
        "grid": grid,
        "note": "Counts only. A rejection can be for reasons other than the face (for example an unsuitable photo), so read rejectedAutoApproved as an upper bound.",
    }))
}

#[cfg(test)]
mod tests {
    use super::Scores;

    #[test]
    fn scores_need_a_finite_liveness_in_range() {
        const LIGHT: &str = "FACE_MOVEMENT_AND_LIGHT";
        assert_eq!(Scores::new(None, Some(90.0), LIGHT), None);
        assert_eq!(Scores::new(Some(f32::NAN), Some(90.0), LIGHT), None);
        assert_eq!(Scores::new(Some(120.0), Some(90.0), LIGHT), None);
        let expected = |similarity| Scores {
            liveness: 99.0,
            similarity,
            challenge: LIGHT,
        };
        assert_eq!(
            Scores::new(Some(99.0), Some(f32::INFINITY), LIGHT),
            Some(expected(None))
        );
        assert_eq!(
            Scores::new(Some(99.0), Some(91.5), LIGHT),
            Some(expected(Some(91.5)))
        );
    }
}
