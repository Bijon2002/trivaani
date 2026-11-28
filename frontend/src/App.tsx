import React, { useEffect, useState } from "react";
import { CheckCircle2, Circle, Activity, ArrowRight, ArrowLeft } from "lucide-react";
import { useSession } from "./hooks/useSession";
import { Header } from "./components/Header";
import { ConsentModal } from "./components/ConsentModal";
import { FormPanel } from "./components/FormPanel";
import { VoicePanel } from "./components/VoicePanel";
import { DocumentScanner } from "./components/DocumentScanner";
import { ActionLog } from "./components/ActionLog";
import { ConfirmModal } from "./components/ConfirmModal";
import { SriLankaSplash } from "./components/SriLankaSplash";
import { t } from "./i18n";

export const App: React.FC = () => {
  const {
    sessionId,
    serviceId,
    language,
    serviceConfig,
    availableServices,
    sessionData,
    conversation,
    actionLogs,
    isRecording,
    isConnected,
    activeFieldId,
    showConfirmModal,
    showConsentModal,
    simpleMode,
    setShowConfirmModal,
    setShowConsentModal,
    setSimpleMode,
    connectWebSocket,
    toggleRecording,
    sendTextMessage,
    switchLanguage,
    switchService,
    updateFieldManual,
    userConfirm,
    submitApplication,
    uploadDocument
  } = useSession();

  // Connect WebSocket on initial load
  useEffect(() => {
    connectWebSocket();
  }, [connectWebSocket]);

  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4 | "log">(1);
  const [fontScale, setFontScale] = useState<number>(1);

  const filledCount = sessionData?.missing?.filled_fields_count || 0;
  const totalReq = sessionData?.missing?.total_required_fields || 1;
  const hasDocs = (sessionData?.uploaded_documents?.length || 0) > 0;
  const isConfirmed = Boolean(sessionData?.confirmed);
  const isSubmitted = Boolean(sessionData?.submitted);

  useEffect(() => {
    if (isSubmitted) {
      setActiveStep(4);
    }
  }, [isSubmitted]);

  return (
    <div className={simpleMode ? "simple-mode" : ""} style={{ zoom: fontScale }}>
      <SriLankaSplash />
      <Header
        language={language}
        onLanguageChange={switchLanguage}
        serviceId={serviceId}
        onServiceChange={switchService}
        availableServices={availableServices}
        simpleMode={simpleMode}
        onToggleSimpleMode={() => setSimpleMode(!simpleMode)}
        isConnected={isConnected}
        fontScale={fontScale}
        onFontScaleChange={setFontScale}
      />

      {/* Official Sri Lanka e-Services Hero Banner (gov.lk / rgd.gov.lk style) */}
      {serviceConfig && (
        <section className="gov-hero-banner">
          <div className="gov-hero-inner">
            <div>
              <div style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.8px", color: "#FFBE29", fontWeight: 700, marginBottom: "0.25rem" }}>
                {serviceConfig.department?.[language] || serviceConfig.department?.en}
              </div>
              <h1 style={{ fontSize: "1.35rem", fontWeight: 700, margin: 0 }}>
                {serviceConfig.title?.[language] || serviceConfig.title?.en}
              </h1>
              <p style={{ fontSize: "0.82rem", color: "#e2e8f0", marginTop: "0.25rem", maxWidth: "680px" }}>
                {serviceConfig.description?.[language] || serviceConfig.description?.en}
              </p>
            </div>
            <img
              src="/citizen_portal_hero.jpg"
              alt="Citizen Digital Portal"
              style={{
                width: "84px",
                height: "84px",
                borderRadius: "12px",
                objectFit: "cover",
                border: "2px solid rgba(255, 190, 41, 0.7)",
                boxShadow: "0 4px 12px rgba(0,0,0,0.25)",
                flexShrink: 0
              }}
            />
          </div>
        </section>
      )}

      {/* Interactive 4-Step Citizen Journey Progress Bar + Action Log Tab */}
      <div className="journey-stepper" style={{ gridTemplateColumns: "repeat(4, 1fr) auto" }}>
        <button
          type="button"
          onClick={() => setActiveStep(1)}
          className={`journey-step ${activeStep === 1 ? "active" : filledCount >= totalReq ? "done" : ""}`}
        >
          {filledCount >= totalReq ? <CheckCircle2 size={16} /> : <Circle size={16} />}
          <span>{t(language, "step1")} ({filledCount}/{totalReq})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveStep(2)}
          className={`journey-step ${activeStep === 2 ? "active" : hasDocs ? "done" : ""}`}
        >
          {hasDocs ? <CheckCircle2 size={16} /> : <Circle size={16} />}
          <span>{t(language, "step2")}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveStep(3);
            setShowConfirmModal(true);
          }}
          className={`journey-step ${activeStep === 3 ? "active" : isConfirmed ? "done" : ""}`}
        >
          {isConfirmed ? <CheckCircle2 size={16} /> : <Circle size={16} />}
          <span>{t(language, "step3")}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveStep(4);
            setShowConfirmModal(true);
          }}
          className={`journey-step ${activeStep === 4 ? "active" : isSubmitted ? "done" : ""}`}
        >
          {isSubmitted ? <CheckCircle2 size={16} /> : <Circle size={16} />}
          <span>{t(language, "step4")}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveStep(activeStep === "log" ? 1 : "log")}
          className={`journey-step ${activeStep === "log" ? "active" : ""}`}
          title={t(language, "actionLogTitle")}
        >
          <Activity size={16} />
          <span>{t(language, "actionLogTitle")} ({actionLogs.length})</span>
        </button>
      </div>

      <main className="main-container">
        {/* Left column: Spacious Voice Assistant */}
        <VoicePanel
          conversation={conversation}
          isRecording={isRecording}
          onToggleRecording={toggleRecording}
          onSendText={sendTextMessage}
          language={language}
        />

        {/* Right column: Spacious Active Step Workspace */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {activeStep === 1 && (
            <>
              <FormPanel
                serviceConfig={serviceConfig}
                sessionData={sessionData}
                language={language}
                activeFieldId={activeFieldId}
                onFieldChange={updateFieldManual}
                onRequestSubmit={() => setShowConfirmModal(true)}
              />
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setActiveStep(2)}
                  style={{
                    background: "var(--primary)",
                    color: "white",
                    border: "none",
                    borderRadius: "8px",
                    padding: "0.75rem 1.5rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem"
                  }}
                >
                  <span>{t(language, "nextToDocs")}</span>
                  <ArrowRight size={18} />
                </button>
              </div>
            </>
          )}

          {activeStep === 2 && (
            <>
              <DocumentScanner
                serviceConfig={serviceConfig}
                sessionData={sessionData}
                language={language}
                onUploadDocument={uploadDocument}
              />
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <button
                  type="button"
                  onClick={() => setActiveStep(1)}
                  style={{
                    background: "#e2e8f0",
                    color: "#1e293b",
                    border: "none",
                    borderRadius: "8px",
                    padding: "0.75rem 1.25rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem"
                  }}
                >
                  <ArrowLeft size={18} />
                  <span>{t(language, "backToForm")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveStep(3);
                    setShowConfirmModal(true);
                  }}
                  style={{
                    background: "var(--success)",
                    color: "white",
                    border: "none",
                    borderRadius: "8px",
                    padding: "0.75rem 1.5rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem"
                  }}
                >
                  <span>{t(language, "nextToReview")}</span>
                  <ArrowRight size={18} />
                </button>
              </div>
            </>
          )}

          {(activeStep === 3 || activeStep === 4) && (
            <>
              <FormPanel
                serviceConfig={serviceConfig}
                sessionData={sessionData}
                language={language}
                activeFieldId={activeFieldId}
                onFieldChange={updateFieldManual}
                onRequestSubmit={() => setShowConfirmModal(true)}
              />
              <div style={{ display: "flex", justifyContent: "flex-start" }}>
                <button
                  type="button"
                  onClick={() => setActiveStep(2)}
                  style={{
                    background: "#e2e8f0",
                    color: "#1e293b",
                    border: "none",
                    borderRadius: "8px",
                    padding: "0.75rem 1.25rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem"
                  }}
                >
                  <ArrowLeft size={18} />
                  <span>{t(language, "backToDocs")}</span>
                </button>
              </div>
            </>
          )}

          {activeStep === "log" && (
            <ActionLog logs={actionLogs} sessionId={sessionId} language={language} />
          )}
        </div>
      </main>

      <footer className="gov-footer">
        {t(language, "footerText")}
      </footer>

      <ConsentModal
        isOpen={showConsentModal}
        onAccept={() => {
          setShowConsentModal(false);
          // If not connected, connect
          if (!isConnected) connectWebSocket();
        }}
        language={language}
      />

      <ConfirmModal
        isOpen={showConfirmModal}
        onClose={() => setShowConfirmModal(false)}
        sessionData={sessionData}
        serviceConfig={serviceConfig}
        language={language}
        onConfirm={userConfirm}
        onSubmit={submitApplication}
      />
    </div>
  );
};

export default App;
