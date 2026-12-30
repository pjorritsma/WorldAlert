// Recognises world events in chat messages and remembers when they started. Doesn't need Alt1 or a screen.
// Texts, colour and durations: https://runescape.wiki/w/Broadcasts, /w/Rex_skeleton and /w/Pylon

const minute = 60000, day = 24 * 60 * minute;

// phrase is only the start of the message, the rest can be on a line that isn't readable
const worldEvents = {
  roar: {
    name: "Roar of Osseous", place: "Anachronia", minutes: 65, phrase: "Archaeology: Osseous has unleashed",
    effect: "More XP and better drops for most activities on Anachronia"
  },
  pylon: {
    name: "Shield pylons", place: "Kharid-et", minutes: 30, phrase: "Archaeology: The shield pylons at",
    // Someone who comes to Kharid-et while they are active gets this in white, without telling when it started
    activePhrase: "The shield pylons are now active",
    effect: "More XP and precision when you excavate at Kharid-et"
  }
};

const timePattern = /^\[(\d\d):(\d\d):(\d\d)\]\s*/;

// How many letters differ between the phrase and the start of the text
function startDistance(text, phrase) {
  text = normalizeChatText(text);
  phrase = normalizeChatText(phrase);

  let row = Array.from({ length: phrase.length + 1 }, (_, i) => i);
  let best = row[phrase.length];

  for (const chr of text.slice(0, phrase.length + 5)) {
    let diagonal = row[0]++;

    for (let i = 1; i <= phrase.length; i++) {
      const next = Math.min(row[i] + 1, row[i - 1] + 1, diagonal + (chr == phrase[i - 1] ? 0 : 1));
      diagonal = row[i];
      row[i] = next;
    }

    best = Math.min(best, row[phrase.length]);
  }

  return best;
}

// Broadcasts are red. Someone who types the same text gets another colour, and has a name in front of it
const isRed = color => color != null && color[0] > 150 && color[1] < color[0] * 0.4 && color[2] < color[0] * 0.4;

// The time in the chat in seconds, or null
function timeOf(text) {
  const time = text.match(timePattern);

  return time ? time[1] * 3600 + time[2] * 60 + +time[3] : null;
}

// Finds the messages that an event was active already. Returns { id, time }. A player has a name in front of the text
function findActive(messages) {
  return messages.map(({ text }) => {
    const body = text.replace(timePattern, "");

    return {
      id: Object.keys(worldEvents).find(id => worldEvents[id].activePhrase && !body.slice(0, 20).includes(":") &&
        startDistance(body, worldEvents[id].activePhrase) <= 3),
      time: timeOf(text)
    };
  }).filter(({ id }) => id);
}

// Finds the broadcasts in messages from old to new. Returns { id, time, isSure, isInOrder }, time is the time in the chat in seconds
function findEvents(messages) {
  const found = [];

  messages.forEach((message, i) => {
    const time = message.text.match(timePattern);
    let body = message.text.replace(timePattern, "");

    if (!isRed(message.color) || startDistance(body, "Archaeology") > 1) {
      return;
    }

    // Without times in the chat, a long message is several messages
    for (let next = i + 1; !time && next < messages.length && isRed(messages[next].color); next++) {
      body += " " + messages[next].text;
    }

    const id = Object.keys(worldEvents).find(id => startDistance(body, worldEvents[id].phrase) <= 4);

    if (id) {
      found.push({ id: id, time: timeOf(message.text), isSure: message.isSure, isInOrder: message.isInOrder });
    }
  });

  return found;
}

// Whether an event that started at this time was active at the other time, with a bit extra for the difference between clocks
const isDuring = (id, time, start) => start !== undefined && time > start - minute && time < start + (worldEvents[id].minutes + 1) * minute;

// Remembers when each event started. The same broadcast is often seen again, for example in a second chat window
class EventTracker {
  // offset is the difference with UTC in minutes, as given by getTimezoneOffset
  constructor(started = {}, isUtc = false, offset = now => new Date(now).getTimezoneOffset()) {
    this.started = started;
    this.isUtc = isUtc; // The chat can show the local time or the time of the game, which is UTC
    this.offset = offset;
    this.fromOthers = {}; // The events that only other players saw
    this.sightings = {}; // When the broadcasts that this app saw itself started, only if that is certain
    this.active = {}; // When the game first told that an event was active, for events that started at an unknown time
    this.knowsClock = false; // Whether isUtc is certain, that takes a message that just came in
    this.unsure = []; // The broadcasts that were found before that
    this.canSee = false; // Broadcasts can be turned off in the game, so this needs proof
    this.ignored = {};
    this.watchedSince = this.lastWatch = this.lastMessage = 0;
  }

  // Has to be called each time that the chat was read, hasNew is true when a message just came in
  watch(now, hasNew) {
    if (now - this.lastWatch > 10000) {
      this.watchedSince = now;
    }

    this.lastWatch = now;

    if (hasNew) {
      this.lastMessage = now;
    }
  }

  // Forgets what was seen, for example on a world with events of its own
  stopWatching() {
    this.sightings = {};
    this.unsure = [];
    this.watchedSince = this.lastWatch = this.lastMessage = 0;
  }

  // Would this app have seen a broadcast at this time? Without a message after it, the game may have lost its connection
  didWatch(time) {
    return this.canSee && this.watchedSince > 0 && this.watchedSince < time - minute / 2 && this.lastMessage > time + 5000;
  }

