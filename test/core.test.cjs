'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildTitle,
  isCirclePage,
  isFilterPage,
  isSoldOutCard,
  cachedEvent,
  circleEventLabel,
  cartStatus,
  cartPresentation,
  needsCartPresentation,
  cartTotal,
  nativeCartButton,
  nativeCartCount,
  nativeCardButton,
  galleryIsOpen,
  readCartItem,
  extractProduct,
  circleVersionGroups,
  buildTitleParts,
  classifyHeaderLabels,
  createAcquisition,
  enablePriceCopy,
  extractNumericPrice,
  filterArchiveProducts,
  formatArchiveCurrency,
  formatFieldButtonText,
  formatJapaneseDate,
  formatUnavailableFieldButtonText,
  getOwnedQuantity,
  getLatestPurchaseDate,
  getSiteDefinition,
  hasBracketedContent,
  inferImageExtension,
  insertIssueDate,
  mergeProductRecords,
  moveFavoriteActions,
  normalizeEventName,
  normalizePurchaseDate,
  normalizeSettings,
  normalizeSpaces,
  saveSettings,
  sanitizeFilename,
  sortArchiveProducts,
  stripBracketedContent,
  summarizePurchaseProducts,
} = require('../melon-archive.user.js');

test('circle filters only run on a Melonbooks circle listing with a numeric ID', () => {
  const base = 'https://www.melonbooks.co.jp';
  assert.ok(isCirclePage(new URL('/circle/index.php?p=2&circle_id=27695', base)));
  for (const path of ['/circle/index.php', '/circle/index.php?circle_id=x',
    '/detail/detail.php?circle_id=27695', 'https://example.org/circle/index.php?circle_id=1']) {
    assert.equal(isCirclePage(new URL(path, base)), false);
  }
});

test('only recognized editions of the same circle and category fold together', () => {
  const book = { owner: '27695', category: '83', available: false, price: 1571 };
  const entries = [
    'minty!', '【メロン専売セット】minty!【B2Wスエードタペストリー】',
    '【メロン専売セット】minty!【メロン限定特典付】【B2Wスエードタペストリー】',
    'minty!【メロン限定特典付】', 'minty!【上巻】', 'minty!【下巻】',
    'NUMBER', 'NUMBER真空セット', '同名', '同名',
  ].map((title, index) => ({ ...book, title, index }));
  entries.push({ ...entries[3], owner: '2' }, { ...entries[3], category: '9' });
  const groups = [...circleVersionGroups(entries).values()];
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].map((x) => x.index), [0, 1, 2, 3]);
});

test('edition ranking prefers an available book, then standard edition, price and page order', () => {
  const entries = ['本', '本【限定版】', '本【特装版】', '本【メロン限定特典付】']
    .map((title, index) => ({ title, index, owner: '1', category: '83',
      available: index !== 0, price: [1500, 5000, 1000, 1000][index] }));
  const rank = () => [...circleVersionGroups(entries).values()][0].map((x) => x.index);
  assert.deepEqual(rank(), [2, 3, 1, 0]);
  entries[0].available = true;
  assert.deepEqual(rank(), [0, 2, 3, 1]);
});

test('circle labels combine normalized event and publication date independently', () => {
  const eventFull = 'コミックマーケット109';
  const publicationDate = '2026-12-30';
  assert.equal(circleEventLabel({ eventFull, publicationDate }), 'C109 · 2026/12/30');
  assert.equal(circleEventLabel({ publicationDate }), '2026/12/30');
  assert.equal(circleEventLabel({ eventFull, publicationDate: '未定' }), 'C109');
  assert.equal(circleEventLabel({}), '');
});

