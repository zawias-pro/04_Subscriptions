/// <reference path="../pb_data/types.d.ts" />

const guardOwnerUpdate = (collection) => {
  onRecordUpdateRequest((e) => {
    if (e.hasSuperuserAuth()) {
      e.next();
      return;
    }
    const auth = e.auth;
    if (!auth) {
      throw new ForbiddenError("Brak zalogowanego użytkownika.");
    }
    const record = e.record;
    if (!record) {
      throw new ForbiddenError("Nie można zmienić właściciela rekordu.");
    }
    const originalUser = record.original().getString("user");
    const nextUser = record.getString("user");
    if (originalUser !== auth.id || nextUser !== auth.id) {
      throw new ForbiddenError("Nie można zmienić właściciela rekordu.");
    }
    e.next();
  }, collection);
};

guardOwnerUpdate("subscriptions");
guardOwnerUpdate("currency_rates");
guardOwnerUpdate("payments");

onRecordUpdateRequest((e) => {
  const record = e.record;
  if (!record) {
    e.next();
    return;
  }
  if (e.hasSuperuserAuth && e.hasSuperuserAuth()) {
    e.next();
    return;
  }
  const auth = e.auth;
  if (!auth) {
    throw new ForbiddenError("Brak zalogowanego użytkownika.");
  }
  const original = record.original();
  if (original.getString("user") !== auth.id) {
    throw new ForbiddenError("Nie można zmienić daty cudzego wpisu.");
  }
  const body = e.requestInfo().body || {};
  const keys = Object.keys(body);
  if (keys.length === 0 || keys.some((key) => key !== "effective_on")) {
    throw new BadRequestError("W dzienniku akcji można zmienić tylko effective_on.");
  }
  const effectiveOn = record.getString("effective_on").slice(0, 10);
  if (effectiveOn !== "") {
    const date = new Date(effectiveOn + "T00:00:00.000Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveOn) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== effectiveOn) {
      throw new BadRequestError("Podaj poprawną datę obowiązywania.");
    }
  }
  e.next();
}, "action_log");

// PocketBase hook callbacks run without file-level helpers; keep audit snapshots inline.
onRecordAfterCreateSuccess((e) => {
  const record = e.record;
  if (!record) return;
  const collectionName = record.collection().name;
  let entity = "currency_rate";
  let snapshot = JSON.stringify({
    id: record.id,
    user: record.getString("user"),
    code: record.getString("code"),
    rate_to_base: record.getFloat("rate_to_base"),
  });
  if (collectionName === "subscriptions") {
    entity = "payment";
    snapshot = JSON.stringify({
      id: record.id,
      user: record.getString("user"),
      name: record.getString("name"),
      amount: record.getFloat("amount"),
      currency: record.getString("currency"),
      cycle_days: record.getInt("cycle_days"),
      anchor: record.getString("anchor"),
      next_payment: record.getString("next_payment").slice(0, 10),
      end_date: record.getString("end_date").slice(0, 10),
      status: record.getString("status"),
      type: record.getString("type"),
      notes: record.getString("notes"),
      lead_days: record.getInt("lead_days"),
      estimated: record.getBool("estimated"),
    });
  } else if (collectionName === "payments") {
    entity = "payment_event";
    snapshot = JSON.stringify({
      id: record.id,
      user: record.getString("user"),
      subscription: record.getString("subscription"),
      name: record.getString("name"),
      amount: record.getFloat("amount"),
      currency: record.getString("currency"),
      paid_on: record.getString("paid_on").slice(0, 10),
      scheduled_for: record.getString("scheduled_for").slice(0, 10),
      notes: record.getString("notes"),
    });
  }
  const logCollection = e.app.findCollectionByNameOrId("action_log");
  const log = new Record(logCollection);
  log.set("user", record.getString("user"));
  log.set("entity", entity);
  log.set("entity_id", record.id);
  log.set("action", "create");
  log.set("before_json", "");
  log.set("after_json", snapshot);
  e.app.save(log);
  e.next();
}, "subscriptions", "payments", "currency_rates");

