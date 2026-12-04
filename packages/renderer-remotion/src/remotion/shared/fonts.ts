import { loadFont as loadInter } from "@remotion/google-fonts/Inter";

// The plain face for messages outside a style (an unsupported style, the
// Studio session panel). Each style bundles and loads its own fonts.
export const BODY = loadInter("normal", { weights: ["600", "700"], subsets: ["latin"] }).fontFamily;
