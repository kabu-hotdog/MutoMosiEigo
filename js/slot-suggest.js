// 設定示唆（AT 終了画面・トロフィー）。何にも依存しない。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlotSuggest = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  function wpick(items, rng) {
    var t = 0, i, r;
    for (i = 0; i < items.length; i++) t += items[i][1];
    r = rng() * t;
    for (i = 0; i < items.length; i++) { r -= items[i][1]; if (r < 0) return items[i][0]; }
    return items[items.length - 1][0];
  }

  // AT 終了画面。設定に合わないものは出さない
  function endScreen(setting, rng) {
    var odd = setting % 2 === 1;
    var items = [['default', 70], ['odd', odd ? 12 : 6], ['even', odd ? 6 : 12]];
    if (setting >= 2) items.push(['ge2', 5]);
    if (setting >= 4) items.push(['gold', 2]);
    if (setting >= 6) items.push(['rainbow', 1]);
    return wpick(items, rng);
  }

  // トロフィー。設定1は出ない。7.5% で出し、色はその設定で許されるものだけから選ぶ
  function trophy(setting, rng) {
    if (setting <= 1) return null;
    if (rng() >= 0.075) return null;
    var tbl = [['bronze', 50, 2], ['silver', 25, 3], ['gold', 15, 4], ['kirin', 7, 5], ['rainbow', 3, 6]];
    var items = tbl.filter(function (x) { return setting >= x[2]; }).map(function (x) { return [x[0], x[1]]; });
    return wpick(items, rng);
  }

  return { endScreen: endScreen, trophy: trophy };
});
