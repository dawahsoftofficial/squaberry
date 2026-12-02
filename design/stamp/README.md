# Squaberry company stamp

A 40 mm round seal for invoices, letters and other documents. "SQUABERRY" (Fraunces) runs round the top, "SQUABERRY.CO.UK" (Figtree) along the bottom, and the hand-drawn Pop mark sits in the middle with two small soft squares between the words. Each square's carved highlight is cut out of the rubber. The rings have a slight hand-drawn wobble, like the icons. It is one solid colour with no gradients or hairlines, and all text is outlined.

## Files

| File | Use |
| --- | --- |
| `squaberry-stamp-40mm.svg` / `.pdf` | Artwork for the rubber maker, 100% size, black, reading the right way round |
| `squaberry-stamp-40mm-mirrored.svg` / `.pdf` | The same artwork mirrored, for makers who want the die image |
| `squaberry-stamp-40mm-violet.svg`, `-black.svg` | Brand-colour vectors for digital use |
| `squaberry-stamp-40mm-violet-1200.png`, `-black-1200.png` | 1200 × 1200 px transparent PNGs for stamping PDFs and digital documents |
| `build_stamp.py` | Draws all of the above |

The PDFs are 50 × 50 mm pages: the 40 mm seal with 5 mm of blank paper round it. The artwork measures about 39.4 mm across.

## Ordering

- Send the unmirrored PDF and ask for a **40 mm round** self-inking or wooden-handle stamp. Most makers mirror it themselves. If they ask for the die image, send the mirrored PDF.
- Ink: **violet** to match the brand (`#7C55F7`), or **black**. For custom-mixed ink, ask for the closest match to `#7C55F7`.
- The finest details are the cut-out highlights in the mark, about 0.2 mm across at their narrowest. Laser-engraved rubber holds this. If a maker says they are too fine, they can be filled in without spoiling the mark.

## Changing it

Edit `design/stamp/build_stamp.py` and run:

```
python design/stamp/build_stamp.py
```

It needs Python with `fonttools` and `brotli`, and Node with the repo's `node_modules` (sharp) for the PNGs. In a git worktree without `node_modules`, set `NODE_PATH` to another checkout's `node_modules` first.

- **Founding year:** set `EST = 'EST. 2011'` (or the confirmed year) to put it under the mark. It is left out for now.
- **Wording:** `NAME` and `URL` at the top of the seal section.

The mark is read from `public/assets/squaberry-mark-hand.svg`, so redraw the logo first (`npm run logo:build`) if the mark changes.
