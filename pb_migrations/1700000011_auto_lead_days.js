/// <reference path="../pb_data/types.d.ts" />

// lead_days = -1 means the form left it blank, so the default follows the cycle.
migrate((app) => {
  const subscriptions = app.findCollectionByNameOrId("subscriptions");
  const leadField = subscriptions.fields.getByName("lead_days");
  if (leadField) {
    leadField.min = -1;
  }
  app.save(subscriptions);

  const records = app.findRecordsByFilter("subscriptions", "lead_days = 7", "id", 10000, 0);
  for (const record of records) {
    record.set("lead_days", -1);
    app.save(record);
  }
}, (app) => {
  const records = app.findRecordsByFilter("subscriptions", "lead_days = -1", "id", 10000, 0);
  for (const record of records) {
    record.set("lead_days", 7);
    app.save(record);
  }
  const subscriptions = app.findCollectionByNameOrId("subscriptions");
  const leadField = subscriptions.fields.getByName("lead_days");
  if (leadField) {
    leadField.min = 0;
  }
  return app.save(subscriptions);
});
