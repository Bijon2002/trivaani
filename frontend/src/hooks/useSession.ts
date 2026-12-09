import { useCallback, useEffect, useRef, useState } from "react";
import { AudioRecorder } from "../audio/audioRecorder";
import { AudioPlayer } from "../audio/audioPlayer";
import { API_URL, WS_URL } from "../config";
import { rememberTrackingToken } from "../tracking";
import { t } from "../i18n";

const sessionErrorMessage = (error: unknown, language: string, fallback: string) => {
  if (error instanceof TypeError) {
    return t(language, "assistantServiceUnavailable");
  }
  return error instanceof Error ? error.message : fallback;
};

export interface FormFieldValue {
  value: any;
  source: string;
  confidence: number;
}

export interface MissingField {
  id: string;
  label?: string;
}

export interface MissingDocument {
  doc_type: string;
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
  consent_granted?: boolean;
  submission_snapshot_hash?: string;
  missing?: {
    is_complete: boolean;
    missing_fields: MissingField[];
    missing_documents: MissingDocument[];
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

export type AgentState =
  | "idle"
  | "connecting"
  | "live"
  | "simulated"
  | "degraded"
  | "unavailable";

export type SubmitState = "idle" | "submitting" | "success" | "error";

const newId = () => Math.random().toString(36).slice(2);

export function useSession() {
  const [sessionId, setSessionId] = useState<string>("");
  const [serviceId, setServiceId] = useState<string>("birth_certificate");
  const [language, setLanguage] = useState<string>("en");
  const [serviceConfig, setServiceConfig] = useState<any>(null);
  const [availableServices, setAvailableServices] = useState<any[]>([]);
  const [sessionData, setSessionData] = useState<SessionData | null>(null);
  const [conversation, setConversation] = useState<ChatMessage[]>([]);
  const [actionLogs, setActionLogs] = useState<ActionLogItem[]>([]);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [agentState, setAgentState] = useState<AgentState>("idle");
  const [agentMessage, setAgentMessage] = useState<string>("");
  const [activeFieldId, setActiveFieldId] = useState<string | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState<boolean>(false);
  const [showConsentModal, setShowConsentModal] = useState<boolean>(true);
  const [simpleMode, setSimpleMode] = useState<boolean>(false);
  const [submitState, setSubmitState] = useState<SubmitState>("idle");
  const [submitError, setSubmitError] = useState<string>("");
  const [trackingToken, setTrackingToken] = useState<string>("");

  const wsRef = useRef<WebSocket | null>(null);
  const audioRecorderRef = useRef<AudioRecorder | null>(null);
  const audioPlayerRef = useRef<AudioPlayer | null>(null);
  const sessionIdRef = useRef<string>("");
  const sessionTokenRef = useRef<string>("");
  const serviceIdRef = useRef<string>("birth_certificate");
  const languageRef = useRef<string>("en");
  const consentAcceptedRef = useRef<boolean>(false);
  const intentionalCloseRef = useRef<boolean>(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const creatingSessionRef = useRef<Promise<string> | null>(null);
  const fieldSeqRef = useRef<Record<string, number>>({});
  const connectRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);
  useEffect(() => {
    serviceIdRef.current = serviceId;
  }, [serviceId]);
  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    if (trackingToken && sessionData?.submission_id) {
      rememberTrackingToken(sessionData.submission_id, trackingToken);
    }
  }, [trackingToken, sessionData?.submission_id]);

  useEffect(() => {
    fetch(`${API_URL}/api/services`)
      .then((res) => res.json())
      .then((data) => setAvailableServices(data.services || []))
      .catch(() => setAvailableServices([]));
  }, []);

  useEffect(() => {
    fetch(`${API_URL}/api/services/${serviceId}`)
      .then((res) => {
        if (!res.ok) throw new Error("Service config unavailable");
        return res.json();
      })
      .then((data) => setServiceConfig(data))
      .catch(() => setServiceConfig(null));
  }, [serviceId]);

  useEffect(() => {
    return () => {
      intentionalCloseRef.current = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (audioRecorderRef.current) audioRecorderRef.current.stop();
      if (wsRef.current) wsRef.current.close();
      if (audioPlayerRef.current) audioPlayerRef.current.stop();
    };
  }, []);

