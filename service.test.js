import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

// Run the distributed bundle with just the host methods used on load.
async function load({ saveData, services = true } = {}) {
  let plugin;
  class Plugin {
    static register() {
      plugin = new this();
    }
    app = {
      currentUser: { did: "did:plc:self" },
      on() {},
      async refreshFeedFilters() {},
    };
    async loadData() {}
    addSettingTab() {}
    addFeedFilter(handler) {
      this.filter = handler;
    }
    saveData = saveData;
  }
  if (services) {
    Plugin.prototype.registerService = function (name, handler) {
      assert.equal(name, "mute");
      this.mute = handler;
    };
  }
  runInNewContext(readFileSync(new URL("./main.js", import.meta.url), "utf8"), {
    require: () => ({ Plugin, PluginSettingTab: class {} }),
    console,
  });
  await plugin.onload();
  return plugin;
}

const account = { did: "did:plc:author", handle: "author.test" };
const feed = [{ post: { uri: "at://post", author: account } }];

test("concurrent calls preserve the mute and save each account once", async () => {
  const writes = [];
  const plugin = await load({ saveData: (data) => writes.push(data) });
  await Promise.all([
    plugin.mute(account),
    plugin.mute(account),
    plugin.mute({ did: "did:web:example.com" }),
  ]);
  assert.equal(writes.length, 2);
  assert.equal(writes[1].accounts.length, 2);
  assert.equal(writes[1].accounts[0].mutedAt, writes[0].accounts[0].mutedAt);
  assert.equal(plugin.filter("feed", feed)["at://post"], false);
});

test("a failed save leaves the filter unchanged and can be retried", async () => {
  let fail = true;
  const plugin = await load({
    saveData() {
      if (fail) throw Error("offline");
    },
  });
  await assert.rejects(plugin.mute(account), /offline/);
  assert.equal(plugin.filter("feed", feed)["at://post"], undefined);
  fail = false;
  await plugin.mute(account);
  assert.equal(plugin.filter("feed", feed)["at://post"], false);
});

test("invalid inputs and self-mutes never reach storage", async () => {
  const plugin = await load({ saveData: () => assert.fail("unexpected save") });
  for (const data of [
    {},
    { did: "did:plc:self" },
    { did: "invalid" },
    { ...account, handle: 12 },
  ]) {
    assert.throws(() => plugin.mute(data), /Invalid account/);
  }
});

test("older hosts still register the feed filter", async () => {
  const plugin = await load({ services: false });
  assert.equal(typeof plugin.filter, "function");
});
