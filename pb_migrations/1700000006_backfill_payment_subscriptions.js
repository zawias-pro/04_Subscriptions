/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const payments = app.findRecordsByFilter("payments", "id != ''", "name", 10000, 0);
  for (const payment of payments) {
    if (payment.getString("subscription")) continue;
    const user = payment.getString("user");
    const name = payment.getString("name");
    const matches = app.findRecordsByFilter(
      "subscriptions",
      "user = {:user} && name = {:name}",
      "",
      2,
      0,
      { user, name },
    );
    if (matches.length !== 1) {
      throw new Error(
        `Cannot backfill payment ${payment.id} (${name}): expected one subscription, got ${matches.length}`,
      );
    }
    payment.set("subscription", matches[0].id);
    app.save(payment);
  }

  const paymentsCollection = app.findCollectionByNameOrId("payments");
  const subscriptionField = paymentsCollection.fields.getByName("subscription");
  if (!subscriptionField) {
    throw new Error("payments.subscription field is missing");
  }
  subscriptionField.required = true;
  return app.save(paymentsCollection);
}, (app) => {
  const paymentsCollection = app.findCollectionByNameOrId("payments");
  const subscriptionField = paymentsCollection.fields.getByName("subscription");
  if (subscriptionField) {
    subscriptionField.required = false;
  }
  return app.save(paymentsCollection);
});
