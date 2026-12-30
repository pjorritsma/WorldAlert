# CLAUDE.md

Alt1 app that recognises world-wide broadcasts in the RuneScape chat (Roar of Osseous, shield pylons) and counts down, and shows the Voice of Seren. Plain HTML, JS and CSS with global scripts and no build step, meant for GitHub Pages. For all players, so not tied to a clan.

## Files

- `scripts/chatreader.js`: reads all chat windows. Adapted from SusAlert, so a fix there after a game update probably applies here too. It returns `{ text, color, isSure }`; `isSure` means that the message came in after the previous read.
- `scripts/events.js`: `worldEvents`, `findEvents` and `EventTracker`. No screen or Alt1, so easy to test. A broadcast must be red and start with "Archaeology", otherwise players could fake it.
- `scripts/voice.js`: finds the icons of the districts on the screen and decides if they are of this hour. The wiki is only asked when the hour isn't known, and its answer is often old, so the time in it is always checked.
- `scripts/share.js`: passes on events to the website of the clan De Horizon, only with the code of a member. It has to stay a request without OPTIONS: the code goes in the text, never in a header. After a refusal it waits, never let it keep trying.
- `scripts/players.js`: shares with all players through a server, also without OPTIONS. The server isn't in this repository. Never write here how it judges reports, this repository is meant to be public. `playersUrl` in `app.js` is the real server, except on localhost: there it is a server on the same computer, so a test never reaches the real one. What both agreed on is in `tests/contract.json`, the server has the same file.
- `scripts/app.js`: page, settings, sound and overlay. State is in `localStorage.worldAlert`.
- `info.html`: opens in its own window with the i. Its report comes from `getReport` in `app.js`. Never put text from the chat in it, because players send it to others.
- `scripts/version.js`: the version, shown in the information window. Raise it with every change of the app that goes online and describe the change for players in `CHANGELOG.md`, a test checks that both agree. Every open app looks at this file each hour and offers the new version (`checkVersion` in `app.js`), so keep the line in this form.
- `scripts/clock.js`: a worker that makes the app update every second. Don't replace it by `setInterval` in the page: Alt1 1.6.0 uses Chromium 108, which can slow a hidden page down to once a minute.

A time in the chat can be local or UTC. `checkClock` learns which one from a message that just came in, and the default is local. When in doubt an old broadcast is not shown, rather than a countdown that is wrong. A broadcast that was in the chat before the app started is only passed on to other players (`tracker.sightings`) once a new message proved which clock it is.

`tracker.active` is for the white message that someone gets who comes to Kharid-et while the pylons are active. It only proves that they end within 30 minutes, so it's shown as "at most" and never passed on.

What others saw is in `tracker.started` too, marked in `tracker.fromOthers`. Never pass that on, not to the server and not to the clan: a report is only what this app saw itself (`tracker.sightings`).

A new event is an entry in `worldEvents` and a block in `index.html`, with the same ids, and in the contract and the server.

## Tests

```
cd tests
npm install
npm test
```

`app.test.js` runs the page in Edge or Chrome with a fake Alt1. Set `SCREENSHOTS` to a folder to save pictures of it. All chat windows in the tests are drawn, so only a real screenshot shows whether the reader works with the current game.

The window size in `appconfig.json` must fit both events while they are active, `app.test.js` checks that. Avoid recent CSS and JS, the browser in Alt1 can be older.
