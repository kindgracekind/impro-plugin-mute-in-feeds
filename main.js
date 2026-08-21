// src/main.js
var import_impro_plugin = require("@impro.social/impro-plugin");
var MuteInFeedsPlugin = class extends import_impro_plugin.Plugin {
  async onload() {
    const saved = await this.loadData();
    this.mutedAccounts = new Map(
      (saved?.accounts ?? []).map(({ did, handle, mutedAt }) => [
        did,
        { handle, mutedAt: mutedAt ?? null }
      ])
    );
    const addToggleItem = (menu, did, handle) => {
      const isMuted = this.mutedAccounts.has(did);
      menu.addItem(
        (item) => item.setTitle(
          isMuted ? "Unmute account in feeds" : "Mute account in feeds"
        ).setIcon(isMuted ? "speaker-volume-line" : "speaker-slash-line").onClick(async () => {
          const wasMuted = this.mutedAccounts.has(did);
          if (wasMuted) {
            this.mutedAccounts.delete(did);
          } else {
            this.mutedAccounts.set(did, {
              handle: handle ?? null,
              mutedAt: (/* @__PURE__ */ new Date()).toISOString()
            });
          }
          try {
            await this._persist();
            new import_impro_plugin.Notice(
              wasMuted ? "Account unmuted in feeds" : "Account muted in feeds",
              3e3
            );
          } catch (error) {
            console.error(error);
            new import_impro_plugin.Notice(
              wasMuted ? "Failed to unmute account in feeds" : "Failed to mute account in feeds",
              3e3
            ).noticeEl.addClass("error");
          }
        })
      );
    };
    this.app.on("post-context-menu", (menu, post) => {
      const did = post?.author?.did;
      if (!did) return;
      if (did === this.app.currentUser?.did) return;
      addToggleItem(menu, did, post?.author?.handle);
    });
    this.app.on("profile-context-menu", (menu, profile) => {
      const did = profile?.did;
      if (!did) return;
      if (did === this.app.currentUser?.did) return;
      addToggleItem(menu, did, profile?.handle);
    });
    this.addSettingTab(new MuteInFeedsSettingTab());
    this.addFeedFilter((feedUri, feedItems) => {
      const decisions = {};
      for (const feedItem of feedItems) {
        const post = feedItem?.post;
        if (!post) continue;
        if (doFilterPost(post, this.mutedAccounts)) {
          decisions[post.uri] = false;
        }
      }
      return decisions;
    });
  }
  async _persist() {
    await this.saveData({
      accounts: [...this.mutedAccounts].map(([did, { handle, mutedAt }]) => ({
        did,
        handle,
        mutedAt
      }))
    });
    this.app.refreshFeedFilters();
  }
};
MuteInFeedsPlugin.register();
function getQuotedPost(post) {
  const embed = post?.embeds ? post.embeds[0] : post?.embed;
  if (!embed) return null;
  if (embed.$type === "app.bsky.embed.record#view") {
    return embed.record;
  }
  if (embed.$type === "app.bsky.embed.recordWithMedia#view") {
    return embed.record?.record;
  }
  return null;
}
function doFilterPost(post, mutedAccounts) {
  const did = post.author?.did;
  if (did && mutedAccounts.has(did)) return true;
  return hasMutedQuote(post, mutedAccounts);
}
function hasMutedQuote(post, mutedAccounts) {
  let quoted = getQuotedPost(post);
  while (quoted) {
    const did = quoted.author?.did;
    if (did && mutedAccounts.has(did)) {
      return true;
    }
    quoted = getQuotedPost(quoted);
  }
  return false;
}
var MuteInFeedsSettingTab = class extends import_impro_plugin.PluginSettingTab {
  constructor() {
    super();
    this.name = "Mute in Feeds";
  }
  display() {
    this.containerEl.empty();
    this.containerEl.addClass("mute-in-feeds-settings");
    this.containerEl.createEl("h3", {
      text: "Muted accounts",
      cls: "muted-accounts-header"
    });
    this.containerEl.createProfilesList(
      (list) => list.setDids([...this.plugin.mutedAccounts.keys()]).setEmptyMessage("You haven't muted any accounts yet.")
    );
  }
};
