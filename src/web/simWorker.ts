/** Runs the simulation away from the page, so typing and scrolling never freeze. */
import { estimateWaits, type Canteen, type Estimate, type EstimateOptions } from "../engine";

export interface SimRequest {
  canteen: Canteen;
  options: EstimateOptions;
}
export type SimReply = { estimate: Estimate } | { error: string };

self.onmessage = (event: MessageEvent<SimRequest>) => {
  let reply: SimReply;
  try {
    reply = { estimate: estimateWaits(event.data.canteen, event.data.options) };
  } catch (error) {
    reply = { error: error instanceof Error ? error.message : "The simulation stopped unexpectedly." };
  }
  self.postMessage(reply);
};