  // Handles what other players saw, as { id: age }. The own chat goes first. Returns the events that are new
  observeOthers(ages, now) {
    const fresh = [];

    for (const id in worldEvents) {
      const start = now - ages[id], isActive = this.left(id, now) > 0;
      const isSame = time => time !== undefined && Math.abs(time - start) < 5 * minute;

      if (ages[id] === undefined || ages[id] >= worldEvents[id].minutes * minute) {
        // It was taken back
        if (this.fromOthers[id] && isActive) {
          delete this.started[id];
          delete this.fromOthers[id];
        }
      }
      else if (isActive && (!this.fromOthers[id] || isSame(this.started[id])) || isSame(this.ignored[id])) {
        continue;
      }
      else if (this.didWatch(start) && !this.activeLeft(id, now)) {
        // Broadcasts may have been turned off since, so the next time the others are believed
        this.ignored[id] = start;
        this.canSee = false;
      }
      else {
        this.started[id] = start;
        this.fromOthers[id] = true;
        fresh.push(id);
      }
    }

    return fresh;
  }

  // How long ago it was this time in the chat
  age(time, now, isUtc = this.isUtc) {
    const clock = now - (isUtc ? 0 : this.offset(now) * minute);
    const age = ((clock - time * 1000) % day + day) % day;

    // The clock of the computer can be a bit behind
    return age > day - 2 * minute ? 0 : age;
  }

  // A message that just came in shows which of the two times the chat uses
  checkClock(messages, now) {
    for (const { text, isSure } of messages) {
      const time = isSure && text.match(timePattern);

      if (time) {
        const seconds = time[1] * 3600 + time[2] * 60 + +time[3];
        const isNow = isUtc => this.age(seconds, now, isUtc) < 2 * minute;

        if (isNow(true) != isNow(false)) {
          this.isUtc = isNow(true);
        }

        this.knowsClock = this.knowsClock || isNow(true) || isNow(false);
      }
    }
  }

  // Returns the events that are active and weren't known yet
  observe(messages, now) {
    const fresh = [], found = findEvents(messages), wasUtc = this.isUtc, starts = [];

    this.checkClock(messages, now);

    // Now it's certain when these started
    if (this.knowsClock && this.unsure.length) {
      for (const { event: { id }, start } of this.unsure) {
        if (wasUtc != this.isUtc && !this.fromOthers[id] && this.started[id] === start) {
          delete this.started[id];
        }
      }

      found.unshift(...this.unsure.map(({ event }) => event));
      this.unsure = [];
    }

    for (const event of found) {
      const { id, time, isSure, isInOrder } = event;
      const duration = worldEvents[id].minutes * minute;
      let age = time === null ? 0 : this.age(time, now);

      this.canSee = true;

      // Only passed on when it's certain when it started: it just came in and the time in the chat agrees, or it was in the chat
      // already and the clock of the chat is known. So a wrong clock or a misread time can't lead to a wrong start
      const isLive = isSure && age < 2 * minute, isLater = !isSure && time !== null && isInOrder && this.knowsClock && age < duration;

      if ((isLive || isLater) && !(Math.abs(now - (isLive ? 0 : age) - this.sightings[id]) < 5 * minute)) {
        this.sightings[id] = now - (isLive ? 0 : age);
      }

      // The time of a message that just came in can be misread
      if (isSure && age >= duration) {
        age = 0;
      }

      const start = now - age, previous = this.started[id];

      starts.push({ id, start });
      const isKnown = previous !== undefined && (time === null ? now < previous + duration : start < previous + 5 * minute);

      // Now it was in the own chat too
      if (age < duration && isKnown && this.fromOthers[id] && (isSure || time !== null)) {
        this.started[id] = start;
        delete this.fromOthers[id];
      }

      if (age < duration && !isKnown) {
        this.started[id] = start;
        delete this.fromOthers[id];

        if (!fresh.includes(id)) {
          fresh.push(id);
        }
      }

      if (!isSure && time !== null && !this.knowsClock) {
        this.unsure.push({ event, start });
      }
    }

    this.observeActive(messages, now, starts);

    return fresh;
  }

  // Without the broadcast it's only certain that an event ends within its full time after the first message that it was active
  // starts are the broadcasts that were found with these messages, also the ones that are over
  observeActive(messages, now, starts) {
    for (const { id, time } of findActive(messages)) {
      const start = now - (time === null ? 0 : this.age(time, now)), duration = worldEvents[id].minutes * minute;
      const isKnown = starts.some(event => event.id == id && isDuring(id, start, event.start)) || isDuring(id, start, this.started[id]);

      if (now - start < duration && !isKnown) {
        if (!(Math.abs(start - this.active[id]) < duration)) {
          this.active[id] = start;
        }

        this.active[id] = Math.min(this.active[id], start);
        // It missed a broadcast, so it can't say that there was none
        this.canSee = false;
      }
    }
  }

  // The most time that can be left of an event that started at an unknown time, 0 if there is none
  activeLeft(id, now) {
    const start = this.active[id];

    return start === undefined || this.left(id, now) || isDuring(id, start, this.started[id]) ? 0 : Math.max(0, start + worldEvents[id].minutes * minute - now);
  }

  // Time left in milliseconds, 0 if it isn't active
  left(id, now) {
    const start = this.started[id];

    return start === undefined ? 0 : Math.max(0, start + worldEvents[id].minutes * minute - now);
  }
}
