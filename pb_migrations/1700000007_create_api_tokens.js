/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const apiTokens = new Collection({
    "id": "api_tokens_coll_1",
    "name": "api_tokens",
    "type": "base",
    "system": false,
    "fields": [
      {
        "autogeneratePattern": "[a-z0-9]{15}",
        "hidden": false,
        "id": "text_api_tokens_id",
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
        "id": "field_api_tokens_user",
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
        "id": "field_api_tokens_name",
        "name": "name",
        "type": "text",
        "required": true,
        "presentable": true,
        "unique": false,
        "min": 1,
        "max": 100
      },
      {
        "system": false,
        "id": "field_api_tokens_hash",
        "name": "token_hash",
        "type": "text",
        "required": true,
        "hidden": true,
        "presentable": false,
        "unique": false,
        "pattern": "^[a-f0-9]{64}$",
        "min": 64,
        "max": 64
      },
      {
        "system": false,
        "id": "field_api_tokens_last_used",
        "name": "last_used_at",
        "type": "date",
        "required": false,
        "hidden": false,
        "presentable": false,
        "unique": false,
        "min": "",
        "max": ""
      },
      {
        "system": false,
        "id": "autodate_api_tokens_created",
        "name": "created",
        "type": "autodate",
        "hidden": false,
        "onCreate": true,
        "onUpdate": false,
        "presentable": false
      }
    ],
    "indexes": [
      "CREATE UNIQUE INDEX idx_api_tokens_hash ON api_tokens (token_hash)",
      "CREATE INDEX idx_api_tokens_user ON api_tokens (user)"
    ],
    "listRule": "@request.auth.id != '' && user = @request.auth.id",
    "viewRule": "@request.auth.id != '' && user = @request.auth.id",
    "createRule": null,
    "updateRule": null,
    "deleteRule": "@request.auth.id != '' && user = @request.auth.id"
  });

  return app.save(apiTokens);
}, (app) => {
  return app.delete(app.findCollectionByNameOrId("api_tokens"));
});
