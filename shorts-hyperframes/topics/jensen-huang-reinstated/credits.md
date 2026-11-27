# Image credits

All files come from Wikimedia Commons / Wikipedia, via the brief's image pack (`shorts-briefs/02-jensen-huang-reinstated/assets/`). Licence and author are as stated on each file page.

The photos here are downscaled copies (to the size they are shown at). `nvidia-headquarters-tint.jpg` is a derivative of `NVIDIA Headquarters.jpg`: cropped to portrait, downscaled and turned monochrome green; it is shared under the same licence (CC BY-SA 4.0). Nothing in any photo was otherwise altered.

| File | Source title | Licence | Author | Page |
|---|---|---|---|---|
| assets/jensen-huang-2026.jpg | File:Jensen Huang Stanford 2026-04-30 010 (cropped).jpg | CC BY-SA 4.0 | Anderseidesvik | https://commons.wikimedia.org/wiki/File:Jensen_Huang_Stanford_2026-04-30_010_(cropped).jpg |
| assets/jensen-huang-2018.jpg | File:JensenHuangSC18.jpg | CC0 | Raysonho @ Open Grid Scheduler / Scalable Grid Engine | https://commons.wikimedia.org/wiki/File:JensenHuangSC18.jpg |
| assets/nvidia-logo.svg | File:NVIDIA logo.svg | Apache License 2.0 | Nvidia | https://commons.wikimedia.org/wiki/File:NVIDIA_logo.svg |
| assets/nvidia-logo-white.svg | File:NVIDIA logo white.svg | Apache License 2.0 | Nvidia | https://commons.wikimedia.org/wiki/File:NVIDIA_logo_white.svg |
| assets/nvidia-headquarters.jpg | File:NVIDIA Headquarters.jpg | CC BY-SA 4.0 | Coolcaesar | https://commons.wikimedia.org/wiki/File:NVIDIA_Headquarters.jpg |
| assets/nvidia-headquarters-tint.jpg | (derivative of File:NVIDIA Headquarters.jpg) | CC BY-SA 4.0 | Coolcaesar | https://commons.wikimedia.org/wiki/File:NVIDIA_Headquarters.jpg |
| assets/donald-trump-official.jpg | File:Official Presidential Portrait of President Donald J. Trump (2025).jpg | Public domain | Daniel Torok | https://commons.wikimedia.org/wiki/File:Official_Presidential_Portrait_of_President_Donald_J._Trump_(2025).jpg |

How the derived files were made (ffmpeg, from the brief's originals):

```bash
ffmpeg -i jensen-huang-2026.jpg   -vf "scale=1080:-2:flags=lanczos" -q:v 4 jensen-huang-2026.jpg
ffmpeg -i donald-trump-official.jpg -vf "scale=640:-2:flags=lanczos" -q:v 4 donald-trump-official.jpg
ffmpeg -i nvidia-headquarters.jpg -vf "scale=1280:-2:flags=lanczos" -q:v 4 nvidia-headquarters.jpg
ffmpeg -i jensen-huang-2018.jpg   -vf "scale=1280:-2:flags=lanczos" -q:v 4 jensen-huang-2018.jpg
ffmpeg -i nvidia-headquarters.jpg -vf "crop=ih*9/16:ih:(iw-ih*9/16)*0.5:0,scale=720:1280:flags=lanczos,format=gray,format=rgb24,lutrgb=r='val*0.32':g='val*0.62':b='val*0.30'" -q:v 5 nvidia-headquarters-tint.jpg
```
