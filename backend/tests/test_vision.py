import pytest

from backend.vision import normalize_document


def test_normalize_document_accepts_pdf_bytes():
    content, mime_type = normalize_document(
        b"%PDF-1.7\nsynthetic test document", "application/pdf"
    )

    assert content.startswith(b"%PDF-")
    assert mime_type == "application/pdf"


def test_normalize_document_rejects_non_pdf_bytes_with_pdf_type():
    with pytest.raises(ValueError, match="Invalid or unreadable PDF"):
        normalize_document(b"not a PDF", "application/pdf")