test('circle cache keeps partial data visible while refreshing legacy or expired entries', () => {
  const day = 86400000;
  const legacy = { eventFull: 'C109', checkedAt: 0 };
  const dated = { ...legacy, publicationDate: '2026-12-30' };
  const owned = { titleParts: { event: 'C108' } };
  assert.equal(cachedEvent(null, legacy, day).complete, false);
  assert.equal(circleEventLabel(cachedEvent(null, legacy, day)), 'C109');
  assert.equal(cachedEvent(null, dated, 40 * day).complete, true);
  assert.equal(circleEventLabel(cachedEvent(owned, dated)), 'C108 · 2026/12/30');
  assert.equal(cachedEvent({ ...owned, details: dated }, null).complete, true);
  for (const entry of [{ ...dated, eventFull: '' }, { ...legacy, publicationDate: null },
    { ...legacy, eventFull: '', publicationDate: null }]) {
    assert.equal(cachedEvent(null, entry, 29 * day).complete, true);
    assert.equal(cachedEvent(null, entry, 30 * day).complete, false);
  }
  assert.equal(cachedEvent(null, null).complete, false);
});

test('detached product table reads an event link without using the circle page title', () => {
  const row = { querySelector: (key) => key === 'th' ? { textContent: '初出イベント' } :
    { querySelectorAll: () => [{ textContent: 'コミックマーケット109' }] } };
  const page = { querySelector: () => ({ textContent: 'LILITH' }), querySelectorAll: () => [row] };
  const product = extractProduct({}, page);
  assert.equal(buildTitleParts(product).event, 'C109');
  assert.equal(product.rawTitle, 'LILITH');
});

test('normalizeSpaces handles full-width and repeated whitespace', () => {
  assert.equal(normalizeSpaces('  サークル\u3000名\n  作者  '), 'サークル 名 作者');
});

test('stripBracketedContent removes every full-width bracket segment', () => {
  assert.equal(
    stripBracketedContent('Nosleeve Oblige【メロン限定特典付】【予約】'),
    'Nosleeve Oblige'
  );
});

test('hasBracketedContent requires a paired full-width bracket segment', () => {
  assert.equal(hasBracketedContent('标题【特典】'), true);
  assert.equal(hasBracketedContent('标题【】'), true);
  assert.equal(hasBracketedContent('标题【特典'), false);
  assert.equal(hasBracketedContent('普通标题'), false);
});

test('formatJapaneseDate normalizes supported dates and rejects invalid values', () => {
  assert.equal(formatJapaneseDate('2026/8/6'), '2026年08月06日');
  assert.equal(formatJapaneseDate('2026年08月16日'), '2026年08月16日');
  assert.equal(formatJapaneseDate('2026-02-29'), '');
  assert.equal(formatJapaneseDate('未定'), '');
});

test('extractNumericPrice returns digits only', () => {
  assert.equal(extractNumericPrice('1,100\u00a0'), '1100');
  assert.equal(extractNumericPrice('¥ 12,345（税込）'), '12345');
  assert.equal(extractNumericPrice('価格未定'), '');
});

test('normalizeSettings validates known options and fills defaults', () => {
  assert.deepEqual(
    normalizeSettings({
      includeBracketedContent: false,
      enablePriceCopy: 'no',
      includeGenre: false,
      unknownOption: true,
    }),
    {
      schemaVersion: 3,
      includeBracketedContent: false,
      enablePriceCopy: true,
      showIssueDate: true,
      moveFavoriteActions: true,
      showFieldButtons: true,
      includeEvent: true,
      includeCircle: true,
      includeAuthor: true,
      includeGenre: false,
      enablePurchaseRecords: true,
      copyTitleOnDownload: false,
      imageBackend: 'browser',
      imageScope: 'thumbnail',
    }
  );
});

test('normalizeSettings validates image backend options', () => {
  assert.equal(normalizeSettings({ imageBackend: 'directory' }).imageBackend, 'directory');
  assert.equal(normalizeSettings({ imageScope: 'all' }).imageScope, 'all');
  assert.equal(normalizeSettings({ imageBackend: 'invalid' }).imageBackend, 'browser');
});

test('normalizePurchaseDate accepts day precision only and rejects invalid dates', () => {
  assert.equal(normalizePurchaseDate('2024'), null);
  assert.equal(normalizePurchaseDate('2024/8'), null);
  assert.deepEqual(normalizePurchaseDate('2024-08-17'), {
    value: '2024-08-17',
    precision: 'day',
  });
  assert.equal(normalizePurchaseDate(''), null);
  assert.equal(normalizePurchaseDate('2024-02-30'), null);
});

