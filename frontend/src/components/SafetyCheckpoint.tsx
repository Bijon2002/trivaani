import React from "react";
import { CheckCircle2, Clock3, ShieldCheck } from "lucide-react";
import { t } from "../i18n";

interface SafetyCheckpointProps {
  language: string;
  consentGranted: boolean;
  confirmed: boolean;
  isComplete: boolean;
}

export const SafetyCheckpoint: React.FC<SafetyCheckpointProps> = ({
  language,
  consentGranted,
  confirmed,
  isComplete
}) => {
  const items = [
    { label: t(language, "consentCheck"), passed: consentGranted },
    { label: t(language, "completenessCheck"), passed: isComplete },
    { label: t(language, "confirmationCheck"), passed: confirmed }
  ];
  const allPassed = items.every((item) => item.passed);

  return (
    <div className="safety-checkpoint" aria-label={t(language, "safetyCheckpoint")}>
      <div className="safety-checkpoint-head">
        <ShieldCheck size={16} />
        <span>{t(language, "safetyCheckpoint")}</span>
      </div>
      <div className="safety-checkpoint-grid">
        {items.map((item) => (
          <div key={item.label} className={`safety-check ${item.passed ? "passed" : "pending"}`}>
            {item.passed ? <CheckCircle2 size={14} /> : <Clock3 size={14} />}
            <span>{item.label}</span>
            <strong>{item.passed ? t(language, "checkPassed") : t(language, "checkPending")}</strong>
          </div>
        ))}
      </div>
      {!allPassed && <p className="safety-checkpoint-note">{t(language, "guardrailLocked")}</p>}
    </div>
  );
};
