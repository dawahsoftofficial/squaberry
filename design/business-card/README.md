# Squaberry business cards

UK size 85 × 55 mm. White front with the logo, name, job title, phone, email, website and a QR code to squaberry.co.uk. The back is night purple with only the mark.

## Files to send to the printer

| File | What it is |
| --- | --- |
| `print/ali.pdf`, `print/nayaf.pdf` | **Send these.** Two pages each (front, back), 91 × 61 mm with 3 mm bleed on every side. TrimBox and BleedBox are set. All text is converted to outlines, so no fonts are needed. |
| `print/<name>-front.svg`, `print/back.svg` | The same artwork as SVG, text as outlines. The back is the same for everyone. |
| `editable/<name>-front.svg` | The front with live text, for editing in Illustrator, Inkscape or Figma. Text elements are named `#name`, `#role`, `#phone`, `#email` and `#website`. Needs Fraunces and Figtree installed. |
| `proofs/<name>.png` | Front and back side by side, trimmed, for a quick look. |

## Layout

- Trim 85 × 55 mm, bleed 3 mm (artboard 91 × 61 mm), safe zone 4 mm. Everything important sits inside a 4.6 mm margin. That one margin sets the logo's top, the text's left edge and the QR code's right edge.
- The QR code is 11.7 mm square and runs from the top of the phone icon to the bottom of the website icon. The build renders it at 600 dpi and checks that it reads back as `https://squaberry.co.uk`.
- On the back, the berry is centred by eye: its bottom square sits on the card's middle line, and the leaf is left out of the centring.
- Colours: front `#FFFFFF`; back and QR code `#2A2060` (night purple); name and contact text `#1C1C1C`; job title `#4E3F96`; icon tiles `#7C55F7`. The logo uses its own colours, taken straight from the brand files.
- Type: name in Fraunces 600 (SOFT 100, WONK 1); job title in Figtree 600; contact lines in Figtree 500, 2.6 mm (about 7.4 pt).

## Adding a person or changing details

1. Edit `people.json`. Each person has `slug`, `name`, `role` and `phone`. Email, website and the QR link are shared, and a person can have their own `email`.
2. Install the build tools once: `pip install fonttools brotli uharfbuzz segno pymupdf zxing-cpp`.
3. Run `python design/business-card/build.py`.

The script stops if a name or title is too wide for the card, if the email runs into the QR code, or if the QR code doesn't read back.

**Logo:** the cards use the approved flat Pop logo, kept as copies in `logo/` (`squaberry-logo-light.svg` for the front, `squaberry-logo-dark.svg` for the back's mark). They are copies, so changes to the website's logo (such as the hand-drawn redraw) don't alter the cards. To put a new logo on the cards, replace those two files, keeping the same viewBox (`15 9.5 366.18 85.5`), and run the build again.

## Print notes

- **Colour (CMYK caveat):** the files are RGB, and most digital and litho presses print CMYK. Bright violets are outside the CMYK range, so the icon tiles (`#7C55F7`) and the logo's purples will print a little duller than on screen. The night purple back can shift towards grey-blue. Let the printer convert with their own profile (for example ISO Coated v2 / FOGRA39), and ask for a **hard proof** before the full run. If the purple must match exactly across reprints, ask about matching it to a Pantone spot colour.
- **Large dark back:** a solid night purple area shows scuffs and fingerprints. Laminate both sides.
- **Paper:** 400–450 gsm silk with soft-touch matt lamination on both sides gives a calm, premium feel and keeps the dark back clean. For a more natural feel, 350–400 gsm uncoated works too, but the purple will print flatter.
- **Corners:** square cut is the default. 3 mm rounded corners suit the brand's soft squares if the printer offers them; nothing important is near the corners.
- **QR code:** scan the hard proof with a phone before approving.
