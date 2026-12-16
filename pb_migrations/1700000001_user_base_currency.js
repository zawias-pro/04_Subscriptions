/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  users.fields.add(new SelectField({
    id: "field_user_base_currency",
    name: "base_currency",
    required: false,
    maxSelect: 1,
    values: ["PLN", "EUR", "USD"],
  }));
  // Public signup stays closed: accounts are created in the PocketBase admin dashboard.
  users.createRule = null;
  return app.save(users);
}, (app) => {
  const users = app.findCollectionByNameOrId("users");
  users.fields.removeByName("base_currency");
  users.createRule = "";
  return app.save(users);
});
