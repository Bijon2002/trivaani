import React from "react";
import { Activity } from "lucide-react";
import { ActionLogItem } from "../hooks/useSession";
import { t } from "../i18n";

interface ActionLogProps {
  logs: ActionLogItem[];
  sessionId: string;
  language: string;
}

export const ActionLog: React.FC<ActionLogProps> = ({ logs, sessionId, language }) => {
  return (
    <div className="card" style={{ flex: 1, minHeight: "260px" }}>
      <div className="card-title">
        <span style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Activity size={18} color="var(--primary)" />
          <span>{t(language, "actionLogTitle")}</span>
        </span>
        <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
          {t(language, "sessionLabel")}: {sessionId.substring(0, 10)}...
        </span>
      </div>

      <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        {logs.length === 0 ? (
          <div style={{ color: "var(--text-muted)", fontSize: "0.8rem", textAlign: "center", margin: "auto" }}>
            {t(language, "actionLogEmpty")}
          </div>
        ) : (
          logs.map((log) => (
            <div
              key={log.id}
              style={{
                background: "#f8fafc",
                border: "1px solid var(--border)",
                borderRadius: "6px",
                padding: "0.5rem",
                fontSize: "0.75rem"
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.2rem" }}>
                <span style={{ fontWeight: 700, color: "var(--primary)" }}>{log.tool}</span>
                <span style={{ color: "#94a3b8" }}>{log.timestamp}</span>
              </div>
              {log.args && Object.keys(log.args).length > 0 && (
                <div style={{ color: "#475569", fontFamily: "monospace", fontSize: "0.7rem" }}>
                  {t(language, "argsLabel")}: {JSON.stringify(log.args)}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
