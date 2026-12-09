from __future__ import annotations

import asyncio
import base64
import json
import os
from typing import Any, Dict, Optional

from fastapi import WebSocket, WebSocketDisconnect
from google import genai
from google.genai import types

from backend.audit import audit_logger
from backend.prompts import get_system_prompt_for_session
from backend.security import get_max_text_length, is_demo_mode
from backend.session_state import SessionState
from backend.session_store import session_store
from backend.tools import TOOL_DECLARATIONS, execute_tool

MAX_AUDIO_CHUNK_BYTES = 2 * 1024 * 1024


class VoiceBridgeSession:
    def __init__(self, websocket: WebSocket, session_state: SessionState):
        self.ws: WebSocket = websocket
        self.state: SessionState = session_state
        self.api_key: Optional[str] = os.getenv("GEMINI_API_KEY")
        self.live_model: str = os.getenv(
            "LIVE_MODEL", "gemini-2.5-flash-native-audio-latest"
        )
        self.is_connected: bool = True
        self._greeted: bool = False

    async def _send(self, payload: Dict[str, Any]) -> None:
        try:
            await self.ws.send_json(payload)
        except Exception:
            self.is_connected = False

    async def _save(self) -> bool:
        try:
            await session_store.save(self.state)
            return True
        except Exception:
            await self._send(
                {
                    "type": "warning",
                    "message": "Unable to persist the session. Please retry.",
                }
            )
            return False

    async def run(self) -> None:
        await audit_logger.log_event(
            self.state.session_id,
            "SESSION_START",
            "citizen",
            {
                "service_id": self.state.service_id,
                "language": self.state.language,
            },
        )
        await self._send(
            {
                "type": "session_init",
                "session_id": self.state.session_id,
                "service_id": self.state.service_id,
                "language": self.state.language,
                "state": self.state.to_dict(),
            }
        )

        has_key = bool(
            self.api_key
            and not self.api_key.startswith("your_")
            and self.api_key != "fake_test_key"
        )
        if not has_key:
            if is_demo_mode() and self.state.service_id == "birth_certificate":
                await self._send(
                    {
                        "type": "agent_state",
                        "state": "simulated",
                        "message": "Demo mode active. Responses are synthetic.",
                    }
                )
                await self._run_simulated_mode()
                return
            await self._send(
                {
                    "type": "agent_state",
                    "state": "unavailable",
                    "message": "Live voice is not configured on this server.",
                }
            )
            await self._send(
                {
                    "type": "warning",
                    "message": "Live voice is unavailable. You can still fill the form manually.",
                }
            )
            await self.ws.close(code=1011)
            return

        try:
            await self._run_live_gemini()
        except Exception as exc:
            await self._send(
                {
                    "type": "agent_state",
                    "state": "degraded",
                    "message": "Live voice connection failed.",
                }
            )
            await self._send(
                {
                    "type": "warning",
                    "message": "Live voice connection was interrupted. You can retry or fill the form manually.",
                }
            )
            if is_demo_mode() and self.state.service_id == "birth_certificate":
                await self._run_simulated_mode()
            else:
                await self.ws.close(code=1011)
            print(f"Live voice error: {type(exc).__name__}")

    async def _handle_control(self, msg: Dict[str, Any]) -> bool:
        msg_type = msg.get("type")
        if msg_type == "switch_language":
            new_lang = str(msg.get("language", "en"))
            if self.state.set_language(new_lang):
                await audit_logger.log_event(
                    self.state.session_id,
                    "LANGUAGE_CHANGED",
                    "citizen",
                    {"language": new_lang},
                )
                await self._save()
                await self._send(
                    {
                        "type": "language_switched",
                        "language": new_lang,
                        "state": self.state.to_dict(),
                    }
                )
            return True

        if msg_type == "confirm":
            try:
                self.state.user_confirm()
            except ValueError:
                return True
            await audit_logger.log_event(
                self.state.session_id, "CONFIRMED", "citizen", {}
            )
            await self._save()
            await self._send(
                {"type": "confirmed", "state": self.state.to_dict()}
            )
            return True

        if msg_type == "submit":
            result = await execute_tool("submit_application", {}, self.state)
            await self._send(
                {
                    "type": "submit_result",
                    "result": result,
                    "state": self.state.to_dict(),
                }
            )
            return True

        return False

    async def _run_live_gemini(self) -> None:
        client = genai.Client(
            api_key=self.api_key, http_options={"api_version": "v1alpha"}
        )
        system_prompt = get_system_prompt_for_session(
            self.state.config.title.get(self.state.language),
            self.state.language,
        )
        gemini_tools = [{"function_declarations": TOOL_DECLARATIONS}]
        live_config = types.LiveConnectConfig(
            response_modalities=["AUDIO"],
            system_instruction=types.Content(
                parts=[types.Part.from_text(text=system_prompt)]
            ),
            tools=gemini_tools,
        )

        while self.is_connected:
            try:
                async with client.aio.live.connect(
                    model=self.live_model, config=live_config
                ) as session:
                    await self._send(
                        {
                            "type": "agent_state",
                            "state": "live",
                            "message": "Live voice connected.",
                        }
                    )
                    if not self._greeted:
                        self._greeted = True
                        try:
                            service_title = self.state.config.title.get(
                                self.state.language
                            )
                            await session.send(
                                input=(
                                    f"Greet the citizen warmly in language "
                                    f"'{self.state.language}' and ask for the first "
                                    f"required detail for {service_title}."
                                ),
                                end_of_turn=True,
                            )
                        except Exception:
                            pass

                    live_active = True

                    async def gemini_to_browser() -> None:
                        nonlocal live_active
                        try:
                            while self.is_connected and live_active:
                                async for response in session.receive():
                                    server_content = response.server_content
                                    if server_content is not None:
                                        model_turn = server_content.model_turn
                                        if model_turn is not None:
                                            for part in model_turn.parts:
                                                if getattr(part, "thought", False):
                                                    continue
                                                if part.inline_data:
                                                    audio_b64 = base64.b64encode(
                                                        part.inline_data.data
                                                    ).decode("utf-8")
                                                    await self._send(
                                                        {
                                                            "type": "audio",
                                                            "data": audio_b64,
                                                        }
                                                    )
                                                elif part.text:
                                                    await self._send(
                                                        {
                                                            "type": "transcript",
                                                            "speaker": "agent",
                                                            "text": part.text,
                                                        }
                                                    )

                                    tool_call = response.tool_call
                                    if tool_call is not None:
                                        responses = []
                                        for fc in tool_call.function_calls:
                                            tool_result = await execute_tool(
                                                fc.name, fc.args or {}, self.state
                                            )
                                            responses.append(
                                                types.FunctionResponse(
                                                    name=fc.name,
                                                    id=fc.id,
                                                    response=tool_result,
                                                )
                                            )
                                            await self._send(
                                                {
                                                    "type": "tool_executed",
                                                    "tool": fc.name,
                                                    "args": fc.args,
                                                    "result": tool_result,
                                                    "state": self.state.to_dict(),
                                                }
                                            )
                                        await session.send(
                                            input=types.LiveClientToolResponse(
                                                function_responses=responses
                                            )
                                        )
                                await asyncio.sleep(0.05)
                        except Exception:
                            live_active = False

                    async def browser_to_gemini() -> None:
                        nonlocal live_active
                        try:
                            while self.is_connected and live_active:
                                msg_str = await self.ws.receive_text()
                                msg = json.loads(msg_str)
                                msg_type = msg.get("type")

                                if await self._handle_control(msg):
                                    if msg_type == "switch_language":
                                        live_active = False
                                        await self.ws.close(code=1000)
                                        self.is_connected = False
                                    continue

                                if msg_type == "audio":
                                    raw = str(msg.get("data", ""))
                                    if len(raw) > MAX_AUDIO_CHUNK_BYTES * 2:
                                        continue
                                    try:
                                        audio_bytes = base64.b64decode(raw)
                                    except Exception:
                                        continue
                                    if len(audio_bytes) > MAX_AUDIO_CHUNK_BYTES:
                                        continue
                                    await session.send_realtime_input(
                                        audio=types.Blob(
                                            data=audio_bytes,
                                            mime_type="audio/pcm;rate=16000",
                                        )
                                    )
                                elif msg_type == "text":
                                    text_input = str(msg.get("text", "")).strip()
                                    if not text_input:
                                        continue
                                    if len(text_input) > get_max_text_length():
                                        await self._send(
                                            {
                                                "type": "warning",
                                                "message": "Text message is too long.",
                                            }
                                        )
                                        continue
                                    await session.send(
                                        input=text_input, end_of_turn=True
                                    )
                        except WebSocketDisconnect:
                            self.is_connected = False
                        except Exception:
                            live_active = False
                        finally:
                            live_active = False

                    g2b = asyncio.create_task(gemini_to_browser())
                    b2g = asyncio.create_task(browser_to_gemini())
                    await asyncio.wait(
                        [g2b, b2g], return_when=asyncio.FIRST_COMPLETED
                    )
                    for pending in (g2b, b2g):
                        if not pending.done():
                            pending.cancel()
            except Exception:
                if not self.is_connected:
                    break
                await self._send(
                    {
                        "type": "warning",
                        "message": "Live voice stream ended. Reconnecting shortly.",
                    }
                )
                await asyncio.sleep(1.5)
            if self.is_connected:
                await asyncio.sleep(0.5)

    async def _run_simulated_mode(self) -> None:
        if self.state.service_id != "birth_certificate":
            await self._send(
                {
                    "type": "warning",
                    "message": "Demo mode only supports the birth certificate service.",
                }
            )
            return

        welcome_text = {
            "en": "Demo mode is active. I will help you request a copy of a birth certificate. What is your full name?",
            "si": "ත්‍රිවාණී වෙත සාදරයෙන් පිළිගනිමු. උප්පැන්න සහතික පිටපතක් ලබාගැනීමට මම ඔබට උදව් කරන්නෙමි. ඔබගේ සම්පූර්ණ නම කුමක්ද?",
            "ta": "திரிவாணிக்கு நல்வரவு. பிறப்புச் சான்றிதழ் பிரதியைப் பெற நான் உங்களுக்கு உதவுகிறேன். உங்கள் முழுப் பெயர் என்ன?",
        }.get(self.state.language, "Demo mode is active. What is your full name?")
        await self._send(
            {"type": "transcript", "speaker": "agent", "text": welcome_text}
        )

        try:
            while self.is_connected:
                msg_str = await self.ws.receive_text()
                msg = json.loads(msg_str)
                msg_type = msg.get("type")
                if await self._handle_control(msg):
                    if msg_type == "switch_language":
                        await self.ws.close(code=1000)
                        self.is_connected = False
                    continue
                if msg_type == "text":
                    text_input = str(msg.get("text", "")).strip()
                    if len(text_input) > get_max_text_length():
                        continue
                    await self._process_text_in_simulated_mode(text_input)
                elif msg_type == "audio":
                    await self._send(
                        {
                            "type": "warning",
                            "message": "Audio is not processed in demo mode. Use the text box.",
                        }
                    )
        except WebSocketDisconnect:
            self.is_connected = False
        except Exception:
            self.is_connected = False

    async def _process_text_in_simulated_mode(self, text: str) -> None:
        lower = text.lower()
        if "name is" in lower or "නම" in text or "பெயர்" in text:
            name = (
                text.split("is")[-1]
                if "is" in lower
                else text.replace("මගේ නම", "")
                .replace("මගෙ නම", "")
                .replace("என் பெயர்", "")
            )
            name = name.replace(".", "").replace("!", "").strip()
            if not name:
                return
            try:
                self.state.set_field(
                    "child_full_name", name, source="voice"
                )
                self.state.set_field(
                    "applicant_full_name", name, source="voice"
                )
            except ValueError:
                return
            reply = f"Thank you, {name}. What is your date of birth and district of birth?"
            await self._send_agent_reply(reply, updated_field="child_full_name")

        elif "1995" in text or "colombo" in lower or "දිනය" in text:
            try:
                self.state.set_field(
                    "date_of_birth", "1995-05-12", source="voice"
                )
                self.state.set_field("birth_district", "Colombo", source="voice")
                self.state.set_field(
                    "divisional_secretariat", "Colombo", source="voice"
                )
            except ValueError:
                return
            reply = "Recorded date of birth 1995-05-12 and Colombo district. You can now scan your National Identity Card."
            await self._send_agent_reply(reply, updated_field="date_of_birth")

        elif "submit" in lower or "ready" in lower or "ඉවරයි" in text:
            missing = self.state.get_missing()
            if not missing["is_complete"]:
                missing_names = [item["label"] for item in missing["missing_fields"]]
                reply = (
                    "Before submitting we still need: "
                    + ", ".join(missing_names)
                    + ". Please complete the remaining form fields."
                )
                await self._send_agent_reply(reply)
            else:
                summary = "All required fields are filled in this demo. Please review and confirm on screen."
                self.state.request_confirmation(summary=summary)
                await self._save()
                await self._send(
                    {
                        "type": "confirmation_requested",
                        "summary": summary,
                        "state": self.state.to_dict(),
                    }
                )

        elif (
            "mother" in lower
            or "sunethra" in lower
            or "passport" in lower
            or "මව" in text
        ):
            sample_values = {
                "mother_full_name": "Sunethra Silva",
                "reason_for_copy": "Passport Application",
                "applicant_phone": "0771234567",
                "applicant_relationship": "Self",
                "applicant_address": "No. 45, Galle Road, Colombo 03",
                "place_of_birth": "Colombo General Hospital",
            }
            for field_id, value in sample_values.items():
                try:
                    self.state.set_field(field_id, value, source="voice")
                except ValueError:
                    continue
            summary = "All required fields are filled in this demo. Please review and confirm on screen."
            self.state.request_confirmation(summary=summary)
            await self._save()
            await self._send(
                {
                    "type": "confirmation_requested",
                    "summary": summary,
                    "state": self.state.to_dict(),
                }
            )

        else:
            reply = f"I noted: '{text}'. Let us continue with your application."
            await self._send_agent_reply(reply)

    async def _send_agent_reply(
        self, text: str, updated_field: Optional[str] = None
    ) -> None:
        await self._save()
        await self._send(
            {
                "type": "transcript",
                "speaker": "agent",
                "text": text,
                "updated_field": updated_field,
                "state": self.state.to_dict(),
            }
        )
