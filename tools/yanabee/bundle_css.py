"""Deploy step: one stylesheet per page instead of many (Lighthouse, Dec 2026: 14 separate CSS files held back the
first paint of the home page by up to 4 seconds on a phone).

    python3 tools/yanabee/bundle_css.py STAGE_SITE_DIR

Runs on the STAGED copy only (tools/yanabee/make_zip.sh), never on site/yanabee: the repository keeps the separate
files the tests and the editors rely on. For every page, its run of <link rel="stylesheet" href="css/..."> tags
becomes one <link> to css/b-<hash>.css (the files joined in the same order, so the cascade is unchanged); pages
with the same list share one file. The files sit in css/ like the originals, so their relative url(...) still work.
The new files are added to the app worker's install list (sw.js) so the site still opens offline.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

LINK = re.compile(r'<link rel="stylesheet" href="(css/[a-z0-9-]+\.css)">')


def main(site):
    site = Path(site)
    bundles = {}
    for page in sorted(site.glob('*.html')):
        html = page.read_text(encoding='utf-8')
        hrefs = LINK.findall(html)
        if len(hrefs) < 2:
            continue
        parts = []
        for h in hrefs:
            css = (site / h).read_text(encoding='utf-8')
            if '@import' in css:
                raise SystemExit(f'{h}: @import cannot be bundled')
            parts.append(f'/* {h} */\n' + re.sub(r'^@charset[^;]*;\s*', '', css))
        body = '\n'.join(parts)
        name = f'css/b-{hashlib.sha256(body.encode()).hexdigest()[:10]}.css'
        if name not in bundles:
            (site / name).write_text(body, encoding='utf-8')
            bundles[name] = len(hrefs)
        first = True

        def swap(m):
            nonlocal first
            if first:
                first = False
                return f'<link rel="stylesheet" href="{name}">'
            return ''
        html = LINK.sub(swap, html)
        page.write_text(html, encoding='utf-8')
    sw = site / 'sw.js'
    if sw.exists() and bundles:
        s = sw.read_text(encoding='utf-8')
        m = re.search(r'^const CORE = (\[.*?\]);$', s, re.M)
        if not m:
            raise SystemExit('sw.js: CORE list not found')
        core = json.loads(m.group(1)) + sorted(bundles)
        s = s[:m.start(1)] + json.dumps(core, ensure_ascii=False) + s[m.end(1):]
        sw.write_text(s, encoding='utf-8')
    print(f'css bundles: {len(bundles)} files for the pages ({", ".join(f"{k}: {v}" for k, v in sorted(bundles.items()))})')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('usage: bundle_css.py STAGE_SITE_DIR')
    main(sys.argv[1])
