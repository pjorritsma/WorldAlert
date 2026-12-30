// Recognising broadcasts, and remembering when they started
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { source } = require("./lib/chat");

const { findEvents, EventTracker } = new Function("A1lib", source("scripts/chatreader.js") + source("scripts/events.js") +
  "\nreturn { findEvents, EventTracker };")({ imageDataFromUrl: () => new Promise(() => { }) });

const minute = 60000, red = [250, 12, 12], white = [250, 250, 250];
const roar = "Archaeology: Osseous has unleashed her mighty roar! While the effect is active, experience and drop-rates are increased";
const pylon = "Archaeology: The shield pylons at Kharid-et are active! While they remain so, you have a buff";
const line = (text, color = red, isSure = true) => ({ text, color, isSure });
const ids = messages => findEvents(messages).map(({ id }) => id);

// 14:00:00 UTC, on a computer that is an hour ahead
const start = Date.UTC(2026, 11, 28, 14), offset = () => -60;
const watch = (events, from, to) => { for (let now = from; now <= to; now += 2000) events.watch(now, true); };
const tracker = (...saved) => new EventTracker(saved[0], saved[1], offset);

test("finds both broadcasts", () => {
  assert.deepEqual(findEvents([line("[15:01:02] " + roar), line("[15:05:09] " + pylon)]),
    [{ id: "roar", time: 54062, isSure: true, isInOrder: undefined }, { id: "pylon", time: 54309, isSure: true, isInOrder: undefined }]);
});

test("allows misread letters", () => {
  assert.deepEqual(ids([line("[15:01:02] Archaeo1ogy; 0sseous has unleoshed her mighty"), line("Archaeoiogy: The shieId pyIons ot Kharid-et")]),
    ["roar", "pylon"]);
});

test("joins lines when the chat has no times", () => {
  assert.deepEqual(ids([line("Archaeology: Osseous"), line("has unleashed her"), line("Archaeology: The shield"), line("pylons at Kharid-et")]),
    ["roar", "pylon"]);
});

test("ignores players and other broadcasts", () => {
  assert.deepEqual(ids([line("[15:01:02] " + roar, white), line("[15:01:02] Bob: " + roar), line("[15:01:02] Al: " + pylon),
    line("[15:01:02] [Clan] Bob: " + roar), line("[15:01:02] " + roar, null),
    line("[15:01:02] Archaeology: A new mystery was solved"), line("[15:01:02] News: Osseous has unleashed her mighty roar")]), []);
});

test("alerts once, also in two windows and after a restart", () => {
  const first = tracker();

  assert.deepEqual(first.observe([line("[15:00:00] " + roar), line("[15:00:00] " + roar)], start), ["roar"]);
  assert.deepEqual(first.observe([line("[15:00:00] " + roar, red, false)], start + 10 * minute), []);
  assert.deepEqual(tracker(first.started).observe([line("[15:00:00] " + roar, red, false)], start + 20 * minute), []);
  assert.equal(first.left("roar", start + 20 * minute), 45 * minute);
  assert.equal(first.left("roar", start + 65 * minute), 0);
});

test("a message from before the app started gives the time that is left", () => {
  const late = tracker();

  assert.deepEqual(late.observe([line("[14:40:00] " + roar, red, false), line("[14:20:00] " + pylon, red, false)], start), ["roar"]);
  assert.equal(late.left("roar", start), 45 * minute);
  assert.equal(late.left("pylon", start), 0);
});

test("the next roar gives a new alert", () => {
  const long = tracker();

  long.observe([line("[15:00:00] " + roar)], start);
  assert.deepEqual(long.observe([line("[17:30:00] " + roar)], start + 150 * minute), ["roar"]);
  assert.deepEqual(long.observe([line(roar)], start + 160 * minute), []);
  assert.deepEqual(long.observe([line(roar)], start + 300 * minute), ["roar"]);
});

test("learns that the chat shows the time of the game", () => {
  const utc = tracker();

  // An hour old in local time, but it just came in
  assert.deepEqual(utc.observe([line("[14:00:00] " + pylon)], start), ["pylon"]);
  assert.equal(utc.isUtc, true);
  assert.equal(utc.left("pylon", start), 30 * minute);
  assert.deepEqual(utc.observe([line("[13:50:00] " + roar, red, false)], start), ["roar"]);
  assert.equal(utc.left("roar", start), 55 * minute);
  utc.observe([line("[15:01:00] Welcome", white)], start + minute);
  assert.equal(utc.isUtc, false);
});

test("a misread time of a new message doesn't hide it", () => {
  const misread = tracker();

  assert.deepEqual(misread.observe([line("[05:00:00] " + roar)], start), ["roar"]);
  assert.equal(misread.left("roar", start), 65 * minute);
});

