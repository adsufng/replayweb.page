/// <reference lib="webworker" />

import {
  type ArchiveRequest,
  ArchiveResponse,
  Collection,
  type InitColl,
  SWCollections,
  SWReplay,
  WorkerLoader,
} from "@webrecorder/wabac/swlib";

declare const self: WorkerGlobalScope & { sw?: SWReplay };

const DISPOSITION = "Content-Disposition";

class ReplayCollection extends Collection {
  // Wabac replaces the whole disposition with "inline" for navigations. Keep
  // the filename for types the browser still downloads after a redirect.
  private readonly dispositions = new WeakMap<ArchiveRequest, string>();

  override async getReplayResponse(request: ArchiveRequest, event: FetchEvent) {
    const response = await super.getReplayResponse(request, event);
    if (
      response instanceof ArchiveResponse &&
      request.mod !== "dl_" &&
      (request.destination === "document" || request.destination === "iframe")
    ) {
      const disposition = response.headers.get(DISPOSITION);
      if (disposition && /;\s*filename\*?\s*=/i.test(disposition)) {
        this.dispositions.set(request, disposition.replace(/^[^;]*/, "inline"));
      }
    }
    return response;
  }

  override async handleRequest(request: ArchiveRequest, event: FetchEvent) {
    const response = await super.handleRequest(request, event);
    const disposition = this.dispositions.get(request);
    if (disposition && response.headers.get(DISPOSITION) === "inline") {
      response.headers.set(DISPOSITION, disposition);
    }
    return response;
  }
}

class ReplayCollections extends SWCollections {
  override _createCollection(opts: InitColl) {
    return new ReplayCollection(opts, this.prefixes, this.defaultConfig);
  }
}

if ("registration" in self) {
  self.sw = new SWReplay({ CollectionsClass: ReplayCollections });
} else {
  new WorkerLoader(self);
}
