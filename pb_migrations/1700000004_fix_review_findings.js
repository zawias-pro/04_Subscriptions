/// <reference path="../pb_data/types.d.ts" />

const ANCHOR_PATTERN =
  "^$|^\\+\\s*[1-9][0-9]{0,3}\\s*dni$|^(dzień|dzien)\\s+([1-9]|[12][0-9]|3[01])$|^koniec kwarta(łu|lu)$";

migrate((app) => {
  const subscriptions = app.findCollectionByNameOrId("subscriptions");
  const currencyField = subscriptions.fields.getByName("currency");
  if (currencyField) {
    currencyField.required = true;
  }
  const cycleField = subscriptions.fields.getByName("cycle_days");
  if (cycleField) {
    cycleField.onlyInt = true;
    cycleField.max = 3660;
  }
  const leadField = subscriptions.fields.getByName("lead_days");
  if (leadField) {
    leadField.onlyInt = true;
    leadField.max = 3660;
  }
  const anchorField = subscriptions.fields.getByName("anchor");
  if (anchorField) {
    anchorField.pattern = ANCHOR_PATTERN;
  }
  app.save(subscriptions);

  const rates = app.findCollectionByNameOrId("currency_rates");
  const codeField = rates.fields.getByName("code");
  if (codeField) {
    codeField.required = true;
  }
  app.save(rates);

  const users = app.findCollectionByNameOrId("users");
  const baseCurrencyField = users.fields.getByName("base_currency");
  if (baseCurrencyField) {
    baseCurrencyField.pattern = "^[A-Z]{3}$";
    baseCurrencyField.min = 3;
    baseCurrencyField.max = 3;
  }
  users.listRule = null;
  users.viewRule = "id = @request.auth.id";
  users.updateRule = "id = @request.auth.id";
  users.deleteRule = "id = @request.auth.id";
  users.createRule = null;
  app.save(users);

  const payments = app.findCollectionByNameOrId("payments");
  if (!payments.fields.getByName("subscription")) {
    payments.fields.add(new RelationField({
      id: "field_pay_subscription",
      name: "subscription",
      required: false,
      presentable: false,
      unique: false,
      collectionId: "subscriptions_c1",
      cascadeDelete: false,
      maxSelect: 1,
    }));
    app.save(payments);
  }
  const uniqueIndex =
    "CREATE UNIQUE INDEX idx_payments_user_sub_scheduled ON payments (user, subscription, scheduled_for) WHERE subscription != ''";
  if (!payments.indexes.includes(uniqueIndex)) {
    payments.indexes = payments.indexes.concat([uniqueIndex]);
    app.save(payments);
  }
}, (app) => {
  const payments = app.findCollectionByNameOrId("payments");
  payments.indexes = payments.indexes.filter((index) => !index.includes("idx_payments_user_sub_scheduled"));
  if (payments.fields.getByName("subscription")) {
    payments.fields.removeByName("subscription");
  }
  app.save(payments);

  const subscriptions = app.findCollectionByNameOrId("subscriptions");
  const anchorField = subscriptions.fields.getByName("anchor");
  if (anchorField) {
    anchorField.pattern = "";
  }
  const cycleField = subscriptions.fields.getByName("cycle_days");
  if (cycleField) {
    cycleField.onlyInt = false;
    cycleField.max = 0;
  }
  const leadField = subscriptions.fields.getByName("lead_days");
  if (leadField) {
    leadField.onlyInt = false;
    leadField.max = 0;
  }
  return app.save(subscriptions);
});
