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
    const body = e.requestInfo().body;
    if (body.user && String(body.user) !== auth.id) {
      throw new ForbiddenError("Nie można zmienić właściciela rekordu.");
    }
    const original = e.app.findRecordById(collection, e.record.id);
    if (original.getString("user") !== auth.id) {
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
