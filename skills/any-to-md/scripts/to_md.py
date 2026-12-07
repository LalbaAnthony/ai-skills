#!/usr/bin/env python3
"""
Convert files, directories and URLs to Markdown with Microsoft MarkItDown.

Usage:
    python to_md.py INPUT [INPUT ...] -o OUT_DIR [--overwrite]
                    [--keep-data-uris] [--use-plugins] [--charset CHARSET]

INPUT is a local file, a directory (every file under it, recursively, hidden
entries skipped) or an http(s) URL.

Each source is written to OUT_DIR as UTF-8 Markdown with LF line endings:
    file              OUT_DIR/<file name>.md                report.pdf -> report.pdf.md
    file in a dir     OUT_DIR/<dir name>/<relative path>.md
    URL               OUT_DIR/<host and path>.md
A name already used in this run gets a -2, -3... suffix. An existing file is
never replaced unless --overwrite is given.

A JSON manifest is printed on stdout: for each source its status (ok,
unsupported, missing_dependency, error), the output path, its size in
characters, its title when the converter found one, and warnings.

Exit status: 0 when every source was converted, or skipped as unsupported
while scanning a directory; 1 when any other source failed; 2 on a usage error
or when markitdown is not installed.

Requires: markitdown, with the extras of the formats to convert, for example
    python -m pip install "markitdown[pdf,docx,pptx,xlsx,xls,outlook]"
"""

from __future__ import annotations

import argparse
import codecs
import json
import os
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Optional
from urllib.parse import urlparse

STATUS_OK = "ok"
STATUS_UNSUPPORTED = "unsupported"
STATUS_MISSING_DEPENDENCY = "missing_dependency"
STATUS_ERROR = "error"

MAX_ERROR_LENGTH = 2000
MAX_URL_NAME_LENGTH = 120

IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png"}
EXTRA_PATTERN = re.compile(r"optional dependency \[([A-Za-z0-9_-]+)\]")

INSTALL_HELP = (
    "markitdown is not installed in this Python environment. Either run this script through uv:\n"
    '    uv run --no-project --with "markitdown[pdf,docx,pptx,xlsx,xls,outlook]" python to_md.py ...\n'
    "or install it in a virtual environment outside the user's project:\n"
    '    python -m pip install "markitdown[pdf,docx,pptx,xlsx,xls,outlook]"\n'
    "markitdown requires Python 3.10 to 3.14.\n"
)


@dataclass
class Backend:
    """What the conversion needs from markitdown, injectable for tests."""

    convert_file: Callable[[Path], Any]
    convert_url: Callable[[str], Any]
    unsupported_error: type
    conversion_error: type
    missing_dependency_error: type
    version: str


@dataclass
class Source:
    location: str
    kind: str  # "file" or "url"
    explicit: bool  # named on the command line, rather than found in a directory
    output_name: Path  # relative to the output directory


def load_backend(keep_data_uris: bool, use_plugins: bool, charset: Optional[str]) -> Backend:
    try:
        from importlib.metadata import version

        from markitdown import (
            FileConversionException,
            MarkItDown,
            MissingDependencyException,
            StreamInfo,
            UnsupportedFormatException,
        )
    except ImportError:
        sys.stderr.write(INSTALL_HELP)
        sys.exit(2)

    markitdown = MarkItDown(enable_plugins=use_plugins)
    stream_info = StreamInfo(charset=charset) if charset else None

    def convert_file(path: Path) -> Any:
        # convert_local, not convert: a local path must never be interpreted as a URI.
        return markitdown.convert_local(path, stream_info=stream_info, keep_data_uris=keep_data_uris)

    def convert_url(url: str) -> Any:
        return markitdown.convert_uri(url, stream_info=stream_info, keep_data_uris=keep_data_uris)

    return Backend(
        convert_file=convert_file,
        convert_url=convert_url,
        unsupported_error=UnsupportedFormatException,
        conversion_error=FileConversionException,
        missing_dependency_error=MissingDependencyException,
        version=version("markitdown"),
    )


# ---------------------------------------------------------------------------
# Source collection
# ---------------------------------------------------------------------------


def is_url(value: str) -> bool:
    # A Windows path such as C:\file.pdf parses with the one-letter scheme "c".
    return urlparse(value).scheme.lower() in ("http", "https")


