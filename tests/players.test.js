// What the app tells other players, and when it believes them
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { source } = require("./lib/chat");
const { testApp } = require("./lib/browser");

const { VoiceTracker, EventTracker, ClanShare, PlayerShare, worldEvents, districts } = new Function("A1lib", ["chatreader", "events", "voice", "share", "players"]
  .map(name => source(`scripts/${name}.js`)).join("") + "\nreturn { VoiceTracker, EventTracker, ClanShare, PlayerShare, worldEvents, districts };")(
  { imageDataFromUrl: () => new Promise(() => { }) });

const minute = 60000, start = Date.UTC(2026, 11, 28, 14), url = "http://server/sync";
const roar = { text: "[14:00:00] Archaeology: Osseous has unleashed her mighty roar!", color: [250, 12, 12], isSure: true };
const tracker = () => new EventTracker({}, true, () => 0);

// Reads the chat every 2 seconds
function watch(events, from, to, hasNew = true) {
  for (let now = from; now <= to; now += 2000) {
    events.watch(now, hasNew);
  }
}

function online(answer = {}) {
  const requests = [], server = { status: 200, answer: { events: {}, voice: null, number: "ABCD-1234", next: 60, ...answer } };
  const players = new PlayerShare(url, undefined, async (to, options) => {
    requests.push(JSON.parse(options.body));
    return { ok: server.status == 200, status: server.status, json: async () => server.answer };
  });

  players.turn(true);

  return { players, requests, server };
}

test("sends only what just came in, once, and no text", async () => {
  const { players, requests } = online(), events = tracker(), voice = new VoiceTracker();

  watch(events, start - 5 * minute, start);
  events.observe([roar], start);
  assert.equal(await players.update(events, voice, start + 1000), true);
  assert.deepEqual(requests, [{ id: players.id, seen: { roar: 1000 }, voice: null, watched: 5 * minute + 1000, quiet: 1000 }]);
  assert.match(players.id, /^[0-9a-f]{32}$/);
  assert.equal(await players.update(events, voice, start + 2000), false, "waits a minute");
  await players.update(events, voice, start + 2 * minute);
  assert.deepEqual(requests[1].seen, {});

  voice.set(["Hefin", "Meilyr"], "wiki", start);
  await players.update(events, voice, start + 4 * minute);
  assert.equal(requests[2].voice, null, "the server asks the wiki itself");
  voice.set(["Hefin", "Meilyr"], "screen", start + 5 * minute);
  await players.update(events, voice, start + 4 * minute + 1000);
  assert.deepEqual(requests[3].voice, { hour: start, names: ["Hefin", "Meilyr"] });
});

test("does what was agreed with the server", async () => {
  const { minutes, districts: names, message, answer } = JSON.parse(source("tests/contract.json"));
  const { players, requests } = online(answer), events = tracker(), voice = new VoiceTracker(), now = message.voice.hour + 10 * minute;

  assert.deepEqual(Object.fromEntries(Object.keys(worldEvents).map(id => [id, worldEvents[id].minutes])), minutes);
  assert.deepEqual(Object.keys(districts), names);

  players.id = message.id;
  watch(events, now - 300000, now);
  events.canSee = true;
  events.sightings.roar = now;
  voice.set(message.voice.names, "screen", now);
  assert.equal(await players.update(events, voice, now + 1000), true);
  assert.deepEqual(requests, [message]);
  assert.deepEqual([players.number, players.answer], [answer.number, { events: answer.events, voice: answer.voice }]);
  assert.deepEqual(new EventTracker({}, true, () => 0).observeOthers(players.answer.events, now), ["roar"]);
  assert.equal(new VoiceTracker().fromPlayers(players.answer.voice, now), true);
});

test("doesn't report an old message or one with another time", () => {
  for (const [message, now] of [[{ ...roar, isSure: false }, start], [roar, start + 10 * minute]]) {
    const events = tracker();

    events.observe([message], now);
    assert.equal(events.left("roar", now) > 0, true);
    assert.deepEqual(events.sightings, {});
  }
});

test("says nothing about watching without proof that it sees broadcasts", async () => {
  const { players, requests } = online(), events = tracker(), voice = new VoiceTracker();

  watch(events, start, start + 5 * minute);
  await players.update(events, voice, start + 5 * minute);
  events.canSee = true;
  await players.update(events, voice, start + 5 * minute + 70000);
  assert.deepEqual(requests.map(({ watched }) => watched), [0, 0], "the second time the chat wasn't read for a minute");
});

test("shows what others saw, and takes it back", () => {
  const events = tracker();

  assert.deepEqual(events.observeOthers({ roar: 20 * minute }, start), ["roar"]);
  assert.equal(events.left("roar", start), 45 * minute);
  assert.deepEqual(events.observeOthers({ roar: 21 * minute }, start + minute), [], "no second alert");
  assert.deepEqual(events.observeOthers({}, start + 2 * minute), []);
  assert.equal(events.left("roar", start + 2 * minute), 0);
  assert.deepEqual(events.observeOthers({ pylon: 40 * minute }, start), [], "over");
});

test("the own chat goes first", () => {
  const events = tracker();

  events.observe([roar], start);
  assert.deepEqual(events.observeOthers({}, start + 2 * minute), []);
  assert.equal(events.left("roar", start + 2 * minute), 63 * minute, "stays when others don't know it");

  // It was watching and saw no pylons
  watch(events, start, start + 20 * minute);
  assert.deepEqual(events.observeOthers({ pylon: 10 * minute }, start + 20 * minute), []);
  assert.deepEqual(events.observeOthers({ pylon: 11 * minute }, start + 21 * minute), []);
  // The second time broadcasts are probably turned off
  assert.deepEqual(events.observeOthers({ pylon: 2 * minute }, start + 90 * minute), ["pylon"]);
});

