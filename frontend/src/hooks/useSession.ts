import { useState, useEffect, useRef, useCallback } from "react";
import { AudioRecorder } from "../audio/audioRecorder";
import { AudioPlayer } from "../audio/audioPlayer";
import { API_URL, WS_URL } from "../config";

export interface FormFieldValue {
  value: any;
  source: string;
  confidence: number;
}

export interface MissingItem {
  id?: string;
  doc_type?: string;
  label?: string;
  title?: string;
}

export interface SessionData {
  session_id: string;
  service_id: string;
  language: string;
  form_data: Record<string, FormFieldValue>;
  uploaded_documents: string[];
  confirmation_requested: boolean;
  confirmation_summary?: string;
  confirmed: boolean;
  submitted: boolean;
  submission_id?: string;
  missing?: {
    is_complete: boolean;
    missing_fields: MissingItem[];
    missing_documents: MissingItem[];
    filled_fields_count: number;
    total_required_fields: number;
  };
}

export interface ChatMessage {
  id: string;
  speaker: "agent" | "user" | "system";
  text: string;
  timestamp: string;
}

export interface ActionLogItem {
  id: string;
  tool: string;
  args?: any;
  result?: any;
  timestamp: string;
}

export function useSession() {
  const [sessionId, setSessionId] = useState<string>(() => "triv-" + Math.random().toString(36).substring(2, 9));
  const [serviceId, setServiceId] = useState<string>("birth_certificate");
  const [language, setLanguage] = useState<string>("en");
  const [serviceConfig, setServiceConfig] = useState<any>(null);
  const [availableServices, setAvailableServices] = useState<any[]>([]);
  const [sessionData, setSessionData] = useState<SessionData | null>(null);
  const [conversation, setConversation] = useState<ChatMessage[]>([]);
  const [actionLogs, setActionLogs] = useState<ActionLogItem[]>([]);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [activeFieldId, setActiveFieldId] = useState<string | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState<boolean>(false);
  const [showConsentModal, setShowConsentModal] = useState<boolean>(true);
  const [simpleMode, setSimpleMode] = useState<boolean>(false);

  const wsRef = useRef<WebSocket | null>(null);
  const audioRecorderRef = useRef<AudioRecorder | null>(null);
  const audioPlayerRef = useRef<AudioPlayer | null>(null);

  // Load available services and config, then auto-connect WebSocket
  useEffect(() => {
    fetch(`${API_URL}/api/services`)
      .then((res) => res.json())
      .then((data) => setAvailableServices(data.services || []))
      .catch((err) => console.error("Error fetching services:", err));

    fetch(`${API_URL}/api/services/${serviceId}`)
      .then((res) => res.json())
      .then((data) => setServiceConfig(data))
      .catch((err) => console.error("Error fetching service config:", err));

    // Auto-connect WebSocket after a short delay so backend has time to start
    const timer = setTimeout(() => {
      connectWebSocket();
    }, 800);
    return () => clearTimeout(timer);
  }, [serviceId]);

  // Connect WebSocket
  const connectWebSocket = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.close();
    }

    const wsUrl = `${WS_URL}/ws/session?session_id=${sessionId}&service_id=${serviceId}&language=${language}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setIsConnected(true);
      console.log("WebSocket connected to Trivaani voice bridge.");
    };

    ws.onclose = () => {
      setIsConnected(false);
      console.log("WebSocket disconnected. Will reconnect in 3s...");
      // Auto-reconnect after 3s unless intentionally closed
      setTimeout(() => {
        if (wsRef.current === ws) {
          connectWebSocket();
        }
      }, 3000);
    };

    ws.onerror = (err) => {
      console.error("WebSocket error:", err);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        handleServerMessage(msg);
      } catch (e) {
        console.error("Error parsing WS message:", e);
      }
    };
  }, [sessionId, serviceId, language]);

  const handleServerMessage = (msg: any) => {
    const timeStr = new Date().toLocaleTimeString();

    if (msg.type === "session_init") {
      setSessionData(msg.state);
    } else if (msg.type === "transcript") {
      setConversation((prev) => [
        ...prev,
        {
          id: Math.random().toString(),
          speaker: msg.speaker || "agent",
          text: msg.text,
          timestamp: timeStr
        }
      ]);
      if (msg.updated_field) {
        highlightField(msg.updated_field);
      }
      if (msg.state) {
        setSessionData(msg.state);
      }
    } else if (msg.type === "audio") {
      if (!audioPlayerRef.current) {
        audioPlayerRef.current = new AudioPlayer();
      }
      audioPlayerRef.current.playChunk(msg.data);
    } else if (msg.type === "tool_executed") {
      setActionLogs((prev) => [
        ...prev,
        {
          id: Math.random().toString(),
          tool: msg.tool,
          args: msg.args,
          result: msg.result,
          timestamp: timeStr
        }
      ]);
      if (msg.tool === "set_form_field" && msg.args?.field_id) {
        highlightField(msg.args.field_id);
      }
      if (msg.tool === "request_confirmation") {
        setShowConfirmModal(true);
      }
      if (msg.state) {
        setSessionData(msg.state);
      }
    } else if (msg.type === "confirmation_requested") {
      setShowConfirmModal(true);
      if (msg.state) setSessionData(msg.state);
    } else if (msg.type === "confirmed" || msg.type === "submit_result") {
      if (msg.state) setSessionData(msg.state);
    } else if (msg.type === "language_switched") {
      setLanguage(msg.language);
      if (msg.state) setSessionData(msg.state);
    }
  };

  const highlightField = (fieldId: string) => {
    setActiveFieldId(fieldId);
    setTimeout(() => {
      setActiveFieldId((curr) => (curr === fieldId ? null : curr));
    }, 2800);
  };

  const toggleRecording = async () => {
    if (isRecording) {
      if (audioRecorderRef.current) {
        audioRecorderRef.current.stop();
        audioRecorderRef.current = null;
      }
      setIsRecording(false);
    } else {
      try {
        // Connect if not already connected
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
          connectWebSocket();
          // Wait for connection (up to 3 seconds)
          await new Promise<void>((resolve) => {
            let attempts = 0;
            const check = setInterval(() => {
              attempts++;
              if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                clearInterval(check);
                resolve();
              } else if (attempts > 30) {
                clearInterval(check);
                resolve(); // proceed anyway (text chat still works)
              }
            }, 100);
          });
        }
        audioRecorderRef.current = new AudioRecorder((base64Chunk) => {
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: "audio", data: base64Chunk }));
          }
        });
        await audioRecorderRef.current.start();
        setIsRecording(true);
      } catch (err) {
        console.error("Microphone access error:", err);
      }
    }
  };

  const sendTextMessage = async (text: string) => {
    if (!text.trim()) return;
    const trimmed = text.trim();
    const timeStr = new Date().toLocaleTimeString();
    setConversation((prev) => [
      ...prev,
      {
        id: Math.random().toString(),
        speaker: "user",
        text: trimmed,
        timestamp: timeStr
      }
    ]);

    try {
      const res = await fetch(`${API_URL}/api/session/${sessionId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed, language, service_id: serviceId })
      });
      const data = await res.json();
      if (data.state) {
        setSessionData(data.state);
      }
      if (Array.isArray(data.executed_tools)) {
        for (const item of data.executed_tools) {
          setActionLogs((prev) => [
            ...prev,
            {
              id: Math.random().toString(),
              tool: item.tool,
              args: item.args,
              result: item.result,
              timestamp: new Date().toLocaleTimeString()
            }
          ]);
          if (item.tool === "set_form_field" && item.args?.field_id) {
            highlightField(item.args.field_id);
          }
          if (item.tool === "request_confirmation") {
            setShowConfirmModal(true);
          }
        }
      }
      if (data.reply) {
        setConversation((prev) => [
          ...prev,
          {
            id: Math.random().toString(),
            speaker: "agent",
            text: data.reply,
            timestamp: new Date().toLocaleTimeString()
          }
        ]);
      }
    } catch (err) {
      console.error("Chat error:", err);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "text", text: trimmed }));
      }
    }
  };

  const switchLanguage = (newLang: string) => {
    setLanguage(newLang);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "switch_language", language: newLang }));
    }
  };

  const switchService = (newServiceId: string) => {
    setServiceId(newServiceId);
    setSessionId("triv-" + Math.random().toString(36).substring(2, 9));
    setConversation([]);
    setActionLogs([]);
    setShowConfirmModal(false);
  };

  const updateFieldManual = async (fieldId: string, value: string) => {
    highlightField(fieldId);
    try {
      const res = await fetch(`${API_URL}/api/session/${sessionId}/field`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field_id: fieldId, value, source: "manual", service_id: serviceId, language })
      });
      const data = await res.json();
      if (data.state) setSessionData(data.state);
    } catch (err) {
      console.error("Error updating field:", err);
    }
  };

  const userConfirm = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "confirm" }));
    } else {
      fetch(`${API_URL}/api/session/${sessionId}/confirm?service_id=${serviceId}&language=${language}`, { method: "POST" })
        .then((res) => res.json())
        .then((data) => {
          if (data.state) setSessionData(data.state);
        });
    }
  };

  const submitApplication = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "submit" }));
    } else {
      fetch(`${API_URL}/api/session/${sessionId}/submit?service_id=${serviceId}&language=${language}`, { method: "POST" })
        .then((res) => res.json())
        .then((data) => {
          if (data.state) setSessionData(data.state);
        });
    }
    setShowConfirmModal(false);
  };

  const uploadDocument = async (docType: string, file: File) => {
    const formData = new FormData();
    formData.append("doc_type", docType);
    formData.append("service_id", serviceId);
    formData.append("language", language);
    formData.append("file", file);

    try {
      const res = await fetch(`${API_URL}/api/session/${sessionId}/document`, {
        method: "POST",
        body: formData
      });
      const data = await res.json();
      if (data.state) {
        setSessionData(data.state);
      }
      setActionLogs((prev) => [
        ...prev,
        {
          id: Math.random().toString(),
          tool: "read_document (Vision OCR)",
          args: { doc_type: docType, filename: file.name },
          result: data.extracted_fields,
          timestamp: new Date().toLocaleTimeString()
        }
      ]);
      return data;
    } catch (err) {
      console.error("Error uploading document:", err);
      return null;
    }
  };

  return {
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
  };
}
