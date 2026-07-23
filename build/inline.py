#!/usr/bin/env python3
"""Bundle index.html + app.js + assets into one self-contained HTML file."""
import base64, json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
def rd(p, mode="r"):
    with open(os.path.join(HERE, p), mode) as f: return f.read()
def b64(p):
    return base64.b64encode(rd(p, "rb")).decode("ascii")

def guard(js):
    # keep an inlined </script> from closing the host <script> tag
    return js.replace("</script", "<\\/script")

html = rd("index.html")
three = guard(rd("assets/three.min.js"))
app = guard(rd("app.js"))
path_json = rd("assets/eclipse-path.json").strip()

fonts = {
    "assets/Matter-Regular.woff2":  "data:font/woff2;base64," + b64("assets/Matter-Regular.woff2"),
    "assets/Matter-SemiBold.woff2": "data:font/woff2;base64," + b64("assets/Matter-SemiBold.woff2"),
}
logo = "data:image/png;base64," + b64("assets/logo-20.png")
tex_day = "data:image/jpeg;base64," + b64("assets/earth_natural_4k.jpg")

# 1) fonts + logo
for f, uri in fonts.items():
    html = html.replace(f, uri)
html = html.replace('src="assets/logo-20.png"', 'src="' + logo + '"')

# 2) three.js
html = html.replace('<script src="assets/three.min.js"></script>',
                    "<script>" + three + "</script>")

# 3) data bootstrap: inline texture data-URI + path JSON, drop the URL vars
boot_old = re.search(r'<script>\s*window\.ECLIPSE_PATH_URL.*?</script>', html, re.S).group(0)
boot_new = ("<script>\n"
            "window.ECLIPSE_TEXTURE_URL = \"" + tex_day + "\";\n"
            "window.ECLIPSE_PATH_DATA = " + path_json + ";\n"
            "</script>")
html = html.replace(boot_old, boot_new)

# 4) app.js
html = html.replace('<script src="app.js"></script>', "<script>" + app + "</script>")

out = os.path.join(HERE, "..", "sonnenfinsternis-2026.html")
with open(out, "w") as f: f.write(html)
print("Wrote", os.path.abspath(out))
print("Size: %.2f MB" % (os.path.getsize(out) / 1048576.0))
# sanity: no leftover asset references
leftovers = re.findall(r'(?:src|url)\(?["\']?assets/[^"\')]+', html)
print("Leftover asset refs:", leftovers if leftovers else "none")
