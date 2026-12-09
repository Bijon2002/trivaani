from __future__ import annotations

import re
from datetime import date
from typing import Any, Dict, Tuple

from backend.config_loader import FormField, ServiceConfig
from backend.security import ALLOWED_SOURCES, get_max_text_length

CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
NIC_NEW_RE = re.compile(r"^\d{12}$")
NIC_OLD_RE = re.compile(r"^\d{9}[vVxX]$")
PHONE_RE = re.compile(r"^\+?[0-9][0-9\s()-]{6,18}$")


def _clean_text(value: Any, max_length: int = 1000) -> str:
    text = str(value).strip()
    text = CONTROL_CHARS_RE.sub("", text)
    if len(text) > max_length:
        raise ValueError(f"Value is too long. Maximum is {max_length} characters.")
    return text


def _validate_select(field: FormField, value: str) -> str:
    options = field.options or []
    if not options:
        return value
    for option in options:
        if value.casefold() == str(option).casefold():
            return str(option)
    raise ValueError(f"Value is not one of the allowed options for {field.id}.")


def _validate_date(field_id: str, value: str) -> str:
    try:
        parsed = date.fromisoformat(value)
    except ValueError:
        raise ValueError(f"{field_id} must use YYYY-MM-DD format.")
    if parsed.year < 1900 or parsed > date.today():
        raise ValueError(f"{field_id} is outside the supported date range.")
    return parsed.isoformat()


def _validate_nic(value: str) -> str:
    compact = value.replace(" ", "").replace("-", "")
    if NIC_NEW_RE.fullmatch(compact) or NIC_OLD_RE.fullmatch(compact):
        return compact
    raise ValueError("NIC must be 12 digits or 9 digits followed by V, X, or x.")


def _validate_phone(value: str) -> str:
    compact = value.strip()
    if not PHONE_RE.fullmatch(compact):
        raise ValueError("Phone number contains invalid characters.")
    digits = re.sub(r"\D", "", compact)
    if not 9 <= len(digits) <= 15:
        raise ValueError("Phone number must contain between 9 and 15 digits.")
    return compact


def _validate_count(value: str, field_id: str) -> str:
    if not value.isdigit():
        raise ValueError(f"{field_id} must be a whole number.")
    number = int(value)
    if number < 1 or number > 30:
        raise ValueError(f"{field_id} must be between 1 and 30.")
    return str(number)


def validate_field_value(config: ServiceConfig, field_id: str, value: Any, source: str = "voice") -> Tuple[str, Any]:
    if source not in ALLOWED_SOURCES:
        raise ValueError("Invalid field source.")
    field = next((item for item in config.fields if item.id == field_id), None)
    if field is None:
        raise ValueError(f"Unknown field_id: {field_id}")

    if value is None:
        value = ""
    if not isinstance(value, (str, int, float, bool)):
        raise ValueError("Field value must be a string or number.")

    text = _clean_text(value, max_length=get_max_text_length())
    if text == "":
        return field_id, text

    if field.type == "select":
        text = _validate_select(field, text)
    elif field.type == "date":
        text = _validate_date(field.id, text)
    elif field.type == "tel":
        text = _validate_phone(text)
    elif "nic" in field.id.lower():
        text = _validate_nic(text)
    elif field.id.endswith("_count"):
        text = _validate_count(text, field.id)

    return field_id, text


def validate_tool_arguments(name: str, args: Dict[str, Any], config: ServiceConfig) -> Dict[str, Any]:
    if not isinstance(args, dict):
        raise ValueError("Tool arguments must be an object.")

    if name == "get_service_requirements":
        service_id = args.get("service_id", config.service_id)
        if service_id != config.service_id:
            raise ValueError("Service id does not match the active session.")
        return {"service_id": service_id}

    if name == "set_form_field":
        field_id = args.get("field_id")
        if not isinstance(field_id, str) or not field_id:
            raise ValueError("field_id is required.")
        source = args.get("source", "voice")
        if not isinstance(source, str) or source not in ALLOWED_SOURCES:
            raise ValueError("Invalid field source.")
        value = args.get("value")
        cleaned_id, cleaned_value = validate_field_value(config, field_id, value, source)
        return {"field_id": cleaned_id, "value": cleaned_value, "source": source}

    if name == "read_document":
        doc_type = args.get("doc_type")
        allowed_docs = {doc.doc_type for doc in config.required_documents}
        if not isinstance(doc_type, str) or doc_type not in allowed_docs:
            raise ValueError("Unknown document type for this service.")
        return {"doc_type": doc_type}

    if name == "request_confirmation":
        summary = args.get("summary", "")
        if not isinstance(summary, str):
            raise ValueError("summary must be text.")
        if len(summary) > get_max_text_length():
            raise ValueError("summary is too long.")
        return {"summary": summary.strip()}

    if name in {"check_missing", "submit_application"}:
        return {}

    raise ValueError(f"Unknown tool: {name}")