onRecordAfterUpdateSuccess((e) => {
  const record = e.record;
  if (!record) return;
  const original = record.original();
  const collectionName = record.collection().name;
  let entity = "currency_rate";
  let before = JSON.stringify({
    id: original.id,
    user: original.getString("user"),
    code: original.getString("code"),
    rate_to_base: original.getFloat("rate_to_base"),
  });
  let after = JSON.stringify({
    id: record.id,
    user: record.getString("user"),
    code: record.getString("code"),
    rate_to_base: record.getFloat("rate_to_base"),
  });
  if (collectionName === "subscriptions") {
    entity = "payment";
    before = JSON.stringify({
      id: original.id,
      user: original.getString("user"),
      name: original.getString("name"),
      amount: original.getFloat("amount"),
      currency: original.getString("currency"),
      cycle_days: original.getInt("cycle_days"),
      anchor: original.getString("anchor"),
      next_payment: original.getString("next_payment").slice(0, 10),
      end_date: original.getString("end_date").slice(0, 10),
      status: original.getString("status"),
      type: original.getString("type"),
      notes: original.getString("notes"),
      lead_days: original.getInt("lead_days"),
      estimated: original.getBool("estimated"),
    });
    after = JSON.stringify({
      id: record.id,
      user: record.getString("user"),
      name: record.getString("name"),
      amount: record.getFloat("amount"),
      currency: record.getString("currency"),
      cycle_days: record.getInt("cycle_days"),
      anchor: record.getString("anchor"),
      next_payment: record.getString("next_payment").slice(0, 10),
      end_date: record.getString("end_date").slice(0, 10),
      status: record.getString("status"),
      type: record.getString("type"),
      notes: record.getString("notes"),
      lead_days: record.getInt("lead_days"),
      estimated: record.getBool("estimated"),
    });
  } else if (collectionName === "payments") {
    entity = "payment_event";
    before = JSON.stringify({
      id: original.id,
      user: original.getString("user"),
      subscription: original.getString("subscription"),
      name: original.getString("name"),
      amount: original.getFloat("amount"),
      currency: original.getString("currency"),
      paid_on: original.getString("paid_on").slice(0, 10),
      scheduled_for: original.getString("scheduled_for").slice(0, 10),
      notes: original.getString("notes"),
    });
    after = JSON.stringify({
      id: record.id,
      user: record.getString("user"),
      subscription: record.getString("subscription"),
      name: record.getString("name"),
      amount: record.getFloat("amount"),
      currency: record.getString("currency"),
      paid_on: record.getString("paid_on").slice(0, 10),
      scheduled_for: record.getString("scheduled_for").slice(0, 10),
      notes: record.getString("notes"),
    });
  }
  const logCollection = e.app.findCollectionByNameOrId("action_log");
  const log = new Record(logCollection);
  log.set("user", record.getString("user"));
  log.set("entity", entity);
  log.set("entity_id", record.id);
  log.set("action", "update");
  log.set("before_json", before);
  log.set("after_json", after);
  e.app.save(log);
  e.next();
}, "subscriptions", "payments", "currency_rates");

onRecordAfterDeleteSuccess((e) => {
  const record = e.record;
  if (!record) return;
  const collectionName = record.collection().name;
  let entity = "currency_rate";
  let before = JSON.stringify({
    id: record.id,
    user: record.getString("user"),
    code: record.getString("code"),
    rate_to_base: record.getFloat("rate_to_base"),
  });
  if (collectionName === "subscriptions") {
    entity = "payment";
    before = JSON.stringify({
      id: record.id,
      user: record.getString("user"),
      name: record.getString("name"),
      amount: record.getFloat("amount"),
      currency: record.getString("currency"),
      cycle_days: record.getInt("cycle_days"),
      anchor: record.getString("anchor"),
      next_payment: record.getString("next_payment").slice(0, 10),
      end_date: record.getString("end_date").slice(0, 10),
      status: record.getString("status"),
      type: record.getString("type"),
      notes: record.getString("notes"),
      lead_days: record.getInt("lead_days"),
      estimated: record.getBool("estimated"),
    });
  } else if (collectionName === "payments") {
    entity = "payment_event";
    before = JSON.stringify({
      id: record.id,
      user: record.getString("user"),
      subscription: record.getString("subscription"),
      name: record.getString("name"),
      amount: record.getFloat("amount"),
      currency: record.getString("currency"),
      paid_on: record.getString("paid_on").slice(0, 10),
      scheduled_for: record.getString("scheduled_for").slice(0, 10),
      notes: record.getString("notes"),
    });
  }
  const logCollection = e.app.findCollectionByNameOrId("action_log");
  const log = new Record(logCollection);
  log.set("user", record.getString("user"));
  log.set("entity", entity);
  log.set("entity_id", record.id);
  log.set("action", "delete");
  log.set("before_json", before);
  log.set("after_json", "");
  e.app.save(log);
  e.next();
}, "subscriptions", "payments", "currency_rates");