test('createAcquisition marks only valid default dates and preserves day precision', () => {
  const automatic = createAcquisition({
    id: 'automatic',
    purchaseDate: '2026-08-17',
    purchaseDateIsDefault: true,
    recordedAt: '2026-08-24T00:00:00.000Z',
  });
  assert.deepEqual(automatic, {
    id: 'automatic',
    quantity: 1,
    purchasedOn: { value: '2026-08-17', precision: 'day' },
    purchaseDateIsDefault: true,
    recordedAt: '2026-08-24T00:00:00.000Z',
  });
  assert.equal(createAcquisition({ id: 'blank', purchaseDateIsDefault: true }).purchaseDateIsDefault, false);
  assert.throws(() => createAcquisition({ purchaseDate: '2026-08' }), /YYYY-MM-DD/);
});

test('classifyHeaderLabels preserves categories and separates sales badges', () => {
  assert.deepEqual(
    classifyHeaderLabels(['オリジナル同人誌', '同人', '一般', '発売開始', '専売']),
    {
      headerLabels: ['オリジナル同人誌', '同人', '一般', '発売開始', '専売'],
      productCategory: 'オリジナル同人誌',
      marketCategory: '同人',
      ageLabel: '一般',
      salesBadges: ['発売開始', '専売'],
    }
  );
});

test('purchase quantities are derived from acquisition batches', () => {
  assert.equal(getOwnedQuantity({ acquisitions: [{ quantity: 1 }, { quantity: 2 }] }), 3);
  assert.equal(getOwnedQuantity({ acquisitions: [] }), 0);
});

test('archive helpers filter, sort, and summarize purchased products', () => {
  const products = [
    {
      key: 'melonbooks:1',
      composedTitle: '(C108) [Circle A (Author A)] Alpha (原创)',
      titleParts: { event: 'C108', circle: 'Circle A', author: 'Author A', genre: '原创' },
      classifications: { productCategory: 'オリジナル同人誌' },
      acquisitions: [
        { quantity: 1, purchasedOn: { value: '2026-08-17', precision: 'day' } },
        { quantity: 2, purchasedOn: { value: '2026-08-20', precision: 'day' } },
      ],
      details: { listedPrice: 1100, publicationDate: '2026-08-16' },
      userTags: ['收藏'],
      officialTags: ['夏'],
      note: '现场购入',
      images: [
        { hash: 'same-cover', storageBackend: 'browser', storageStatus: 'stored', byteSize: 100 },
      ],
      recordedAt: '2026-08-21T00:00:00Z',
    },
    {
      key: 'melonbooks:2',
      composedTitle: '(C107) [Circle B] Beta',
      titleParts: { event: 'C107', circle: 'Circle B', genre: 'ホロライブ' },
      acquisitions: [{ quantity: 1, purchasedOn: null }],
      details: { listedPrice: 500 },
      note: '',
      images: [
        { hash: 'same-cover', storageBackend: 'browser', storageStatus: 'stored', byteSize: 100 },
      ],
      recordedAt: '2026-08-19T00:00:00Z',
    },
    { key: 'melonbooks:3', composedTitle: 'Not owned', acquisitions: [] },
  ];

  assert.equal(getLatestPurchaseDate(products[0]), '2026-08-20');
  assert.deepEqual(filterArchiveProducts(products, { query: 'author a' }).map(({ key }) => key), [
    'melonbooks:1',
  ]);
  assert.deepEqual(
    filterArchiveProducts(products, {
      event: 'C108',
      category: '原创',
      dateFrom: '2026-08-18',
      note: 'yes',
      image: 'stored',
    }).map(({ key }) => key),
    ['melonbooks:1']
  );
  assert.deepEqual(sortArchiveProducts(products.slice(0, 2), 'quantity-desc').map(({ key }) => key), [
    'melonbooks:1',
    'melonbooks:2',
  ]);
  assert.deepEqual(summarizePurchaseProducts(products), {
    productCount: 2,
    ownedQuantity: 4,
    listedValue: 3800,
    imageCount: 1,
    imageBytes: 100,
  });
  assert.equal(formatArchiveCurrency(3800), '¥3,800');
});

