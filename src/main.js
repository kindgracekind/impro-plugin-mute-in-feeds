import { Notice, Plugin, PluginSettingTab } from "@impro.social/impro-plugin";

class MuteInFeedsPlugin extends Plugin {
  async onload() {
    const saved = await this.loadData();
    this.mutedAccounts = new Map(
      (saved?.accounts ?? []).map(({ did, handle, mutedAt }) => [
        did,
        { handle, mutedAt: mutedAt ?? null },
      ]),
    );

    this.pendingWrite = Promise.resolve();
    this.registerService("mute", ({ did, handle }) => {
      if (
        typeof did !== "string" ||
        !/^did:(plc|web):[^\s/]+$/.test(did) ||
        did === this.app.currentUser?.did ||
        (handle != null && typeof handle !== "string")
      ) {
        throw new Error("Invalid account");
      }
      return this._setMuted(did, handle, true);
    });

    const addToggleItem = (menu, did, handle) => {
      const isMuted = this.mutedAccounts.has(did);
      menu.addItem((item) =>
        item
          .setTitle(
            isMuted ? "Unmute account in feeds" : "Mute account in feeds",
          )
          .setIcon(isMuted ? "speaker-volume-line" : "speaker-slash-line")
          .onClick(async () => {
            const wasMuted = this.mutedAccounts.has(did);
            try {
              await this._setMuted(did, handle, !wasMuted);
              new Notice(
                wasMuted
                  ? "Account unmuted in feeds"
                  : "Account muted in feeds",
                3000,
              );
            } catch (error) {
              console.error(error);
              new Notice(
                wasMuted
                  ? "Failed to unmute account in feeds"
                  : "Failed to mute account in feeds",
                3000,
              ).noticeEl.addClass("error");
            }
          }),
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

  // Serialize menu and service writes. Publish only committed state so a
  // failed save cannot hide posts or make a retry look successful.
  _setMuted(did, handle, muted) {
    const write = this.pendingWrite.then(async () => {
      if (this.mutedAccounts.has(did) === muted) return;
      const next = new Map(this.mutedAccounts);
      if (muted) {
        next.set(did, {
          handle: handle ?? null,
          mutedAt: new Date().toISOString(),
        });
      } else {
        next.delete(did);
      }
      await this.saveData({
        accounts: [...next].map(([did, account]) => ({ did, ...account })),
      });
      this.mutedAccounts = next;
      this.app.refreshFeedFilters().catch(console.error);
    });
    this.pendingWrite = write.catch(() => {});
    return write;
  }
}

MuteInFeedsPlugin.register();

// Feed filter helpers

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

// Settings

class MuteInFeedsSettingTab extends PluginSettingTab {
  constructor() {
    super();
    this.name = "Mute in Feeds";
  }

  display() {
    this.containerEl.empty();
    this.containerEl.addClass("mute-in-feeds-settings");
    this.containerEl.createEl("h3", {
      text: "Muted accounts",
      cls: "muted-accounts-header",
    });
    this.containerEl.createProfilesList((list) =>
      list
        .setDids([...this.plugin.mutedAccounts.keys()])
        .setEmptyMessage("You haven't muted any accounts yet."),
    );
  }
}