// PocketBase hook callbacks run without file-level helpers; keep the guard inline in each callback.
onRecordCreateRequest((e) => {
  const record = e.record;
  if (!record) {
    e.next();
    return;
  }
  if (record.getString("type") !== "subscription" || record.getString("status") !== "active") {
    e.next();
    return;
  }
  const now = new Date();
  const year = now.getUTCFullYear();
  const lastSundayAtOneUtc = (monthIndex) => {
    const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));
    const day = lastDay.getUTCDate() - lastDay.getUTCDay();
    return new Date(Date.UTC(year, monthIndex, day, 1, 0, 0));
  };
  const offsetHours = now >= lastSundayAtOneUtc(2) && now < lastSundayAtOneUtc(9) ? 2 : 1;
  const today = new Date(now.getTime() + offsetHours * 3600000).toISOString().slice(0, 10);
  const nextPayment = record.getString("next_payment").slice(0, 10);
  if (!nextPayment || nextPayment > today) {
    e.next();
    return;
  }
  if (e.requestInfo().query["past_due"] === "generate") {
    e.next();
    return;
  }
  throw new BadRequestError(
    "Zmiana wymaga decyzji o zaległych płatnościach: ustaw przyszły termin następnej płatności (past_due=skip w aplikacji i MCP) albo wyślij past_due=generate, aby wygenerować zaległe płatności.",
  );
}, "subscriptions");

onRecordUpdateRequest((e) => {
  const record = e.record;
  if (!record) {
    e.next();
    return;
  }
  if (record.getString("type") !== "subscription" || record.getString("status") !== "active") {
    e.next();
    return;
  }
  const previous = record.original();
  const nextPayment = record.getString("next_payment").slice(0, 10);
  const now = new Date();
  const year = now.getUTCFullYear();
  const lastSundayAtOneUtc = (monthIndex) => {
    const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));
    const day = lastDay.getUTCDate() - lastDay.getUTCDay();
    return new Date(Date.UTC(year, monthIndex, day, 1, 0, 0));
  };
  const offsetHours = now >= lastSundayAtOneUtc(2) && now < lastSundayAtOneUtc(9) ? 2 : 1;
  const today = new Date(now.getTime() + offsetHours * 3600000).toISOString().slice(0, 10);
  const alreadyDue =
    previous.getString("type") === "subscription" &&
    previous.getString("status") === "active" &&
    previous.getString("next_payment").slice(0, 10) === nextPayment;
  if (!nextPayment || nextPayment > today || alreadyDue) {
    e.next();
    return;
  }
  if (e.requestInfo().query["past_due"] === "generate") {
    e.next();
    return;
  }
  throw new BadRequestError(
    "Zmiana wymaga decyzji o zaległych płatnościach: ustaw przyszły termin następnej płatności (past_due=skip w aplikacji i MCP) albo wyślij past_due=generate, aby wygenerować zaległe płatności.",
  );
}, "subscriptions");

onRecordCreateRequest((e) => {
  const raw = e.requestInfo().query["effective_on"];
  const effectiveOn = typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : "";
  e.next();
  if (!effectiveOn) return;
  const logs = e.app.findRecordsByFilter(
    "action_log",
    "entity = {:entity} && entity_id = {:id}",
    "-created",
    1,
    0,
    { entity: "payment", id: e.record.id },
  );
  if (logs.length === 0) return;
  logs[0].set("effective_on", effectiveOn + " 00:00:00.000Z");
  e.app.save(logs[0]);
}, "subscriptions");

onRecordUpdateRequest((e) => {
  const raw = e.requestInfo().query["effective_on"];
  const effectiveOn = typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : "";
  e.next();
  if (!effectiveOn) return;
  const logs = e.app.findRecordsByFilter(
    "action_log",
    "entity = {:entity} && entity_id = {:id}",
    "-created",
    1,
    0,
    { entity: "payment", id: e.record.id },
  );
  if (logs.length === 0) return;
  logs[0].set("effective_on", effectiveOn + " 00:00:00.000Z");
  e.app.save(logs[0]);
}, "subscriptions");

routerAdd(
  "POST",
  "/api/subscriptions/tokens",
  (e) => {
    const body = e.requestInfo().body;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 1 || name.length > 100) {
      throw new BadRequestError("Nazwa tokenu musi mieć od 1 do 100 znaków.");
    }
    const token = "sub_" + $security.randomString(48);
    const collection = e.app.findCollectionByNameOrId("api_tokens");
    const record = new Record(collection);
    record.set("user", e.auth.id);
    record.set("name", name);
    record.set("token_hash", $security.sha256(token));
    e.app.save(record);
    return e.json(201, {
      id: record.id,
      name: name,
      token: token,
      created: record.getString("created"),
    });
  },
  $apis.requireAuth("users"),
);

