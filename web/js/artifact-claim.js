
const CLAIM_MS = 30 * 60 * 1000;
const CHOOSING_WAIT_MS = 250;

function fromServer(snapshot) {
  return snapshot.metadata?.fromCache === false && !snapshot.metadata.hasPendingWrites;
}

async function readClaims(collection, token) {
  const snapshot = await collection.get();
  if (!fromServer(snapshot)) {
    throw new Error("Regeneration claims are unavailable");
  }
  return snapshot.docs.flatMap(function (doc) {
    const claim = doc.data();
    return claim.token === token && claim.expires_at > Date.now() ? [{ ...claim, id: doc.id }] : [];
  });
}

export async function withRegenerationClaim(db, card, work) {
  const collection = db.collection("cards/" + card.id + "/regenClaims");
  const token = card.regen.token;
  const id = crypto.randomUUID();
  const doc = collection.doc(id);
  const expires_at = Date.now() + CLAIM_MS;
  await doc.set({ token, expires_at, order: 0 });
  try {
    const claims = await readClaims(collection, token);
    const order = Math.max(0, ...claims.map(function (claim) { return claim.order; })) + 1;
    await doc.set({ token, expires_at, order });
    while (Date.now() < expires_at) {
      const competing = (await readClaims(collection, token)).filter(function (claim) {
        return claim.id !== id;
      });
      if (competing.some(function (claim) {
        return claim.order > 0 && (claim.order < order || (claim.order === order && claim.id < id));
      })) {
        return;
      }
      if (competing.every(function (claim) { return claim.order > 0; })) {
        return await work();
      }
      await new Promise(function (resolve) { setTimeout(resolve, CHOOSING_WAIT_MS); });
    }
  } finally {
    await doc.delete().catch(function () {});
  }
}
