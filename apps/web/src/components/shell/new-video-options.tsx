"use client";

// What the new-video form offers (styles this person may start a video in,
// their sizes, languages), loaded once by the app layout from core/styles.ts.

import { createContext, useContext } from "react";
import type { NewVideoOptions } from "./types";

const OptionsCtx = createContext<NewVideoOptions>({ styles: [], languages: ["en"], notice: null });

export function NewVideoOptionsProvider({ value, children }: { value: NewVideoOptions; children: React.ReactNode }) {
  return <OptionsCtx.Provider value={value}>{children}</OptionsCtx.Provider>;
}

export function useNewVideoOptions() {
  return useContext(OptionsCtx);
}

const LANGUAGE_NAMES: Record<string, string> = { en: "English" };
export const languageName = (code: string) => LANGUAGE_NAMES[code] ?? code;