routerAdd("POST", "/api/subscriptions/session", (e) => {
  const token = e.request.header.get("X-API-Token");
  if (!token) {
    throw new UnauthorizedError("Brak tokenu API.");
  }
  const hash = $security.sha256(token);
  const tokens = e.app.findRecordsByFilter(
    "api_tokens",
    "token_hash = {:hash}",
    "",
    1,
    0,
    { hash: hash },
  );
  if (tokens.length === 0) {
    throw new UnauthorizedError("Nieprawidłowy token API.");
  }
  const tokenRecord = tokens[0];
  const user = e.app.findRecordById("users", tokenRecord.getString("user"));
  tokenRecord.set("last_used_at", new Date().toISOString().replace("T", " "));
  e.app.save(tokenRecord);
  return $apis.recordAuthResponse(e, user, "");
});

onRecordDeleteRequest((e) => {
  const rate = e.record;
  const userId = rate.getString("user");
  const code = rate.getString("code");
  const owner = e.app.findRecordById("users", userId);
  if (owner.getString("base_currency") === code) {
    e.next();
    return;
  }
  const subscriptions = e.app.findRecordsByFilter(
    "subscriptions",
    "user = {:user} && currency = {:currency}",
    "name",
    100,
    0,
    { user: userId, currency: code },
  );
  if (subscriptions.length > 0) {
    const names = subscriptions.map((item) => item.getString("name")).join(", ");
    throw new BadRequestError(`Nie można usunąć kursu ${code}, bo używają go płatności: ${names}.`);
  }
  e.next();
}, "currency_rates");

