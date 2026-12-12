export function swatchWidths(count) {
  return Array.from({ length: count }, function (_, index) {
    if (count === 1) {
      return 100;
    }
    return index === 0 ? 50 : 50 / (count - 1);
  });
}

export function themesInDisplayOrder(packs) {
  return [...packs].sort(function (first, second) {
    return Number(first.id === "super-dopagaki") - Number(second.id === "super-dopagaki");
  });
}
