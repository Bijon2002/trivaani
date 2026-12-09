import React, { useEffect, useRef, useState } from "react";
import { Building2, Coins, Clock } from "lucide-react";
import { SessionData } from "../hooks/useSession";
import { t } from "../i18n";

interface FormPanelProps {
  serviceConfig: any;
  sessionData: SessionData | null;
  language: string;
  activeFieldId: string | null;
  onFieldChange: (fieldId: string, value: string) => void | Promise<void>;
  onRequestSubmit: () => void | Promise<void>;
}

export const FormPanel: React.FC<FormPanelProps> = ({
  serviceConfig,
  sessionData,
  language,
  activeFieldId,
  onFieldChange,
  onRequestSubmit
}) => {
  const fields = serviceConfig?.fields || [];
  const formData = sessionData?.form_data || {};
  const missing = sessionData?.missing;
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const focusedRef = useRef<string | null>(null);
  const timersRef = useRef<Record<string, number>>({});
  const lastSentRef = useRef<Record<string, string>>({});

  useEffect(() => {
    setDrafts((previous) => {
      const next: Record<string, string> = {};
      for (const field of fields) {
        const serverValue = formData[field.id]?.value;
        next[field.id] =
          serverValue === undefined || serverValue === null
            ? ""
            : String(serverValue);
        if (focusedRef.current === field.id && previous[field.id] !== undefined) {
          next[field.id] = previous[field.id];
        }
      }
      return next;
    });
  }, [sessionData, serviceConfig]);

  useEffect(() => {
    return () => {
      for (const timer of Object.values(timersRef.current)) {
        window.clearTimeout(timer);
      }
    };
  }, []);

  const sendValue = async (fieldId: string, value: string) => {
    if (lastSentRef.current[fieldId] === value) return;
    lastSentRef.current[fieldId] = value;
    await onFieldChange(fieldId, value);
  };

  const flushField = async (fieldId: string) => {
    const timer = timersRef.current[fieldId];
    if (timer) {
      window.clearTimeout(timer);
      delete timersRef.current[fieldId];
    }
    const value = drafts[fieldId] ?? "";
    await sendValue(fieldId, value);
  };

  const handleChange = (field: any, value: string) => {
    setDrafts((previous) => ({ ...previous, [field.id]: value }));
    if (timersRef.current[field.id]) {
      window.clearTimeout(timersRef.current[field.id]);
    }
    if (field.type === "select" || field.type === "date") {
      void sendValue(field.id, value);
      return;
    }
    timersRef.current[field.id] = window.setTimeout(() => {
      delete timersRef.current[field.id];
      void sendValue(field.id, value);
    }, 450);
  };

  const handleRequestSubmit = async () => {
    const pending = Object.keys(timersRef.current);
    await Promise.all(pending.map((fieldId) => flushField(fieldId)));
    await onRequestSubmit();
  };

  if (!serviceConfig) return <div className="card">Loading service form...</div>;

  return (
    <div className="card" style={{ minHeight: "600px" }}>
      <div className="card-title">
        <div>
          <span>{serviceConfig.title?.[language] || serviceConfig.title?.en}</span>
          <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontWeight: "normal", marginTop: "0.2rem" }}>
            {serviceConfig.department?.[language] || serviceConfig.department?.en}
          </div>
        </div>
        {missing && (
          <span
            style={{
              fontSize: "0.8rem",
              padding: "0.25rem 0.6rem",
              borderRadius: "999px",
              background: missing.is_complete ? "#d1fae5" : "#fee2e2",
              color: missing.is_complete ? "#065f46" : "#991b1b",
              fontWeight: 600
            }}
          >
            {missing.is_complete ? t(language, "complete") : `${missing.missing_fields.length} ${t(language, "missingSuffix")}`}
          </span>
        )}
      </div>

      <div className="gov-info-card">
        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "#334155" }}>
          <Coins size={14} color="#003366" />
          <span>{t(language, "statutoryFee")} <strong>{serviceConfig.statutory_fee || "As applicable"}</strong></span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "#334155" }}>
          <Clock size={14} color="#003366" />
          <span>{t(language, "processingTime")} <strong>{serviceConfig.processing_time || "As applicable"}</strong></span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "#334155", gridColumn: "span 2" }}>
          <Building2 size={14} color="#003366" />
          <span>
            {t(language, "designatedOffice")}{" "}
            <strong>
              {serviceConfig.office || t(language, "divisionalSec")} ({(formData["birth_district"]?.value as string) || (formData["district"]?.value as string) || t(language, "regionalBranch")})
            </strong>
          </span>
        </div>
      </div>

      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "1rem", alignContent: "start" }}>
        {fields.map((field: any) => {
          const currentEntry = formData[field.id];
          const source = currentEntry?.source;
          const isHighlighted = activeFieldId === field.id;
          const value = drafts[field.id] ?? "";
          const inputId = `field-${field.id}`;

          return (
            <div key={field.id} className="form-field" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor={inputId}>
                <span>{field.label?.[language] || field.label?.en}</span>
                {field.required && <span style={{ color: "red", marginLeft: "2px" }}>*</span>}
                {source && (
                  <span className={`field-badge badge-${source}`}>
                    {source}
                  </span>
                )}
              </label>

              {field.type === "select" && field.options ? (
                <select
                  id={inputId}
                  className={`form-input ${isHighlighted ? "field-highlight" : ""}`}
                  value={value}
                  onFocus={() => {
                    focusedRef.current = field.id;
                  }}
                  onBlur={() => {
                    focusedRef.current = null;
                    void flushField(field.id);
                  }}
                  onChange={(e) => handleChange(field, e.target.value)}
                >
                  <option value="">-- Select --</option>
                  {field.options.map((opt: string) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={inputId}
                  type={field.type === "date" ? "date" : "text"}
                  className={`form-input ${isHighlighted ? "field-highlight" : ""}`}
                  value={value}
                  placeholder={field.hint?.[language] || field.hint?.en || ""}
                  onFocus={() => {
                    focusedRef.current = field.id;
                  }}
                  onBlur={() => {
                    focusedRef.current = null;
                    void flushField(field.id);
                  }}
                  onChange={(e) => handleChange(field, e.target.value)}
                />
              )}
            </div>
          );
        })}
      </div>

      <div style={{ marginTop: "1rem", paddingTop: "1rem", borderTop: "1px solid var(--border)" }}>
        <button
          onClick={() => {
            void handleRequestSubmit();
          }}
          style={{
            width: "100%",
            background: missing?.is_complete ? "var(--success)" : "var(--primary)",
            color: "white",
            padding: "0.75rem",
            borderRadius: "8px",
            border: "none",
            fontWeight: 600,
            fontSize: "1rem",
            cursor: "pointer",
            transition: "all 0.2s"
          }}
        >
          {t(language, "reviewSubmitBtn")}
        </button>
      </div>
    </div>
  );
};