def url_output_name(url: str) -> Path:
    parsed = urlparse(url)
    raw = parsed.netloc + parsed.path
    if parsed.query:
        raw += "_" + parsed.query
    name = re.sub(r"[^A-Za-z0-9._-]+", "_", raw).strip("._-") or "url"
    return Path(name[:MAX_URL_NAME_LENGTH] + ".md")


def directory_label(directory: Path) -> str:
    # The resolved name is empty for a drive or filesystem root.
    return directory.resolve().name or "root"


def walk_directory(directory: Path, excluded: Path) -> list[Path]:
    """Every non-hidden file under directory, sorted, skipping the excluded directory."""
    files: list[Path] = []
    for current, subdirectories, names in os.walk(directory):
        current_path = Path(current)
        subdirectories[:] = sorted(
            name
            for name in subdirectories
            if not name.startswith(".") and (current_path / name).resolve() != excluded
        )
        files.extend(current_path / name for name in sorted(names) if not name.startswith("."))
    return files


def collect_sources(inputs: list[str], output_dir: Path) -> tuple[list[Source], list[dict]]:
    """Expand the command-line inputs; return the sources and the results of inputs that cannot be read."""
    sources: list[Source] = []
    failures: list[dict] = []
    excluded = output_dir.resolve()

    for value in inputs:
        if is_url(value):
            sources.append(Source(value, "url", True, url_output_name(value)))
            continue
        path = Path(value)
        if path.is_dir():
            label = directory_label(path)
            for file in walk_directory(path, excluded):
                relative = file.relative_to(path)
                output_name = Path(label, *relative.parts[:-1], relative.name + ".md")
                sources.append(Source(str(file), "file", False, output_name))
        elif path.is_file():
            sources.append(Source(value, "file", True, Path(path.name + ".md")))
        elif urlparse(value).scheme.lower() in ("file", "data"):
            failures.append(failure(value, "url", "file: and data: URIs are not accepted, pass a local path instead"))
        else:
            failures.append(failure(value, "file", "not found"))
    return deduplicate(sources), failures


def source_key(source: Source) -> str:
    if source.kind == "url":
        return source.location
    return os.path.normcase(str(Path(source.location).resolve()))


def deduplicate(sources: list[Source]) -> list[Source]:
    """Drop repeated sources, keeping the first occurrence but its explicit flag if any occurrence has it."""
    by_key: dict[str, Source] = {}
    for source in sources:
        key = source_key(source)
        if key in by_key:
            by_key[key].explicit = by_key[key].explicit or source.explicit
        else:
            by_key[key] = source
    return list(by_key.values())


def unique_output_path(output_dir: Path, name: Path, taken: set[str]) -> Path:
    """The output path for name, with a -N suffix when an earlier source of this run already took it."""
    stem = name.name[: -len(".md")]
    candidate = output_dir / name
    counter = 2
    while os.path.normcase(str(candidate)) in taken:
        candidate = output_dir / name.parent / f"{stem}-{counter}.md"
        counter += 1
    taken.add(os.path.normcase(str(candidate)))
    return candidate


# ---------------------------------------------------------------------------
# Conversion
# ---------------------------------------------------------------------------


def failure(location: str, kind: str, message: str, status: str = STATUS_ERROR, explicit: bool = True) -> dict:
    return {
        "source": location,
        "kind": kind,
        "status": status,
        "explicit": explicit,
        "error": message[:MAX_ERROR_LENGTH],
    }


def missing_extras(error: BaseException, backend: Backend) -> list[str]:
    """The markitdown extras named by the failed attempts, when every attempt failed for a missing dependency."""
    attempts = getattr(error, "attempts", None) or []
    extras: list[str] = []
    for attempt in attempts:
        exc_info = getattr(attempt, "exc_info", None)
        cause = exc_info[1] if exc_info else None
        if not isinstance(cause, backend.missing_dependency_error):
            return []
        match = EXTRA_PATTERN.search(str(cause))
        if match and match.group(1) not in extras:
            extras.append(match.group(1))
    return extras


def warnings_for(source: Source, markdown: str) -> list[str]:
    warnings: list[str] = []
    suffix = Path(urlparse(source.location).path if source.kind == "url" else source.location).suffix.lower()
    if markdown.strip() == "":
        if suffix == ".pdf":
            warnings.append("no text extracted: probably a scanned or image-only PDF, which needs OCR")
        else:
            warnings.append("no text extracted")
    if suffix in IMAGE_SUFFIXES:
        warnings.append(
            "images yield only their metadata (EXIF, through exiftool) and no visible text or description"
        )
    if suffix == ".msg":
        warnings.append(
            "markitdown reads only From, To, Subject and the plain-text body of a .msg: "
            "no Cc, date, HTML body or attachments"
        )
    return warnings


