# Scanned documents, images and cloud conversion

markitdown has no local OCR. A scanned PDF converts to empty Markdown, and a JPEG or PNG converts to its EXIF metadata at most. The options below recover the text, ordered from the most local to the most remote. Offer the user those that fit; run a cloud option only with the user's explicit agreement, since it sends the document to a third party and is usually billed.

## Local options

### Add a text layer with OCRmyPDF

When `ocrmypdf` (with its Tesseract engine) is installed, it adds a text layer to a scanned PDF. Work on a copy in a temporary directory, then convert the result with `scripts/to_md.py`:

```bash
ocrmypdf --skip-text -l eng <scan.pdf> <temp-dir>/scan-ocr.pdf
```

`--skip-text` leaves pages that already have text untouched. `-l` takes the Tesseract languages of the document joined with `+`, for example `-l fra+eng`; each one must be installed for Tesseract. Do not install OCRmyPDF or Tesseract system-wide without the user's agreement.

### Look at the pages yourself

If you can view images, look at the image files directly. For a PDF, render its pages to images first when a renderer is installed, for example with Poppler:

```bash
pdftoppm -png -r 150 <scan.pdf> <temp-dir>/page
```

This produces one `page-N.png` per page. Keep it to a few pages, and say which pages you read. If you cannot view images, report that the content was not read rather than guessing it.

## Cloud options

Each of these sends the document to an external service. State which service and what will be sent before running it.

### markitdown-ocr plugin, with an LLM

The `markitdown-ocr` plugin extracts the text of the images embedded in PDF, DOCX, PPTX and XLSX files through an OpenAI-compatible vision model. The same `llm_client` and `llm_model` make markitdown describe JPEG and PNG images and the pictures of PPTX slides. It needs the `markitdown-ocr` and `openai` packages, an API key for the provider in the environment, and a model chosen by the user; never pick a provider or a model on the user's behalf.

```python
from markitdown import MarkItDown
from openai import OpenAI

md = MarkItDown(enable_plugins=True, llm_client=OpenAI(), llm_model="<model chosen by the user>")
result = md.convert_local("<scan.pdf>")
with open("<output.md>", "w", encoding="utf-8", newline="\n") as handle:
    handle.write(result.markdown)
```

Without an `llm_client`, the plugin loads but skips OCR silently, so an empty result does not prove the document has no text.

### Azure Document Intelligence

Cloud layout analysis and OCR, for scanned PDFs and complex tables. Needs the `az-doc-intel` extra and a Document Intelligence resource of the user. Authentication uses `AZURE_API_KEY` when set, otherwise the Azure default credential chain.

```bash
markitdown <file.pdf> -o <output.md> -d -e "<document_intelligence_endpoint>"
```

The endpoint can come from `MARKITDOWN_DOCINTEL_ENDPOINT` instead of `-e`. `--docintel-model-id` selects a model (`prebuilt-layout` by default), `--docintel-features` enables billable add-ons such as `ocrHighResolution`, `--docintel-query-fields` extracts named fields into YAML front matter. Enable add-ons only when the user asked for them.

### Azure Content Understanding

Cloud extraction for documents, images, audio and video, with optional structured fields from an analyzer. Needs the `az-content-understanding` extra and a Content Understanding resource of the user.

```bash
markitdown <file> -o <output.md> --use-cu --cu-endpoint "<content_understanding_endpoint>"
```

The endpoint can come from `MARKITDOWN_CU_ENDPOINT`. `--cu-analyzer` selects a custom analyzer and `--cu-file-types` restricts which formats are sent to the service. Every routed file is a billable call.
