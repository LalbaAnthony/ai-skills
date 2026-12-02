---
name: md-to-docx
description: Convert Markdown (.md files or Markdown text) into Word documents (.docx) through the md2 conversion service at https://md2-api.dev-it.app, discovering its OpenAPI contract, themes and output formats at every run instead of relying on a stored copy. Use when asked to convert, export, render or turn Markdown into Word, a .docx or a Word document, to render it with another theme, or to regenerate the .docx after editing the Markdown, including French phrasings such as "convertir en Word", "exporter en docx", "générer un document Word", "transformer le markdown en docx". Not for reading or editing an existing .docx.
license: MIT
compatibility: Requires network access to https://md2-api.dev-it.app and an HTTP client such as curl, Python or Node.
---

# Markdown to docx with md2

md2 is a remote service that turns Markdown into a formatted document. The visual result is decided by a theme held by the service. This skill sends the Markdown to md2 and writes the returned `.docx` to disk.

## The API is discovered at every run, never stored

This skill holds exactly two facts about md2:

- Base URL: `https://md2-api.dev-it.app`
- OpenAPI document: `https://md2-api.dev-it.app/openapi.json`

Everything else is read from the service at the start of every task that uses this skill: routes, methods, content types, request fields and their constraints, path and query parameters, available themes, available formats and their caveats.

- Fetch the OpenAPI document before the first call of the task, even when the routes seem familiar from an earlier conversation or from training data. The service changes without notice, and a remembered contract fails or silently produces a degraded document.
- Never store the OpenAPI document, an excerpt of it, a list of routes, field names, theme identifiers or format identifiers: not in this skill, not in its bundled files, not in agent memory, not in the user's project. This skill deliberately contains none of them; when maintaining it, keep it that way.
- Within one task, the fetched document serves every conversion of that task. A new task starts with a new fetch.
- If the document cannot be fetched or parsed (network error, non-2xx status, invalid JSON), stop and report the error. Never call a guessed route.
- If the document declares `servers`, use the first one as the base URL; otherwise use the base URL above.

## Workflow

### 1. Read the contract

Fetch the OpenAPI document into a temporary directory outside the user's project, for this task only, and read it in full:

```bash
curl -sSf https://md2-api.dev-it.app/openapi.json -o <temp-dir>/md2-openapi.json
```

From its summaries, descriptions and tags, identify:

- the conversion operation, with its content type, its required and optional fields or parameters, their patterns, enums and length limits;
- the operations that list the themes and the output formats, and those that describe one theme or one format in detail;
- a readiness or health operation, if there is one.

When several conversion operations exist, use the one that accepts every option the task needs.

### 2. Check readiness

If the contract exposes a readiness operation, call it. If the service reports that it is not ready, wait a few seconds and call it once more; if it is still not ready, stop and report.

### 3. Pick the output format

List the formats through the discovered operation and select the one whose media type is `application/vnd.openxmlformats-officedocument.wordprocessingml.document` or whose file extension is `docx`. Send its identifier as the service returned it. If no such format is listed, stop and report the formats the service does offer.

Keep the caveats and capabilities the service returns for that format: tell the user about those that affect this document, and say so if the format is flagged as not production ready.

### 4. Pick the theme and options

List the themes through the discovered operation.

- The user named a theme or described a style: match it against the identifiers, labels and descriptions returned. If several match or none does, show the list and ask.
- The user named none: let the service apply its default, omitting the theme when the contract makes it optional, and list the other themes with their descriptions in the final report so the user can ask for another rendering.
- The user asks what a theme looks like or what it enables: read its detail through the discovered operation rather than guessing from its name.

If the contract exposes document options (table of contents, title page and the like), set them only when the user asked for them; otherwise the theme decides.

### 5. Prepare the Markdown

Work on a copy in a temporary directory; never modify the user's source file.

- Images: the service runs remotely, cannot read paths on the user's disk and may refuse to fetch URLs. Replace every image target that is not already a `data:` URI with a base64 `data:` URI of the image bytes, its MIME type taken from the file signature or extension. This covers inline images `![alt](target "title")`, the reference definitions used by `![alt][ref]`, and HTML `<img src="...">`. Resolve relative paths against the directory of the Markdown file, not the working directory. Download remote images with a plain GET. If an image cannot be read or downloaded, tell the user which one and ask whether to convert without it.
- Front matter: leave a YAML front matter in place, unchanged.
- Metadata: when the contract offers document metadata fields (title, author, date and the like), fill only what the user stated explicitly. Never invent an author or a date.
- File name: when the contract accepts an output file name, derive it from the source file name and make it satisfy the declared pattern and length.

### 6. Convert

- Build the request from the contract only: route, method, content type, field and parameter names. Check every value against the declared patterns, enums and limits before sending.
- Serialize a JSON body with a JSON library (Python `json`, Node `JSON.stringify`) into a temporary file, never by string concatenation or shell interpolation: Markdown is full of quotes, backslashes and newlines.
- Send the body from that file, keep the response headers and write the response body to disk as bytes:

```bash
curl -sS -X <METHOD> "<base-url><path>" -H "Content-Type: <content-type>" --data-binary @<request-file> -D <headers-file> -o <output-file>
```

- A 2xx response body is the binary document, whatever response schema the contract declares. Check that its `Content-Type` header is the docx media type and that the file starts with the ZIP signature `PK`; otherwise treat the response as an error.
- Read the other response headers: the service may report a warning count, a request identifier and the rate-limit state there. When warnings are reported without detail and the contract offers a strict or validation option, convert again with that option to obtain them as an error body, report them, and keep the first document unless the user wants the causes fixed.

### 7. Write the result

Write the `.docx` next to the source file, with the same base name, unless the user gave another path. For Markdown given inline in the conversation, ask where to write it. Never overwrite an existing file without the user's agreement.

When a tool that reads `.docx` files is available, open the result and check that the headings, tables and images came through.

### 8. Report

Give the output path, the theme and format used, the other themes when the user chose none, the format caveats that affect this document, the conversion warnings, and the request identifier when something went wrong.

## Errors

The service answers errors with a JSON body. Read it before anything else and act on its code and details:

- Unknown theme or format: list them again through the discovered operations and choose among the values returned.
- Request validation error: fix the request against the contract and retry once.
- Image error: embed the image named in the details as described in step 5, or report it if it cannot be read.
- 404 on a route taken from the contract: the contract changed during the task. Fetch the OpenAPI document again and rebuild the request.
- 429: wait for the delay given by the `Retry-After` or rate-limit headers, then retry once.
- 5xx or timeout: retry once, then report with the request identifier.

Never retry in a loop. Never fall back silently to a local converter (pandoc, a docx library): the theme decides the rendering and a local conversion would not match it. Offer that fallback to the user instead.

## Confidentiality

The Markdown leaves the machine. If it contains secrets (credentials, API keys, private keys, `.env` values) or the user flagged it as confidential, stop and ask before sending it.
