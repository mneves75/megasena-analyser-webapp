# /// script
# requires-python = ">=3.12"
# dependencies = ["fonttools==4.68.0", "brotli==1.2.1"]
# ///
"""Cut Archivo down to what the site prints: its characters, weights and widths.

    uv run --no-project scripts/fonts/subset.py <archivo.woff2> src/styles/archivo.woff2

Input: the Latin variable file of Archivo (Google Fonts, OFL 1.1, no reserved name).
A character left out is drawn with the fallback font, so add any new one to EXTRA;
tests/components/font-subset.test.ts fails when the source text needs one.
"""
import pathlib
import sys

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ASCII = "".join(map(chr, range(0x20, 0x7F)))
# The no-break space comes from Intl's currency format.
EXTRA = "\u00a0©§ª°·º×ÀÁÂÃÇÉÊÍÓÔÕÚÜàáâãçéêíóôõúü–—‘’“”•…−"
AXES = {"wght": (400, 600), "wdth": (75, 100)}


def main() -> None:
    source, target = map(pathlib.Path, sys.argv[1:3])
    font = TTFont(source)
    missing = sorted(set(ASCII + EXTRA) - {chr(point) for point in font.getBestCmap()})
    if missing:
        sys.exit(f"The input font has no glyph for: {' '.join(missing)}")

    options = Options()
    options.layout_features = ["kern", "rvrn", "tnum"]
    options.hinting = False
    options.name_IDs = [0, 13, 14]  # copyright and licence travel with the file
    options.flavor = "woff2"
    subsetter = Subsetter(options)
    subsetter.populate(text=ASCII + EXTRA)
    subsetter.subset(font)
    instantiateVariableFont(font, AXES, inplace=True)

    font.flavor = "woff2"
    font.save(target)
    print(f"{target}: {source.stat().st_size} -> {target.stat().st_size} bytes, {font['maxp'].numGlyphs} glyphs")


if __name__ == "__main__":
    main()
