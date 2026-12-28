import { processSearchWorkerRequest } from "./search-handler";
import type {
  SearchWorkerMessage,
  SearchWorkerRequest,
} from "./search-protocol";

self.onmessage = (event: MessageEvent<SearchWorkerRequest>) => {
  processSearchWorkerRequest(event.data, (message: SearchWorkerMessage) => {
    self.postMessage(message);
  });
};
