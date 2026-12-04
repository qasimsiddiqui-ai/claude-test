/** An issue found in an uploaded asset. Errors refuse the upload; warnings are stored with it. */
export type AssetIssue = { severity: "error" | "warning"; code: string; message: string; path?: (string | number)[] };

export const error = (code: string, message: string, path?: (string | number)[]): AssetIssue => ({ severity: "error", code, message, ...(path ? { path } : {}) });
export const warning = (code: string, message: string, path?: (string | number)[]): AssetIssue => ({ severity: "warning", code, message, ...(path ? { path } : {}) });

export const hasErrors = (issues: AssetIssue[]) => issues.some((i) => i.severity === "error");

export const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
