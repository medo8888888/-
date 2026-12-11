"""Build step: the English layer of the account pages (js/i18n-en.js), from tools/yanabee/i18n/en.json."""
import importlib.util
from pathlib import Path

_spec = importlib.util.spec_from_file_location('build_en', Path(__file__).resolve().parent / 'i18n' / 'build_en.py')
_mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_mod)


def build():
    return str(_mod.main())
