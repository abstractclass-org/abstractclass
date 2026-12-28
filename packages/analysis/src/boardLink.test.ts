// Checks the network in the board's address (boardLink.ts): the board reads back what the address was given. The link
// itself has its tests in each site's board.test.ts. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addressNetwork, withNetwork } from "./boardLink.ts";

test("an analysis file's network goes in the board's address, and the board reads it back while the site ships it", () => {
  assert.equal(withNetwork("/analysis#packed=x", null), "/analysis#packed=x");
  // The board reads it back from its address, while the site ships it, and only from an analysis file's address
  const address = withNetwork("/analysis#packed=x&via=analysis_file", "net-a"), ships = (id: string) => id === "net-a";
  assert.equal(address, "/analysis#packed=x&via=analysis_file&network=net-a");
  assert.equal(addressNetwork(new URLSearchParams(address.split("#")[1]), ships), "net-a");
  assert.equal(addressNetwork(new URLSearchParams("packed=x&via=analysis_file&network=net-b"), ships), null);
  assert.equal(addressNetwork(new URLSearchParams("packed=x&network=net-a"), ships), null); // a shared link's
});
