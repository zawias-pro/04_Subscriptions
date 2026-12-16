/// <reference path="../pb_data/types.d.ts" />

const convertField = (app, collection, oldName, tempName, newFieldData) => {
  const savedIndexes = collection.indexes.slice();
  collection.indexes = collection.indexes.filter((index) => !index.includes(`(${oldName})`) && !index.includes(`, ${oldName})`));
  app.save(collection);

  collection.fields.add(new TextField({
    ...newFieldData,
    id: newFieldData.id + "_tmp",
    name: tempName,
    required: false,
  }));
  app.save(collection);

  const records = app.findAllRecords(collection.name);
  for (const record of records) {
    const value = record.getString(oldName);
    if (value) {
      record.set(tempName, value);
      app.save(record);
    }
  }

  collection.fields.removeByName(oldName);
  app.save(collection);

  const tempField = collection.fields.getByName(tempName);
  tempField.name = oldName;
  tempField.required = newFieldData.required;
  collection.indexes = savedIndexes;
  return app.save(collection);
};

migrate((app) => {
  const subscriptions = app.findCollectionByNameOrId("subscriptions");
  convertField(app, subscriptions, "currency", "currency_tmp", {
    id: "field_sub_currency",
    name: "currency",
    pattern: "^[A-Z]{3}$",
    min: 3,
    max: 3,
    presentable: false,
  });

  const rates = app.findCollectionByNameOrId("currency_rates");
  convertField(app, rates, "code", "code_tmp", {
    id: "field_rate_code",
    name: "code",
    pattern: "^[A-Z]{3}$",
    min: 3,
    max: 3,
    presentable: true,
  });

  const users = app.findCollectionByNameOrId("users");
  return convertField(app, users, "base_currency", "base_currency_tmp", {
    id: "field_user_base_currency",
    name: "base_currency",
    pattern: "^[A-Z]{3}$",
    min: 3,
    max: 3,
    presentable: false,
  });
}, (app) => {
  return app;
});
