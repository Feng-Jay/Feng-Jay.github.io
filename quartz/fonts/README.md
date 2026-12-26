# Social image fonts

The card renderer uses [Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc) under the [SIL Open Font License 1.1](./OFL.txt). These build assets stay outside `quartz/static` so readers never download them.

The two WOFF files are static instances of the full Google Fonts variable font. Keeping all glyphs lets new posts use characters absent from earlier posts. The input file `NotoSansSC[wght].ttf` has SHA-256 `a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da`.

To reproduce the files with fontTools 4.63.0, run this Python snippet in the directory containing the input font.

```python
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

for weight in (400, 700):
    font = TTFont("NotoSansSC[wght].ttf")
    instantiateVariableFont(font, {"wght": weight}, inplace=True, updateFontNames=True)
    font.flavor = "woff"
    font.save(f"NotoSansSC-{weight}.woff")
```
