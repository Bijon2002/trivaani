import React, { useState } from "react";
import { AlertCircle, Mic, Square, Send, Volume2 } from "lucide-react";
import { AgentState, ChatMessage } from "../hooks/useSession";
import { t } from "../i18n";

interface VoicePanelProps {
  conversation: ChatMessage[];
  isRecording: boolean;
  onToggleRecording: () => void;
  onSendText: (text: string) => void;
  language: string;
  agentState: AgentState;
  agentMessage?: string;
}

export const VoicePanel: React.FC<VoicePanelProps> = ({
  conversation,
  isRecording,
  onToggleRecording,
  onSendText,
  language,
  agentState,
  agentMessage
}) => {
  const [inputText, setInputText] = useState("");
  const [showQuickPrompts, setShowQuickPrompts] = useState(false);
  const voiceNotice =
    agentState === "connecting"
      ? t(language, "voiceConnecting")
      : agentState === "simulated"
        ? t(language, "voiceSimulated")
        : agentState === "degraded"
          ? t(language, "voiceDegraded")
          : agentState === "unavailable"
            ? t(language, "voiceUnavailable")
            : "";
  const voiceNoticeColor =
    agentState === "unavailable" || agentState === "degraded"
      ? { background: "#fef3c7", border: "#fcd34d", color: "#92400e" }
      : { background: "#eff6ff", border: "#bfdbfe", color: "#1e40af" };

  const handleSpeakText = (text: string) => {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      if (language === "si") utterance.lang = "si-LK";
      else if (language === "ta") utterance.lang = "ta-LK";
      else utterance.lang = "en-US";
      window.speechSynthesis.speak(utterance);
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputText.trim()) {
      onSendText(inputText.trim());
      setInputText("");
    }
  };

  const sampleUtterances = {
    en: [
      "My name is Kasun Perera.",
      "Birth date is 1995-05-12 and district is Colombo.",
      "My mother's name is Sunethra Silva.",
      "Check missing fields."
    ],
    si: [
      "මගේ නම කසුන් පෙරේරා.",
      "උපන් දිනය 1995-05-12, දිස්ත්‍රික්කය කොළඹ.",
      "මගේ මවගේ නම සුනේත්‍රා සිල්වා.",
      "අඩු වී ඇති තොරතුරු පරීක්ෂා කරන්න."
    ],
    ta: [
      "என் பெயர் கசுன் பெரேரா.",
      "பிறந்த திகதி 1995-05-12, மாவட்டம் கொழும்பு.",
      "என் தாயின் பெயர் சுனேத்ரா சில்வா.",
      "காணாமல் உள்ள தகவல்களை சரிபார்க்கவும்."
    ]
  }[language as "en" | "si" | "ta"] || [
    "My name is Kasun Perera.",
    "Birth date is 1995-05-12, Colombo district.",
    "Check missing fields."
  ];

  return (
    <div
      className="card"
      data-tour-target="assistant-panel"
      style={{ minHeight: "600px", maxHeight: "calc(100vh - 175px)" }}
    >
      <div className="card-title">
        <span style={{ display: "flex", alignItems: "center", gap: "0.5rem", whiteSpace: "nowrap" }}>
          <Mic size={18} color="var(--primary)" />
          <span>{t(language, "voiceTitle")}</span>
        </span>
        <span style={{ fontSize: "0.8rem", color: isRecording ? "var(--danger)" : "var(--text-muted)", whiteSpace: "nowrap" }}>
          {isRecording ? t(language, "listening") : t(language, "tapMic")}
        </span>
      </div>

      {voiceNotice && (
        <div
          role="status"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.4rem",
            background: voiceNoticeColor.background,
            border: `1px solid ${voiceNoticeColor.border}`,
            color: voiceNoticeColor.color,
            borderRadius: "8px",
            padding: "0.5rem 0.65rem",
            marginBottom: "0.75rem",
            fontSize: "0.78rem",
            lineHeight: 1.35
          }}
        >
          <AlertCircle size={14} />
          <span>{agentMessage || voiceNotice}</span>
        </div>
      )}

      <div className="mic-section">
        <button
          className={`mic-btn ${isRecording ? "recording" : ""}`}
          onClick={onToggleRecording}
          disabled={agentState === "unavailable" || agentState === "connecting"}
          aria-label={t(language, isRecording ? "stopListening" : "tapMic")}
          title={t(language, isRecording ? "stopListening" : "tapMic")}
          style={{
            opacity: agentState === "unavailable" || agentState === "connecting" ? 0.55 : 1,
            cursor: agentState === "unavailable" || agentState === "connecting" ? "not-allowed" : "pointer"
          }}
        >
          {isRecording ? <Square size={32} /> : <Mic size={36} />}
        </button>
        {isRecording && (
          <div className="waveform-container">
            <div className="waveform-bar"></div>
            <div className="waveform-bar"></div>
            <div className="waveform-bar"></div>
            <div className="waveform-bar"></div>
            <div className="waveform-bar"></div>
            <div className="waveform-bar"></div>
          </div>
        )}
        <p style={{ marginTop: "0.5rem", fontSize: "0.85rem", color: isRecording ? "var(--danger)" : "var(--text-muted)", fontWeight: isRecording ? 600 : 400 }}>
          {isRecording ? t(language, "listening") : t(language, "clickMic")}
        </p>
      </div>

      {/* Real-time transcript bubbles */}
      <div className="chat-box">
        {conversation.length === 0 ? (
          <div style={{ textAlign: "center", color: "var(--text-muted)", fontSize: "0.85rem", margin: "auto" }}>
            {t(language, "startSpeaking")}
          </div>
        ) : (
          conversation.map((msg) => (
            <div key={msg.id} className={`bubble bubble-${msg.speaker}`}>
              <div style={{ fontSize: "0.75rem", opacity: 0.8, marginBottom: "0.2rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>{msg.speaker === "agent" ? "Trivaani" : "You"} - {msg.timestamp}</span>
                {msg.speaker === "agent" && (
                  <button
                    onClick={() => handleSpeakText(msg.text)}
                    style={{ background: "none", border: "none", cursor: "pointer", color: "inherit", padding: "0 2px" }}
                    aria-label={t(language, "readAloud")}
                    title={t(language, "readAloud")}
                  >
                    <Volume2 size={13} />
                  </button>
                )}
              </div>
              <div>{msg.text}</div>
            </div>
          ))
        )}
      </div>

      {/* Optional Quick Prompts Toggle (hidden by default for clean citizen UI) */}
      <div style={{ marginBottom: "0.5rem" }}>
        <button
          type="button"
          onClick={() => setShowQuickPrompts(!showQuickPrompts)}
          style={{
            background: "none",
            border: "none",
            color: "var(--text-muted)",
            fontSize: "0.72rem",
            cursor: "pointer",
            textDecoration: "underline",
            padding: 0
          }}
        >
          {showQuickPrompts ? `▾ ${t(language, "demoQuick")}` : `▸ ${t(language, "demoQuick")}`}
        </button>
        {showQuickPrompts && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.3rem", marginTop: "0.35rem" }}>
            {sampleUtterances.map((sample, idx) => (
              <button
                key={idx}
                onClick={() => onSendText(sample)}
                style={{
                  fontSize: "0.75rem",
                  padding: "0.25rem 0.5rem",
                  background: "#f1f5f9",
                  border: "1px solid #cbd5e1",
                  borderRadius: "4px",
                  cursor: "pointer",
                  textAlign: "left"
                }}
              >
                {sample}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Text fallback input */}
      <form onSubmit={handleSend} style={{ display: "flex", gap: "0.5rem" }}>
        <input
          type="text"
          className="form-input"
          placeholder={t(language, "typeFallback")}
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
        />
        <button
          type="submit"
          style={{
            background: "var(--primary)",
            color: "white",
            border: "none",
            borderRadius: "8px",
            padding: "0 1rem",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "0.3rem"
          }}
        >
          <Send size={15} />
          <span>{t(language, "send")}</span>
        </button>
      </form>
    </div>
  );
};
