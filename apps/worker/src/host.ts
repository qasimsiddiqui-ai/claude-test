import { execFile } from "node:child_process";
import os from "node:os";

/** Names and memory of NVIDIA GPUs via nvidia-smi, or [] when there is none. */
export function nvidiaGpus(): Promise<string[]> {
  return new Promise((resolve) => {
    execFile(
      "nvidia-smi",
      ["--query-gpu=name,memory.total", "--format=csv,noheader"],
      { timeout: 5000, windowsHide: true },
      (err, stdout) => {
        if (err) return resolve([]);
        resolve(
          stdout
            .split("\n")
            .map((l) => l.trim())
            .filter(Boolean)
            .map((l) => {
              const [name, mem] = l.split(",").map((s) => s.trim());
              const mib = Number((mem ?? "").replace(/[^\d.]/g, ""));
              return mib ? `${name}, ${Math.round(mib / 1024)} GB` : (name ?? l);
            }),
        );
      },
    );
  });
}

/** e.g. "NVIDIA GeForce RTX 4070, 12 GB · AMD Ryzen 7 7700 (16 threads), 32 GB RAM · linux x64" */
export async function describeHost(): Promise<string> {
  const gpus = await nvidiaGpus();
  const cpus = os.cpus();
  const cpu = cpus[0] ? `${cpus[0].model.trim()} (${cpus.length} threads)` : "unknown CPU";
  const ram = `${Math.round(os.totalmem() / 1024 ** 3)} GB RAM`;
  const parts = [gpus.length ? gpus.join(" + ") : "no NVIDIA GPU", `${cpu}, ${ram}`, `${process.platform} ${process.arch}`];
  return parts.join(" · ").slice(0, 300);
}
