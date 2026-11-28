import React from "react";
import { Building2, Coins, Clock } from "lucide-react";
import { SessionData } from "../hooks/useSession";
import { t } from "../i18n";

interface FormPanelProps {
  serviceConfig: any;
  sessionData: SessionData | null;
  language: string;
  activeFieldId: string | null;
  onFieldChange: (fieldId: string, value: string) => void;
  onRequestSubmit: () => void;
}

export const FormPanel: React.FC<FormPanelProps> = ({
  serviceConfig,
  sessionData,
  language,
  activeFieldId,
  onFieldChange,
  onRequestSubmit
}) => {
  if (!serviceConfig) return <div className="card">Loading service form...</div>;

  const fields = serviceConfig.fields || [];
  const formData = sessionData?.form_data || {};
  const missing = sessionData?.missing;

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

      {/* Official Government Service Summary Badge */}
      <div className="gov-info-card">
        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "#334155" }}>
          <Coins size={14} color="#003366" />
          <span>{t(language, "statutoryFee")} <strong>{serviceConfig.statutory_fee || "LKR 100.00"}</strong></span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "#334155" }}>
          <Clock size={14} color="#003366" />
          <span>{t(language, "processingTime")} <strong>{serviceConfig.processing_time || t(language, "oneWorkingDay")}</strong></span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "#334155", gridColumn: "span 2" }}>
          <Building2 size={14} color="#003366" />
          <span>
            {t(language, "designatedOffice")}{" "}
            <strong>
              {serviceConfig.office || t(language, "divisionalSec")} ({(formData["birth_district"]?.value as string) || (formData["district"]?.value as string) || (formData["marriage_district"]?.value as string) || t(language, "regionalBranch")})
            </strong>
          </span>
        </div>
      </div>

      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "1rem", alignContent: "start" }}>
        {fields.map((field: any) => {
          const currentEntry = formData[field.id];
          const currentValue = currentEntry ? currentEntry.value : "";
          const source = currentEntry?.source;
          const isHighlighted = activeFieldId === field.id;

          return (
            <div key={field.id} className="form-field" style={{ marginBottom: 0 }}>
              <label className="form-label">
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
                  className={`form-input ${isHighlighted ? "field-highlight" : ""}`}
                  value={currentValue || ""}
                  onChange={(e) => onFieldChange(field.id, e.target.value)}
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
                  type={field.type === "date" ? "date" : "text"}
                  className={`form-input ${isHighlighted ? "field-highlight" : ""}`}
                  value={currentValue || ""}
                  placeholder={field.hint?.[language] || field.hint?.en || ""}
                  onChange={(e) => onFieldChange(field.id, e.target.value)}
                />
              )}
            </div>
          );
        })}
      </div>

      <div style={{ marginTop: "1rem", paddingTop: "1rem", borderTop: "1px solid var(--border)" }}>
        <button
          onClick={onRequestSubmit}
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
