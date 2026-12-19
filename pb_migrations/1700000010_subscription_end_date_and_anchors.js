/// <reference path="../pb_data/types.d.ts" />

const LEGACY_ANCHOR_PATTERN =
  "^$|^\\+\\s*[1-9][0-9]{0,3}\\s*dni$|^(dzień|dzien)\\s+([1-9]|[12][0-9]|3[01])$|^koniec kwarta(łu|lu)$";

const ANCHOR_PATTERN =
  LEGACY_ANCHOR_PATTERN +
  "|^(miesiąc|miesiac)\\s+(-1|[+]?([0-9]|[12][0-9]|30))$" +
  "|^(kwartał|kwartal)\\s+(-1|[+]?([0-9]|[1-8][0-9]|9[01]))$" +
  "|^rok\\s+(-1|[+]?([0-9]|[1-9][0-9]|[1-2][0-9]{2}|3[0-5][0-9]|36[0-5]))$";

migrate((app) => {
  const subscriptions = app.findCollectionByNameOrId("subscriptions");
  if (!subscriptions.fields.getByName("end_date")) {
    subscriptions.fields.add(new DateField({
      id: "field_sub_end_date",
      name: "end_date",
      required: false,
      presentable: false,
      unique: false,
      min: "",
      max: "",
    }));
  }
  const anchorField = subscriptions.fields.getByName("anchor");
  if (anchorField) {
    anchorField.pattern = ANCHOR_PATTERN;
  }
  app.save(subscriptions);

  const records = app.findRecordsByFilter("subscriptions", "", "id", 10000, 0);
  for (const record of records) {
    const anchor = record.getString("anchor").trim();
    const value = anchor.toLowerCase();
    let nextAnchor = anchor;
    let nextCycle = record.getInt("cycle_days");
    const plusMatch = /^\+\s*(\d+)\s*dni$/.exec(value);
    if (plusMatch) {
      const days = Number(plusMatch[1]);
      if (Number.isInteger(days) && days > 0 && days <= 3660) {
        nextAnchor = "";
        nextCycle = days;
      }
    } else {
      const dayMatch = /^(?:dzień|dzien)\s+(\d+)$/.exec(value);
      if (dayMatch) {
        nextAnchor = `miesiąc ${Number(dayMatch[1]) - 1}`;
        nextCycle = 30;
      } else if (/^koniec kwarta(łu|lu)$/.test(value)) {
        nextAnchor = "kwartał -1";
        nextCycle = 90;
      } else if (/^(miesiąc|miesiac)\s+/.test(value)) {
        nextCycle = 30;
      } else if (/^(kwartał|kwartal)\s+/.test(value)) {
        nextCycle = 90;
      } else if (/^rok\s+/.test(value)) {
        nextCycle = 365;
      }
    }
    if (nextAnchor !== record.getString("anchor") || nextCycle !== record.getInt("cycle_days")) {
      record.set("anchor", nextAnchor);
      record.set("cycle_days", nextCycle);
      app.save(record);
    }
  }
}, (app) => {
  const subscriptions = app.findCollectionByNameOrId("subscriptions");
  const records = app.findRecordsByFilter("subscriptions", "", "id", 10000, 0);
  for (const record of records) {
    const anchor = record.getString("anchor").trim();
    const value = anchor.toLowerCase();
    const monthMatch = /^(miesiąc|miesiac)\s+(-?\d+)$/.exec(value);
    const quarterMatch = /^(kwartał|kwartal)\s+(-?\d+)$/.exec(value);
    let nextAnchor = anchor;
    if (monthMatch) {
      const offset = Number(monthMatch[2]);
      nextAnchor = offset === -1 ? "dzień 31" : `dzień ${offset + 1}`;
    } else if (quarterMatch && Number(quarterMatch[2]) === -1) {
      nextAnchor = "koniec kwartału";
    }
    if (nextAnchor !== record.getString("anchor")) {
      record.set("anchor", nextAnchor);
      app.save(record);
    }
  }
  const anchorField = subscriptions.fields.getByName("anchor");
  if (anchorField) {
    anchorField.pattern = LEGACY_ANCHOR_PATTERN;
  }
  if (subscriptions.fields.getByName("end_date")) {
    subscriptions.fields.removeByName("end_date");
  }
  return app.save(subscriptions);
});
