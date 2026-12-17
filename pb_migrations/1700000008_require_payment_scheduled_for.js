/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const empty = app.findRecordsByFilter("payments", "scheduled_for = ''", "", 1, 0);
  if (empty.length > 0) {
    throw new Error("Cannot require payments.scheduled_for: some payment has no term");
  }
  const payments = app.findCollectionByNameOrId("payments");
  const field = payments.fields.getByName("scheduled_for");
  if (!field) throw new Error("payments.scheduled_for field is missing");
  field.required = true;
  return app.save(payments);
}, (app) => {
  const payments = app.findCollectionByNameOrId("payments");
  const field = payments.fields.getByName("scheduled_for");
  if (field) {
    field.required = false;
  }
  return app.save(payments);
});
