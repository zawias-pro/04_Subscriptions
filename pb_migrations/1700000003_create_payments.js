/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const payments = new Collection({
    "id": "payments_coll_1",
    "name": "payments",
    "type": "base",
    "system": false,
    "fields": [
      {
        "autogeneratePattern": "[a-z0-9]{15}",
        "hidden": false,
        "id": "text321495294",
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
        "id": "field_pay_user",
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
        "id": "field_pay_name",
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
        "id": "field_pay_amount",
        "name": "amount",
        "type": "number",
        "required": true,
        "presentable": false,
        "unique": false,
        "min": 0.01
      },
      {
        "system": false,
        "id": "field_pay_currency",
        "name": "currency",
        "type": "text",
        "required": true,
        "presentable": false,
        "unique": false,
        "pattern": "^[A-Z]{3}$",
        "min": 3,
        "max": 3
      },
      {
        "system": false,
        "id": "field_pay_paid_on",
        "name": "paid_on",
        "type": "date",
        "required": true,
        "presentable": false,
        "unique": false,
        "min": "",
        "max": ""
      },
      {
        "system": false,
        "id": "field_pay_scheduled",
        "name": "scheduled_for",
        "type": "date",
        "required": false,
        "presentable": false,
        "unique": false,
        "min": "",
        "max": ""
      },
      {
        "system": false,
        "id": "autodate_pay_created",
        "name": "created",
        "type": "autodate",
        "onCreate": true,
        "onUpdate": false,
        "presentable": false
      }
    ],
    "indexes": [
      "CREATE INDEX idx_payments_user_paid_on ON payments (user, paid_on)"
    ],
    "listRule": "@request.auth.id != '' && user = @request.auth.id",
    "viewRule": "@request.auth.id != '' && user = @request.auth.id",
    "createRule": "@request.auth.id != '' && user = @request.auth.id",
    "updateRule": "@request.auth.id != '' && user = @request.auth.id",
    "deleteRule": "@request.auth.id != '' && user = @request.auth.id"
  });

  return app.save(payments);
}, (app) => {
  return app.delete(app.findCollectionByNameOrId("payments"));
});
