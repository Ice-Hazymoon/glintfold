import template from "../build/glintfold.html";
import { respond } from "./render.mjs";

// Cloudflare serves fingerprinted files directly. Only document routes and
// unmatched paths reach this Worker. The editor starts on the client.
export default {
  fetch(request) {
    return respond(request, template);
  },
};
