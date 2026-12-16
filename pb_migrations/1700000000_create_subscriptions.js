/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const subscriptions = new Collection({
    "id": "subscriptions_c1",
    "name": "subscriptions",
    "type": "base",
    "system": false,
    "fields": [
      {
        "autogeneratePattern": "[a-z0-9]{15}",
        "hidden": false,
        "id": "text321495292",
        "name": "id",
        "pattern": "^[a-z0-9]+$",
        "presentable": false,
        "primaryKey": true,
        "required": true,
        "system": true,
        "type": "text"
      },
      {
        "system": false,
        "id": "field_sub_user",
        "name": "user",
        "type": "relation",
        "required": true,
        "presentable": false,
        "unique": false,
        "collectionId": "_pb_users_auth_",
        "cascadeDelete": true,
        "maxSelect": 1
      },
      {
        "system": false,
        "id": "field_sub_name",
        "name": "name",
        "type": "text",
        "required": true,
        "presentable": true,
        "unique": false,
        "min": 1,
        "max": 200
      },
      {
        "system": false,
        "id": "field_sub_amount",
        "name": "amount",
        "type": "number",
        "required": true,
        "presentable": false,
        "unique": false,
        "min": 0.01
      },
      {
        "system": false,
        "id": "field_sub_currency",
        "name": "currency",
        "type": "select",
        "required": true,
        "presentable": false,
        "unique": false,
        "values": ["PLN", "EUR", "USD"],
        "maxSelect": 1
      },
      {
        "system": false,
        "id": "field_sub_cycle",
        "name": "cycle_days",
        "type": "number",
        "required": true,
        "presentable": false,
        "unique": false,
        "min": 1
      },
      {
        "system": false,
        "id": "field_sub_anchor",
        "name": "anchor",
        "type": "text",
        "required": false,
        "presentable": false,
        "unique": false,
        "max": 100
      },
      {
        "system": false,
        "id": "field_sub_next",
        "name": "next_payment",
        "type": "date",
        "required": false,
        "presentable": false,
        "unique": false,
        "min": "",
        "max": ""
      },
      {
        "system": false,
        "id": "field_sub_status",
        "name": "status",
        "type": "select",
        "required": true,
        "presentable": false,
        "unique": false,
        "values": ["active", "paused", "disabled"],
        "maxSelect": 1
      },
      {
        "system": false,
        "id": "field_sub_type",
        "name": "type",
        "type": "select",
        "required": true,
        "presentable": false,
        "unique": false,
        "values": ["subscription", "invoice", "annual_fee"],
        "maxSelect": 1
      },
      {
        "system": false,
        "id": "field_sub_notes",
        "name": "notes",
        "type": "text",
        "required": false,
        "presentable": false,
        "unique": false,
        "max": 2000
      },
      {
        "system": false,
        "id": "field_sub_lead",
        "name": "lead_days",
        "type": "number",
        "required": true,
        "presentable": false,
        "unique": false,
        "min": 0
      },
      {
        "system": false,
        "id": "field_sub_estimated",
        "name": "estimated",
        "type": "bool",
        "required": false,
        "presentable": false,
        "unique": false
      },
      {
        "system": false,
        "id": "autodate_sub_created",
        "name": "created",
        "type": "autodate",
        "onCreate": true,
        "onUpdate": false,
        "presentable": false
      },
      {
        "system": false,
        "id": "autodate_sub_updated",
        "name": "updated",
        "type": "autodate",
        "onCreate": true,
        "onUpdate": true,
        "presentable": false
      }
    ],
    "indexes": [
      "CREATE UNIQUE INDEX idx_subscriptions_user_name ON subscriptions (user, name)",
      "CREATE INDEX idx_subscriptions_user_next ON subscriptions (user, status, next_payment)"
    ],
    "listRule": "@request.auth.id != '' && user = @request.auth.id",
    "viewRule": "@request.auth.id != '' && user = @request.auth.id",
    "createRule": "@request.auth.id != '' && user = @request.auth.id",
    "updateRule": "@request.auth.id != '' && user = @request.auth.id",
    "deleteRule": "@request.auth.id != '' && user = @request.auth.id"
  });

  const rates = new Collection({
    "id": "currency_rates_c",
    "name": "currency_rates",
    "type": "base",
    "system": false,
    "fields": [
      {
        "autogeneratePattern": "[a-z0-9]{15}",
        "hidden": false,
        "id": "text321495293",
        "name": "id",
        "pattern": "^[a-z0-9]+$",
        "presentable": false,
        "primaryKey": true,
        "required": true,
        "system": true,
        "type": "text"
      },
      {
        "system": false,
        "id": "field_rate_user",
        "name": "user",
        "type": "relation",
        "required": true,
        "presentable": false,
        "unique": false,
        "collectionId": "_pb_users_auth_",
        "cascadeDelete": true,
        "maxSelect": 1
      },
      {
        "system": false,
        "id": "field_rate_code",
        "name": "code",
        "type": "select",
        "required": true,
        "presentable": true,
        "unique": false,
        "values": ["PLN", "EUR", "USD"],
        "maxSelect": 1
      },
      {
        "system": false,
        "id": "field_rate_value",
        "name": "rate_to_base",
        "type": "number",
        "required": true,
        "presentable": false,
        "unique": false,
        "min": 0.000001
      }
    ],
    "indexes": [
      "CREATE UNIQUE INDEX idx_rates_user_code ON currency_rates (user, code)"
    ],
    "listRule": "@request.auth.id != '' && user = @request.auth.id",
    "viewRule": "@request.auth.id != '' && user = @request.auth.id",
    "createRule": "@request.auth.id != '' && user = @request.auth.id",
    "updateRule": "@request.auth.id != '' && user = @request.auth.id",
    "deleteRule": "@request.auth.id != '' && user = @request.auth.id"
  });

  app.save(rates);
  return app.save(subscriptions);
}, (app) => {
  app.delete(app.findCollectionByNameOrId("subscriptions"));
  return app.delete(app.findCollectionByNameOrId("currency_rates"));
});
