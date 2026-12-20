import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "skills/factor-platform-validation/scripts/submit_validation.py"


class PlatformCliTests(unittest.TestCase):
    def test_help_works_without_platform_runtime(self):
        completed = subprocess.run(
            [sys.executable, "-I", str(SCRIPT), "--help"],
            capture_output=True, text=True, encoding="utf-8",
        )
        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertIn("--input", completed.stdout)

    def test_missing_configuration_returns_structured_error(self):
        env = dict(os.environ, PYTHONUTF8="1")
        env.pop("STRATEGY_PLATFORM_API_URL", None)
        env.pop("STRATEGY_PLATFORM_API_KEY", None)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "input.json"
            path.write_text("{}", encoding="utf-8")
            completed = subprocess.run(
                [sys.executable, "-I", "-X", "utf8", str(SCRIPT), "--input", str(path)],
                capture_output=True, text=True, encoding="utf-8", env=env,
            )
        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertEqual(json.loads(completed.stdout)["error_code"], "CONFIG_MISSING")


if __name__ == "__main__":
    unittest.main()