test("believes others when it couldn't have seen it", () => {
  const cases = {
    "just started": events => watch(events, start + 11 * minute, start + 20 * minute),
    "no messages after it": events => { watch(events, start, start + 9 * minute); watch(events, start + 9 * minute, start + 20 * minute, false); },
    "another world": events => { watch(events, start, start + 20 * minute); events.stopWatching(); }
  };

  for (const name in cases) {
    const events = tracker();

    events.canSee = true;
    cases[name](events);
    assert.deepEqual(events.observeOthers({ pylon: 10 * minute }, start + 20 * minute), ["pylon"], name);
  }
});

test("an event of others that then comes in the own chat is its own, without a second alert", async () => {
  const events = tracker(), sent = [];
  const share = new ClanShare("a".repeat(32), {}, async (to, options) => { sent.push(JSON.parse(options.body).event); return { status: 200, ok: true }; });

  events.observeOthers({ roar: 1000 }, start);
  await share.update(events, new VoiceTracker(), start);
  assert.deepEqual(sent, [undefined], "the clan only gets what this app saw, here it only checks the code");
  assert.deepEqual(events.observe([roar], start + 2000), []);
  assert.deepEqual(events.fromOthers, {});
  await share.update(events, new VoiceTracker(), start + 3000);
  assert.deepEqual(sent, [undefined, "ROAR"]);
});

test("the Voice: screen, then players, then the wiki", () => {
  const voice = new VoiceTracker(), now = start + 10 * minute, pair = { hour: start, names: ["Hefin", "Meilyr"] };

  assert.equal(voice.fromPlayers({ hour: start - 60 * minute, names: pair.names }, now), false);
  voice.set(["Crwys", "Ithell"], "wiki", now);
  assert.equal(voice.fromPlayers(pair, now), true);
  assert.equal(voice.fromPlayers(pair, now), false);
  assert.equal(voice.fromPlayers(null, now), false);
  assert.equal(voice.current(now), null, "taken back");
  voice.set(["Crwys", "Ithell"], "screen", now);
  assert.equal(voice.fromPlayers(pair, now), false);
  assert.equal(voice.fromPlayers(null, now), false);
  assert.deepEqual(voice.current(now).names, ["Crwys", "Ithell"]);
});

test("waits longer after each failure, and sends nothing when it's off", async () => {
  const { players, requests, server } = online(), events = tracker(), voice = new VoiceTracker();

  server.status = 500;
  events.observe([roar], start);

  for (let now = start; now < start + 60 * minute; now += 1000) {
    await players.update(events, voice, now);
  }

  assert.equal(players.state, "failed");
  assert.equal(requests.length, 7, "after 1, 2, 4, 8, 15 and 15 minutes");
  assert.deepEqual(requests.slice(0, 4).map(({ seen }) => Object.keys(seen).length), [1, 1, 1, 1], "it still helps others");
  players.turn(false);
  assert.equal(await players.update(events, voice, start + 90 * minute), false);
  assert.equal(new PlayerShare("", undefined, () => assert.fail()).state, "off");
  assert.equal(requests.length, 7);
});

test("in the app", () => testApp({}, async browser => {
  const { errors, open, run, waitFor } = browser, text = id => run(`document.getElementById("${id}").textContent`);

  await open("index.html");
  assert.ok(await waitFor('document.getElementById("playersState").textContent.includes("ABCD-1234")'), await text("playersState"));
  await run(`__players.events = { roar: 20 * minute }; __players.voice = { hour: hourOf(Date.now()), names: ["Hefin", "Meilyr"] };
    settings.districts = ["Hefin"]; players.next = 0; 0`);
  assert.ok(await waitFor('document.getElementById("roarPlace").textContent == "Anachronia, seen by other players"'));
  assert.match(await text("roarTime"), /^4[45]:\d\d$/);
  assert.match(await text("voiceState"), /Seen by other players\.$/);
  assert.deepEqual(await run("__overlays.filter(o => o[0] == 'worldAlert').map(o => o[1])"),
    ["Roar of Osseous: 45 minutes left", "Voice of Seren: Hefin"]);
  assert.deepEqual(await run("[document.documentElement.scrollWidth, document.documentElement.scrollHeight]"), [290, 360], "still fits");

  if (process.env.SCREENSHOTS) {
    await run('document.getElementById("settings").classList.remove("d-none")');
    await browser.resize(290, 900);
    const { data } = await browser.send("Page.captureScreenshot", { format: "png" });
    require("fs").writeFileSync(require("path").join(process.env.SCREENSHOTS, "players.png"), Buffer.from(data, "base64"));
  }

  const id = await run("players.id");

  await open("index.html");
  assert.equal(await run("players.id"), id, "the same after a restart");
  assert.equal(await run('document.getElementById("roar").classList.contains("active")'), true);

  await run('document.getElementById("playersSetting").click(); __requests.length = 0; players.next = 0;');
  await new Promise(resolve => setTimeout(resolve, 2500));
  assert.equal(await run('__requests.some(r => r[0].includes("8787"))'), false);
  assert.match(await text("playersState"), /^Turned off/);
  assert.deepEqual(errors, []);
}));
