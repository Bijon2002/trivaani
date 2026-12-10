import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, Camera, FileCheck2, Upload, Sparkles } from "lucide-react";
import { SessionData } from "../hooks/useSession";
import { t } from "../i18n";

interface DocumentScannerProps {
  serviceConfig: any;
  sessionData: SessionData | null;
  language: string;
  onUploadDocument: (docType: string, file: File) => Promise<any>;
}

export const DocumentScanner: React.FC<DocumentScannerProps> = ({
  serviceConfig,
  sessionData,
  language,
  onUploadDocument
}) => {
  const docs = serviceConfig?.required_documents || [];
  const [selectedDocType, setSelectedDocType] = useState<string>(docs[0]?.doc_type || "applicant_nic");
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [lastScanResult, setLastScanResult] = useState<any>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSelectedDocType(docs[0]?.doc_type || "applicant_nic");
    setLastScanResult(null);
  }, [serviceConfig?.service_id]);

  const uploaded = sessionData?.uploaded_documents || [];

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setIsScanning(true);
    setLastScanResult(null);
    try {
      const result = await onUploadDocument(selectedDocType, file);
      setLastScanResult(result);
    } catch (err) {
      setLastScanResult({
        status: "ERROR",
        error: err instanceof Error ? err.message : "Document upload failed."
      });
    } finally {
      setIsScanning(false);
    }
  };

  const handleScanSampleNIC = async () => {
    // Generate synthetic dummy image for instant testing in demo script
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 250;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(0, 0, 400, 250);
      ctx.fillStyle = "#003366";
      ctx.font = "bold 16px sans-serif";
      ctx.fillText("SRI LANKA NATIONAL IDENTITY CARD", 30, 40);
      ctx.fillStyle = "#1e293b";
      ctx.font = "14px sans-serif";
      ctx.fillText("NIC: 199512345678", 30, 90);
      ctx.fillText("Name: Kasun Perera", 30, 130);
      ctx.fillText("DOB: 1995-05-12", 30, 170);
      ctx.fillText("Address: Colombo", 30, 210);
    }

    canvas.toBlob(async (blob) => {
      if (blob) {
        const file = new File([blob], "synthetic_sample_nic.png", { type: "image/png" });
        setIsScanning(true);
        setLastScanResult(null);
        try {
          const result = await onUploadDocument("applicant_nic", file);
          setLastScanResult(result);
        } catch (err) {
          setLastScanResult({
            status: "ERROR",
            error: err instanceof Error ? err.message : "Document upload failed."
          });
        } finally {
          setIsScanning(false);
        }
      }
    });
  };

  return (
    <div className="card" data-tour-target="document-panel" style={{ marginBottom: "1.5rem" }}>
      <div className="card-title">
        <span style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Camera size={18} color="var(--primary)" />
          <span>{t(language, "docsTitle")}</span>
        </span>
        <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
          {t(language, "visionOcr")}
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
        {docs.map((doc: any) => {
          const isUploaded = uploaded.includes(doc.doc_type);
          return (
            <div
              key={doc.doc_type}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "0.6rem 0.8rem",
                borderRadius: "8px",
                background: isUploaded ? "#ecfdf5" : "#f8fafc",
                border: `1px solid ${isUploaded ? "#10b981" : "#e2e8f0"}`
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: "0.85rem", color: "#1e293b" }}>
                  {doc.title?.[language] || doc.title?.en}
                  {doc.mandatory && <span style={{ color: "red", marginLeft: "2px" }}>*</span>}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                  {isUploaded ? t(language, "verifiedVision") : (doc.description?.[language] || doc.description?.en)}
                </div>
              </div>

              <span
                style={{
                  fontSize: "0.75rem",
                  padding: "0.2rem 0.5rem",
                  borderRadius: "4px",
                  background: isUploaded ? "#d1fae5" : "#e2e8f0",
                  color: isUploaded ? "#065f46" : "#64748b",
                  fontWeight: 600,
                  display: "flex",
                  alignItems: "center",
                  gap: "0.25rem"
                }}
              >
                {isUploaded && <FileCheck2 size={12} />}
                <span>{isUploaded ? t(language, "uploaded") : t(language, "pending")}</span>
              </span>
            </div>
          );
        })}

        <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
          <select
            value={selectedDocType}
            onChange={(e) => setSelectedDocType(e.target.value)}
            style={{
              flex: 1,
              padding: "0.4rem",
              borderRadius: "6px",
              border: "1px solid var(--border)",
              fontSize: "0.85rem"
            }}
          >
            {docs.map((d: any) => (
              <option key={d.doc_type} value={d.doc_type}>
                {d.title?.[language] || d.title?.en}
              </option>
            ))}
          </select>

          <input
            type="file"
            ref={fileInputRef}
            style={{ display: "none" }}
            accept="image/*,.pdf,application/pdf"
            onChange={handleFileChange}
          />

          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isScanning}
            style={{
              background: "var(--primary)",
              color: "white",
              border: "none",
              borderRadius: "6px",
              padding: "0.4rem 0.8rem",
              fontSize: "0.85rem",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.3rem"
            }}
          >
            <Upload size={14} />
            <span>{isScanning ? t(language, "scanning") : t(language, "uploadPhoto")}</span>
          </button>

          <button
            onClick={handleScanSampleNIC}
            disabled={isScanning}
            style={{
              background: "#0284c7",
              color: "white",
              border: "none",
              borderRadius: "6px",
              padding: "0.4rem 0.6rem",
              fontSize: "0.8rem",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.25rem"
            }}
            title="Scan synthetic NIC test sample"
          >
            <Sparkles size={13} />
            <span>{t(language, "demoSample")}</span>
          </button>
        </div>

        {lastScanResult && lastScanResult.status === "ERROR" && (
          <div
            role="alert"
            style={{
              marginTop: "0.5rem",
              padding: "0.65rem 0.8rem",
              background: "#fef2f2",
              border: "1px solid #fecaca",
              borderRadius: "8px",
              color: "#991b1b",
              fontSize: "0.8rem",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem"
            }}
          >
            <AlertCircle size={15} />
            <span>{lastScanResult.error || "Document upload failed."}</span>
          </div>
        )}

        {lastScanResult && lastScanResult.extracted_fields && (
          <div style={{ marginTop: "0.5rem", padding: "0.75rem", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "8px", fontSize: "0.8rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.4rem" }}>
              <span style={{ fontWeight: 700, color: "#166534", display: "flex", alignItems: "center", gap: "0.3rem" }}>
                <FileCheck2 size={14} color="#166534" />
                <span>{t(language, "ocrVerified")}</span>
              </span>
              <span style={{ background: "#dcfce7", color: "#15803d", padding: "0.15rem 0.4rem", borderRadius: "4px", fontSize: "0.7rem", fontWeight: 700 }}>
                {Math.round((lastScanResult.confidence || 0.98) * 100)}% {t(language, "confidence")}
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
              {Object.entries(lastScanResult.extracted_fields).map(([k, v]) => (
                <div key={k} style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px dashed #dcfce7", paddingBottom: "2px" }}>
                  <span style={{ color: "#475569" }}>{k}:</span>
                  <span style={{ fontWeight: 600, color: "#0f172a" }}>{String(v)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
