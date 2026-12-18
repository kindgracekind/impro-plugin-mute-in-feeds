# impro-plugin-mute-in-feeds

Adds a "Mute in feeds" button to posts and profiles. Clicking this button will hide the user's posts from all feeds, while still showing replies and notifications as normal.

You can visit the plugin settings page to see a list of profiles you've muted.

### For plugin authors

This plugin exposes a service that lets you call the muting function from another plugin. Simply request `"mute-in-feeds/mute"` in `permissions.services` and call `await this.callService("mute-in-feeds/mute", { did, handle })`.