def convert_one(source: Source, output_path: Path, backend: Backend, overwrite: bool) -> dict:
    if output_path.exists() and not overwrite:
        return failure(
            source.location,
            source.kind,
            f"output {output_path} already exists, pass --overwrite or another output directory",
            explicit=source.explicit,
        )

    try:
        if source.kind == "url":
            result = backend.convert_url(source.location)
        else:
            result = backend.convert_file(Path(source.location))
    except backend.unsupported_error as error:
        return failure(source.location, source.kind, str(error), STATUS_UNSUPPORTED, source.explicit)
    except backend.conversion_error as error:
        extras = missing_extras(error, backend)
        if extras:
            entry = failure(source.location, source.kind, str(error), STATUS_MISSING_DEPENDENCY, source.explicit)
            entry["extras"] = extras
            return entry
        return failure(source.location, source.kind, str(error), explicit=source.explicit)
    except Exception as error:  # recorded in the manifest: one bad file must not stop the batch
        return failure(source.location, source.kind, f"{type(error).__name__}: {error}", explicit=source.explicit)

    markdown = result.markdown
    try:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        with open(output_path, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(markdown)
    except OSError as error:
        return failure(
            source.location, source.kind, f"cannot write {output_path}: {error}", explicit=source.explicit
        )

    entry = {
        "source": source.location,
        "kind": source.kind,
        "status": STATUS_OK,
        "explicit": source.explicit,
        "output": str(output_path.resolve()),
        "chars": len(markdown),
        "title": getattr(result, "title", None),
    }
    warnings = warnings_for(source, markdown)
    if warnings:
        entry["warnings"] = warnings
    return entry


def is_failure(entry: dict) -> bool:
    if entry["status"] == STATUS_OK:
        return False
    # Unsupported files are expected while scanning a directory; a named file that cannot be read is a failure.
    return entry["status"] != STATUS_UNSUPPORTED or entry["explicit"]


def run(inputs: list[str], output_dir: Path, backend: Backend, overwrite: bool) -> tuple[dict, int]:
    sources, results = collect_sources(inputs, output_dir)
    taken: set[str] = set()
    for source in sources:
        output_path = unique_output_path(output_dir, source.output_name, taken)
        results.append(convert_one(source, output_path, backend, overwrite))

    summary: dict[str, int] = {}
    for entry in results:
        summary[entry["status"]] = summary.get(entry["status"], 0) + 1

    manifest = {
        "markitdown_version": backend.version,
        "output_dir": str(output_dir.resolve()),
        "summary": summary,
        "results": results,
    }
    exit_code = 1 if any(is_failure(entry) for entry in results) else 0
    return manifest, exit_code


def parse_charset(value: str) -> str:
    try:
        return codecs.lookup(value).name
    except LookupError:
        raise argparse.ArgumentTypeError(f"unknown charset: {value}")


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Convert files, directories and URLs to Markdown with MarkItDown.")
    parser.add_argument("inputs", nargs="+", metavar="INPUT", help="file, directory or http(s) URL")
    parser.add_argument("-o", "--output-dir", required=True, type=Path, help="directory that receives the .md files")
    parser.add_argument("--overwrite", action="store_true", help="replace existing output files")
    parser.add_argument(
        "--keep-data-uris", action="store_true", help="keep embedded base64 images instead of truncating them"
    )
    parser.add_argument("--use-plugins", action="store_true", help="enable installed third-party markitdown plugins")
    parser.add_argument("--charset", type=parse_charset, help="charset of text inputs, when detection gets it wrong")
    args = parser.parse_args(argv)

    if args.output_dir.exists() and not args.output_dir.is_dir():
        parser.error(f"{args.output_dir} exists and is not a directory")

    backend = load_backend(args.keep_data_uris, args.use_plugins, args.charset)
    manifest, exit_code = run(args.inputs, args.output_dir, backend, args.overwrite)
    # ASCII-escaped JSON prints on any console code page.
    print(json.dumps(manifest, indent=2))
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
