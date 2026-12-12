// Starts Next.js for e2e tests: local data mode (Supabase vars blanked), fresh data dir, fake previews.
import { spawn, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";

const port = process.argv[2] ?? "4319";
const dataDir = path.resolve(".data-e2e");
rmSync(dataDir, { recursive: true, force: true });

// Production build: faster and closer to what users get than the dev server.
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: "",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
  SUPABASE_SECRET_KEY: "",
  NEXT_PUBLIC_GOOGLE_CLIENT_ID: "",
  MARKLY_DATA_DIR: dataDir,
  MARKLY_FAKE_ENRICH: "1",
  NEXT_DIST_DIR: ".next-e2e",
  NEXT_TELEMETRY_DISABLED: "1",
};
const build = spawnSync("pnpm exec next build", { stdio: "inherit", shell: true, env });
if (build.status !== 0) process.exit(build.status ?? 1);
const child = spawn(`pnpm exec next start -p ${port}`, { stdio: "inherit", shell: true, env });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
child.on("exit", (code) => process.exit(code ?? 0));
