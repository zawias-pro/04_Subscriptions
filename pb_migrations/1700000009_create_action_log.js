/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const actionLog = new Collection({
    "id": "action_log_coll_1",
    "name": "action_log",
    "type": "base",
    "system": false,
    "fields": [
      {
        "autogeneratePattern": "[a-z0-9]{15}",
        "hidden": false,
        "id": "text_action_log_id",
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
        "id": "field_action_log_user",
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
        "id": "field_action_log_entity",
        "name": "entity",
        "type": "text",
        "required": true,
        "presentable": false,
        "unique": false,
        "pattern": "^[a-z_]+$",
        "min": 1,
        "max": 50
      },
      {
        "system": false,
        "id": "field_action_log_entity_id",
        "name": "entity_id",
        "type": "text",
        "required": true,
        "presentable": false,
        "unique": false,
        "min": 1,
        "max": 100
      },
      {
        "system": false,
        "id": "field_action_log_action",
        "name": "action",
        "type": "text",
        "required": true,
        "presentable": true,
        "unique": false,
        "pattern": "^(create|update|delete)$",
        "min": 1,
        "max": 20
      },
      {
        "system": false,
        "id": "field_action_log_before",
        "name": "before_json",
        "type": "text",
        "required": false,
        "presentable": false,
        "unique": false,
        "min": 0,
        "max": 10000
      },
      {
        "system": false,
        "id": "field_action_log_after",
        "name": "after_json",
        "type": "text",
        "required": false,
        "presentable": false,
        "unique": false,
        "min": 0,
        "max": 10000
      },
      {
        "system": false,
        "id": "autodate_action_log_created",
        "name": "created",
        "type": "autodate",
        "hidden": false,
        "onCreate": true,
        "onUpdate": false,
        "presentable": false
      }
    ],
    "indexes": [
      "CREATE INDEX idx_action_log_user_created ON action_log (user, created)",
      "CREATE INDEX idx_action_log_entity ON action_log (entity, entity_id)"
    ],
    "listRule": "@request.auth.id != '' && user = @request.auth.id",
    "viewRule": "@request.auth.id != '' && user = @request.auth.id",
    "createRule": null,
    "updateRule": null,
    "deleteRule": null
  });

  return app.save(actionLog);
}, (app) => {
  return app.delete(app.findCollectionByNameOrId("action_log"));
});
