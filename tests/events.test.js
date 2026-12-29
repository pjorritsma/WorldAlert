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
const tracker = (...saved) => new EventTracker(saved[0], saved[1], offset);

test("finds both broadcasts", () => {
  assert.deepEqual(findEvents([line("[15:01:02] " + roar), line("[15:05:09] " + pylon)]),
    [{ id: "roar", time: 54062, isSure: true }, { id: "pylon", time: 54309, isSure: true }]);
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

test("works around midnight", () => {
  const night = new EventTracker({}, false, () => 0), midnight = Date.UTC(2026, 11, 29);

  night.observe([line("[23:50:00] " + roar, red, false)], midnight + 5 * minute);
  assert.equal(night.left("roar", midnight + 5 * minute), 50 * minute);
});
