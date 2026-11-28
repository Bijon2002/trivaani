import React from "react";
import { Users, Award, Code2, Sparkles, GraduationCap, ShieldCheck, Globe } from "lucide-react";
import { t } from "../i18n";

interface AboutUsProps {
  language: string;
  onBackHome: () => void;
}

const TEAM_MEMBERS = [
  {
    name: "Bijosilin Marisilin (Bijon)",
    role: "Team Lead & AI Architect",
    badge: "Lead",
    initials: "BM",
    image: "/Team/Bijosilin.png",
    color: "#003366",
    focus: "Gemini Live Voice Bridge, Tool Calling, Server Guardrails & System Architecture"
  },
  {
    name: "Sabeesan Gnanavel",
    role: "Full-Stack & Portal Engineer",
    badge: "Member",
    initials: "SG",
    image: "/Team/SabeesanGnanavel.png",
    color: "#8D153A",
    focus: "Sri Lanka e-Services UI, Accessibility, Trilingual Experience & Deployment"
  },
  {
    name: "Abishanan Pathmarajah",
    role: "Vision & Data Engineer",
    badge: "Member",
    initials: "AP",
    image: "",
    color: "#00534E",
    focus: "Gemini Vision Document OCR, Service JSON Configs & Multilingual Evaluation"
  },
  {
    name: "Puvanenthira Mathushan",
    role: "Backend & QA Engineer",
    badge: "Member",
    initials: "PM",
    image: "/Team/Puvanenthira%20Mathushan.png",
    color: "#b45309",
    focus: "MongoDB Audit Logging, API Endpoints, Guardrail Testing & End-to-End QA"
  }
];

export const AboutUs: React.FC<AboutUsProps> = ({ language, onBackHome }) => {
  return (
    <div className="about-page">
      {/* Official Competition & Team Hero */}
      <section className="portal-hero" style={{ padding: "2.25rem 1.5rem" }}>
        <div className="portal-hero-inner">
          <div style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem", background: "rgba(255,190,41,0.18)", border: "1px solid rgba(255,190,41,0.6)", color: "#FFBE29", padding: "0.3rem 0.85rem", borderRadius: "999px", fontSize: "0.78rem", fontWeight: 700, marginBottom: "0.85rem" }}>
            <Award size={14} />
            <span>DevFest Sri Lanka 2026 · AI Kasthiram · GDG Sri Lanka</span>
          </div>
          <h1>{t(language, "aboutHeroTitle")}</h1>
          <p>{t(language, "aboutHeroSub")}</p>
          <div className="portal-stats-row">
            <span><Code2 size={14} /> Team CodeMode</span>
            <span><GraduationCap size={14} /> SLIIT Northern Uni, Jaffna</span>
            <span><ShieldCheck size={14} /> Government Digitalisation Track</span>
          </div>
        </div>
      </section>

      <div className="about-container">
        {/* Competition & Mission Card */}
        <section className="about-card aos-fade-up aos-delay-1">
          <div className="about-card-head">
            <Sparkles size={20} color="#8D153A" />
            <h2>{t(language, "aboutMissionTitle")}</h2>
          </div>
          <p className="about-lead">{t(language, "aboutMissionBody")}</p>
          <div className="about-highlights">
            <div className="about-highlight-box">
              <strong>Trivaani (ත්‍රිවාණී / திரிவாணி)</strong>
              <span>"Tri" (three) + "Vaani" (voice). One citizen voice assistant for Sinhala, Tamil, and English, including Singlish & Tanglish.</span>
            </div>
            <div className="about-highlight-box">
              <strong>DevFest Sri Lanka 2026 - AI Kasthiram</strong>
              <span>Built for GDG Sri Lanka's Google AI Challenge under the Government Digitalisation track using Gemini Live API, Gemini Vision, and Function Calling.</span>
            </div>
          </div>
        </section>

        {/* Team CodeMode Grid */}
        <section className="about-card aos-fade-up aos-delay-2">
          <div className="about-card-head">
            <Users size={20} color="#003366" />
            <h2>Team CodeMode - SLIIT Northern Uni, Jaffna</h2>
          </div>
          <div className="team-grid-portrait">
            {TEAM_MEMBERS.map((member, idx) => (
              <div key={member.name} className={`team-portrait-card aos-fade-up aos-delay-${idx + 1}`}>
                <div className="team-portrait-media" style={{ background: `linear-gradient(135deg, ${member.color} 0%, #001b36 100%)` }}>
                  {member.image ? (
                    <img
                      src={member.image}
                      alt=""
                      className="team-portrait-img"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = "none";
                      }}
                    />
                  ) : (
                    <span className="team-portrait-initials">{member.initials}</span>
                  )}
                  <span className={`team-portrait-badge ${member.badge === "Lead" ? "lead" : ""}`}>
                    {member.badge}
                  </span>
                </div>
                <div className="team-portrait-body">
                  <h3>{member.name}</h3>
                  <div className="team-title">{member.role}</div>
                  <p className="team-focus">{member.focus}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* CTA Back to Services */}
        <div style={{ textAlign: "center", marginTop: "1rem" }}>
          <button
            type="button"
            onClick={onBackHome}
            style={{
              background: "var(--primary)",
              color: "white",
              border: "none",
              borderRadius: "10px",
              padding: "0.85rem 1.75rem",
              fontWeight: 700,
              fontSize: "0.95rem",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "0.5rem"
            }}
          >
            <Globe size={18} />
            <span>{t(language, "aboutExploreBtn")}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