// Read from the real game on December 30, 2026, with the mistakes that the reader made. The - is an icon
const realBroadcast = "[14:12:50] - Archaeology: The shield pylons at Kharid-et are active! While they remain so, you haye,a buff to excavation";
const realActive = "[14:28:15] The shield pylons are now active! While they remain so, you have a buffto excavation precision and XP";
const greeting = time => line(`[${time}] You finish smithing: Steel platebody.`, white);
const at = (hours, minutes, seconds = 0) => Date.UTC(2026, 11, 30, hours - 1, minutes, seconds);
const old = (text, color, isInOrder = true) => ({ ...line(text, color, false), isInOrder });

test("a broadcast from before the app started is passed on when the clock is certain", () => {
  const late = tracker(), now = at(14, 34);

  assert.deepEqual(late.observe([old(realBroadcast, [234, 6, 5])], now), ["pylon"]);
  assert.equal(late.left("pylon", now), 8 * minute + 50000);
  assert.deepEqual(late.sightings, {}, "the chat can still show the time of the game");
  assert.deepEqual(late.observe([greeting("14:34:30")], now + 30000), [], "no second alert");
  assert.deepEqual(late.sightings, { pylon: at(14, 12, 50) });

  // Known from an earlier message, for example after the chat was hidden
  late.observe([old("[14:20:00] " + roar)], now + minute);
  assert.equal(late.sightings.roar, at(14, 20));
});

test("the clock of the chat turns out to be another one", () => {
  // 15:34 on this computer, so without the clock it's an hour too old for the pylons and wrong for the Roar
  const late = tracker(), now = at(15, 34);

  assert.deepEqual(late.observe([old(realBroadcast, red), old("[14:20:00] " + roar)], now), []);
  assert.deepEqual(late.observe([greeting("14:34:30")], now + 30000), ["pylon", "roar"]);
  assert.deepEqual(late.sightings, { pylon: at(15, 12, 50), roar: at(15, 20) });

  // The other way around: it seemed to be active and wasn't
  const wrong = tracker({}, true);

  assert.deepEqual(wrong.observe([old("[13:20:00] " + roar)], at(14, 34)), ["roar"]);
  wrong.observe([greeting("14:34:30")], at(14, 34, 30));
  assert.equal(wrong.left("roar", at(14, 34, 30)), 0);
  assert.deepEqual(wrong.sightings, {});
});

test("a time that is probably misread is never passed on", () => {
  const late = tracker(), now = at(14, 34);

  late.observe([old(realBroadcast, red, false), greeting("14:33:59")], now);
  assert.equal(late.left("pylon", now) > 0, true);
  assert.deepEqual(late.sightings, {});
});

test("shows that the pylons are active when the start is unknown", () => {
  const visitor = tracker(), now = at(14, 28, 17);

  visitor.canSee = true;
  assert.deepEqual(visitor.observe([line(realActive, white)], now), [], "no alert, the player is there already");
  assert.equal(visitor.activeLeft("pylon", now), 30 * minute - 2000);
  assert.equal(visitor.left("pylon", now), 0);
  assert.deepEqual([visitor.started, visitor.sightings], [{}, {}], "never passed on");
  assert.equal(visitor.canSee, false, "it missed the broadcast");

  // Going back in doesn't make it last longer
  visitor.observe([line(realActive.replace("14:28:15", "14:35:00"), white)], at(14, 35));
  assert.equal(visitor.activeLeft("pylon", at(14, 35)), 23 * minute + 15000);
  assert.equal(visitor.activeLeft("pylon", at(14, 59)), 0);

  // Others know when it started
  watch(visitor, at(14), at(14, 36));
  visitor.canSee = true;
  assert.deepEqual(visitor.observeOthers({ pylon: at(14, 36) - at(14, 12, 50) }, at(14, 36)), ["pylon"]);
  assert.equal(visitor.activeLeft("pylon", at(14, 36)), 0);
  assert.equal(visitor.activeLeft("pylon", at(14, 45)), 0, "over is over");
});

test("the broadcast goes before the message that they are active", () => {
  const both = [old(realBroadcast, red), old(realActive, white)];

  for (const [now, left] of [[at(14, 34), 8 * minute + 50000], [at(14, 50), 0]]) {
    const late = tracker();

    late.observe(both, now);
    assert.equal(late.left("pylon", now), left);
    assert.equal(late.activeLeft("pylon", now), 0);
  }
});

test("a player can't say that the pylons are active", () => {
  const text = realActive.slice(11), visitor = tracker();

  for (const name of ["Al: ", "Bob: ", "[Clan] Bob: ", "From Bob: "]) {
    visitor.observe([line("[14:28:15] " + name + text, white)], at(14, 28, 17));
  }

  visitor.observe([old(realActive, white)], at(15, 10));
  assert.deepEqual(visitor.active, {}, "and an old one says nothing");
});

test("works around midnight", () => {
  const night = new EventTracker({}, false, () => 0), midnight = Date.UTC(2026, 11, 29);

  night.observe([line("[23:50:00] " + roar, red, false)], midnight + 5 * minute);
  assert.equal(night.left("roar", midnight + 5 * minute), 50 * minute);
});
