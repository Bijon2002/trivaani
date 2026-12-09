import React, { useEffect, useState } from "react";
import { AlertCircle, Calculator, CheckCircle2, Circle, Clock, FileCheck2, Search } from "lucide-react";
import { API_URL } from "../config";
import { recallTrackingToken } from "../tracking";
import { t } from "../i18n";

interface ServiceSummary {
  service_id: string;
  title?: Record<string, string>;
  fee_amount?: number;
  urgent_fee_amount?: number;
  fee_unit?: string;
  statutory_fee?: string;
  processing_time?: string;
}

interface StatusAndFeeToolsProps {
  language: string;
  services: ServiceSummary[];
  currentSubmissionId?: string;
  trackingToken?: string;
}

export const StatusAndFeeTools: React.FC<StatusAndFeeToolsProps> = ({
  language,
  services,
  currentSubmissionId,
  trackingToken
}) => {
  const [refInput, setRefInput] = useState(currentSubmissionId || "");
  const [trackResult, setTrackResult] = useState<any>(null);
  const [tracking, setTracking] = useState(false);
  const [selectedSvc, setSelectedSvc] = useState("birth_certificate");
  const [copies, setCopies] = useState(1);
  const [isUrgent, setIsUrgent] = useState(false);

  useEffect(() => {
    if (currentSubmissionId) {
      setRefInput((previous) => previous.trim() || currentSubmissionId);
    }
  }, [currentSubmissionId]);

  useEffect(() => {
    if (services.length > 0 && !services.some((service) => service.service_id === selectedSvc)) {
      setSelectedSvc(services[0].service_id);
    }
  }, [services, selectedSvc]);

  const selectedService = services.find((service) => service.service_id === selectedSvc);
  const baseFee = typeof selectedService?.fee_amount === "number" ? selectedService.fee_amount : null;
  const urgentFee =
    typeof selectedService?.urgent_fee_amount === "number" ? selectedService.urgent_fee_amount : null;
  const isCopyBased = selectedService?.fee_unit === "copy";
  const unitFee = isUrgent && urgentFee !== null ? urgentFee : baseFee;
  const totalFee = unitFee === null ? null : unitFee * (isCopyBased ? copies : 1);

  const serviceLabel = (service: ServiceSummary) =>
    service.title?.[language] ||
    service.title?.en ||
    t(language, `service_${service.service_id}`) ||
    service.service_id.replace(/_/g, " ");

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
      setTrackResult({ found: true, ...data });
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

  return (
    <div className="tools-grid">
      <section className="card tracker-card">
        <div className="card-title">
          <span className="title-with-icon">
            <Search size={18} color="var(--primary)" />
            <span>{t(language, "trackerTitle")}</span>
          </span>
        </div>
        <p className="muted-copy">{t(language, "trackerDesc")}</p>

        <form onSubmit={handleTrack} className="inline-form">
          <input
            type="text"
            className="form-input"
            value={refInput}
            onChange={(event) => setRefInput(event.target.value)}
            placeholder={t(language, "trackerPlaceholder")}
            aria-label={t(language, "trackerPlaceholder")}
          />
          <button
            type="submit"
            disabled={tracking || !refInput.trim()}
            className="primary-button compact"
          >
            {tracking ? "..." : t(language, "trackerCheckBtn")}
          </button>
        </form>

        {trackResult && (
          <div
            role="status"
            aria-live="polite"
            className={`track-result ${trackResult.found ? "found" : "not-found"}`}
          >
            {trackResult.found ? (
              <>
                <div className="track-result-head">
                  {trackResult.submitted ? <CheckCircle2 size={16} /> : <Clock size={16} />}
                  <strong>
                    {t(language, "statusLabel")}: {statusLabel(trackResult.status)}
                  </strong>
                </div>
                <div className="track-meta-grid">
                  <span><strong>{t(language, "referenceLabel")}:</strong> {trackResult.reference_id}</span>
                  <span>
                    <strong>{t(language, "serviceLabel")}:</strong>{" "}
                    {trackResult.service_title?.[language] || trackResult.service_title?.en || trackResult.service_id}
                  </span>
                  <span>
                    <strong>{t(language, "progressLabel")}:</strong> {trackResult.filled_fields} /{" "}
                    {trackResult.total_fields} {t(language, "fieldsCompleted")}
                  </span>
                </div>
                <div className="progress-track" aria-hidden="true">
                  <span
                    style={{
                      width: `${trackResult.total_fields ? Math.min(100, (trackResult.filled_fields / trackResult.total_fields) * 100) : 0}%`
                    }}
                  />
                </div>
                <div className="timeline-block">
                  <h4>{t(language, "trackingTimeline")}</h4>
                  <ol className="tracking-timeline">
                    {stages.map((stage) => (
                      <li key={stage.key} className={stage.done ? "done" : stage.current ? "current" : "pending"}>
                        {stage.done ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                        <span>{t(language, stage.key)}</span>
                      </li>
                    ))}
                  </ol>
                  {!trackResult.submitted && <p className="timeline-next">{t(language, "stageNext")}</p>}
                </div>
              </>
            ) : (
              <div className="track-error">
                <AlertCircle size={16} />
                <span>{trackResult.message || t(language, "referenceNotFound")}</span>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-title">
          <span className="title-with-icon">
            <Calculator size={18} color="var(--secondary)" />
            <span>{t(language, "feeCalcTitle")}</span>
          </span>
        </div>
        <p className="muted-copy">{t(language, "feeCalcDesc")}</p>

        <div className="fee-form">
          <label className="form-label" htmlFor="fee-service">{t(language, "selectService")}</label>
          <select
            id="fee-service"
            className="form-input"
            value={selectedSvc}
            onChange={(event) => {
              setSelectedSvc(event.target.value);
              setIsUrgent(false);
              setCopies(1);
            }}
            disabled={services.length === 0}
          >
            {services.length === 0 ? (
              <option value="">{t(language, "loadingServices")}</option>
            ) : (
              services.map((service) => (
                <option key={service.service_id} value={service.service_id}>
                  {serviceLabel(service)}
                </option>
              ))
            )}
          </select>

          {isCopyBased && (
            <div>
              <label className="form-label" htmlFor="fee-copies">{t(language, "copiesCount")}</label>
              <input
                id="fee-copies"
                type="number"
                min={1}
                max={10}
                className="form-input"
                value={copies}
                onChange={(event) => setCopies(Math.max(1, Math.min(10, Number(event.target.value) || 1)))}
              />
            </div>
          )}

          {baseFee !== null && urgentFee !== null && urgentFee !== baseFee && (
            <label className="check-row">
              <input
                type="checkbox"
                checked={isUrgent}
                onChange={(event) => setIsUrgent(event.target.checked)}
              />
              <span>{t(language, "urgentService")}</span>
            </label>
          )}

          <div className="fee-total">
            <div>
              <FileCheck2 size={18} />
              <span>{t(language, "estimatedFee")}</span>
            </div>
            <strong>{totalFee === null ? t(language, "feeVaries") : `LKR ${totalFee.toLocaleString()}.00`}</strong>
          </div>

          {selectedService?.processing_time && (
            <p className="muted-copy">
              {t(language, "processingTime")} {selectedService.processing_time}
            </p>
          )}
        </div>
      </section>
    </div>
  );
};
