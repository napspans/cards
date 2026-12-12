export let updateDeck;
export let updateNotice;

export function registerDeckUpdates(renderDeck, renderNotice) {
  updateDeck = renderDeck;
  updateNotice = renderNotice;
}
