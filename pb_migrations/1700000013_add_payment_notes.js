/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const payments = app.findCollectionByNameOrId("payments");
  if (!payments.fields.getByName("notes")) {
    payments.fields.add(new TextField({
      id: "field_pay_notes",
      name: "notes",
      required: false,
      presentable: false,
      hidden: false,
      min: 0,
      max: 2000,
    }));
  }
  return app.save(payments);
}, (app) => {
  const payments = app.findCollectionByNameOrId("payments");
  if (payments.fields.getByName("notes")) {
    payments.fields.removeByName("notes");
  }
  return app.save(payments);
});
