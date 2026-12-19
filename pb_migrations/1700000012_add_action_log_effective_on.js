/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const actionLog = app.findCollectionByNameOrId("action_log");
  if (!actionLog.fields.getByName("effective_on")) {
    actionLog.fields.add(new DateField({
      id: "date_action_log_effective_on",
      name: "effective_on",
      required: false,
      presentable: false,
      hidden: false,
    }));
  }
  actionLog.updateRule = "@request.auth.id != '' && user = @request.auth.id";
  return app.save(actionLog);
}, (app) => {
  const actionLog = app.findCollectionByNameOrId("action_log");
  actionLog.updateRule = null;
  if (actionLog.fields.getByName("effective_on")) {
    actionLog.fields.removeByName("effective_on");
  }
  return app.save(actionLog);
});
