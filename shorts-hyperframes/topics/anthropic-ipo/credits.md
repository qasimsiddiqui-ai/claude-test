# Image credits: anthropic-ipo

Originals are from the brief's image pack (`shorts-briefs/03-anthropic-ipo/assets/`), all from Wikimedia Commons. No images were added from elsewhere.

| File | Source title | Licence | Author | Page |
|---|---|---|---|---|
| assets/dario-amodei-2023.jpg | File:Dario Amodei at TechCrunch Disrupt 2023 01 (cropped).jpg | CC BY 2.0 | TechCrunch | https://commons.wikimedia.org/wiki/File:Dario_Amodei_at_TechCrunch_Disrupt_2023_01_(cropped).jpg |
| assets/nasdaq-tower-2026.jpg | File:Nasdaq Tower May 2026.jpg (cropped below the screen) | CC BY 4.0 | Nielsoncaetanosalmeron | https://commons.wikimedia.org/wiki/File:Nasdaq_Tower_May_2026.jpg |
| assets/nasdaq-marketsite-2015-red.jpg | File:NASDAQ Market Site 201506.jpg (red monochrome) | CC BY 2.0 | Luca Marfè at Italia all'ONU | https://commons.wikimedia.org/wiki/File:NASDAQ_Market_Site_201506.jpg |
| assets/claude-symbol.svg | File:Claude AI symbol.svg | CC0 | Claude Logo Symbol | https://commons.wikimedia.org/wiki/File:Claude_AI_symbol.svg |
| assets/anthropic-logo-light.svg | File:Anthropic logo.svg (fill set to #F4F1EA) | Public domain | Anthropic | https://commons.wikimedia.org/wiki/File:Anthropic_logo.svg |
| assets/nasdaq-logo-light.svg | File:NASDAQ Logo.svg (dark text #231F20 set to white) | Public domain | Nasdaq | https://commons.wikimedia.org/wiki/File:NASDAQ_Logo.svg |
| assets/anthropic-keyart.svg | Made for this video: the Claude symbol (CC0) on a drawn gradient and rings | CC0 symbol | (this project) | |
| assets/anthropic-card.svg | Made for this video: the Claude symbol and Anthropic wordmark (paths copied unchanged, uniformly scaled) on cream | CC0 / public domain | (this project) | |

On-screen credit (closing scene): "Images: TechCrunch (CC BY 2.0); Nielsoncaetanosalmeron (CC BY 4.0); Luca Marfè (CC BY 2.0), via Wikimedia Commons. Logos: Anthropic, Claude, Nasdaq."

The tower photo is cropped so the screen's advert text is out of frame; only the Nasdaq sign under it remains. Both Nasdaq photos carry an "Archive" tag on screen.

How the derived files were made (ffmpeg, from the brief's originals):

```bash
ffmpeg -i nasdaq-tower-2026.jpg -vf "crop=1200:880:220:1592,scale=1000:-2:flags=lanczos" -q:v 4 nasdaq-tower-2026.jpg
ffmpeg -i dario-amodei-2023.jpg -vf "scale=720:-2:flags=lanczos" -q:v 4 dario-amodei-2023.jpg
ffmpeg -i nasdaq-marketsite-2015.jpg -vf "scale=1280:-2:flags=lanczos,format=gray,format=rgb24,lutrgb=r='val*0.95':g='val*0.42':b='val*0.36'" -q:v 4 nasdaq-marketsite-2015-red.jpg
sed 's/fill:#1f1f1e/fill:#F4F1EA/' anthropic-logo.svg > anthropic-logo-light.svg
sed 's/#231F20/#FFFFFF/g' nasdaq-logo.svg > nasdaq-logo-light.svg
```