  const authHeaders = useCallback((json = false): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (json) headers["Content-Type"] = "application/json";
    if (sessionTokenRef.current) {
      headers["X-Session-Token"] = sessionTokenRef.current;
    }
    return headers;
  }, []);

  const appendSystemMessage = useCallback((text: string) => {
    setConversation((prev) => [
      ...prev,
      {
        id: newId(),
        speaker: "system",
        text,
        timestamp: new Date().toLocaleTimeString()
      }
    ]);
  }, []);

  const highlightField = useCallback((fieldId: string) => {
    setActiveFieldId(fieldId);
    window.setTimeout(() => {
      setActiveFieldId((current) => (current === fieldId ? null : current));
    }, 2800);
  }, []);

  const handleServerMessage = useCallback(
    (msg: any) => {
      const timeStr = new Date().toLocaleTimeString();

      if (msg.type === "session_init") {
        setSessionData(msg.state);
      } else if (msg.type === "agent_state") {
        setAgentState(msg.state);
        if (msg.message) setAgentMessage(msg.message);
      } else if (msg.type === "transcript") {
        setConversation((prev) => [
          ...prev,
          {
            id: newId(),
            speaker: msg.speaker || "agent",
            text: msg.text,
            timestamp: timeStr
          }
        ]);
        if (msg.updated_field) highlightField(msg.updated_field);
        if (msg.state) setSessionData(msg.state);
      } else if (msg.type === "audio") {
        if (!audioPlayerRef.current) audioPlayerRef.current = new AudioPlayer();
        audioPlayerRef.current.playChunk(msg.data);
      } else if (msg.type === "tool_executed") {
        setActionLogs((prev) => [
          ...prev,
          {
            id: newId(),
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
          setSubmitState("idle");
        }
        if (
          msg.tool === "submit_application" &&
          msg.result?.status === "SUCCESS"
        ) {
          setSubmitState("success");
          setSubmitError("");
          if (msg.result.tracking_token) setTrackingToken(msg.result.tracking_token);
        }
        if (msg.state) setSessionData(msg.state);
      } else if (msg.type === "confirmation_requested") {
        setShowConfirmModal(true);
        setSubmitState("idle");
        setSubmitError("");
        if (msg.state) setSessionData(msg.state);
      } else if (msg.type === "confirmed") {
        setSubmitState("idle");
        setSubmitError("");
        if (msg.state) setSessionData(msg.state);
      } else if (msg.type === "language_switched") {
        setLanguage(msg.language);
        languageRef.current = msg.language;
        if (msg.state) setSessionData(msg.state);
      } else if (msg.type === "submit_result") {
        if (msg.state) setSessionData(msg.state);
        if (msg.result?.status === "SUCCESS") {
          setSubmitState("success");
          setSubmitError("");
          if (msg.result.tracking_token) setTrackingToken(msg.result.tracking_token);
        } else {
          setSubmitState("error");
          setSubmitError(
            msg.result?.error || msg.result?.message || "Submission failed."
          );
        }
      } else if (msg.type === "warning") {
        setAgentMessage(msg.message || "Voice connection warning.");
        if (msg.message) appendSystemMessage(msg.message);
      }
    },
    [appendSystemMessage, highlightField]
  );

  const scheduleReconnect = useCallback(() => {
    if (intentionalCloseRef.current || !sessionTokenRef.current) return;
    if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
    const attempt = Math.min(reconnectAttemptRef.current + 1, 5);
    reconnectAttemptRef.current = attempt;
    const delay = Math.min(1000 * 2 ** (attempt - 1), 10000);
    reconnectTimerRef.current = window.setTimeout(() => {
      void connectRef.current();
    }, delay);
  }, []);

  const connectWebSocket = useCallback(async () => {
    const sid = sessionIdRef.current;
    const token = sessionTokenRef.current;
    if (!sid || !token || !consentAcceptedRef.current) return;
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    intentionalCloseRef.current = false;
    setAgentState("connecting");
    const params = new URLSearchParams({
      session_id: sid,
      token,
      service_id: serviceIdRef.current,
      language: languageRef.current
    });
    const ws = new WebSocket(`${WS_URL}/ws/session?${params.toString()}`);
    wsRef.current = ws;

    ws.onopen = () => {
      setIsConnected(true);
      reconnectAttemptRef.current = 0;
    };
    ws.onclose = (event) => {
      setIsConnected(false);
      if (audioRecorderRef.current) {
        audioRecorderRef.current.stop();
        audioRecorderRef.current = null;
        setIsRecording(false);
      }
      if (intentionalCloseRef.current) return;
      if (event.code === 1008) {
        setAgentState("unavailable");
        setAgentMessage(
          "The voice session was rejected. Reload the page to start a new session."
        );
        return;
      }
      setAgentState((current) =>
        current === "idle" || current === "connecting" ? "degraded" : current
      );
      scheduleReconnect();
    };
    ws.onerror = () => {
      setAgentMessage(t(languageRef.current, "voiceConnectionIssue"));
    };
    ws.onmessage = (event) => {
      try {
        handleServerMessage(JSON.parse(event.data));
      } catch {
        appendSystemMessage("Received an unreadable server message.");
      }
    };
  }, [appendSystemMessage, handleServerMessage, scheduleReconnect]);

  useEffect(() => {
    connectRef.current = connectWebSocket;
  }, [connectWebSocket]);

  const ensureSession = useCallback(
    async (targetService?: string, targetLanguage?: string, force = false) => {
      if (!consentAcceptedRef.current) {
        throw new Error("Citizen consent is required before starting a session.");
      }
      const service = targetService || serviceIdRef.current;
      const lang = targetLanguage || languageRef.current;
      if (
        !force &&
        sessionIdRef.current &&
        sessionTokenRef.current &&
        serviceIdRef.current === service
      ) {
        return sessionIdRef.current;
      }
      if (creatingSessionRef.current) return creatingSessionRef.current;

      const promise = (async () => {
        const res = await fetch(`${API_URL}/api/session`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            consent: true,
            service_id: service,
            language: lang
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.detail || "Unable to start a secure session.");
        }
        sessionIdRef.current = data.session_id;
        sessionTokenRef.current = data.session_token;
        serviceIdRef.current = service;
        languageRef.current = lang;
        setSessionId(data.session_id);
        setSessionData(data.state);
        setSubmitState("idle");
        setSubmitError("");
        setTrackingToken("");
        return data.session_id as string;
      })();

      creatingSessionRef.current = promise;
      try {
        return await promise;
      } finally {
        creatingSessionRef.current = null;
      }
    },
    []
  );

  const reconnectWithNewLanguage = useCallback(
    async (newLanguage: string) => {
      intentionalCloseRef.current = true;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setIsConnected(false);
      if (sessionIdRef.current && sessionTokenRef.current) {
        try {
          const res = await fetch(
            `${API_URL}/api/session/${sessionIdRef.current}/language`,
            {
              method: "POST",
              headers: authHeaders(true),
              body: JSON.stringify({ language: newLanguage })
            }
          );
          if (!res.ok) {
            throw new Error("Language update failed.");
          }
        } catch {
          setAgentMessage("Language updated locally. Reconnect to refresh voice.");
        }
      }
      window.setTimeout(() => {
        intentionalCloseRef.current = false;
        void connectRef.current();
      }, 180);
    },
    [authHeaders]
  );

  const switchLanguage = useCallback(
    (newLang: string) => {
      if (newLang === languageRef.current) return;
      languageRef.current = newLang;
      setLanguage(newLang);
      void reconnectWithNewLanguage(newLang);
    },
    [reconnectWithNewLanguage]
  );

  const switchService = useCallback(
    (newServiceId: string) => {
      if (newServiceId === serviceIdRef.current && sessionIdRef.current) return;
      intentionalCloseRef.current = true;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (audioRecorderRef.current) {
        audioRecorderRef.current.stop();
        audioRecorderRef.current = null;
      }
      setIsRecording(false);
      setIsConnected(false);
      setAgentState("idle");
      setAgentMessage("");
      setSessionData(null);
      setConversation([]);
      setActionLogs([]);
      setShowConfirmModal(false);
      setSubmitState("idle");
      setSubmitError("");
      setTrackingToken("");
      sessionIdRef.current = "";
      sessionTokenRef.current = "";
      serviceIdRef.current = newServiceId;
      setServiceId(newServiceId);
      setSessionId("");
      if (!consentAcceptedRef.current) return;
      void (async () => {
        try {
          await ensureSession(newServiceId, languageRef.current, true);
          intentionalCloseRef.current = false;
          await connectWebSocket();
        } catch (err) {
          setAgentState("unavailable");
          setAgentMessage(
            sessionErrorMessage(err, languageRef.current, "Unable to start the service.")
          );
        }
      })();
    },
    [connectWebSocket, ensureSession]
  );

  const acceptConsent = useCallback(async () => {
    consentAcceptedRef.current = true;
    setShowConsentModal(false);
    try {
      await ensureSession(serviceIdRef.current, languageRef.current, true);
      await connectWebSocket();
    } catch (err) {
      setAgentState("unavailable");
      const message = sessionErrorMessage(
        err,
        languageRef.current,
        "Unable to start a secure session."
      );
      setAgentMessage(message);
      appendSystemMessage(message);
    }
  }, [appendSystemMessage, connectWebSocket, ensureSession]);

  const toggleRecording = useCallback(async () => {
    if (isRecording) {
      if (audioRecorderRef.current) {
        audioRecorderRef.current.stop();
        audioRecorderRef.current = null;
      }
      setIsRecording(false);
      return;
    }
    try {
      await ensureSession();
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        await connectWebSocket();
      }
      await new Promise<void>((resolve) => {
        let attempts = 0;
        const check = window.setInterval(() => {
          attempts += 1;
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            window.clearInterval(check);
            resolve();
          } else if (attempts > 40) {
            window.clearInterval(check);
            resolve();
          }
        }, 100);
      });
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        appendSystemMessage(
          "Voice connection is unavailable. You can type or fill the form manually."
        );
        return;
      }
      audioRecorderRef.current = new AudioRecorder((base64Chunk) => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "audio", data: base64Chunk }));
        }
      });
      await audioRecorderRef.current.start();
      setIsRecording(true);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Microphone access failed.";
      setAgentMessage(message);
      appendSystemMessage(message);
    }
  }, [appendSystemMessage, connectWebSocket, ensureSession, isRecording]);

  const sendTextMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      try {
        await ensureSession();
      } catch (err) {
        appendSystemMessage(
          sessionErrorMessage(err, languageRef.current, "Unable to start a session.")
        );
        return;
      }
      setConversation((prev) => [
        ...prev,
        {
          id: newId(),
          speaker: "user",
          text: trimmed,
          timestamp: new Date().toLocaleTimeString()
        }
      ]);

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "text", text: trimmed }));
        return;
      }

      try {
        const res = await fetch(
          `${API_URL}/api/session/${sessionIdRef.current}/chat`,
          {
            method: "POST",
            headers: authHeaders(true),
            body: JSON.stringify({
              text: trimmed,
              language: languageRef.current,
              service_id: serviceIdRef.current
            })
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.detail || "The assistant is unavailable.");
        }
        if (data.state) setSessionData(data.state);
        if (Array.isArray(data.executed_tools)) {
          for (const item of data.executed_tools) {
            setActionLogs((prev) => [
              ...prev,
              {
                id: newId(),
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
              setSubmitState("idle");
            }
            if (
              item.tool === "submit_application" &&
              item.result?.status === "SUCCESS"
            ) {
              setSubmitState("success");
              setSubmitError("");
              if (item.result.tracking_token) {
                setTrackingToken(item.result.tracking_token);
              }
            }
          }
        }
        if (data.reply) {
          setConversation((prev) => [
            ...prev,
            {
              id: newId(),
              speaker: "agent",
              text: data.reply,
              timestamp: new Date().toLocaleTimeString()
            }
          ]);
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "The assistant is unavailable.";
        setAgentMessage(message);
        appendSystemMessage(message);
      }
    },
    [appendSystemMessage, authHeaders, ensureSession, highlightField]
  );

  const updateFieldManual = useCallback(
    async (fieldId: string, value: string) => {
      highlightField(fieldId);
      try {
        await ensureSession();
      } catch {
        return;
      }
      const seq = (fieldSeqRef.current[fieldId] || 0) + 1;
      fieldSeqRef.current[fieldId] = seq;
      try {
        const res = await fetch(
          `${API_URL}/api/session/${sessionIdRef.current}/field`,
          {
            method: "POST",
            headers: authHeaders(true),
            body: JSON.stringify({
              field_id: fieldId,
              value,
              source: "manual"
            })
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.detail || "Unable to save this field.");
        }
        if (fieldSeqRef.current[fieldId] === seq && data.state) {
          setSessionData(data.state);
        }
      } catch (err) {
        appendSystemMessage(
          err instanceof Error ? err.message : "Unable to save this field."
        );
      }
    },
    [appendSystemMessage, authHeaders, ensureSession, highlightField]
  );

  const userConfirm = useCallback(async () => {
    try {
      await ensureSession();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Unable to confirm the application."
      );
      return;
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "confirm" }));
      return;
    }
    try {
      const res = await fetch(
        `${API_URL}/api/session/${sessionIdRef.current}/confirm`,
        { method: "POST", headers: authHeaders() }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Confirmation failed.");
      if (data.state) setSessionData(data.state);
      setSubmitState("idle");
      setSubmitError("");
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Unable to confirm the application."
      );
    }
  }, [authHeaders, ensureSession]);

  const submitApplication = useCallback(async () => {
    setSubmitState("submitting");
    setSubmitError("");
    try {
      await ensureSession();
    } catch (err) {
      setSubmitState("error");
      setSubmitError(
        err instanceof Error ? err.message : "Unable to submit the application."
      );
      return;
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "submit" }));
      return;
    }
    try {
      const res = await fetch(
        `${API_URL}/api/session/${sessionIdRef.current}/submit`,
        { method: "POST", headers: authHeaders() }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Submission failed.");
      if (data.state) setSessionData(data.state);
      if (data.tracking_token) setTrackingToken(data.tracking_token);
      setSubmitState("success");
    } catch (err) {
      setSubmitState("error");
      setSubmitError(
        err instanceof Error ? err.message : "Unable to submit the application."
      );
    }
  }, [authHeaders, ensureSession]);

  const uploadDocument = useCallback(
    async (docType: string, file: File, apply: boolean = true) => {
      try {
        await ensureSession();
      } catch (err) {
        return {
          status: "ERROR",
          error: err instanceof Error ? err.message : "Unable to start a session."
        };
      }
      const formData = new FormData();
      formData.append("doc_type", docType);
      formData.append("file", file);
      formData.append("apply", apply ? "true" : "false");
      try {
        const res = await fetch(
          `${API_URL}/api/session/${sessionIdRef.current}/document`,
          {
            method: "POST",
            headers: authHeaders(),
            body: formData
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const error = data.detail || "Document upload failed.";
          setActionLogs((prev) => [
            ...prev,
            {
              id: newId(),
              tool: "read_document (Vision OCR)",
              args: { doc_type: docType, filename: file.name },
              result: { status: "ERROR", error },
              timestamp: new Date().toLocaleTimeString()
            }
          ]);
          return { status: "ERROR", error };
        }
        if (data.state) setSessionData(data.state);
        setActionLogs((prev) => [
          ...prev,
          {
            id: newId(),
            tool: "read_document (Vision OCR)",
            args: { doc_type: docType, filename: file.name },
            result: data.extracted_fields,
            timestamp: new Date().toLocaleTimeString()
          }
        ]);
        return data;
      } catch (err) {
        const error =
          err instanceof Error ? err.message : "Document upload failed.";
        return { status: "ERROR", error };
      }
    },
    [authHeaders, ensureSession]
  );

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
    agentState,
    agentMessage,
    activeFieldId,
    showConfirmModal,
    showConsentModal,
    simpleMode,
    submitState,
    submitError,
    trackingToken,
    setShowConfirmModal,
    setShowConsentModal,
    setSimpleMode,
    acceptConsent,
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