test('mergeProductRecords combines acquisition ids and user tags', () => {
  const merged = mergeProductRecords(
    {
      key: 'melonbooks:1',
      updatedAt: '2026-08-20T00:00:00Z',
      acquisitions: [{ id: 'a', quantity: 1 }],
      officialTags: ['标签A'],
      userTags: ['自定义A'],
      images: [{ sourceUrl: 'old' }],
    },
    {
      key: 'melonbooks:1',
      updatedAt: '2026-08-21T00:00:00Z',
      acquisitions: [{ id: 'b', quantity: 2 }],
      officialTags: ['标签A', '标签B'],
      userTags: ['自定义B'],
      images: [],
    }
  );
  assert.deepEqual(merged.acquisitions.map(({ id }) => id), ['a', 'b']);
  assert.deepEqual(merged.officialTags, ['标签A', '标签B']);
  assert.deepEqual(merged.userTags, ['自定义A', '自定义B']);
  assert.deepEqual(merged.images, [{ sourceUrl: 'old' }]);
});

test('saveSettings removes defaults and persists a normalized custom configuration', (t) => {
  const originalDeleteValue = global.GM_deleteValue;
  const originalSetValue = global.GM_setValue;
  t.after(() => {
    if (originalDeleteValue === undefined) delete global.GM_deleteValue;
    else global.GM_deleteValue = originalDeleteValue;
    if (originalSetValue === undefined) delete global.GM_setValue;
    else global.GM_setValue = originalSetValue;
  });

  const deleted = [];
  const saved = [];
  global.GM_deleteValue = (key) => deleted.push(key);
  global.GM_setValue = (key, value) => saved.push([key, value]);

  saveSettings({});
  const custom = saveSettings({ showIssueDate: false, unknownOption: true });

  assert.deepEqual(deleted, ['settings']);
  assert.equal(saved.length, 1);
  assert.equal(saved[0][0], 'settings');
  assert.deepEqual(saved[0][1], custom);
  assert.equal(custom.showIssueDate, false);
  assert.equal(Object.hasOwn(custom, 'unknownOption'), false);
});

test('sanitizeFilename replaces unsafe characters and protects reserved names', () => {
  assert.equal(sanitizeFilename('A/B: C?'), 'A／B： C？');
  assert.equal(sanitizeFilename('CON'), '_CON');
  assert.equal(sanitizeFilename('...'), 'cover');
});

test('sanitizeFilename truncates by Unicode code point', () => {
  assert.equal(sanitizeFilename('本📕タイトル', 3), '本📕タ');
});

test('normalizeEventName shortens known events and removes dates', () => {
  assert.equal(normalizeEventName('コミックマーケット 106 2026/08/16'), 'C106');
  assert.equal(normalizeEventName('博麗神社 例大祭(第23回)'), '例大祭23');
  assert.equal(normalizeEventName('こみっくトレジャー 48'), 'こみトレ48');
});

test('buildTitle produces the archive title format', () => {
  assert.equal(
    buildTitle({
      rawTitle: '新刊タイトル',
      info: {
        サークル名: 'テスト会 (作品数:12)',
        作家名: '作者A',
        イベント: 'コミックマーケット106 2026/08/16',
        ジャンル: 'オリジナル',
      },
    }),
    '(C106) [テスト会 (作者A)] 新刊タイトル (オリジナル)'
  );
});

test('buildTitle includes full-width bracket content by default and can hide it', () => {
  const product = {
    rawTitle: 'Nosleeve Oblige【メロン限定特典付】',
    info: {
      サークル名: 'Lunaberry (作品数:36)',
      作家名: 'nana',
      ジャンル: 'オリジナル',
      イベント: 'コミックマーケット108',
    },
  };

  assert.equal(
    buildTitle(product),
    '(C108) [Lunaberry (nana)] Nosleeve Oblige【メロン限定特典付】 (オリジナル)'
  );
  assert.equal(
    buildTitle(product, { includeBracketedContent: false }),
    '(C108) [Lunaberry (nana)] Nosleeve Oblige (オリジナル)'
  );
});

