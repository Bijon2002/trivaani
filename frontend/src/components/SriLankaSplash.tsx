import React, { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";

interface SriLankaSplashProps {
  onComplete?: () => void;
}

export const SriLankaSplash: React.FC<SriLankaSplashProps> = ({ onComplete }) => {
  const [fading, setFading] = useState(false);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const fadeTimer = setTimeout(() => setFading(true), 1150);
    const removeTimer = setTimeout(() => {
      setVisible(false);
      onComplete?.();
    }, 1550);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(removeTimer);
    };
  }, [onComplete]);

  if (!visible) return null;

  return (
    <div className={`sl-splash-overlay ${fading ? "fade-out" : ""}`} aria-live="polite">
      <div className="sl-splash-card">
        {/* Animated Sri Lankan National Color Ring + Crest */}
        <div className="sl-crest-wrapper">
          <div className="sl-ring-outer" />
          <div className="sl-ring-inner" />
          <div className="sl-crest-core">
            <ShieldCheck size={38} color="#FFBE29" />
          </div>
        </div>

        {/* Trilingual Sri Lankan Greeting */}
        <div className="sl-splash-trilingual">
          <span>ආයුබෝවන්</span>
          <span className="sl-dot">·</span>
          <span>வணக்கம்</span>
          <span className="sl-dot">·</span>
          <span>Welcome</span>
        </div>

        <h1 className="sl-splash-title">TRIVAANI · gov.lk</h1>
        <p className="sl-splash-subtitle">
          Democratic Socialist Republic of Sri Lanka · Digital Public Services
        </p>

        {/* National Flag Colors Progress Bar */}
        <div className="sl-progress-track">
          <div className="sl-progress-fill" />
        </div>
      </div>
    </div>
  );
};
