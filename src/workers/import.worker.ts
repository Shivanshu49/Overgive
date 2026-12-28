import { processImportWorkerRequest } from "./import-handler";
import type {
  ImportWorkerMessage,
  ImportWorkerRequest,
} from "./import-protocol";

self.onmessage = (event: MessageEvent<ImportWorkerRequest>) => {
  processImportWorkerRequest(event.data, (message: ImportWorkerMessage) => {
    self.postMessage(message);
  });
};
