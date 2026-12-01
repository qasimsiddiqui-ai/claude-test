// Images as three.js textures, loaded the Remotion way: a delayRender hold is
// taken while the image loads and released only in the commit where the
// texture is in the scene, so no frame is captured without it.
//
// The image is cropped and graded on a 2D canvas first (cover crop at the
// spec's focus, duotone, blur), so the 3D face can map it with plain 0..1 UVs.

import { useLayoutEffect, useRef, useState } from "react";
import { useDelayRender } from "remotion";
import * as THREE from "three";
import type { Image } from "@studio/formats";
import { useAssetSrc } from "../../shared/assets";
import type { E3Theme } from "./types";

export type LoadedImage = { texture: THREE.Texture; aspect: number };

const MAX_SIDE = 1400;

const parseFocus = (focus: string | undefined): [number, number] => {
  const m = /^(-?[\d.]+)% (-?[\d.]+)%$/.exec(focus ?? "");
  return m ? [Number(m[1]) / 100, Number(m[2]) / 100] : [0.5, 0.5];
};

const hexRgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** Draws the image into a canvas: cover-cropped to `aspect` (or whole for cut-outs), then graded. */
const prepare = (img: HTMLImageElement, image: Image, theme: E3Theme, aspect: number | undefined) => {
  const nw = img.naturalWidth || 1000;
  const nh = img.naturalHeight || 1000;
  const cutout = image.treatment === "cutout";
  const outAspect = cutout || !aspect ? nw / nh : aspect;
  const cw = Math.max(1, Math.round(outAspect >= 1 ? MAX_SIDE : MAX_SIDE * outAspect));
  const ch = Math.max(1, Math.round(outAspect >= 1 ? MAX_SIDE / outAspect : MAX_SIDE));
  const c = document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext("2d", { willReadFrequently: image.treatment === "duotone" })!;
  // Source rectangle: the whole image for cut-outs, else the largest crop of
  // the target aspect, placed by the focus like CSS object-position.
  let sx = 0;
  let sy = 0;
  let sw = nw;
  let sh = nh;
  if (!cutout) {
    const [fx, fy] = parseFocus(image.focus);
    if (nw / nh > outAspect) {
      sw = nh * outAspect;
      sx = (nw - sw) * Math.min(1, Math.max(0, fx));
    } else {
      sh = nw / outAspect;
      sy = (nh - sh) * Math.min(1, Math.max(0, fy));
    }
  }
  const blur = image.blur ? ` blur(${(image.blur * cw) / 1080}px)` : "";
  ctx.filter = image.treatment === "duotone" ? `grayscale(1) contrast(1.2) brightness(0.95)${blur}` : cutout ? "none" : `saturate(0.95) contrast(1.05)${blur}`;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
  ctx.filter = "none";
  if (image.treatment === "duotone") {
    // Black maps to theme.deep, white to theme.light.
    const [d, l] = [hexRgb(theme.deep), hexRgb(theme.light)];
    const data = ctx.getImageData(0, 0, cw, ch);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const v = px[i]! / 255;
      px[i] = d[0] + (l[0] - d[0]) * v;
      px[i + 1] = d[1] + (l[1] - d[1]) * v;
      px[i + 2] = d[2] + (l[2] - d[2]) * v;
    }
    ctx.putImageData(data, 0, 0);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: outAspect };
};

/**
 * Loads `image` (an asset reference from the spec) as a texture cropped to
 * `aspect` (width / height). Returns null while loading (the render is held),
 * undefined when there is no image or it failed (the scene draws without it).
 */
export const useImageTexture = (image: Image | undefined, theme: E3Theme, aspect?: number): LoadedImage | null | undefined => {
  const resolve = useAssetSrc();
  const src = image ? resolve(image.src) : undefined;
  const { delayRender, continueRender } = useDelayRender();
  const [loaded, setLoaded] = useState<{ key: string; value: LoadedImage | undefined } | null>(null);
  const hold = useRef<number | null>(null);
  const key = `${src}|${image?.treatment}|${image?.focus}|${image?.blur}|${aspect}|${theme.deep}|${theme.light}`;

  useLayoutEffect(() => {
    if (!src || !image) return;
    let cancelled = false;
    hold.current = delayRender(`Loading image ${src}`);
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      if (cancelled) return;
      try {
        setLoaded({ key, value: prepare(img, image, theme, aspect) });
      } catch (e) {
        console.warn("explainer3d: could not prepare image", src, e);
        setLoaded({ key, value: undefined });
      }
    };
    img.onerror = () => {
      if (cancelled) return;
      console.warn("explainer3d: could not load image", src);
      setLoaded({ key, value: undefined });
    };
    img.src = src;
    return () => {
      cancelled = true;
      if (hold.current !== null) continueRender(hold.current);
      hold.current = null;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = loaded?.key === key ? loaded.value : null;

  // Release the hold after the commit that put the texture in the scene. The
  // <ThreeCanvas> mounted in that commit takes its own hold first (child layout
  // effects run before this one), so there is no gap in which a frame is captured.
  useLayoutEffect(() => {
    if (current !== null && hold.current !== null) {
      continueRender(hold.current);
      hold.current = null;
    }
  }, [current, continueRender]);

  useLayoutEffect(() => () => current?.texture.dispose(), [current]);

  return image ? current : undefined;
};
