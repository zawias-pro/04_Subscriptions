/// <reference path="../pb_data/types.d.ts" />

const guardOwnerUpdate = (collection) => {
  onRecordUpdateRequest((e) => {
    if (e.hasSuperuserAuth()) {
      e.next();
      return;
    }
    const auth = e.auth;
    if (!auth) {
      throw new ForbiddenError("Brak zalogowanego użytkownika.");
    }
    const record = e.record;
    if (!record) {
      throw new ForbiddenError("Nie można zmienić właściciela rekordu.");
    }
    const originalUser = record.original().getString("user");
    const nextUser = record.getString("user");
    if (originalUser !== auth.id || nextUser !== auth.id) {
      throw new ForbiddenError("Nie można zmienić właściciela rekordu.");
    }
    e.next();
  }, collection);
};

guardOwnerUpdate("subscriptions");
guardOwnerUpdate("currency_rates");
guardOwnerUpdate("payments");

onRecordDeleteRequest((e) => {
  const rate = e.record;
  const userId = rate.getString("user");
  const code = rate.getString("code");
  const owner = e.app.findRecordById("users", userId);
  if (owner.getString("base_currency") === code) {
    e.next();
    return;
  }
  const subscriptions = e.app.findRecordsByFilter(
    "subscriptions",
    "user = {:user} && currency = {:currency}",
    "name",
    100,
    0,
    { user: userId, currency: code },
  );
  if (subscriptions.length > 0) {
    const names = subscriptions.map((item) => item.getString("name")).join(", ");
    throw new BadRequestError(`Nie można usunąć kursu ${code}, bo używają go pozycje: ${names}.`);
  }
  e.next();
}, "currency_rates");
