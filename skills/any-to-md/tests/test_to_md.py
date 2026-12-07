"""Tests for scripts/to_md.py.

Run from the repository root:
    python -m unittest discover -s skills/any-to-md/tests

Most tests replace markitdown with a fake backend, so they run without it.
RealMarkItDownTest converts CSV and HTML files with the real package and is
skipped when markitdown is not installed.
"""

from __future__ import annotations

import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "to_md.py"


def load_script():
    spec = importlib.util.spec_from_file_location("to_md", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    # dataclasses resolve string annotations through sys.modules, so the module must be registered first.
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


m = load_script()


class FakeUnsupported(Exception):
    pass


class FakeConversionFailed(Exception):
    def __init__(self, attempts):
        super().__init__("conversion failed")
        self.attempts = attempts


class FakeMissingDependency(Exception):
    pass


def missing(feature: str) -> FakeMissingDependency:
    return FakeMissingDependency(f"... include the optional dependency [{feature}] or [all] when installing MarkItDown.")


def attempt(error: Exception):
    return SimpleNamespace(converter=object(), exc_info=(type(error), error, None))


class FakeBackend:
    """Converts a file to "# <name>" unless its suffix maps to an exception in `failures`."""

    def __init__(self, failures=None, markdown=None):
        self.failures = failures or {}
        self.markdown = markdown
        self.calls = []

    def build(self):
        return m.Backend(
            convert_file=self.convert_file,
            convert_url=self.convert_url,
            unsupported_error=FakeUnsupported,
            conversion_error=FakeConversionFailed,
            missing_dependency_error=FakeMissingDependency,
            version="0.0.0-test",
        )

    def convert_file(self, path):
        self.calls.append(str(path))
        error = self.failures.get(path.suffix)
        if error is not None:
            raise error
        text = self.markdown if self.markdown is not None else f"# {path.name}\n\nÉté café ✓\n"
        return SimpleNamespace(markdown=text, title=path.stem)

    def convert_url(self, url):
        self.calls.append(url)
        return SimpleNamespace(markdown=f"# {url}\n", title=None)


class ConverterTestCase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.src = self.root / "src"
        self.src.mkdir()
        self.out = self.root / "out"

    def tearDown(self):
        self._tmp.cleanup()

    def write(self, relative: str, content: bytes = b"data") -> Path:
        path = self.src / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        return path

    def run_script(self, inputs, fake=None, overwrite=False):
        fake = fake or FakeBackend()
        manifest, code = m.run([str(i) for i in inputs], self.out, fake.build(), overwrite)
        json.dumps(manifest)  # the manifest must always be serializable
        return manifest, code, fake


class FileInputTest(ConverterTestCase):
    def test_writes_utf8_markdown_named_after_the_source(self):
        source = self.write("report.pdf")
        manifest, code, _ = self.run_script([source])

        self.assertEqual(code, 0)
        [entry] = manifest["results"]
        self.assertEqual(entry["status"], "ok")
        output = Path(entry["output"])
        self.assertEqual(output, (self.out / "report.pdf.md").resolve())
        content = output.read_bytes().decode("utf-8")
        self.assertIn("Été café ✓", content)
        self.assertNotIn("\r\n", content)
        self.assertEqual(entry["chars"], len(content))
        self.assertEqual(entry["title"], "report")
        self.assertEqual(manifest["summary"], {"ok": 1})

    def test_same_file_name_from_two_folders_gets_a_suffix(self):
        first = self.write("a/notes.docx")
        second = self.write("b/notes.docx")
        manifest, _, _ = self.run_script([first, second])

        outputs = [Path(entry["output"]).name for entry in manifest["results"]]
        self.assertEqual(outputs, ["notes.docx.md", "notes.docx-2.md"])

    def test_same_source_twice_is_converted_once(self):
        source = self.write("report.pdf")
        manifest, _, fake = self.run_script([source, source])

        self.assertEqual(len(manifest["results"]), 1)
        self.assertEqual(len(fake.calls), 1)

    def test_existing_output_is_kept_without_overwrite(self):
        source = self.write("report.pdf")
        self.out.mkdir()
        existing = self.out / "report.pdf.md"
        existing.write_text("keep me", encoding="utf-8")

        manifest, code, fake = self.run_script([source])
        self.assertEqual(code, 1)
        self.assertEqual(manifest["results"][0]["status"], "error")
        self.assertIn("already exists", manifest["results"][0]["error"])
        self.assertEqual(existing.read_text(encoding="utf-8"), "keep me")
        self.assertEqual(fake.calls, [])

        manifest, code, _ = self.run_script([source], overwrite=True)
        self.assertEqual(code, 0)
        self.assertIn("report.pdf", existing.read_text(encoding="utf-8"))

    def test_missing_input_is_an_error(self):
        manifest, code, _ = self.run_script([self.src / "absent.pdf"])

        self.assertEqual(code, 1)
        self.assertEqual(manifest["results"][0]["status"], "error")
        self.assertEqual(manifest["results"][0]["error"], "not found")

    def test_file_uri_is_rejected(self):
        manifest, code, fake = self.run_script(["file:///etc/passwd"])

        self.assertEqual(code, 1)
        self.assertIn("local path", manifest["results"][0]["error"])
        self.assertEqual(fake.calls, [])


class DirectoryInputTest(ConverterTestCase):
    def test_mirrors_the_tree_and_skips_hidden_entries(self):
        self.write("top.pdf")
        self.write("sub/deep.xlsx")
        self.write(".hidden.pdf")
        self.write(".git/config")
        manifest, code, _ = self.run_script([self.src])

        self.assertEqual(code, 0)
        outputs = sorted(Path(entry["output"]).relative_to(self.out.resolve()).as_posix() for entry in manifest["results"])
        self.assertEqual(outputs, ["src/sub/deep.xlsx.md", "src/top.pdf.md"])
        self.assertTrue(all(entry["explicit"] is False for entry in manifest["results"]))

    def test_output_directory_inside_the_input_is_not_scanned(self):
        self.write("top.pdf")
        self.out = self.src / "converted"
        self.out.mkdir()
        (self.out / "old.md").write_text("previous run", encoding="utf-8")
        manifest, _, fake = self.run_script([self.src])

        self.assertEqual([Path(call).name for call in fake.calls], ["top.pdf"])
        self.assertEqual(len(manifest["results"]), 1)

    def test_unsupported_file_found_in_a_directory_is_not_a_failure(self):
        self.write("doc.pdf")
        self.write("tool.exe")
        fake = FakeBackend(failures={".exe": FakeUnsupported("no converter")})
        manifest, code, _ = self.run_script([self.src], fake)

        self.assertEqual(code, 0)
        self.assertEqual(manifest["summary"], {"ok": 1, "unsupported": 1})

    def test_unsupported_file_named_explicitly_is_a_failure(self):
        source = self.write("tool.exe")
        fake = FakeBackend(failures={".exe": FakeUnsupported("no converter")})
        manifest, code, _ = self.run_script([source], fake)

        self.assertEqual(code, 1)
        self.assertEqual(manifest["results"][0]["status"], "unsupported")

    def test_file_named_explicitly_and_inside_a_scanned_directory_stays_explicit(self):
        source = self.write("tool.exe")
        fake = FakeBackend(failures={".exe": FakeUnsupported("no converter")})
        _, code, _ = self.run_script([self.src, source], fake)

        self.assertEqual(code, 1)


class ErrorTest(ConverterTestCase):
    def test_missing_dependency_reports_the_extra_to_install(self):
        source = self.write("slides.pptx")
        error = FakeConversionFailed([attempt(missing("pptx"))])
        manifest, code, _ = self.run_script([source], FakeBackend(failures={".pptx": error}))

        self.assertEqual(code, 1)
        entry = manifest["results"][0]
        self.assertEqual(entry["status"], "missing_dependency")
        self.assertEqual(entry["extras"], ["pptx"])

    def test_failure_with_another_cause_is_a_plain_error(self):
        source = self.write("slides.pptx")
        error = FakeConversionFailed([attempt(missing("pptx")), attempt(ValueError("corrupt"))])
        manifest, _, _ = self.run_script([source], FakeBackend(failures={".pptx": error}))

        self.assertEqual(manifest["results"][0]["status"], "error")
        self.assertNotIn("extras", manifest["results"][0])

    def test_unexpected_exception_does_not_stop_the_batch(self):
        broken = self.write("broken.docx")
        fine = self.write("fine.pdf")
        fake = FakeBackend(failures={".docx": PermissionError("denied")})
        manifest, code, _ = self.run_script([broken, fine], fake)

        self.assertEqual(code, 1)
        statuses = [entry["status"] for entry in manifest["results"]]
        self.assertEqual(statuses, ["error", "ok"])
        self.assertIn("PermissionError", manifest["results"][0]["error"])


class WarningTest(ConverterTestCase):
    def test_empty_pdf_is_flagged_as_needing_ocr(self):
        source = self.write("scan.pdf")
        manifest, code, _ = self.run_script([source], FakeBackend(markdown="\n  \n"))

        self.assertEqual(code, 0)
        self.assertIn("OCR", manifest["results"][0]["warnings"][0])

    def test_msg_and_image_limits_are_reported(self):
        mail = self.write("mail.msg")
        photo = self.write("photo.JPG")
        manifest, _, _ = self.run_script([mail, photo])

        mail_warnings, photo_warnings = (entry["warnings"] for entry in manifest["results"])
        self.assertIn("attachments", mail_warnings[0])
        self.assertIn("metadata", photo_warnings[0])

    def test_plain_conversion_has_no_warnings(self):
        manifest, _, _ = self.run_script([self.write("report.pdf")])

        self.assertNotIn("warnings", manifest["results"][0])


class UrlInputTest(ConverterTestCase):
    def test_url_is_converted_through_the_url_backend(self):
        manifest, code, fake = self.run_script(["https://example.com/docs/page?id=3"])

        self.assertEqual(code, 0)
        self.assertEqual(fake.calls, ["https://example.com/docs/page?id=3"])
        self.assertEqual(Path(manifest["results"][0]["output"]).name, "example.com_docs_page_id_3.md")

    def test_windows_drive_path_is_not_a_url(self):
        self.assertFalse(m.is_url(r"C:\Users\me\report.pdf"))
        self.assertTrue(m.is_url("HTTPS://example.com"))


try:
    import markitdown  # noqa: F401

    HAS_MARKITDOWN = True
except ImportError:
    HAS_MARKITDOWN = False


@unittest.skipUnless(HAS_MARKITDOWN, "markitdown is not installed")
class RealMarkItDownTest(ConverterTestCase):
    def test_converts_csv_and_html_and_reports_unsupported_binary(self):
        self.write("table.csv", "name,city\nZoé,Besançon\n".encode("utf-8"))
        self.write("page.html", b"<html><head><title>T</title></head><body><h1>Heading</h1><p>Body</p></body></html>")
        self.write("blob.bin", bytes(range(256)) * 8)
        backend = m.load_backend(keep_data_uris=False, use_plugins=False, charset=None)
        manifest, code = m.run([str(self.src)], self.out, backend, overwrite=False)

        self.assertEqual(code, 0)
        by_name = {Path(entry["source"]).name: entry for entry in manifest["results"]}
        csv_md = Path(by_name["table.csv"]["output"]).read_text(encoding="utf-8")
        self.assertIn("| Zoé | Besançon |", csv_md)
        html_md = Path(by_name["page.html"]["output"]).read_text(encoding="utf-8")
        self.assertIn("# Heading", html_md)
        self.assertEqual(by_name["blob.bin"]["status"], "unsupported")


if __name__ == "__main__":
    unittest.main()
