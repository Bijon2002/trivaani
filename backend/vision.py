from __future__ import annotations

import json
import os
from io import BytesIO
from typing import Any, Dict, List, Optional, Tuple

from google import genai
from google.genai import types
from PIL import Image, ImageOps, UnidentifiedImageError

from backend.security import (
    ALLOWED_IMAGE_FORMATS,
    get_max_upload_bytes,
    get_max_upload_dimension,
    is_demo_mode,
)

ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_IMAGE_PIXELS = 40_000_000


def get_gemini_client() -> Optional[genai.Client]:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key or api_key.startswith("your_") or api_key == "fake_test_key":
        return None
    return genai.Client(api_key=api_key)


def normalize_image(
    image_bytes: bytes,
    content_type: Optional[str],
    max_bytes: Optional[int] = None,
    max_dimension: Optional[int] = None,
) -> Tuple[bytes, str]:
    limit = max_bytes if max_bytes is not None else get_max_upload_bytes()
    dimension = max_dimension if max_dimension is not None else get_max_upload_dimension()
    if not image_bytes:
        raise ValueError("Uploaded image is empty.")
    if len(image_bytes) > limit:
        raise ValueError("Uploaded image is too large.")
    if content_type and content_type.split(";")[0].strip().lower() not in ALLOWED_IMAGE_TYPES:
        raise ValueError("Unsupported image type. Use JPEG, PNG, or WEBP.")

    try:
        Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
        with Image.open(BytesIO(image_bytes)) as probe:
            probe.verify()
        with Image.open(BytesIO(image_bytes)) as source:
            if source.format not in ALLOWED_IMAGE_FORMATS:
                raise ValueError("Unsupported image format. Use JPEG, PNG, or WEBP.")
            width, height = source.size
            if width <= 0 or height <= 0 or width * height > MAX_IMAGE_PIXELS:
                raise ValueError("Image dimensions are not supported.")
            normalized = ImageOps.exif_transpose(source).convert("RGB")
            normalized.thumbnail((dimension, dimension), Image.Resampling.LANCZOS)
            output = BytesIO()
            normalized.save(output, format="JPEG", quality=85, optimize=True)
            return output.getvalue(), "image/jpeg"
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        if isinstance(exc, ValueError) and str(exc).startswith(
            ("Unsupported", "Image dimensions")
        ):
            raise
        raise ValueError("Invalid or unreadable image file.") from exc


def normalize_document(
    document_bytes: bytes,
    content_type: Optional[str],
    max_bytes: Optional[int] = None,
    max_dimension: Optional[int] = None,
) -> Tuple[bytes, str]:
    """Validate supported uploads and normalize images while preserving PDFs."""
    limit = max_bytes if max_bytes is not None else get_max_upload_bytes()
    mime_type = (content_type or "").split(";")[0].strip().lower()
    if mime_type == "application/pdf":
        if not document_bytes:
            raise ValueError("Uploaded PDF is empty.")
        if len(document_bytes) > limit:
            raise ValueError("Uploaded file is too large.")
        if not document_bytes.startswith(b"%PDF-"):
            raise ValueError("Invalid or unreadable PDF file.")
        return document_bytes, "application/pdf"
    if mime_type not in ALLOWED_IMAGE_TYPES:
        raise ValueError("Unsupported file type. Use JPEG, PNG, WEBP, or PDF.")
    return normalize_image(document_bytes, mime_type, limit, max_dimension)


def _clean_extraction(
    data: Dict[str, Any], doc_type: str, target_fields: List[str]
) -> Dict[str, Any]:
    target = set(target_fields)
    extracted_raw = data.get("extracted_fields", {})
    confidence_raw = data.get("confidence_scores", {})
    extracted: Dict[str, str] = {}
    confidences: Dict[str, float] = {}
    if isinstance(extracted_raw, dict):
        for key, value in extracted_raw.items():
            if key not in target or not isinstance(value, (str, int, float)):
                continue
            text = str(value).strip()
            if not text or len(text) > 500:
                continue
            extracted[key] = text
            score = 0.0
            if isinstance(confidence_raw, dict):
                try:
                    score = float(confidence_raw.get(key, 0.0))
                except (TypeError, ValueError):
                    score = 0.0
            confidences[key] = max(0.0, min(1.0, score))
    return {
        "status": "SUCCESS",
        "doc_type": doc_type,
        "extracted_fields": extracted,
        "confidence_scores": confidences,
        "notes": str(data.get("notes", ""))[:300],
    }


async def extract_document_fields(
    image_bytes: bytes,
    doc_type: str,
    target_fields: List[str],
    mime_type: str = "image/jpeg",
) -> Dict[str, Any]:
    client = get_gemini_client()
    vision_model = os.getenv("VISION_MODEL", "gemini-3.5-flash")

    if not client:
        if is_demo_mode():
            return _mock_document_extraction(doc_type, target_fields)
        return {
            "status": "ERROR",
            "doc_type": doc_type,
            "error": "OCR provider is not configured.",
            "extracted_fields": {},
            "confidence_scores": {},
        }

    prompt = f"""
    You are an expert document parser for Sri Lankan official identification documents and civil records.
    Document type: {doc_type}
    Target fields to extract: {', '.join(target_fields)}

    Extract the exact values for each target field present in this image.
    Do not invent values. Omit fields that are not visible.
    Return a JSON object with this schema:
    {{
        "extracted_fields": {{
            "<field_id>": "<extracted_string_value>"
        }},
        "confidence_scores": {{
            "<field_id>": <float between 0.0 and 1.0>
        }},
        "document_type_detected": "<detected_type>",
        "notes": "<short OCR observation>"
    }}
    """

    try:
        response = await client.aio.models.generate_content(
            model=vision_model,
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                prompt,
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.0,
            ),
        )
        data = json.loads(response.text or "{}")
        if not isinstance(data, dict):
            raise ValueError("OCR response was not a JSON object.")
        return _clean_extraction(data, doc_type, target_fields)
    except Exception as exc:
        return {
            "status": "ERROR",
            "doc_type": doc_type,
            "error": "OCR extraction failed. Please try a clearer image.",
            "detail": str(exc)[:200],
            "extracted_fields": {},
            "confidence_scores": {},
        }


def _mock_document_extraction(
    doc_type: str, target_fields: List[str]
) -> Dict[str, Any]:
    mock_values: Dict[str, Any] = {}
    mock_conf: Dict[str, float] = {}

    if doc_type == "applicant_nic":
        sample = {
            "applicant_nic": "199512345678",
            "applicant_full_name": "Kasun Perera",
        }
        for key, value in sample.items():
            if key in target_fields:
                mock_values[key] = value
                mock_conf[key] = 0.98
    elif doc_type == "birth_record_slip":
        sample = {
            "child_full_name": "Kasun Perera",
            "date_of_birth": "1995-05-12",
            "place_of_birth": "Colombo General Hospital",
            "birth_district": "Colombo",
            "father_full_name": "Sunil Perera",
            "mother_full_name": "Sunethra Silva",
            "registration_number": "B63/1995/4821",
        }
        for key, value in sample.items():
            if key in target_fields:
                mock_values[key] = value
                mock_conf[key] = 0.95

    return {
        "status": "SUCCESS",
        "doc_type": doc_type,
        "extracted_fields": mock_values,
        "confidence_scores": mock_conf,
        "notes": "Synthetic extraction enabled by DEMO_MODE.",
        "demo": True,
    }