test('buildTitle supports configurable optional fields while always retaining the title', () => {
  const product = {
    rawTitle: 'Nosleeve Oblige',
    info: {
      サークル名: 'Lunaberry',
      作家名: 'nana',
      ジャンル: 'オリジナル',
      イベント: 'コミックマーケット108',
    },
  };

  assert.equal(
    buildTitle(product, { includeEvent: false, includeAuthor: false, includeGenre: false }),
    '[Lunaberry] Nosleeve Oblige'
  );
  assert.equal(
    buildTitle(product, { includeCircle: false }),
    '(C108) [nana] Nosleeve Oblige (オリジナル)'
  );
  assert.equal(
    buildTitle(product, {
      includeEvent: false,
      includeCircle: false,
      includeAuthor: false,
      includeGenre: false,
    }),
    'Nosleeve Oblige'
  );
});

test('buildTitleParts returns normalized independently copyable fields', () => {
  assert.deepEqual(
    buildTitleParts({
      rawTitle: 'Nosleeve Oblige【メロン限定特典付】',
      info: {
        サークル名: 'Lunaberry (作品数:36)',
        作家名: 'nana',
        ジャンル: 'オリジナル',
        イベント: 'コミックマーケット108',
      },
    }),
    {
      event: 'C108',
      circle: 'Lunaberry',
      author: 'nana',
      title: 'Nosleeve Oblige【メロン限定特典付】',
      genre: 'オリジナル',
    }
  );
});

test('formatFieldButtonText keeps the complete normalized value', () => {
  assert.equal(formatFieldButtonText(' 标题 ', ' 很长的\u3000标题 '), '标题：很长的 标题');
});

test('formatUnavailableFieldButtonText identifies the missing field', () => {
  assert.equal(formatUnavailableFieldButtonText(' 作者 '), '无作者信息');
  assert.equal(formatUnavailableFieldButtonText('展会'), '无展会信息');
});

test('buildTitle preserves the intentional blank author placeholder', () => {
  assert.equal(
    buildTitle({ rawTitle: 'タイトル', info: { サークル: 'サークルのみ' } }),
    '[サークルのみ ()] タイトル'
  );
});

test('buildTitle supports author-only products', () => {
  assert.equal(
    buildTitle({ rawTitle: 'タイトル', info: { 作者: '作者のみ' } }),
    '[作者のみ] タイトル'
  );
});

test('getSiteDefinition accepts supported product URLs only', () => {
  const site = getSiteDefinition(
    'https://www.melonbooks.co.jp/products/detail.php?product_id=123'
  );
  assert.equal(site?.titleSelector, '.page-header');
  assert.equal(site?.releaseDateSelector, '.item-metas-wrap .product-info__release-date');
  assert.equal(site?.priceSelector, '.item-metas-wrap .item-meta3 .price--value');
  assert.equal(site?.fieldPanelSelector, '.item-metas-wrap .item-meta3');
  assert.equal(site?.favoriteGroupSelector, '.item-metas-wrap .item-favorite');
  assert.equal(site?.deliveryTitleSelector, '.item-metas-wrap .delivery-accordion__title');
  assert.equal(getSiteDefinition('https://example.com/detail/detail.php?product_id=123'), null);
  assert.equal(getSiteDefinition('https://www.melonbooks.co.jp/products/detail.php'), null);
  assert.equal(getSiteDefinition('https://www.melonbooks.co.jp/'), null);
  assert.equal(getSiteDefinition('not a URL'), null);
});

