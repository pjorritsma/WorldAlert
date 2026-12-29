// When to believe what is on the screen, and passing it on to the clan
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { source } = require("./lib/chat");

const { VoiceTracker, EventTracker, ClanShare } = new Function("A1lib", ["chatreader", "events", "voice", "share"]
  .map(name => source(`scripts/${name}.js`)).join("") + "\nreturn { VoiceTracker, EventTracker, ClanShare };")(
  { imageDataFromUrl: () => new Promise(() => { }) });

const minute = 60000, start = Date.UTC(2026, 11, 28, 14), key = "a".repeat(32);
const see = (voice, names, now) => [voice.see(names, now), voice.see(names, now)].includes(true);

test("needs the same two districts twice", () => {
  const voice = new VoiceTracker(), now = start + 10 * minute;

  assert.equal(voice.see(["Hefin", "Meilyr"], now), false);
  assert.equal(voice.see(["Hefin"], now), false);
  assert.equal(voice.see(["Hefin", "Meilyr"], now), false);
  assert.equal(voice.see(["Hefin", "Meilyr"], now), true);
  assert.equal(see(voice, ["Hefin", "Meilyr"], now), false);
  assert.deepEqual(voice.current(now).names, ["Hefin", "Meilyr"]);
  assert.equal(voice.current(start + 60 * minute), null);
});

test("doesn't believe the icons of the last hour", () => {
  const voice = new VoiceTracker();

  assert.equal(see(voice, ["Hefin", "Meilyr"], start + minute), false, "may be from before the hour");
  assert.equal(see(voice, ["Hefin", "Meilyr"], start + 4 * minute), true);
  assert.equal(see(voice, ["Hefin", "Meilyr"], start + 70 * minute), false);
  assert.equal(see(voice, ["Crwys", "Ithell"], start + 61 * minute), true, "changed, so this one is new");
  assert.equal(see(new VoiceTracker({ known: voice.known }), ["Crwys", "Ithell"], start + 125 * minute), false, "also after a restart");
});

test("uses the wiki only for this hour, and the screen goes first", () => {
  const voice = new VoiceTracker(), now = start + 10 * minute;
  const answer = (time, district1 = "Hefin") => ({ timestamp: new Date(time).toISOString(), district1, district2: "Meilyr" });

  assert.equal(voice.fromWiki(answer(start - 60 * minute), now), false);
  assert.equal(voice.fromWiki(answer(start, "constructor"), now), false);
  assert.equal(voice.fromWiki(answer(start), now), true);
  assert.equal(see(voice, ["Hefin", "Meilyr"], now), false, "no second alert");
  assert.equal(voice.current(now).source, "screen");
  assert.equal(voice.fromWiki(answer(start, "Crwys"), now), false);
});

function clan(code = key, sent) {
  const requests = [], answers = [];
  const share = new ClanShare(code, sent, async (url, options) => {
    const answer = answers.shift() || 200;
    requests.push(JSON.parse(options.body));

    if (answer == "offline") {
      throw new Error("offline");
    }

    return { status: answer, ok: answer == 200 };
  });

  return { share, requests, answers };
}

test("sends nothing without a code", async () => {
  const { share, requests } = clan("");

  await share.update(new EventTracker({ roar: start }), new VoiceTracker(), start);
  share.setCode("too short");
  await share.update(new EventTracker({ roar: start }), new VoiceTracker(), start);
  assert.equal(share.state, "wrong");
  assert.deepEqual(requests, []);
});

test("passes on everything once, and nothing from the wiki or that is over", async () => {
  const { share, requests } = clan(), events = new EventTracker({ roar: start, pylon: start }), voice = new VoiceTracker();
  const now = start + 40 * minute;

  voice.set(["Hefin", "Meilyr"], "wiki", now);
  await share.update(events, voice, now);
  assert.deepEqual(requests.splice(0), [{ key, event: "ROAR", age: 40 * minute }]);

  voice.set(["Hefin", "Meilyr"], "screen", now);
  await share.update(events, voice, now + 1000);
  await share.update(events, voice, now + 2000);
  assert.deepEqual(requests, [{ key, seren: ["Hefin", "Meilyr"], age: 1000 }]);
  assert.equal(share.state, "works");
});

test("checks a code right away, and tries again after a failure", async () => {
  const { share, requests, answers } = clan(), nothing = [new EventTracker(), new VoiceTracker()];

  answers.push("offline", 200, 401);
  await share.update(...nothing, start);
  assert.equal(share.state, "failed");
  await share.update(...nothing, start + 30000);
  assert.equal(requests.length, 1, "waits a minute");
  await share.update(...nothing, start + minute);
  assert.equal(share.state, "works");
  await share.update(new EventTracker({ pylon: start }), nothing[1], start + 2 * minute);
  assert.equal(share.state, "wrong");
  await share.update(new EventTracker({ pylon: start }), nothing[1], start + 5 * minute);
  assert.equal(requests.length, 3, "stops with a wrong code");
  assert.deepEqual(share.sent, {});
});