cronAdd("auto_pay_subscriptions", "*/5 * * * *", () => {
  const formatIso = (date) => date.toISOString().slice(0, 10);
  const parseIso = (value) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) throw new Error(`Niepoprawna data: ${value}`);
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      throw new Error(`Niepoprawna data: ${value}`);
    }
    return date;
  };
  const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
  const addDays = (date, days) => new Date(date.getTime() + days * 86400000);
  const addYearsClamped = (date, years) => {
    const year = date.getUTCFullYear() + years;
    const month = date.getUTCMonth() + 1;
    return new Date(Date.UTC(year, month - 1, Math.min(date.getUTCDate(), daysInMonth(year, month))));
  };
  const periodStart = (date, kind) => {
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth();
    if (kind === "month") return new Date(Date.UTC(year, month, 1));
    if (kind === "quarter") return new Date(Date.UTC(year, Math.floor(month / 3) * 3, 1));
    return new Date(Date.UTC(year, 0, 1));
  };
  const addPeriods = (start, kind, amount) => {
    if (kind === "month") return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + amount, 1));
    if (kind === "quarter") return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + amount * 3, 1));
    return new Date(Date.UTC(start.getUTCFullYear() + amount, 0, 1));
  };
  const occurrenceForPeriod = (start, kind, offset) => {
    if (offset < 0) return addDays(start, offset);
    const raw = addDays(start, offset);
    const end = addDays(addPeriods(start, kind, 1), -1);
    return raw.getTime() > end.getTime() ? end : raw;
  };
  const nextPeriodOccurrence = (date, kind, offset) => {
    let cursor = periodStart(date, kind);
    for (let index = 0; index < 1000; index += 1) {
      const occurrence = occurrenceForPeriod(cursor, kind, offset);
      if (occurrence.getTime() > date.getTime()) return occurrence;
      cursor = addPeriods(cursor, kind, 1);
    }
    throw new Error("Nie można wyznaczyć kolejnej daty kotwicy");
  };
  const parseAnchor = (anchor) => {
    const value = anchor.trim().toLowerCase();
    if (value === "") return { kind: "cycle" };
    let match = /^\+\s*(\d+)\s*dni$/.exec(value);
    if (match) {
      const days = Number(match[1]);
      if (!Number.isInteger(days) || days <= 0) throw new Error(`Niepoprawna kotwica daty: ${anchor}`);
      return { kind: "plusDays", days };
    }
    match = /^(?:dzień|dzien)\s+(\d+)$/.exec(value);
    if (match) {
      const day = Number(match[1]);
      if (!Number.isInteger(day) || day < 1 || day > 31) throw new Error(`Niepoprawna kotwica daty: ${anchor}`);
      return { kind: "month", offset: day - 1 };
    }
    if (/^koniec kwarta(łu|lu)$/.test(value)) return { kind: "quarter", offset: -1 };
    const periodMatch = /^(miesiąc|miesiac|kwartał|kwartal|rok)\s+([+-]?\d+)$/.exec(value);
    if (periodMatch) {
      const name = periodMatch[1];
      let kind = "quarter";
      if (name === "rok") kind = "year";
      else if (name === "miesiąc" || name === "miesiac") kind = "month";
      const offset = Number(periodMatch[2]);
      let max = 365;
      if (kind === "month") max = 30;
      else if (kind === "quarter") max = 91;
      if (!Number.isInteger(offset) || offset < -1 || offset > max) {
        throw new Error(`Niepoprawna kotwica daty: ${anchor}`);
      }
      return { kind, offset };
    }
    throw new Error(`Nieznana kotwica daty: ${anchor}`);
  };
  const advanceDate = (isoDate, cycleDays, anchor) => {
    if (!Number.isInteger(cycleDays) || cycleDays <= 0) {
      throw new Error(`Niepoprawny cykl płatności: ${cycleDays}`);
    }
    const date = parseIso(isoDate);
    const spec = parseAnchor(anchor);
    if (spec.kind === "plusDays") return formatIso(addDays(date, spec.days));
    if (spec.kind === "month" || spec.kind === "quarter" || spec.kind === "year") {
      return formatIso(nextPeriodOccurrence(date, spec.kind, spec.offset));
    }
    if (cycleDays === 365) return formatIso(addYearsClamped(date, 1));
    return formatIso(addDays(date, cycleDays));
  };
  const duePaymentOccurrences = (isoDate, cycleDays, anchor, todayIso, endDate) => {
    parseIso(todayIso);
    parseIso(isoDate);
    if (endDate) parseIso(endDate);
    let cursor = isoDate;
    const occurrences = [];
    while (cursor <= todayIso) {
      if (endDate && cursor > endDate) return { occurrences, nextPayment: "" };
      occurrences.push(cursor);
      cursor = advanceDate(cursor, cycleDays, anchor);
      if (occurrences.length > 1000) throw new Error("Nie można wyznaczyć kolejnych terminów płatności");
      if (endDate && cursor > endDate) return { occurrences, nextPayment: "" };
    }
    return { occurrences, nextPayment: cursor };
  };
  const warsawToday = () => {
    const now = new Date();
    const year = now.getUTCFullYear();
    const lastSundayAtOneUtc = (monthIndex) => {
      const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));
      const day = lastDay.getUTCDate() - lastDay.getUTCDay();
      return new Date(Date.UTC(year, monthIndex, day, 1, 0, 0));
    };
    const offsetHours = now >= lastSundayAtOneUtc(2) && now < lastSundayAtOneUtc(9) ? 2 : 1;
    return new Date(now.getTime() + offsetHours * 3600000).toISOString().slice(0, 10);
  };

  const today = warsawToday();
  const records = $app.findRecordsByFilter(
    "subscriptions",
    "status = 'active' && type = 'subscription'",
    "next_payment",
    1000,
    0,
  );
  for (const item of records) {
    const nextDue = item.getString("next_payment").slice(0, 10);
    if (!nextDue || nextDue > today) continue;
    try {
      $app.runInTransaction((txApp) => {
        const current = txApp.findRecordById("subscriptions", item.id);
        if (current.getString("status") !== "active" || current.getString("type") !== "subscription") return;
        const scheduled = current.getString("next_payment").slice(0, 10);
        if (!scheduled || scheduled > today) return;
        const { occurrences, nextPayment } = duePaymentOccurrences(
          scheduled,
          current.getInt("cycle_days"),
          current.getString("anchor"),
          today,
          current.getString("end_date").slice(0, 10),
        );
        const paymentCollection = txApp.findCollectionByNameOrId("payments");
        for (const scheduledFor of occurrences) {
          const scheduledTerm = `${scheduledFor} 00:00:00.000Z`;
          const existing = txApp.findRecordsByFilter(
            "payments",
            "user = {:user} && subscription = {:subscription} && scheduled_for = {:scheduledFor}",
            "",
            1,
            0,
            {
              user: current.getString("user"),
              subscription: current.id,
              scheduledFor: scheduledTerm,
            },
          );
          if (existing.length > 0) continue;
          const payment = new Record(paymentCollection);
          payment.set("user", current.getString("user"));
          payment.set("subscription", current.id);
          payment.set("name", current.getString("name"));
          payment.set("amount", current.getFloat("amount"));
          payment.set("currency", current.getString("currency"));
          payment.set("paid_on", scheduledTerm);
          payment.set("scheduled_for", scheduledTerm);
          txApp.save(payment);
        }
        current.set("next_payment", nextPayment ? `${nextPayment} 00:00:00.000Z` : "");
        txApp.save(current);
      });
    } catch (error) {
      console.log(`auto_pay_subscriptions skipped ${item.id}: ${error}`);
    }
  }
});
