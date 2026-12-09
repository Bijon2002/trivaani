import React, { useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Loader2,
  PartyPopper,
  Printer,
  Send,
  X
} from "lucide-react";
import { SessionData, SubmitState } from "../hooks/useSession";
import { useModalAccessibility } from "../hooks/useModalAccessibility";
import { t } from "../i18n";
import { SafetyCheckpoint } from "./SafetyCheckpoint";

interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionData: SessionData | null;
  serviceConfig: any;
  language: string;
  onConfirm: () => void;
  onSubmit: () => void;
  onFixField?: (fieldId: string) => void;
  onFixDocuments?: () => void;
  submitState: SubmitState;
  submitError: string;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  onClose,
  sessionData,
  serviceConfig,
  language,
  onConfirm,
  onSubmit,
  onFixField,
  onFixDocuments,
  submitState,
  submitError
}) => {
  const modalRef = useModalAccessibility(isOpen, onClose);
  const [copied, setCopied] = useState(false);

  if (!isOpen || !sessionData) return null;

  const formData = sessionData.form_data || {};
  const fields = serviceConfig?.fields || [];
  const missing = sessionData.missing;
  const isConfirmed = sessionData.confirmed;
  const isSubmitting = submitState === "submitting";
  const isSubmitted = sessionData.submitted || submitState === "success";
  const submissionId = sessionData.submission_id;
  const isComplete = Boolean(missing?.is_complete);

  const copyReference = async () => {
    if (!submissionId) return;
    try {
      await navigator.clipboard.writeText(submissionId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="modal-overlay" role="presentation">
      <div
        ref={modalRef}
        className="modal-content confirm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
      >
        <div className="confirm-modal-head">
          <h2 id="confirm-modal-title" className="confirm-modal-title">
            {isSubmitted ? (
              <>
                <CheckCircle2 size={22} color="#059669" />
                <span>{t(language, "confirmSuccessTitle")}</span>
              </>
            ) : (
              <>
                <ClipboardCheck size={22} color="#003366" />
                <span>{t(language, "confirmReviewTitle")}</span>
              </>
            )}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label={t(language, "closeReviewDialog")}
            className="icon-button"
          >
            <X size={20} />
          </button>
        </div>

        {isSubmitted ? (
          <div className="confirm-success">
            <PartyPopper size={48} color="#059669" />
            <h3>{t(language, "recordedTitle")}</h3>
            <p>{t(language, "recordedBody")}</p>
            <div className="reference-box">
              <span>{t(language, "referenceLabel")}:</span>
              <strong>{submissionId}</strong>
              <button type="button" onClick={() => void copyReference()} className="ghost-button">
                <Copy size={14} />
                <span>{copied ? t(language, "copied") : t(language, "copyReference")}</span>
              </button>
            </div>
            <div className="confirm-success-actions">
              <button type="button" onClick={() => window.print()} className="primary-button success">
                <Printer size={16} />
                <span>{t(language, "printSummary")}</span>
              </button>
              <button type="button" onClick={onClose} className="secondary-button">
                {t(language, "close")}
              </button>
            </div>

            <div className="printable-receipt">
              <div className="receipt-head">
                <h1>{t(language, "receiptTitle")}</h1>
                <h2>{serviceConfig?.department?.en || t(language, "receiptFallbackDept")}</h2>
                <h3>
                  {serviceConfig?.title?.en || t(language, "serviceLabel")} - {t(language, "receiptSummary")}
                </h3>
              </div>
              <p className="receipt-warning">{t(language, "notOfficialDocument")}</p>
              <p><strong>{t(language, "referenceLabel")}:</strong> {submissionId}</p>
              <p><strong>{t(language, "dateTimeLabel")}:</strong> {new Date().toLocaleString()}</p>
              {fields.map((field: any) => {
                const value = formData[field.id]?.value;
                return value ? (
                  <p key={field.id}>
                    <strong>{field.label?.en || field.id}:</strong> {String(value)}
                  </p>
                ) : null;
              })}
              <p><strong>{t(language, "designatedOfficeLabel")}:</strong> {serviceConfig?.office || t(language, "divisionalSec")}</p>
              <p>
                <strong>{t(language, "statutoryStampFee")}:</strong>{" "}
                {serviceConfig?.statutory_fee || t(language, "asApplicable")} ({t(language, "feeCounterNote")})
              </p>
              <div className="receipt-foot">
                <p>{t(language, "demoSummaryNote")}</p>
              </div>
            </div>
          </div>
        ) : (
          <>
            <p className="confirm-intro">{t(language, "reviewIntro")}</p>

            <SafetyCheckpoint
              language={language}
              consentGranted={Boolean(sessionData.consent_granted)}
              confirmed={isConfirmed}
              isComplete={isComplete}
            />

            {!isComplete && (
              <div className="confirm-missing">
                {(missing?.missing_fields || []).map((field) => (
                  <button
                    key={field.id}
                    type="button"
                    onClick={() => onFixField?.(field.id)}
                    className="missing-chip"
                  >
                    <span>{field.label || field.id}</span>
                    <strong>{t(language, "fixAction")}</strong>
                  </button>
                ))}
                {(missing?.missing_documents || []).map((doc) => (
                  <button
                    key={doc.doc_type}
                    type="button"
                    onClick={onFixDocuments}
                    className="missing-chip document"
                  >
                    <span>{doc.title || doc.doc_type}</span>
                    <strong>{t(language, "fixAction")}</strong>
                  </button>
                ))}
              </div>
            )}

            {submitError && (
              <div className="error-banner" role="alert">
                <AlertCircle size={16} />
                <span>{submitError}</span>
              </div>
            )}

            <div className="confirm-field-list">
              {fields.map((field: any) => {
                const value = formData[field.id]?.value;
                return (
                  <div key={field.id} className="confirm-field-row">
                    <span>{field.label?.[language] || field.label?.en}</span>
                    <strong className={value ? "" : "missing-value"}>
                      {value ? String(value) : t(language, "notProvided")}
                    </strong>
                  </div>
                );
              })}
            </div>

            <div className="confirm-actions">
              {!isConfirmed ? (
                <button
                  type="button"
                  onClick={onConfirm}
                  disabled={isSubmitting}
                  className="primary-button"
                >
                  <Check size={18} />
                  <span>{t(language, "confirmAccurate")}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSubmit}
                  disabled={isSubmitting}
                  className="primary-button success"
                >
                  {isSubmitting ? <Loader2 size={18} className="spin-icon" /> : <Send size={18} />}
                  <span>
                    {isSubmitting
                      ? t(language, "submitting")
                      : submitState === "error"
                        ? t(language, "retrySubmission")
                        : t(language, "submitNow")}
                  </span>
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
