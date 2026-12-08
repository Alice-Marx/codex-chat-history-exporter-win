import { parentPort, workerData } from "node:worker_threads";
import { scanSessions } from "./core/session-index";
import { exportBatch } from "./core/exporter";

const port = parentPort!;
async function work() {
  if (workerData.action === "scan") return scanSessions(workerData.root);
  return exportBatch(workerData.sessions, workerData.selected, workerData.options,
    (done, total) => port.postMessage({ progress: { done, total } }));
}
void work().then((result) => port.postMessage({ result }), (error) => {
  port.postMessage({ error: error instanceof Error ? error.message : String(error) });
});
