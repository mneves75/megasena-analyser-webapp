# /// script
# requires-python = ">=3.12"
# dependencies = ["fonttools==4.68.0", "brotli==1.2.1"]
# ///
"""Cut Archivo down to one style and the characters that headings and figures print.

    uv run --no-project scripts/font.py <archivo.woff2> public/fonts/archivo-1.woff2

Input: the Latin variable file of Archivo (Google Fonts, OFL 1.1, no reserved name).
Browsers keep the file for a year, so a new cut needs a new number in its name:
here, in src/page.tsx and in src/styles.css.
"""
import pathlib
import sys

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

# The no-break space comes from amounts such as "R$ 1.234,56".
CHARACTERS = (
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 !$%&()+,-./:;?"
    "\u00a0ªº·×ÀÁÂÃÇÉÊÍÓÔÕÚàáâãçéêíóôõúü–—…−"
)
STYLE = {"wght": 600, "wdth": 88}


def main() -> None:
    source, target = map(pathlib.Path, sys.argv[1:3])
    font = TTFont(source)
    missing = sorted(set(CHARACTERS) - {chr(point) for point in font.getBestCmap()})
    if missing:
        sys.exit(f"The input font has no glyph for: {' '.join(missing)}")

    instantiateVariableFont(font, STYLE, inplace=True)
    options = Options()
    options.layout_features = ["kern", "tnum"]
    options.hinting = False
    options.name_IDs = [0, 13, 14]  # copyright and licence travel with the file
    subsetter = Subsetter(options)
    subsetter.populate(text=CHARACTERS)
    subsetter.subset(font)

    font.flavor = "woff2"
    target.parent.mkdir(parents=True, exist_ok=True)
    font.save(target)
    print(f"{target}: {target.stat().st_size} bytes, {font['maxp'].numGlyphs} glyphs")


if __name__ == "__main__":
    main()
