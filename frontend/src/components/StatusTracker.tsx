import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Circle,
  Clock,
  Hash,
  Loader2,
  Search
} from "lucide-react";
import { API_URL } from "../config";
import { recallTrackingToken } from "../tracking";
import { t } from "../i18n";

interface StatusTrackerProps {
  language: string;
  currentSubmissionId?: string;
  trackingToken?: string;
}

interface TrackingDetails {
  reference_id: string;
  status: string;
  service_id: string;
  service_title?: Record<string, string>;
  filled_fields: number;
  total_fields: number;
  confirmed: boolean;
  submitted: boolean;
}

type TrackResult =
  | { found: false; message: string }
  | ({ found: true } & TrackingDetails);

export const StatusTracker: React.FC<StatusTrackerProps> = ({
  language,
  currentSubmissionId,
  trackingToken
}) => {
  const [refInput, setRefInput] = useState(currentSubmissionId || "");
  const [trackResult, setTrackResult] = useState<TrackResult | null>(null);
  const [tracking, setTracking] = useState(false);

  useEffect(() => {
    if (currentSubmissionId) {
      setRefInput((previous) => previous.trim() || currentSubmissionId);
    }
  }, [currentSubmissionId]);

  const statusLabel = (status: string) => {
    const key = `status${String(status || "").replace(/_/g, "")}`;
    const translated = t(language, key);
    return translated === key ? status : translated;
  };

  const handleTrack = async (event: React.FormEvent) => {
    event.preventDefault();
    const reference = refInput.trim();
    if (!reference) return;
    setTracking(true);
    try {
      const token =
        trackingToken && reference === currentSubmissionId
          ? trackingToken
          : recallTrackingToken(reference);
      const headers: Record<string, string> = {};
      if (token) headers["X-Tracking-Token"] = token;

      const response = await fetch(`${API_URL}/api/track/${encodeURIComponent(reference)}`, {
        headers
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setTrackResult({
          found: false,
          message: response.status === 404 ? t(language, "referenceNotFound") : data.detail || t(language, "referenceNotFound")
        });
        return;
      }
      setTrackResult({ ...data, found: true });
    } catch {
      setTrackResult({ found: false, message: t(language, "serverUnreachable") });
    } finally {
      setTracking(false);
    }
  };

  const stages = trackResult?.found
    ? [
        { key: "stageReceived", done: true, current: false },
        {
          key: "stageConfirmed",
          done: Boolean(trackResult.confirmed),
          current: !trackResult.confirmed
        },
        {
          key: "stageSubmitted",
          done: Boolean(trackResult.submitted),
          current: Boolean(trackResult.confirmed) && !trackResult.submitted
        }
      ]
    : [];
  const progressValue =
    trackResult?.found && trackResult.total_fields > 0
      ? Math.round(
          (Math.min(
            Math.max(trackResult.filled_fields, 0),
            trackResult.total_fields
          ) /
            trackResult.total_fields) *
            100
        )
      : 0;

  return (
    <div className="tracker-page">
      <section className="card tracker-card" data-tour-target="tracker-panel">
        <div className="tracker-heading">
          <span className="tracker-heading-icon" aria-hidden="true">
            <Search size={22} />
          </span>
          <div>
            <p className="tracker-eyebrow">{t(language, "navTracker")}</p>
            <h1>{t(language, "trackerTitle")}</h1>
            <p className="tracker-description">{t(language, "trackerDesc")}</p>
          </div>
        </div>

        <form onSubmit={handleTrack} className="tracker-form">
          <label htmlFor="tracker-reference">{t(language, "referenceLabel")}</label>
          <div className="tracker-form-row">
            <div className="tracker-input-shell">
              <Hash size={18} aria-hidden="true" />
              <input
                id="tracker-reference"
                type="text"
                className="form-input"
                value={refInput}
                onChange={(event) => setRefInput(event.target.value)}
                placeholder={t(language, "trackerPlaceholder")}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <button
              type="submit"
              disabled={tracking || !refInput.trim()}
              className="primary-button tracker-submit"
            >
              {tracking ? (
                <Loader2 size={17} className="spin-icon" aria-hidden="true" />
              ) : (
                <Search size={17} aria-hidden="true" />
              )}
              <span>
                {tracking ? t(language, "trackerLoading") : t(language, "trackerCheckBtn")}
              </span>
            </button>
          </div>
          <p className="tracker-help">{t(language, "trackerLookupHint")}</p>
        </form>

        {trackResult?.found ? (
          <div role="status" aria-live="polite" className="track-result found">
            <div className="track-status-banner">
              <span className={`track-status-icon ${trackResult.submitted ? "complete" : ""}`}>
                {trackResult.submitted ? (
                  <CheckCircle2 size={22} />
                ) : (
                  <Clock size={22} />
                )}
              </span>
              <div>
                <p>{t(language, "statusLabel")}</p>
                <strong>{statusLabel(trackResult.status)}</strong>
              </div>
              <span
                className={`track-status-badge ${trackResult.submitted ? "complete" : "pending"}`}
              >
                {statusLabel(trackResult.status)}
              </span>
            </div>

            <div className="track-meta-grid">
              <div className="track-meta-item">
                <span>{t(language, "referenceLabel")}</span>
                <strong>{trackResult.reference_id}</strong>
              </div>
              <div className="track-meta-item">
                <span>{t(language, "serviceLabel")}</span>
                <strong>
                  {trackResult.service_title?.[language] ||
                    trackResult.service_title?.en ||
                    trackResult.service_id}
                </strong>
              </div>
            </div>

            <div className="track-progress-heading">
              <h2>{t(language, "progressLabel")}</h2>
              <strong>
                {trackResult.filled_fields} / {trackResult.total_fields}{" "}
                {t(language, "fieldsCompleted")}
              </strong>
            </div>
            <div
              className="progress-track"
              role="progressbar"
              aria-label={t(language, "progressLabel")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressValue}
            >
              <span style={{ width: `${progressValue}%` }} />
            </div>

            <div className="timeline-block">
              <h2>{t(language, "trackingTimeline")}</h2>
              <ol className="tracking-timeline">
                {stages.map((stage, index) => (
                  <li
                    key={stage.key}
                    className={stage.done ? "done" : stage.current ? "current" : "pending"}
                  >
                    <span className="timeline-marker" aria-hidden="true">
                      {stage.done ? <CheckCircle2 size={17} /> : <Circle size={17} />}
                    </span>
                    <span className="timeline-stage-content">
                      <span className="timeline-stage-label">{t(language, stage.key)}</span>
                      {index < stages.length - 1 && <span className="timeline-connector" />}
                    </span>
                  </li>
                ))}
              </ol>
              {!trackResult.submitted && (
                <p className="timeline-next">{t(language, "stageNext")}</p>
              )}
            </div>
          </div>
        ) : trackResult ? (
          <div role="alert" className="track-result not-found">
            <AlertCircle size={20} aria-hidden="true" />
            <span>{trackResult.message || t(language, "referenceNotFound")}</span>
          </div>
        ) : (
          <div className="tracker-empty-state">
            <span className="tracker-empty-icon" aria-hidden="true">
              <Clock size={20} />
            </span>
            <div>
              <h2>{t(language, "trackerEmptyTitle")}</h2>
              <p>{t(language, "trackerEmptyBody")}</p>
            </div>
          </div>
        )}

        <p className="tracker-prototype-note">{t(language, "trackerPrototypeNote")}</p>
      </section>
    </div>
  );
};
