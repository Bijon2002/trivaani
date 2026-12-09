import React, { useEffect } from "react";
import { ArrowLeft, ArrowRight, Compass, X } from "lucide-react";
import { useModalAccessibility } from "../hooks/useModalAccessibility";
import { t } from "../i18n";

type TourMode = "welcome" | "tour" | null;

interface GuidedTourProps {
  mode: TourMode;
  step: number;
  language: string;
  onStart: () => void;
  onSkip: () => void;
  onStepChange: (step: number) => void;
}

const TOUR_TARGETS = [
  "portal-services",
  "primary-navigation",
  "header-controls",
  "assistant-panel",
  "document-panel",
  "tracker-panel"
];

const TOUR_STEP_COUNT = TOUR_TARGETS.length;

export const GuidedTour: React.FC<GuidedTourProps> = ({
  mode,
  step,
  language,
  onStart,
  onSkip,
  onStepChange
}) => {
  const modalRef = useModalAccessibility(mode !== null, onSkip);
  const isWelcome = mode === "welcome";

  useEffect(() => {
    if (mode !== "tour") return;
    const target = document.querySelector<HTMLElement>(
      `[data-tour-target="${TOUR_TARGETS[step]}"]`
    );
    if (!target) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({
      block: "center",
      behavior: reducedMotion ? "auto" : "smooth"
    });
    target.classList.add("guided-tour-highlight");
    return () => target.classList.remove("guided-tour-highlight");
  }, [mode, step]);

  if (!mode) return null;

  const progress = ((step + 1) / TOUR_STEP_COUNT) * 100;
  const stepIndicator = t(language, "tourStepIndicator")
    .replace("{current}", String(step + 1))
    .replace("{total}", String(TOUR_STEP_COUNT));

  return (
    <>
      <div className="guided-tour-backdrop" aria-hidden="true" />
      <div
        ref={modalRef}
        className={`guided-tour-panel ${isWelcome ? "welcome" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="guided-tour-title"
        aria-describedby="guided-tour-description"
      >
        <div className="guided-tour-head">
          <div className="guided-tour-mark" aria-hidden="true">
            <Compass size={21} />
          </div>
          <div className="guided-tour-heading">
            <p>{t(language, "guidedTourLabel")}</p>
            <h2 id="guided-tour-title">
              {isWelcome
                ? t(language, "demoTourTitle")
                : t(language, `tourStep${step + 1}Title`)}
            </h2>
          </div>
          <button
            type="button"
            className="icon-button guided-tour-close"
            onClick={onSkip}
            aria-label={t(language, "demoTourClose")}
          >
            <X size={19} />
          </button>
        </div>

        <p id="guided-tour-description" className="guided-tour-description">
          {isWelcome
            ? t(language, "guidedTourIntro")
            : t(language, `tourStep${step + 1}`)}
        </p>

        {!isWelcome && (
          <div className="guided-tour-progress">
            <div className="guided-tour-progress-copy">
              <span>{stepIndicator}</span>
              <span>{t(language, "guidedTourSkipAnytime")}</span>
            </div>
            <div
              className="guided-tour-progress-track"
              role="progressbar"
              aria-label={stepIndicator}
              aria-valuemin={1}
              aria-valuemax={TOUR_STEP_COUNT}
              aria-valuenow={step + 1}
            >
              <span style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}

        <div className="guided-tour-actions">
          {isWelcome ? (
            <>
              <button type="button" className="secondary-button" onClick={onSkip}>
                {t(language, "demoTourSkip")}
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={onStart}
                data-autofocus
              >
                <Compass size={17} />
                <span>{t(language, "demoTourStart")}</span>
              </button>
            </>
          ) : (
            <>
              <button type="button" className="tour-skip-button" onClick={onSkip}>
                {t(language, "demoTourSkip")}
              </button>
              <div className="guided-tour-step-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => onStepChange(step - 1)}
                  disabled={step === 0}
                >
                  <ArrowLeft size={16} />
                  <span>{t(language, "guidedTourPrevious")}</span>
                </button>
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => onStepChange(step + 1)}
                  data-autofocus
                >
                  <span>
                    {step === TOUR_STEP_COUNT - 1
                      ? t(language, "guidedTourFinish")
                      : t(language, "guidedTourNext")}
                  </span>
                  {step === TOUR_STEP_COUNT - 1 ? null : <ArrowRight size={16} />}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
};