test('enablePriceCopy copies the current main price with mouse and keyboard', (t) => {
  const originalDocument = global.document;
  const originalClipboard = global.GM_setClipboard;
  t.after(() => {
    if (originalDocument === undefined) delete global.document;
    else global.document = originalDocument;
    if (originalClipboard === undefined) delete global.GM_setClipboard;
    else global.GM_setClipboard = originalClipboard;
  });

  const listeners = {};
  const attributes = {};
  const addedClasses = [];
  const priceElement = {
    textContent: '1,100\u00a0',
    dataset: {},
    classList: { add: (name) => addedClasses.push(name) },
    setAttribute: (name, value) => {
      attributes[name] = value;
    },
    addEventListener: (name, listener) => {
      listeners[name] = listener;
    },
  };
  const copied = [];
  global.document = { querySelector: () => priceElement };
  global.GM_setClipboard = (value, type) => copied.push([value, type]);

  const site = getSiteDefinition(
    'https://www.melonbooks.co.jp/products/detail.php?product_id=123'
  );
  assert.equal(enablePriceCopy(site), true);
  assert.equal(priceElement.tabIndex, 0);
  assert.equal(attributes.role, 'button');
  assert.deepEqual(addedClasses, ['melon-archive-price-copy']);

  listeners.click();
  priceElement.textContent = '2,200';
  let prevented = false;
  listeners.keydown({ key: 'Enter', preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(copied, [['1100', 'text'], ['2200', 'text']]);
  assert.equal(enablePriceCopy(site), false);
});

test('insertIssueDate places the normalized issue date above the release date', (t) => {
  const originalDocument = global.document;
  t.after(() => {
    if (originalDocument === undefined) delete global.document;
    else global.document = originalDocument;
  });

  let insertedNode = null;
  const releaseDateElement = {
    className: 'product-info__release-date',
    before(node) {
      insertedNode = node;
    },
  };
  global.document = {
    getElementById: () => null,
    querySelector: () => releaseDateElement,
    createElement: () => ({}),
  };

  const site = getSiteDefinition(
    'https://www.melonbooks.co.jp/products/detail.php?product_id=123'
  );
  assert.equal(insertIssueDate(site, { 発行日: '2026/08/16' }), true);
  assert.deepEqual(insertedNode, {
    id: 'melon-archive-issue-date',
    className: 'product-info__release-date',
    textContent: '発行日：2026年08月16日',
  });
});

test('moveFavoriteActions preserves and moves the original action group', (t) => {
  const originalDocument = global.document;
  t.after(() => {
    if (originalDocument === undefined) delete global.document;
    else global.document = originalDocument;
  });

  const favoriteGroup = {};
  let movedNode = null;
  const deliveryGroup = {
    before(node) {
      movedNode = node;
    },
  };
  const favoriteButtons = [
    {
      textContent: 'お気に入り\nサークルに追加',
      closest: () => favoriteGroup,
    },
    {
      textContent: 'ほしいもの\nリストに追加',
      closest: () => favoriteGroup,
    },
  ];
  const deliveryTitle = {
    textContent: '配送方法',
    closest: () => deliveryGroup,
  };

  const site = getSiteDefinition(
    'https://www.melonbooks.co.jp/detail/detail.php?product_id=123'
  );
  global.document = {
    querySelectorAll(selector) {
      if (selector === site.favoriteActionSelector) return favoriteButtons;
      if (selector === site.deliveryTitleSelector) return [deliveryTitle];
      return [];
    },
  };

  assert.equal(moveFavoriteActions(site), true);
  assert.equal(movedNode, favoriteGroup);
});

test('inferImageExtension prioritizes MIME type and falls back to URL', () => {
  assert.equal(inferImageExtension('image/webp', 'https://example.com/cover.jpg'), 'webp');
  assert.equal(inferImageExtension('', 'https://example.com/cover.png?size=large'), 'png');
  assert.equal(inferImageExtension('', 'https://example.com/image'), 'jpg');
});

test('cart uses online inventory, prioritizing sold out over preorder and ordinary add buttons', () => {
  for (const text of ['在庫なし', '品切れ', '予約受付終了', '完売', '在庫切れ']) {
    assert.equal(cartStatus(text, 'カートに入れる', '予約商品'), 'sold');
  }
  assert.equal(cartStatus('好評受付中', 'カートに入れる'), 'reserve');
  assert.equal(cartStatus('在庫あり', '予約する'), 'reserve');
  assert.equal(cartStatus('残りわずか', 'カートに入れる'), 'stock');
  assert.equal(cartStatus('', '店舗在庫を探す'), 'unknown');
});

test('cart extracts the tax-inclusive price and preserves the product ID across detail paths', () => {
  const page = {
    querySelector: (selector) => {
      if (selector.includes('price--value')) return { textContent: '1,100\u00a0' };
      if (selector.includes('inventory-status__text')) return { textContent: '在庫あり' };
      return null;
    },
    querySelectorAll: () => [],
  };
  for (const path of ['/detail/detail.php', '/products/detail.php']) {
    const url = new URL('https://www.melonbooks.co.jp' + path + '?product_id=3793272');
    assert.deepEqual(readCartItem(page, url, '本'), { id: '3793272', path, title: '本', status: 'stock', price: 1100 });
  }
});

test('cart totals include sold out items without misrepresenting unavailable prices as free', () => {
  const items = [{ price: 1100, status: 'stock' }, { price: 770, status: 'sold' }, { price: 2200, status: 'reserve' }];
  assert.equal(cartTotal(items), '¥4,070');
  assert.equal(cartTotal([...items, { price: null }]), '¥4,070 + 1件待确认');
  assert.equal(cartTotal([{ price: null }]), '价格待确认');
  assert.equal(cartTotal([]), '¥0');
});

test('native cart only accepts ordinary add buttons in the product POST form', () => {
  const url = new URL('https://www.melonbooks.co.jp/detail/detail.php?product_id=3793272');
  let action = '/detail/detail.php?';
  const form = { method: 'post', getAttribute: () => action, querySelector: () => button };
  const button = { form, value: ' カートに入れる', closest: () => null, hasAttribute: () => false };
  assert.equal(nativeCartButton(form, url), button);
  for (action of ['/bulk/bulk_purchase_detail.php', '/detail/detail.php?product_id=2', 'https://example.com/detail/detail.php']) {
    assert.equal(nativeCartButton(form, url), null);
  }
  action = '/detail/detail.php';
  button.value = ' 今すぐ購入';
  assert.equal(nativeCartButton(form, url), null);
  button.value = 'カートに入れる';
  button.closest = () => ({ id: 'oneclick-item-cart' });
  assert.equal(nativeCartButton(form, url), null);
});

test('cart byline follows archive formatting without duplicating the title or genre', () => {
  const url = new URL('https://www.melonbooks.co.jp/detail/detail.php?product_id=1');
  const product = { rawTitle: 'タイトル', info: { イベント: 'コミックマーケット109',
    サークル名: '社団 (作品数：2)', 作家名: '著者', ジャンル: 'オリジナル' } };
  const page = { querySelector: (selector) => selector.startsWith('meta')
    ? { getAttribute: () => '/cover.jpg' } : null };
  assert.deepEqual(cartPresentation(page, url, product), {
    byline: '(C109) [社団 (著者)]', cover: 'https://www.melonbooks.co.jp/cover.jpg',
  });
  const fallback = { querySelector: (selector) => ({ getAttribute: (name) =>
    selector.startsWith('meta') ? 'javascript:void(0)' : name === 'data-src' ? '/fallback.jpg' : null }) };
  assert.deepEqual(cartPresentation(fallback, url, { info: {} }), {
    byline: '', cover: 'https://www.melonbooks.co.jp/fallback.jpg',
  });
});

test('cart prefers the displayed cover and repairs legacy sharing notices without rewriting URLs', () => {
  const url = new URL('https://www.melonbooks.co.jp/detail/detail.php?product_id=4018940');
  const cover = 'https://melonbooks.akamaized.net/user_data/packages/resize_image.php?image=212001637269.jpg';
  const notice = cover + '&width=300&width=300&c=1';
  const page = (src, href, share) => ({
    querySelector: (selector) => selector.startsWith('meta') ? { getAttribute: () => share } : {
      getAttribute: (key) => key === 'src' ? src : null,
      closest: () => ({ getAttribute: () => href }),
    },
  });
  assert.equal(cartPresentation(page(cover, null, notice), url, {}).cover, cover);
  assert.equal(cartPresentation(page(cover, null, '/share.jpg'), url, {}).cover, cover);
  assert.equal(cartPresentation(page(null, cover, notice), url, {}).cover, cover);
  assert.equal(cartPresentation(page(null, null, notice), url, {}).cover, null);
  assert.equal(needsCartPresentation({ byline: 'A', cover: notice }), true);
  assert.equal(needsCartPresentation({ byline: 'A', cover }), false);
  assert.equal(needsCartPresentation({ byline: '', cover: cover + '&c=0' }), false);
});

test('gallery visibility respects direct PhotoSwipe links, open DOM and normal anchors', () => {
  const page = { querySelector: () => null };
  assert.equal(galleryIsOpen('#&gid=null&pid=1', page), true);
  assert.equal(galleryIsOpen('#pid=2&gid=1', page), true);
  assert.equal(galleryIsOpen('#cart_anchor', page), false);
  assert.equal(galleryIsOpen('', { querySelector: () => ({}) }), true);
  assert.equal(galleryIsOpen('', page), false);
});

test('empty cart label means zero but an absent label is not evidence', () => {
  const count = (textContent) => nativeCartCount({ querySelector: () => ({ textContent }) });
  assert.equal(count('  '), 0);
  assert.equal(count('1'), 1);
  assert.equal(count('---'), null);
  assert.equal(nativeCartCount({ querySelector: () => null }), null);
});

test('native recommendation actions require an exact product, variant, status and single unit', () => {
  const attrs = { 'data-product_id': '4019029', 'data-product_class_id': '2644346' };
  const item = { id: '4019029', status: 'reserve' };
  const link = {
    href: 'https://www.melonbooks.co.jp/detail/detail.php?product_id=4019029',
    getAttribute: (key) => attrs[key], classList: { contains: (name) => name === 'reserve' },
    textContent: '予約',
  };
  const page = { querySelectorAll: () => [link] };
  assert.equal(nativeCardButton(page, item, '2644346'), link);
  assert.equal(nativeCardButton(page, item, '2644347'), null);
  assert.equal(nativeCardButton(page, item, undefined), null);
  item.status = 'stock';
  assert.equal(nativeCardButton(page, item, '2644346'), null);
  link.classList.contains = (name) => name === 'cart';
  link.textContent = ' カート';
  attrs['data-quantity'] = '1';
  assert.equal(nativeCardButton(page, item, '2644346'), link);
  attrs['data-quantity'] = '2';
  assert.equal(nativeCardButton(page, item, '2644346'), null);
  attrs['data-quantity'] = '1';
  link.href = 'https://www.melonbooks.co.jp/detail/detail.php?product_id=999';
  assert.equal(nativeCardButton(page, item, '2644346'), null);
});

test('search results and valid circle pages share the quick filters', () => {
  const matches = (path) => isFilterPage(new URL(path, 'https://www.melonbooks.co.jp'));
  assert.ok(matches('/search/search.php?mode=search&name=abc&p=2'));
  assert.ok(matches('/circle/index.php?circle_id=27695'));
  assert.equal(matches('/circle/index.php'), false);
  assert.equal(matches('/search/search.php.bak'), false);
  assert.equal(matches('https://example.org/search/search.php'), false);
});

test('sold-out filtering uses inventory messages, not missing purchase controls', () => {
  const matches = (texts, resale = false) => isSoldOutCard({
    querySelector: () => resale ? {} : null,
    querySelectorAll: () => texts.map((textContent) => ({ textContent })),
  });
  assert.ok(matches(['売り切れ', '※こちらは通販在庫です。']));
  assert.ok(matches([], true));
  assert.ok(matches(['再販希望']));
  assert.equal(matches(['特典', 'サンプル カート']), false);
  assert.equal(matches(['予約', '好評受付中']), false);
  assert.equal(matches(['※こちらは通販在庫です。']), false);
  assert.equal(matches([]), false);
});
