// ==UserScript==
// @name         Melon Archive
// @namespace    https://github.com/uyuni-saline
// @version      2.12.1
// @description  在Melonbooks同人商品页生成规范标题、归档图片并管理私人购买记录。
// @author       Saline
// @homepageURL  https://github.com/uyuni-saline/melon-archive
// @supportURL   https://github.com/uyuni-saline/melon-archive/issues
// @updateURL    https://raw.githubusercontent.com/uyuni-saline/melon-archive/main/melon-archive.user.js
// @downloadURL  https://raw.githubusercontent.com/uyuni-saline/melon-archive/main/melon-archive.user.js
// @match        https://www.melonbooks.co.jp/detail/detail.php*
// @match        https://www.melonbooks.co.jp/products/detail.php*
// @match        https://www.melonbooks.co.jp/circle/index.php*
// @match        https://www.melonbooks.co.jp/search/search.php*
// @match        https://www.melonbooks.co.jp/clipboard/*
// @connect      *
// @grant        GM_addStyle
// @grant        GM_deleteValue
// @grant        GM_getValue
// @grant        GM_listValues
// @grant        GM_notification
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @run-at       document-idle
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  const SCRIPT_LABEL = 'Melon Archive';
  const UI_ID = 'melon-archive-actions';
  const FIELD_PANEL_ID = 'melon-archive-fields';
  const ISSUE_DATE_ID = 'melon-archive-issue-date';
  const SETTINGS_MODAL_ID = 'melon-archive-settings-host';
  const PURCHASE_MODAL_ID = 'melon-archive-purchase-host';
  const ARCHIVE_BROWSER_ID = 'melon-archive-browser-host';
  const ARCHIVE_CHANGED_EVENT = 'melon-archive-record-changed';
  const SETTINGS_STORAGE_KEY = 'settings';
  const SETTINGS_SCHEMA_VERSION = 3;
  const ARCHIVE_SCHEMA_VERSION = 1;
  const DATABASE_NAME = 'melon-archive';
  const DATABASE_VERSION = 2;
  const SHOW_EVENTS_KEY = 'circleShowEvents';
  const NO_EVENT_TTL = 30 * 86400_000;
  const DIRECTORY_HANDLE_KEY = 'archive-directory';
  const NOW_PRINTING_PATTERN = /(?:now[_-]?printing|image=(?:&|$))/iu;
  const AUTHOR_PLACEHOLDER = true;
  const ELEMENT_WAIT_TIMEOUT_MS = 12_000;
  const DOWNLOAD_TIMEOUT_MS = 30_000;
  const ARCHIVE_PAGE_SIZE = 50;

  const DEFAULT_SETTINGS = Object.freeze({
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    includeBracketedContent: true,
    enablePriceCopy: true,
    showIssueDate: true,
    moveFavoriteActions: true,
    showFieldButtons: true,
    includeEvent: true,
    includeCircle: true,
    includeAuthor: true,
    includeGenre: true,
    enablePurchaseRecords: true,
    copyTitleOnDownload: false,
    imageBackend: 'browser',
    imageScope: 'thumbnail',
  });

  const SETTINGS_BOOLEAN_KEYS = Object.freeze([
    'includeBracketedContent',
    'enablePriceCopy',
    'showIssueDate',
    'moveFavoriteActions',
    'showFieldButtons',
    'includeEvent',
    'includeCircle',
    'includeAuthor',
    'includeGenre',
    'enablePurchaseRecords',
    'copyTitleOnDownload',
  ]);

  const SETTINGS_ENUMS = Object.freeze({
    imageBackend: Object.freeze(['browser', 'directory']),
    imageScope: Object.freeze(['thumbnail', 'cover', 'all']),
  });

  const SITE_DEFINITION = Object.freeze({
    hostnames: ['www.melonbooks.co.jp'],
    paths: ['/detail/detail.php', '/products/detail.php'],
    searchPath: '/search/search.php',
    soldState: '.item-meta .item-state, .item-meta .search-item-detail-btn-list',
    resaleRequest: '.item-meta .resale_request',
    circlePath: '/circle/index.php',
    circleList: '#contents .search-page .item-list > ul',
    searchList: '#contents .item-list > ul:not(.rt-recommend)',
    circleTitle: '.item-meta .product_title',
    circleCategory: '.item-meta .ancillary_info a[href*="/ebook/list.php"]',
    circleBook: '.item-meta .ancillary_info a[href*="/book/list.php"]',
    circleOwner: '.item-meta .ancillary_info a[href*="/circle/index.php"]',
    circleCart: '.item-meta .to_cart.cart',
    circlePrice: '.item-meta .item-price',
    circleEventCategory: '.item-meta .ancillary_info a[href*="/book/list.php"], .item-meta .ancillary_info a[href*="/ebook/list.php"]',
    anchorSelector: '.page-header',
    titleSelector: '.page-header',
    rowSelector: '.item-detail .table-wrapper tr',
    releaseDateSelector: '.item-metas-wrap .product-info__release-date',
    previewRoot: '.pswp',
    galleryOpen: '.pswp.pswp--open, .pswp[aria-hidden="false"]',
    cardAction: 'a.to_cart:is(.cart,.reserve)[data-product_id][data-product_class_id]',
    cartCount: '.g-nav-cart .cart-label',
    clipboardBody: '#contents .my-page',
    clipboardRecommendations: '#rt_rwd_cart_auto1',
    clipboardHeading: 'h3.section-find',
    clipboardSection: '.main-section',
    cartHeader: '#g-header, .g-header_nav_primary, .g-nav-cart, .header_belt_penetration',
    cartCover: '.item-img .slider figure:not(.slick-cloned) img, .main_image img, .item-main img',
    cartContent: '#contents',
    cartReserve: '.btn-cart-reserve:not(#oneclick-item-cart)',
    cartColors: { stock: '#FFC541', reserve: '#40DAE2', sold: '#FFBABA', unknown: '#EDEADA' },
    cartStock: '.item-metas-wrap .product-info__inventory-status__text',
    cartNotes: '.item-header .item-notes, .item-meta3 .rank-labels, .product-info__release-info',
    cartForm: 'form#form_product',
    cartSubmit: ':is(.btn-cart,.btn-cart-reserve):not(#oneclick-item-cart) input[type="submit"]',
    priceSelector: '.item-metas-wrap .item-meta3 .price--value',
    fieldPanelSelector: '.item-metas-wrap .item-meta3',
    favoriteActionSelector: '.item-metas-wrap .fav-button',
    favoriteGroupSelector: '.item-metas-wrap .item-favorite',
    deliveryTitleSelector: '.item-metas-wrap .delivery-accordion__title',
    deliveryGroupSelector: '.item-metas-wrap .accordion-group',
    copyButtonColor: '#56C0CA',
    downloadButtonColor: '#F6BD57',
    purchaseButtonColor: '#77B785',
    actionTextColor: '#1f1f1f',
    fieldButtonColor: '#EDEADA',
    fieldButtonTextColor: '#00A667',
    unavailableFieldButtonColor: '#F4F3EF',
    unavailableFieldButtonTextColor: '#8A8A8A',
    coverSelectors: ['.main_image img', '.item-main img'],
    gallerySelectors: ['.slider.my-gallery img', '.main_image img', '.item-main img'],
    bonusImageSelectors: ['.item-detail.item-priv img'],
  });

  const FIELD_COPY_BUTTONS = Object.freeze([
    { key: 'event', label: '展会' },
    { key: 'circle', label: '社团' },
    { key: 'author', label: '作者' },
    { key: 'title', label: '标题' },
    { key: 'genre', label: '分类' },
  ]);

  const FAVORITE_ACTION_TEXTS = Object.freeze([
    'お気に入りサークルに追加',
    'ほしいものリストに追加',
  ]);

  const INVALID_FILENAME_CHARS = Object.freeze({
    ':': '：',
    '?': '？',
    '*': '＊',
    '"': '＂',
    '<': '＜',
    '>': '＞',
    '|': '｜',
    '/': '／',
    '\\': '＼',
  });

  const MIME_EXTENSIONS = Object.freeze({
    'image/avif': 'avif',
    'image/gif': 'gif',
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
  });

  const STYLES = `
#${UI_ID} {
  --melon-archive-copy-color: #56C0CA;
  --melon-archive-download-color: #F6BD57;
  --melon-archive-purchase-color: #77B785;
  --melon-archive-action-text: #1f1f1f;
  display: block;
  margin: 4px 0 8px;
}

#${UI_ID} .melon-archive-option {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 35px;
  box-sizing: border-box;
  margin: 0;
  border: 1px solid #d8d8d8;
  border-radius: 3px;
  padding: 0 12px;
  color: #444;
  background: #f7f7f7;
  font: 600 12px/1.35 "Microsoft YaHei", "Yu Gothic", Helvetica, Arial, sans-serif;
  cursor: pointer;
  user-select: none;
}

#${UI_ID} .melon-archive-option input {
  width: 14px;
  height: 14px;
  margin: 0;
  accent-color: var(--melon-archive-copy-color);
}

#${UI_ID} .melon-archive-buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.melon-archive-button {
  appearance: none;
  width: auto;
  max-width: 100%;
  box-sizing: border-box;
  border: 0;
  border-radius: 3px;
  padding: 9px 14px;
  font: 600 12px/1.35 "Microsoft YaHei", "Yu Gothic", Helvetica, Arial, sans-serif;
  text-align: center;
  cursor: pointer;
}

.melon-archive-button--copy {
  color: var(--melon-archive-action-text);
  background: var(--melon-archive-copy-color);
}

.melon-archive-button--download {
  color: var(--melon-archive-action-text);
  background: var(--melon-archive-download-color);
}

.melon-archive-button--purchase {
  color: var(--melon-archive-action-text);
  background: var(--melon-archive-purchase-color);
}

.melon-archive-button--purchase-edit {
  width: 35px;
  height: 35px;
  padding: 0;
  border: 1px solid #cfcfcf;
  color: #444;
  background: #f7f7f7;
  font-size: 16px;
}

.melon-archive-button--purchase-edit[hidden] {
  display: none;
}

.melon-archive-button:hover {
  filter: brightness(.94);
}

.melon-archive-button:focus-visible,
#${UI_ID} .melon-archive-option:has(input:focus-visible) {
  outline: 2px solid #1967d2;
  outline-offset: 2px;
}

.melon-archive-button:disabled,
.melon-archive-button.is-busy {
  opacity: .62;
  cursor: wait;
}

.melon-archive-button.is-done {
  filter: saturate(.78);
}

.melon-archive-button--purchase.is-done {
  color: #555;
  background: #ddd;
}

.melon-archive-price-copy {
  border-radius: 2px;
  cursor: copy;
  transition: background-color .15s ease, opacity .15s ease;
}

.melon-archive-price-copy:hover {
  background: rgba(86, 192, 202, .16);
}

.melon-archive-price-copy:active {
  opacity: .65;
}

.melon-archive-price-copy:focus-visible {
  outline: 2px solid #1967d2;
  outline-offset: 2px;
}

.melon-archive-has-fields {
  display: flow-root;
}

#${FIELD_PANEL_ID} {
  --melon-archive-field-color: #EDEADA;
  --melon-archive-field-text: #00A667;
  --melon-archive-field-unavailable-color: #F4F3EF;
  --melon-archive-field-unavailable-text: #8A8A8A;
  float: right;
  clear: right;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 240px;
  margin: 0 0 16px 20px;
}

#${FIELD_PANEL_ID} .melon-archive-button--field {
  display: block;
  width: 240px;
  height: 34px;
  max-width: 100%;
  border: 1px solid #bebbae;
  border-radius: 0;
  padding: 0 10px;
  color: var(--melon-archive-field-text);
  background: var(--melon-archive-field-color);
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

#${FIELD_PANEL_ID} .melon-archive-button--field.is-unavailable,
#${FIELD_PANEL_ID} .melon-archive-button--field.is-unavailable:disabled {
  border-color: #d8d5ca;
  color: var(--melon-archive-field-unavailable-text);
  background: var(--melon-archive-field-unavailable-color);
  opacity: 1;
  cursor: not-allowed;
  filter: none;
}

#${FIELD_PANEL_ID}.melon-archive-fields--fallback {
  float: none;
  clear: both;
  margin: 8px 0 0;
}

@media screen and (max-width: 979px) {
  #${FIELD_PANEL_ID} {
    float: none;
    clear: both;
    margin: 0 0 16px;
  }
}
`;

  const SETTINGS_STYLES = `
:host {
  all: initial;
  position: fixed;
  inset: 0;
  z-index: 2147483647;
}

* {
  box-sizing: border-box;
}

.backdrop {
  position: fixed;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 20px;
  color: #222;
  background: rgba(0, 0, 0, .48);
  font: 14px/1.55 "Microsoft YaHei", "Yu Gothic", Helvetica, Arial, sans-serif;
}

.dialog {
  width: min(520px, 100%);
  max-height: calc(100vh - 40px);
  overflow: auto;
  border: 1px solid #d8d8d8;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 18px 48px rgba(0, 0, 0, .28);
}

.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  border-bottom: 1px solid #e6e6e6;
  padding: 16px 18px;
}

.header h2 {
  margin: 0;
  font-size: 18px;
  line-height: 1.3;
}

.close {
  appearance: none;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 4px;
  color: #555;
  background: transparent;
  font-size: 22px;
  cursor: pointer;
}

.close:hover {
  background: #f1f1f1;
}

.body {
  display: grid;
  gap: 14px;
  padding: 18px;
}

.field {
  display: grid;
  gap: 5px;
}

.field > span {
  font-weight: 600;
}

.field input,
.field select,
.field textarea {
  width: 100%;
  min-height: 36px;
  border: 1px solid #cfcfcf;
  border-radius: 4px;
  padding: 7px 9px;
  color: #222;
  background: #fff;
  font: inherit;
}

.field textarea {
  min-height: 76px;
  resize: vertical;
}

.summary {
  margin: 0;
  border-radius: 5px;
  padding: 10px 12px;
  background: #f5f5f5;
  overflow-wrap: anywhere;
}

.record-list {
  display: grid;
  gap: 7px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.record-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 92px auto;
  align-items: end;
  gap: 10px;
  border: 1px solid #e1e1e1;
  border-radius: 4px;
  padding: 8px 10px;
}

.record-row .field {
  min-width: 0;
}

.record-row .field > span {
  font-size: 12px;
}

.record-row .default-date {
  grid-column: 1 / -1;
  margin: -4px 0 0;
  color: #54805d;
  font-size: 11px;
}

@media screen and (max-width: 520px) {
  .record-row {
    grid-template-columns: minmax(0, 1fr) 80px;
  }

  .record-row button {
    grid-column: 1 / -1;
  }
}

.record-row button,
.inline-actions button {
  appearance: none;
  border: 1px solid #cfcfcf;
  border-radius: 4px;
  padding: 5px 9px;
  color: #333;
  background: #fff;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.inline-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.status {
  margin: 0;
  color: #555;
  font-size: 12px;
}

.danger {
  color: #a12622 !important;
}

fieldset {
  display: grid;
  gap: 10px;
  min-width: 0;
  margin: 0;
  border: 1px solid #dedede;
  border-radius: 6px;
  padding: 12px 14px 14px;
}

legend {
  padding: 0 6px;
  font-weight: 700;
}

.option {
  display: flex;
  align-items: center;
  gap: 9px;
  cursor: pointer;
  user-select: none;
}

.option input {
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: #56C0CA;
}

.hint {
  margin: 0;
  color: #666;
  font-size: 12px;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  border-top: 1px solid #e6e6e6;
  padding: 14px 18px;
}

.actions button {
  appearance: none;
  min-height: 36px;
  border: 1px solid #cfcfcf;
  border-radius: 4px;
  padding: 7px 14px;
  color: #222;
  background: #f6f6f6;
  font: 600 13px/1.4 "Microsoft YaHei", "Yu Gothic", Helvetica, Arial, sans-serif;
  cursor: pointer;
}

.actions button:hover,
.actions button:focus-visible,
.close:focus-visible,
.option:has(input:focus-visible) {
  outline: 2px solid #1967d2;
  outline-offset: 2px;
}

.actions .save {
  border-color: #46aeb8;
  background: #56C0CA;
}
`;

  const ARCHIVE_BROWSER_STYLES = `${SETTINGS_STYLES}
.backdrop {
  padding: 10px;
}

.archive-dialog {
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  width: min(1440px, 100%);
  height: calc(100vh - 20px);
  max-height: none;
  overflow: hidden;
}

.archive-header-actions,
.archive-actions,
.archive-pagination {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.archive-header-actions button,
.archive-actions button,
.archive-pagination button,
.record-actions button,
.detail-actions button {
  appearance: none;
  min-height: 34px;
  border: 1px solid #cfcfcf;
  border-radius: 4px;
  padding: 6px 11px;
  color: #252525;
  background: #fff;
  font: 600 12px/1.35 "Microsoft YaHei", "Yu Gothic", Helvetica, Arial, sans-serif;
  cursor: pointer;
}

.archive-header-actions button:hover,
.archive-actions button:hover,
.archive-pagination button:hover,
.record-actions button:hover,
.detail-actions button:hover {
  background: #f1f7f7;
}

.archive-controls {
  display: grid;
  gap: 12px;
  border-bottom: 1px solid #e6e6e6;
  padding: 12px 16px;
  background: #fafafa;
}

.archive-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(120px, 1fr));
  gap: 8px;
}

.stat-card {
  display: grid;
  gap: 2px;
  border: 1px solid #e0e0e0;
  border-radius: 5px;
  padding: 8px 10px;
  background: #fff;
}

.stat-card span {
  color: #666;
  font-size: 11px;
}

.stat-card strong {
  font-size: 16px;
}

.archive-filters {
  display: grid;
  grid-template-columns: minmax(220px, 2fr) repeat(5, minmax(130px, 1fr));
  gap: 8px;
}

.archive-filters label {
  display: grid;
  gap: 3px;
  min-width: 0;
  color: #555;
  font-size: 11px;
  font-weight: 600;
}

.archive-filters input,
.archive-filters select {
  width: 100%;
  min-height: 34px;
  border: 1px solid #cfcfcf;
  border-radius: 4px;
  padding: 6px 8px;
  color: #222;
  background: #fff;
  font: 13px/1.35 "Microsoft YaHei", "Yu Gothic", Helvetica, Arial, sans-serif;
}

.archive-workspace {
  display: grid;
  grid-template-columns: minmax(480px, 3fr) minmax(360px, 2fr);
  min-height: 0;
}

.archive-list-pane,
.archive-detail-pane {
  min-height: 0;
  overflow: auto;
}

.archive-list-pane {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  border-right: 1px solid #e3e3e3;
}

.archive-list-status {
  margin: 0;
  border-bottom: 1px solid #ededed;
  padding: 9px 14px;
  color: #555;
  background: #fff;
  font-size: 12px;
}

.archive-records {
  display: grid;
  align-content: start;
  gap: 8px;
  margin: 0;
  padding: 12px;
  list-style: none;
  overflow: auto;
}

.archive-record {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr) auto;
  gap: 11px;
  border: 1px solid #dedede;
  border-radius: 6px;
  padding: 9px;
  background: #fff;
  cursor: pointer;
}

.archive-record:hover,
.archive-record:focus-visible,
.archive-record.is-selected {
  border-color: #56C0CA;
  outline: none;
  background: #f7fcfc;
}

.record-cover,
.detail-cover {
  display: grid;
  place-items: center;
  overflow: hidden;
  color: #888;
  background: #f1f1f1;
}

.record-cover {
  width: 72px;
  height: 96px;
  border-radius: 3px;
  font-size: 11px;
}

.record-cover img,
.detail-cover img,
.detail-gallery img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.record-content {
  min-width: 0;
}

.record-title {
  display: -webkit-box;
  margin: 0 0 5px;
  overflow: hidden;
  color: #222;
  font-size: 14px;
  line-height: 1.4;
  font-weight: 700;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.record-meta,
.record-purchase {
  margin: 3px 0 0;
  color: #666;
  font-size: 12px;
}

.record-actions {
  display: grid;
  align-content: start;
  gap: 6px;
}

.record-actions .danger,
.detail-actions .danger {
  color: #a12622;
}

.archive-pagination {
  justify-content: center;
  border-top: 1px solid #ededed;
  padding: 9px 12px;
  background: #fafafa;
}

.archive-pagination button:disabled {
  opacity: .45;
  cursor: not-allowed;
}

.archive-detail-pane {
  padding: 16px;
  background: #fbfbfb;
}

.detail-empty {
  display: grid;
  min-height: 100%;
  place-items: center;
  color: #777;
  text-align: center;
}

.detail-content {
  display: grid;
  gap: 14px;
}

.detail-heading {
  display: grid;
  grid-template-columns: 120px minmax(0, 1fr);
  gap: 14px;
}

.detail-cover {
  width: 120px;
  height: 160px;
  border-radius: 4px;
}

.detail-heading h3 {
  margin: 0 0 8px;
  overflow-wrap: anywhere;
  font-size: 17px;
  line-height: 1.45;
}

.detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.detail-section {
  display: grid;
  gap: 8px;
  border: 1px solid #e0e0e0;
  border-radius: 6px;
  padding: 11px 12px;
  background: #fff;
}

.detail-section h4 {
  margin: 0;
  font-size: 13px;
}

.detail-grid {
  display: grid;
  grid-template-columns: 100px minmax(0, 1fr);
  gap: 5px 10px;
  margin: 0;
  font-size: 12px;
}

.detail-grid dt {
  color: #666;
  font-weight: 600;
}

.detail-grid dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.detail-text {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 12px;
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tag-list li {
  border-radius: 12px;
  padding: 2px 8px;
  color: #276f4f;
  background: #eaf6ef;
  font-size: 11px;
}

.detail-gallery {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: 8px;
}

.detail-image {
  display: grid;
  height: 140px;
  place-items: center;
  overflow: hidden;
  color: #888;
  background: #f1f1f1;
  font-size: 11px;
}

.empty-results {
  margin: 32px auto;
  color: #777;
  text-align: center;
}

@media screen and (max-width: 980px) {
  .archive-filters {
    grid-template-columns: repeat(3, minmax(130px, 1fr));
  }

  .archive-filters label:first-child {
    grid-column: 1 / -1;
  }

  .archive-workspace {
    grid-template-columns: 1fr;
  }

  .archive-list-pane {
    border-right: 0;
  }

  .archive-detail-pane {
    display: none;
    position: fixed;
    inset: 10px;
    z-index: 2;
    border: 1px solid #d8d8d8;
    border-radius: 8px;
    box-shadow: 0 18px 48px rgba(0, 0, 0, .28);
  }

  .archive-detail-pane.is-open {
    display: block;
  }
}

@media screen and (max-width: 620px) {
  .archive-stats,
  .archive-filters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .archive-record {
    grid-template-columns: 58px minmax(0, 1fr);
  }

  .record-cover {
    width: 58px;
    height: 78px;
  }

  .record-actions {
    grid-column: 1 / -1;
    grid-template-columns: repeat(3, 1fr);
  }
}
`;

  /**
   * 将全角空格与连续空白规范化为单个半角空格。
   * @param {unknown} value
   * @returns {string}
   */
  function normalizeSpaces(value) {
    return String(value ?? '')
      .replace(/\u3000/gu, ' ')
      .replace(/\s+/gu, ' ')
      .trim();
  }

  /**
   * 只接受已知布尔设置，并为缺失或无效值补充默认值。
   * @param {unknown} value
   * @returns {typeof DEFAULT_SETTINGS}
   */
  function normalizeSettings(value) {
    const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const settings = { schemaVersion: SETTINGS_SCHEMA_VERSION };

    for (const key of SETTINGS_BOOLEAN_KEYS) {
      settings[key] = typeof source[key] === 'boolean' ? source[key] : DEFAULT_SETTINGS[key];
    }

    for (const [key, allowedValues] of Object.entries(SETTINGS_ENUMS)) {
      settings[key] = allowedValues.includes(source[key]) ? source[key] : DEFAULT_SETTINGS[key];
    }

    return settings;
  }

  /**
   * @returns {typeof DEFAULT_SETTINGS}
   */
  function loadSettings() {
    return normalizeSettings(GM_getValue(SETTINGS_STORAGE_KEY, {}));
  }

  /**
   * 默认配置不占用持久化空间；其他配置按统一结构保存。
   * @param {unknown} value
   * @returns {typeof DEFAULT_SETTINGS}
   */
  function saveSettings(value) {
    const settings = normalizeSettings(value);
    const usesDefaults =
      SETTINGS_BOOLEAN_KEYS.every((key) => settings[key] === DEFAULT_SETTINGS[key]) &&
      Object.keys(SETTINGS_ENUMS).every((key) => settings[key] === DEFAULT_SETTINGS[key]);

    if (usesDefaults) GM_deleteValue(SETTINGS_STORAGE_KEY);
    else GM_setValue(SETTINGS_STORAGE_KEY, settings);
    return settings;
  }

  /**
   * 删除商品主标题中的全角【】片段及其内容。
   * @param {unknown} value
   * @returns {string}
   */
  function stripBracketedContent(value) {
    return normalizeSpaces(normalizeSpaces(value).replace(/【[^】]*】/gu, ' '));
  }

  /**
   * 判断原始商品标题中是否含有成对的全角【】片段。
   * @param {unknown} value
   * @returns {boolean}
   */
  function hasBracketedContent(value) {
    return /【[^】]*】/u.test(String(value ?? ''));
  }

  /**
   * 将页面详情中的日期统一为Melonbooks正在使用的日文显示格式。
   * @param {unknown} value
   * @returns {string}
   */
  function formatJapaneseDate(value) {
    const normalized = normalizeSpaces(value);
    const match = normalized.match(
      /^(\d{4})\s*(?:年|[./-])\s*(\d{1,2})\s*(?:月|[./-])\s*(\d{1,2})\s*日?$/u
    );
    if (!match) return '';

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    const isValidDate =
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day;
    if (!isValidDate) return '';

    return `${year}年${String(month).padStart(2, '0')}月${String(day).padStart(2, '0')}日`;
  }

  /**
   * 从价格文本中提取可直接用于记录或计算的纯数字金额。
   * @param {unknown} value
   * @returns {string}
   */
  function extractNumericPrice(value) {
    return String(value ?? '').replace(/[^\d]/gu, '');
  }

  /**
   * 保序去重并删除空值。
   * @param {string[]} values
   * @returns {string[]}
   */
  function uniqueNonEmpty(values) {
    return [...new Set(values.map(normalizeSpaces).filter(Boolean))];
  }

  /**
   * 购买日期固定使用日精度；空值表示日期未知。
   * @param {unknown} value
   * @returns {{value: string, precision: 'day'}|null}
   */
  function normalizePurchaseDate(value) {
    const normalized = normalizeSpaces(value).replace(/[./]/gu, '-');
    if (!normalized) return null;

    const match = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/u);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < 1900 || year > 2200) return null;
    if (month < 1 || month > 12) return null;
    const monthValue = `${year}-${String(month).padStart(2, '0')}`;

    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }
    return { value: `${monthValue}-${String(day).padStart(2, '0')}`, precision: 'day' };
  }

  /**
   * 建立一条购买批次。自动日期仅用于首次从页面発行日快速入库。
   * @param {object} options
   * @param {unknown} [options.purchaseDate]
   * @param {number} [options.quantity]
   * @param {boolean} [options.purchaseDateIsDefault]
   * @param {string} [options.id]
   * @param {string} [options.recordedAt]
   */
  function createAcquisition({
    purchaseDate = '',
    quantity = 1,
    purchaseDateIsDefault = false,
    id = createRecordId(),
    recordedAt = new Date().toISOString(),
  } = {}) {
    const normalizedQuantity = Number(quantity);
    if (!Number.isInteger(normalizedQuantity) || normalizedQuantity < 1 || normalizedQuantity > 999) {
      throw new Error('购买数量必须是1至999之间的整数。');
    }
    const dateInput = normalizeSpaces(purchaseDate);
    const purchasedOn = normalizePurchaseDate(dateInput);
    if (dateInput && !purchasedOn) throw new Error('购买日期请使用YYYY-MM-DD格式。');
    return {
      id,
      quantity: normalizedQuantity,
      purchasedOn,
      purchaseDateIsDefault: Boolean(purchasedOn && purchaseDateIsDefault),
      recordedAt,
    };
  }

  /**
   * 将标题上方标签分为分类和销售状态，同时保留原始顺序。
   * @param {string[]} labels
   */
  function classifyHeaderLabels(labels) {
    const headerLabels = uniqueNonEmpty(labels);
    const productCategory = headerLabels[0] ?? null;
    const marketCategory = headerLabels.find((label) => label === '同人') ?? null;
    const ageLabel =
      headerLabels.find((label) => /^(?:一般|成人|R18|全年齢)$/iu.test(label)) ?? null;
    const classificationValues = new Set(
      [productCategory, marketCategory, ageLabel].filter(Boolean)
    );
    return {
      headerLabels,
      productCategory,
      marketCategory,
      ageLabel,
      salesBadges: headerLabels.filter((label) => !classificationValues.has(label)),
    };
  }

  /**
   * 导入时保留更新较新的商品快照，并按ID合并购买批次。
   * @param {Record<string, any>|null} localRecord
   * @param {Record<string, any>} incomingRecord
   * @returns {Record<string, any>}
   */
  function mergeProductRecords(localRecord, incomingRecord) {
    if (!localRecord) return structuredClone(incomingRecord);
    const localTime = Date.parse(localRecord.updatedAt || localRecord.recordedAt || 0) || 0;
    const incomingTime = Date.parse(incomingRecord.updatedAt || incomingRecord.recordedAt || 0) || 0;
    const newer = incomingTime > localTime ? incomingRecord : localRecord;
    const older = newer === incomingRecord ? localRecord : incomingRecord;
    const acquisitionMap = new Map();
    for (const acquisition of [...(older.acquisitions ?? []), ...(newer.acquisitions ?? [])]) {
      if (acquisition?.id) acquisitionMap.set(acquisition.id, acquisition);
    }

    return {
      ...structuredClone(older),
      ...structuredClone(newer),
      acquisitions: [...acquisitionMap.values()],
      officialTags: uniqueNonEmpty([
        ...(older.officialTags ?? []),
        ...(newer.officialTags ?? []),
      ]),
      userTags: uniqueNonEmpty([...(older.userTags ?? []), ...(newer.userTags ?? [])]),
      images: newer.images?.length ? structuredClone(newer.images) : structuredClone(older.images ?? []),
    };
  }

  function requestToPromise(request) {
    return new Promise((resolve, reject) => {
      request.addEventListener('success', () => resolve(request.result), { once: true });
      request.addEventListener('error', () => reject(request.error), { once: true });
    });
  }

  function transactionToPromise(transaction) {
    return new Promise((resolve, reject) => {
      transaction.addEventListener('complete', resolve, { once: true });
      transaction.addEventListener('abort', () => reject(transaction.error), { once: true });
      transaction.addEventListener('error', () => reject(transaction.error), { once: true });
    });
  }

  function openArchiveDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.addEventListener('upgradeneeded', () => {
        const database = request.result;
        if (!database.objectStoreNames.contains('events')) {
          database.createObjectStore('events', { keyPath: 'productId' });
        }
        if (!database.objectStoreNames.contains('products')) {
          database.createObjectStore('products', { keyPath: 'key' });
        }
        if (!database.objectStoreNames.contains('images')) {
          database.createObjectStore('images', { keyPath: 'hash' });
        }
        if (!database.objectStoreNames.contains('handles')) {
          database.createObjectStore('handles');
        }
      });
      request.addEventListener('success', () => resolve(request.result), { once: true });
      request.addEventListener('error', () => reject(request.error), { once: true });
      request.addEventListener('blocked', () => reject(new Error('数据库升级被其他页面阻止。')), {
        once: true,
      });
    });
  }

  async function databaseGet(storeName, key) {
    const database = await openArchiveDatabase();
    try {
      return await requestToPromise(database.transaction(storeName).objectStore(storeName).get(key));
    } finally {
      database.close();
    }
  }

  async function databasePut(storeName, value, key) {
    const database = await openArchiveDatabase();
    try {
      const transaction = database.transaction(storeName, 'readwrite');
      const store = transaction.objectStore(storeName);
      if (key === undefined) store.put(value);
      else store.put(value, key);
      await transactionToPromise(transaction);
    } finally {
      database.close();
    }
  }

  async function databaseDelete(storeName, key) {
    const database = await openArchiveDatabase();
    try {
      const transaction = database.transaction(storeName, 'readwrite');
      transaction.objectStore(storeName).delete(key);
      await transactionToPromise(transaction);
    } finally {
      database.close();
    }
  }

  async function databaseGetAll(storeName) {
    const database = await openArchiveDatabase();
    try {
      return await requestToPromise(database.transaction(storeName).objectStore(storeName).getAll());
    } finally {
      database.close();
    }
  }

  async function databaseCount(storeName) {
    const database = await openArchiveDatabase();
    try {
      return await requestToPromise(database.transaction(storeName).objectStore(storeName).count());
    } finally {
      database.close();
    }
  }

  /**
   * 生成Windows、macOS和Linux均较安全的文件名。
   * @param {unknown} value
   * @param {number} [maxLength]
   * @returns {string}
   */
  function sanitizeFilename(value, maxLength = 180) {
    let filename = normalizeSpaces(value)
      .replace(/[\u0000-\u001f\u007f]/gu, '')
      .replace(/[:?*"<>|/\\]/gu, (character) => INVALID_FILENAME_CHARS[character] ?? character)
      .replace(/[. ]+$/gu, '')
      .trim();

    const codePoints = [...filename];
    if (codePoints.length > maxLength) {
      filename = codePoints.slice(0, maxLength).join('').replace(/[. ]+$/gu, '').trim();
    }

    if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(filename)) {
      filename = `_${filename}`;
    }

    return filename || 'cover';
  }

  /**
   * 对活动名进行保守的常用缩写和日期清理。
   * @param {unknown} value
   * @returns {string}
   */
  function normalizeEventName(value) {
    return normalizeSpaces(value)
      .replace(/コミックマーケット\s*/gu, 'C')
      .replace(/こみっくトレジャー\s*/gu, 'こみトレ')
      .replace(/博麗神社\s*例大祭\s*\(第\s*(\d+)\s*回\)/gu, '例大祭$1')
      .replace(/\d{4}[/-]\d{1,2}[/-]\d{1,2}/gu, '')
      .replace(/\s+/gu, ' ')
      .trim();
  }

  /**
   * 从多个可能的字段名中返回第一个非空值。
   * @param {Record<string, string>} info
   * @param {...string} keys
   * @returns {string}
   */
  function pickField(info, ...keys) {
    for (const key of keys) {
      if (info[key]) return info[key];
    }
    return '';
  }

  /**
   * 生成可单独复制的规范化标题字段。
   * @param {{rawTitle?: string, info?: Record<string, string>}} product
   * @param {{includeBracketedContent?: boolean}} [options]
   * @returns {{event: string, circle: string, author: string, title: string, genre: string}}
   */
  function buildTitleParts(product, options = {}) {
    const info = product?.info ?? {};
    const rawTitle = normalizeSpaces(product?.rawTitle);
    const title =
      options.includeBracketedContent === false ? stripBracketedContent(rawTitle) : rawTitle;
    const circle = normalizeSpaces(pickField(info, 'サークル名', 'サークル'))
      .replace(/\s*\(作品数\s*[:：]\s*\d+\)\s*$/u, '')
      .trim();
    const author = normalizeSpaces(pickField(info, '作家名', '作家', '作者'));
    const event = normalizeEventName(pickField(info, 'イベント', '初出イベント'));
    const genre = normalizeSpaces(pickField(info, 'ジャンル', 'ジャンル/サブジャンル'));

    return { event, circle, author, title, genre };
  }

  /**
   * 生成字段复制按钮显示的文字；实际复制内容不受视觉截断影响。
   * @param {string} label
   * @param {string} value
   * @returns {string}
   */
  function formatFieldButtonText(label, value) {
    return `${normalizeSpaces(label)}：${normalizeSpaces(value)}`;
  }

  /**
   * 生成没有相应信息时的禁用按钮文字。
   * @param {string} label
   * @returns {string}
   */
  function formatUnavailableFieldButtonText(label) {
    return `无${normalizeSpaces(label)}信息`;
  }

  /**
   * 根据已提取的页面信息生成归档标题。
   * @param {{rawTitle?: string, info?: Record<string, string>}} product
   * @param {{includeBracketedContent?: boolean, includeEvent?: boolean, includeCircle?: boolean, includeAuthor?: boolean, includeGenre?: boolean}} [options]
   * @returns {string}
   */
  function buildTitle(product, options = {}) {
    const parts = buildTitleParts(product, options);
    const event = options.includeEvent === false ? '' : parts.event;
    const circle = options.includeCircle === false ? '' : parts.circle;
    const author = options.includeAuthor === false ? '' : parts.author;
    const genre = options.includeGenre === false ? '' : parts.genre;

    let creatorPart = '';
    if (circle) {
      let authorPart = '';
      if (options.includeAuthor !== false) {
        if (author) authorPart = ` (${author})`;
        else if (AUTHOR_PLACEHOLDER) authorPart = ' ()';
      }
      creatorPart = `[${circle}${authorPart}]`;
    } else if (author) {
      creatorPart = `[${author}]`;
    }

    return [event ? `(${event})` : '', creatorPart, parts.title, genre ? `(${genre})` : '']
      .filter(Boolean)
      .join(' ');
  }

  /**
   * 判断URL对应的站点适配器。
   * @param {URL|string} input
   * @returns {typeof SITE_DEFINITION | null}
   */
  function getSiteDefinition(input) {
    let url;
    try {
      url = input instanceof URL ? input : new URL(input);
    } catch {
      return null;
    }

    const isSupportedHost = SITE_DEFINITION.hostnames.includes(url.hostname);
    const isSupportedPath = SITE_DEFINITION.paths.includes(url.pathname);
    const hasProductId = /^\d+$/u.test(url.searchParams.get('product_id') ?? '');
    return isSupportedHost && isSupportedPath && hasProductId ? SITE_DEFINITION : null;
  }

  /**
   * 等待异步渲染的页面元素出现。
   * @param {string} selector
   * @param {number} [timeoutMs]
   * @returns {Promise<Element>}
   */
  function waitForElement(selector, timeoutMs = ELEMENT_WAIT_TIMEOUT_MS) {
    const existing = document.querySelector(selector);
    if (existing) return Promise.resolve(existing);

    return new Promise((resolve, reject) => {
      let timerId;
      const observer = new MutationObserver(() => {
        const element = document.querySelector(selector);
        if (!element) return;
        observer.disconnect();
        clearTimeout(timerId);
        resolve(element);
      });

      observer.observe(document.documentElement, { childList: true, subtree: true });
      timerId = setTimeout(() => {
        observer.disconnect();
        reject(new Error(`Element not found: ${selector}`));
      }, timeoutMs);
    });
  }

  /**
   * 在指定选择器的元素中查找文本完全一致的一项。
   * @param {string} selector
   * @param {string} expectedText
   * @returns {Element|null}
   */
  function findElementByNormalizedText(selector, expectedText) {
    const compactExpectedText = normalizeSpaces(expectedText).replace(/\s/gu, '');
    return (
      [...document.querySelectorAll(selector)].find(
        (element) =>
          normalizeSpaces(element.textContent).replace(/\s/gu, '') === compactExpectedText
      ) ?? null
    );
  }

  /**
   * 保留原站按钮节点和事件，将收藏操作整体移动到配送方法区域上方。
   * @param {typeof SITE_DEFINITION} site
   * @returns {boolean}
   */
  function moveFavoriteActions(site) {
    const favoriteButtons = FAVORITE_ACTION_TEXTS.map((text) =>
      findElementByNormalizedText(site.favoriteActionSelector, text)
    );
    if (favoriteButtons.some((button) => !button)) return false;

    const favoriteGroup = favoriteButtons[0].closest(site.favoriteGroupSelector);
    const belongsToSameGroup = favoriteButtons.every(
      (button) => button.closest(site.favoriteGroupSelector) === favoriteGroup
    );
    if (!favoriteGroup || !belongsToSameGroup) return false;

    const deliveryTitle = findElementByNormalizedText(site.deliveryTitleSelector, '配送方法');
    const deliveryGroup = deliveryTitle?.closest(site.deliveryGroupSelector);
    if (!deliveryGroup) return false;

    deliveryGroup.before(favoriteGroup);
    return true;
  }

  /**
   * 读取表格单元格，优先使用链接文本以避免嵌套span造成重复。
   * @param {HTMLElement|null} cell
   * @returns {string}
   */
  function extractCellValue(cell) {
    if (!cell) return '';

    const links = uniqueNonEmpty(
      [...cell.querySelectorAll('a')].map((element) => element.innerText || element.textContent || '')
    );
    if (links.length) return links.join('、');

    return normalizeSpaces(cell.innerText || cell.textContent || '');
  }

  /**
   * Melonbooks将部分ジャンル保存在URL参数中，此处优先读取该值。
   * @param {HTMLElement|null} cell
   * @returns {string}
   */
  function extractMelonGenres(cell) {
    if (!cell) return '';
    const genres = [];

    for (const link of cell.querySelectorAll('a[href]')) {
      try {
        const url = new URL(link.getAttribute('href'), window.location.href);
        const genre = url.searchParams.get('genre');
        if (!genre) continue;
        genres.push(
          normalizeSpaces(genre.replace(/frm_spc/giu, ' ').replace(/frm_qes/giu, '?'))
        );
      } catch (error) {
        console.debug(`[${SCRIPT_LABEL}] Ignored invalid genre URL.`, error);
      }
    }

    return uniqueNonEmpty(genres).join('、');
  }

  /**
   * 从当前详情页提取标题与规格表字段。
   * @param {typeof SITE_DEFINITION} site
   * @returns {{rawTitle: string, info: Record<string, string>}}
   */
  function extractProduct(site, page = document) {
    const info = {};
    const titleElement = page.querySelector(site.titleSelector);
    const rawTitle = normalizeSpaces(titleElement?.innerText || titleElement?.textContent || '');

    for (const row of page.querySelectorAll(site.rowSelector)) {
      const keyCell = row.querySelector('th');
      const valueCell = row.querySelector('td');
      if (!keyCell || !valueCell) continue;
      const key = normalizeSpaces(keyCell.innerText || keyCell.textContent || '');
      if (!key) continue;

      const isGenre = key === 'ジャンル' || key === 'ジャンル/サブジャンル';
      const melonGenre = isGenre ? extractMelonGenres(valueCell) : '';
      info[key] = melonGenre || extractCellValue(valueCell);
    }

    return { rawTitle, info };
  }

  function getProductIdentity() {
    const canonicalValue = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
    const canonicalUrl = toAbsoluteUrl(canonicalValue) ?? window.location.href;
    const url = new URL(canonicalUrl);
    const productId = url.searchParams.get('product_id') ?? '';
    return {
      source: 'melonbooks',
      productId,
      key: `melonbooks:${productId}`,
      canonicalUrl: `${url.origin}${url.pathname}?product_id=${encodeURIComponent(productId)}`,
    };
  }

  function extractHeaderClassifications() {
    const labels = [...document.querySelectorAll('.item-header > .item-notes')].map(
      (element) => element.innerText || element.textContent || ''
    );
    return classifyHeaderLabels(labels);
  }

  function extractOfficialTags() {
    const groups = [...document.querySelectorAll('p.mt6')]
      .map((container) =>
        uniqueNonEmpty(
          [...container.querySelectorAll('a')]
            .map((element) => normalizeSpaces(element.innerText || element.textContent || ''))
            .filter((text) => text.startsWith('#'))
            .map((text) => text.replace(/^#+/u, ''))
        )
      )
      .filter((tags) => tags.length);
    groups.sort((left, right) => right.length - left.length);
    return groups[0] ?? [];
  }

  function extractDetailSectionText(title) {
    const heading = [...document.querySelectorAll('.item-detail h3')].find(
      (element) => normalizeSpaces(element.textContent) === title
    );
    const section = heading?.closest('.item-detail');
    if (!section) return null;
    const clone = section.cloneNode(true);
    for (const element of clone.querySelectorAll('h3, script, style')) element.remove();
    for (const breakElement of clone.querySelectorAll('br')) {
      breakElement.replaceWith(document.createTextNode('\n'));
    }
    const lines = (clone.innerText || clone.textContent || '')
      .split(/\r?\n/u)
      .map(normalizeSpaces)
      .filter(Boolean);
    return lines.length ? lines.join('\n') : null;
  }

  function normalizeIsoDate(value) {
    const formatted = formatJapaneseDate(value);
    const match = formatted.match(/^(\d{4})年(\d{2})月(\d{2})日$/u);
    return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
  }

  function extractReleaseDate(site) {
    const text = normalizeSpaces(document.querySelector(site.releaseDateSelector)?.textContent);
    return normalizeIsoDate(text.replace(/^発売日\s*[:：]\s*/u, ''));
  }

  function extractTitleQualifiers(rawTitle) {
    return uniqueNonEmpty([...String(rawTitle ?? '').matchAll(/【([^】]*)】/gu)].map((match) => match[1]));
  }

  function getArchivableImageUrl(image) {
    if (!image) return null;
    const sourceUrl = getImageUrl(image);
    const deferredUrl = toAbsoluteUrl(
      image.dataset.src || image.dataset.original || image.getAttribute('data-lazy')
    );
    if (sourceUrl && !NOW_PRINTING_PATTERN.test(sourceUrl)) return sourceUrl;
    return deferredUrl || sourceUrl;
  }

  function collectProductImages(site) {
    const images = [];
    const seen = new Set();
    const append = (url, role, order) => {
      if (!url || seen.has(url)) return;
      seen.add(url);
      images.push({
        sourceUrl: url,
        role,
        order,
        isPlaceholder: NOW_PRINTING_PATTERN.test(url),
        storageStatus: 'remote',
        hash: null,
      });
    };

    const coverElement = site.coverSelectors
      .map((selector) => document.querySelector(selector))
      .find(Boolean);
    const galleryRoot =
      coverElement?.closest('.slider.my-gallery') ||
      coverElement?.closest('.main_image') ||
      coverElement?.closest('.item-main');
    const galleryElements = galleryRoot
      ? [...galleryRoot.querySelectorAll('img')]
      : uniqueNonEmpty(site.gallerySelectors).flatMap((selector) => [
          ...document.querySelectorAll(selector),
        ]);
    let galleryOrder = 0;
    for (const image of galleryElements) {
      append(getArchivableImageUrl(image), galleryOrder === 0 ? 'cover' : 'preview', galleryOrder);
      galleryOrder += 1;
    }

    let bonusOrder = 0;
    for (const selector of site.bonusImageSelectors) {
      for (const image of document.querySelectorAll(selector)) {
        append(getArchivableImageUrl(image), 'bonus', bonusOrder);
        bonusOrder += 1;
      }
    }
    return images;
  }

  function buildArchiveProduct(site, product, composedTitle) {
    const identity = getProductIdentity();
    const parts = buildTitleParts(product, { includeBracketedContent: true });
    const classifications = extractHeaderClassifications();
    const now = new Date().toISOString();
    return {
      schemaVersion: ARCHIVE_SCHEMA_VERSION,
      productType: 'doujin',
      ...identity,
      originalTitle: product.rawTitle || null,
      composedTitle: normalizeSpaces(composedTitle),
      titleParts: {
        ...parts,
        eventFull: pickField(product.info, 'イベント', '初出イベント') || null,
        titleQualifiers: extractTitleQualifiers(product.rawTitle),
      },
      classifications: {
        ...classifications,
        detailAudience: pickField(product.info, '作品種別') || null,
      },
      officialTags: extractOfficialTags(),
      details: {
        releaseDate: extractReleaseDate(site),
        publicationDate: normalizeIsoDate(pickField(product.info, '発行日')),
        listedPrice: Number(extractNumericPrice(document.querySelector(site.priceSelector)?.textContent)) || null,
        currency: 'JPY',
        format: pickField(product.info, '版型・メディア') || null,
        pageCount: Number(pickField(product.info, '総ページ数・CG数・曲数')) || null,
        audience: pickField(product.info, '作品種別') || null,
        rawFields: { ...product.info },
      },
      descriptions: {
        bonusInformation: extractDetailSectionText('特典情報'),
        circleComment: extractDetailSectionText('サークル(先生)からのコメント/作品詳細'),
        staffRecommendation: extractDetailSectionText('スタッフのオススメポイント'),
      },
      images: collectProductImages(site),
      acquisitions: [],
      note: '',
      userTags: [],
      recordedAt: now,
      capturedAt: now,
      updatedAt: now,
      extractionWarnings: [],
    };
  }

  /**
   * 将详情表格中的発行日显示在页面原有発売日的正上方。
   * @param {typeof SITE_DEFINITION} site
   * @param {Record<string, string>} info
   * @returns {boolean}
   */
  function insertIssueDate(site, info) {
    if (document.getElementById(ISSUE_DATE_ID)) return false;

    const issueDateText = formatJapaneseDate(pickField(info, '発行日'));
    const releaseDateElement = document.querySelector(site.releaseDateSelector);
    if (!issueDateText || !releaseDateElement) return false;

    const issueDateElement = document.createElement('span');
    issueDateElement.id = ISSUE_DATE_ID;
    issueDateElement.className = releaseDateElement.className;
    issueDateElement.textContent = `発行日：${issueDateText}`;
    releaseDateElement.before(issueDateElement);
    return true;
  }

  /**
   * 为商品主价格启用鼠标和键盘复制，不修改页面显示的价格格式。
   * @param {typeof SITE_DEFINITION} site
   * @returns {boolean}
   */
  function enablePriceCopy(site) {
    const priceElement = document.querySelector(site.priceSelector);
    if (!priceElement || priceElement.dataset.melonArchiveCopyEnabled === 'true') return false;
    if (!extractNumericPrice(priceElement.textContent)) return false;

    const copyPrice = () => {
      const price = extractNumericPrice(priceElement.textContent);
      if (price) GM_setClipboard(price, 'text');
    };

    priceElement.dataset.melonArchiveCopyEnabled = 'true';
    priceElement.classList.add('melon-archive-price-copy');
    priceElement.tabIndex = 0;
    priceElement.setAttribute('role', 'button');
    priceElement.setAttribute('aria-label', '复制纯数字价格');
    priceElement.title = '点击复制纯数字价格';
    priceElement.addEventListener('click', copyPrice);
    priceElement.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      copyPrice();
    });
    return true;
  }

  /**
   * 将可能的相对图片地址转换为绝对URL。
   * @param {unknown} value
   * @returns {string|null}
   */
  function toAbsoluteUrl(value) {
    if (!value) return null;
    try {
      return new URL(String(value), window.location.href).href;
    } catch {
      return null;
    }
  }

  /**
   * 从img元素读取懒加载前后的图片地址。
   * @param {HTMLImageElement|null} image
   * @returns {string|null}
   */
  function getImageUrl(image) {
    if (!image) return null;
    return toAbsoluteUrl(
      image.currentSrc ||
        image.src ||
        image.dataset.src ||
        image.dataset.original ||
        image.getAttribute('data-lazy')
    );
  }

  /**
   * 按精确区域、Melonbooks兼容图片接口、Open Graph的顺序寻找封面。
   * @param {typeof SITE_DEFINITION} site
   * @returns {string|null}
   */
  function findCoverUrl(site) {
    for (const selector of site.coverSelectors) {
      const url = getImageUrl(document.querySelector(selector));
      if (url) return url;
    }

    const compatibleMelonImage = [...document.images].find((image) =>
      getImageUrl(image)?.includes('/user_data/packages/resize_image.php?image=')
    );
    const compatibleUrl = getImageUrl(compatibleMelonImage);
    if (compatibleUrl) return compatibleUrl;

    const openGraphUrl = toAbsoluteUrl(
      document.querySelector('meta[property="og:image"]')?.getAttribute('content')
    );
    return openGraphUrl;
  }

  /**
   * 通过用户脚本API下载封面Blob。
   * @param {string} url
   * @returns {Promise<Blob>}
   */
  function downloadBlob(url) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        responseType: 'blob',
        timeout: DOWNLOAD_TIMEOUT_MS,
        headers: { Referer: window.location.href },
        onload: (response) => {
          if (response.status >= 200 && response.status < 300 && response.response?.size > 0) {
            resolve(response.response);
            return;
          }
          reject(new Error(`Cover request failed with HTTP ${response.status}.`));
        },
        onabort: () => reject(new Error('Cover request was aborted.')),
        onerror: () => reject(new Error('Cover request failed.')),
        ontimeout: () => reject(new Error('Cover request timed out.')),
      });
    });
  }

  async function hashBlob(blob) {
    const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return [...new Uint8Array(digest)]
      .map((value) => value.toString(16).padStart(2, '0'))
      .join('');
  }

  async function readImageDimensions(blob) {
    if (typeof createImageBitmap !== 'function') return { width: null, height: null };
    const bitmap = await createImageBitmap(blob);
    try {
      return { width: bitmap.width, height: bitmap.height };
    } finally {
      bitmap.close();
    }
  }

  async function createThumbnail(blob, maxWidth = 320) {
    if (typeof createImageBitmap !== 'function') return blob;
    const bitmap = await createImageBitmap(blob);
    try {
      if (bitmap.width <= maxWidth) return blob;
      const ratio = maxWidth / bitmap.width;
      const canvas = document.createElement('canvas');
      canvas.width = maxWidth;
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) return blob;
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return await new Promise((resolve) => {
        canvas.toBlob((thumbnail) => resolve(thumbnail || blob), 'image/webp', 0.82);
      });
    } finally {
      bitmap.close();
    }
  }

  function selectImagesForScope(images, scope) {
    if (scope === 'all') return images;
    const cover = images.find((image) => image.role === 'cover');
    return cover ? [cover] : [];
  }

  async function getArchiveDirectoryHandle() {
    return (await databaseGet('handles', DIRECTORY_HANDLE_KEY)) ?? null;
  }

  async function ensureDirectoryPermission(handle) {
    if (!handle) return false;
    const options = { mode: 'readwrite' };
    if ((await handle.queryPermission?.(options)) === 'granted') return true;
    return (await handle.requestPermission?.(options)) === 'granted';
  }

  async function selectArchiveDirectory() {
    if (typeof window.showDirectoryPicker !== 'function') {
      throw new Error('当前浏览器不支持选择本地归档目录。请使用最新版Chrome或Edge。');
    }
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    await databasePut('handles', handle, DIRECTORY_HANDLE_KEY);
    return handle;
  }

  async function writeBlobToDirectory(rootHandle, blob, hash, extension) {
    const imageDirectory = await rootHandle.getDirectoryHandle('images', { create: true });
    const filename = `${hash}.${extension}`;
    try {
      await imageDirectory.getFileHandle(filename);
      return `images/${filename}`;
    } catch (error) {
      if (error?.name !== 'NotFoundError') throw error;
    }
    const fileHandle = await imageDirectory.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
    return `images/${filename}`;
  }

  async function writeProductMetadataToDirectory(rootHandle, productRecord) {
    const productDirectory = await rootHandle.getDirectoryHandle('products', { create: true });
    const fileHandle = await productDirectory.getFileHandle(`${productRecord.productId}.json`, {
      create: true,
    });
    const writable = await fileHandle.createWritable();
    await writable.write(
      new Blob([JSON.stringify(productRecord, null, 2)], { type: 'application/json' })
    );
    await writable.close();
  }

  async function archiveProductImages(productRecord, settings) {
    const selected = selectImagesForScope(productRecord.images ?? [], settings.imageScope);
    let directoryHandle = null;
    if (settings.imageBackend === 'directory') {
      directoryHandle = await getArchiveDirectoryHandle();
      if (!(await ensureDirectoryPermission(directoryHandle))) {
        throw new Error('尚未授权本地图片归档目录，请先在设置中选择目录。');
      }
    }
    if (!selected.length) {
      if (directoryHandle) await writeProductMetadataToDirectory(directoryHandle, productRecord);
      return productRecord;
    }

    const selectedUrls = new Set(selected.map((image) => image.sourceUrl));
    const updatedImages = [];
    for (const image of productRecord.images ?? []) {
      if (!selectedUrls.has(image.sourceUrl)) {
        updatedImages.push(image);
        continue;
      }

      const desiredVariant =
        settings.imageScope === 'thumbnail' && image.role === 'cover' ? 'thumbnail' : 'full';
      const hasSuitableStoredCopy =
        image.storageStatus === 'stored' &&
        image.storageBackend === settings.imageBackend &&
        (image.storedVariant === desiredVariant ||
          (desiredVariant === 'thumbnail' && image.storedVariant === 'full'));
      if (hasSuitableStoredCopy) {
        updatedImages.push(image);
        continue;
      }

      try {
        const downloadedBlob = await downloadBlob(image.sourceUrl);
        const storedBlob =
          settings.imageScope === 'thumbnail' && image.role === 'cover'
            ? await createThumbnail(downloadedBlob)
            : downloadedBlob;
        const hash = await hashBlob(storedBlob);
        const dimensions = await readImageDimensions(storedBlob).catch(() => ({
          width: null,
          height: null,
        }));
        const extension = inferImageExtension(storedBlob.type, image.sourceUrl);
        let localPath = null;

        if (settings.imageBackend === 'browser') {
          await databasePut('images', {
            hash,
            blob: storedBlob,
            mimeType: storedBlob.type || 'application/octet-stream',
            byteSize: storedBlob.size,
            ...dimensions,
            isPlaceholder: image.isPlaceholder,
            recordedAt: new Date().toISOString(),
          });
        } else {
          localPath = await writeBlobToDirectory(directoryHandle, storedBlob, hash, extension);
        }

        updatedImages.push({
          ...image,
          hash,
          mimeType: storedBlob.type || null,
          byteSize: storedBlob.size,
          ...dimensions,
          localPath,
          storageBackend: settings.imageBackend,
          storageStatus: 'stored',
          storedVariant: desiredVariant,
        });
      } catch (error) {
        console.warn(`[${SCRIPT_LABEL}] Image archive failed.`, error);
        updatedImages.push({
          ...image,
          storageBackend: settings.imageBackend,
          storageStatus: 'failed',
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const updatedRecord = {
      ...productRecord,
      images: updatedImages,
      updatedAt: new Date().toISOString(),
    };
    if (directoryHandle) await writeProductMetadataToDirectory(directoryHandle, updatedRecord);
    return updatedRecord;
  }

  /**
   * 根据MIME类型或URL后缀判断图片扩展名。
   * @param {string} mimeType
   * @param {string} sourceUrl
   * @returns {string}
   */
  function inferImageExtension(mimeType, sourceUrl) {
    const normalizedMime = normalizeSpaces(mimeType).toLowerCase().split(';')[0];
    if (MIME_EXTENSIONS[normalizedMime]) return MIME_EXTENSIONS[normalizedMime];

    try {
      const match = new URL(sourceUrl).pathname.match(/\.([a-z0-9]{2,5})$/iu);
      const extension = match?.[1]?.toLowerCase();
      if (['avif', 'gif', 'jpeg', 'jpg', 'png', 'webp'].includes(extension)) {
        return extension === 'jpeg' ? 'jpg' : extension;
      }
    } catch {
      // 使用默认扩展名。
    }
    return 'jpg';
  }

  /**
   * 使用浏览器原生Blob URL保存文件，避免依赖第三方FileSaver脚本。
   * @param {Blob} blob
   * @param {string} filename
   */
  function saveBlob(blob, filename) {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.hidden = true;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
  }

  /**
   * 显示非阻塞提示。
   * @param {string} text
   */
  function notify(text) {
    if (typeof GM_notification === 'function') {
      GM_notification({ title: SCRIPT_LABEL, text });
      return;
    }
    console.info(`[${SCRIPT_LABEL}] ${text}`);
  }

  function announceArchiveChange(productKey = null) {
    window.dispatchEvent(new CustomEvent(ARCHIVE_CHANGED_EVENT, { detail: { productKey } }));
  }

  /**
   * @param {HTMLButtonElement} button
   * @param {string} text
   */
  function setButtonDone(button, text) {
    button.disabled = false;
    button.textContent = text;
    button.classList.remove('is-busy');
    button.classList.add('is-done');
  }

  function createRecordId() {
    return typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function getOwnedQuantity(productRecord) {
    return (productRecord?.acquisitions ?? []).reduce(
      (total, acquisition) => total + Math.max(0, Number(acquisition.quantity) || 0),
      0
    );
  }

  function getLatestPurchaseDate(productRecord) {
    return (productRecord?.acquisitions ?? [])
      .map((acquisition) => acquisition.purchasedOn?.value ?? '')
      .filter(Boolean)
      .sort()
      .at(-1) ?? '';
  }

  function getArchiveCategories(productRecord) {
    return uniqueNonEmpty([
      productRecord?.titleParts?.genre,
      productRecord?.classifications?.productCategory,
      productRecord?.classifications?.marketCategory,
      productRecord?.classifications?.ageLabel,
    ]);
  }

  function buildArchiveSearchText(productRecord) {
    return uniqueNonEmpty([
      productRecord?.composedTitle,
      productRecord?.originalTitle,
      ...Object.values(productRecord?.titleParts ?? {}),
      ...getArchiveCategories(productRecord),
      ...(productRecord?.officialTags ?? []),
      ...(productRecord?.userTags ?? []),
      productRecord?.note,
    ]).join('\n').toLocaleLowerCase();
  }

  function filterArchiveProducts(products, filters = {}) {
    const query = normalizeSpaces(filters.query).toLocaleLowerCase();
    const event = normalizeSpaces(filters.event);
    const category = normalizeSpaces(filters.category);
    const dateFrom = normalizeSpaces(filters.dateFrom);
    const dateTo = normalizeSpaces(filters.dateTo);
    const noteFilter = filters.note ?? 'all';
    const imageFilter = filters.image ?? 'all';

    return (products ?? []).filter((productRecord) => {
      if (getOwnedQuantity(productRecord) <= 0) return false;
      if (query && !buildArchiveSearchText(productRecord).includes(query)) return false;
      if (event && normalizeSpaces(productRecord?.titleParts?.event) !== event) return false;
      if (category && !getArchiveCategories(productRecord).includes(category)) return false;
      const latestPurchaseDate = getLatestPurchaseDate(productRecord);
      if (dateFrom && (!latestPurchaseDate || latestPurchaseDate < dateFrom)) return false;
      if (dateTo && (!latestPurchaseDate || latestPurchaseDate > dateTo)) return false;
      const hasNote = Boolean(normalizeSpaces(productRecord?.note));
      if (noteFilter === 'yes' && !hasNote) return false;
      if (noteFilter === 'no' && hasNote) return false;
      const hasStoredImage = (productRecord?.images ?? []).some(
        (image) => image.storageStatus === 'stored'
      );
      if (imageFilter === 'stored' && !hasStoredImage) return false;
      if (imageFilter === 'missing' && hasStoredImage) return false;
      return true;
    });
  }

  function sortArchiveProducts(products, sortKey = 'purchase-desc') {
    const collator = new Intl.Collator(['zh-CN', 'ja-JP'], { numeric: true, sensitivity: 'base' });
    const valueFor = (productRecord) => {
      if (sortKey === 'recorded-desc') return productRecord?.recordedAt ?? '';
      if (sortKey === 'publication-desc') return productRecord?.details?.publicationDate ?? '';
      if (sortKey === 'price-desc') return Number(productRecord?.details?.listedPrice) || 0;
      if (sortKey === 'quantity-desc') return getOwnedQuantity(productRecord);
      if (sortKey === 'title-asc') return productRecord?.composedTitle ?? productRecord?.originalTitle ?? '';
      return getLatestPurchaseDate(productRecord);
    };
    return [...(products ?? [])].sort((left, right) => {
      const leftValue = valueFor(left);
      const rightValue = valueFor(right);
      const comparison =
        typeof leftValue === 'number' && typeof rightValue === 'number'
          ? leftValue - rightValue
          : collator.compare(String(leftValue), String(rightValue));
      if (comparison !== 0) return sortKey === 'title-asc' ? comparison : -comparison;
      return collator.compare(
        left?.composedTitle ?? left?.originalTitle ?? '',
        right?.composedTitle ?? right?.originalTitle ?? ''
      );
    });
  }

  function summarizePurchaseProducts(products) {
    const purchased = (products ?? []).filter((product) => getOwnedQuantity(product) > 0);
    const browserImages = new Map();
    for (const product of purchased) {
      for (const image of product?.images ?? []) {
        if (
          image.storageBackend === 'browser' &&
          image.storageStatus === 'stored' &&
          image.hash &&
          !browserImages.has(image.hash)
        ) {
          browserImages.set(image.hash, Number(image.byteSize) || 0);
        }
      }
    }
    return {
      productCount: purchased.length,
      ownedQuantity: purchased.reduce((sum, product) => sum + getOwnedQuantity(product), 0),
      listedValue: purchased.reduce(
        (sum, product) =>
          sum + (Number(product?.details?.listedPrice) || 0) * getOwnedQuantity(product),
        0
      ),
      imageCount: browserImages.size,
      imageBytes: [...browserImages.values()].reduce((sum, value) => sum + value, 0),
    };
  }

  function updatePurchaseControls(button, editButton, productRecord) {
    const quantity = getOwnedQuantity(productRecord);
    button.textContent = quantity > 1 ? `✅已购入 ×${quantity}` : quantity === 1 ? '✅已购入' : '🛍️标记已购入';
    button.title = quantity ? `持有数量：${quantity}；使用右侧齿轮修改记录` : '立即标记为已购入';
    button.classList.toggle('is-done', quantity > 0);
    editButton.hidden = quantity === 0;
    editButton.title = quantity ? `修改购入记录（持有${quantity}件）` : '尚无购入记录';
  }

  function parseUserTags(value) {
    return uniqueNonEmpty(String(value ?? '').split(/[,，、\n]/u));
  }

  function mergeImageReferences(existingImages, freshImages) {
    const existingByUrl = new Map(
      (existingImages ?? []).filter((image) => image?.sourceUrl).map((image) => [image.sourceUrl, image])
    );
    const merged = (freshImages ?? []).map((image) => ({
      ...image,
      ...(existingByUrl.get(image.sourceUrl) ?? {}),
      role: image.role,
      order: image.order,
    }));
    const freshUrls = new Set(merged.map((image) => image.sourceUrl));
    return [...merged, ...(existingImages ?? []).filter((image) => !freshUrls.has(image.sourceUrl))];
  }

  function mergePageProduct(site, product, composedTitle, existingRecord) {
    const freshRecord = buildArchiveProduct(site, product, composedTitle);
    return existingRecord
      ? {
          ...freshRecord,
          acquisitions: [...(existingRecord.acquisitions ?? [])],
          note: existingRecord.note ?? '',
          userTags: [...(existingRecord.userTags ?? [])],
          images: mergeImageReferences(existingRecord.images, freshRecord.images),
          recordedAt: existingRecord.recordedAt ?? freshRecord.recordedAt,
        }
      : freshRecord;
  }

  async function quickAddPurchase(site, product, composedTitle, existingRecord) {
    const record = mergePageProduct(site, product, composedTitle, existingRecord);
    if (getOwnedQuantity(record) > 0) return record;
    const publicationDate = record.details?.publicationDate ?? '';
    record.acquisitions.push(
      createAcquisition({
        purchaseDate: publicationDate,
        purchaseDateIsDefault: Boolean(publicationDate),
      })
    );
    record.updatedAt = new Date().toISOString();
    await databasePut('products', record);
    return record;
  }

  async function openPurchaseEditor(productKey, displayTitle, onSaved = () => {}) {
    if (document.getElementById(PURCHASE_MODAL_ID)) return false;
    let currentRecord = (await databaseGet('products', productKey)) ?? null;
    if (!currentRecord || getOwnedQuantity(currentRecord) === 0) {
      notify('当前商品还没有可修改的购入记录。');
      return false;
    }
    const originalAcquisitions = new Map(
      (currentRecord.acquisitions ?? []).map((acquisition) => [acquisition.id, acquisition])
    );
    const draftAcquisitions = (currentRecord.acquisitions ?? []).map((acquisition) => ({
      ...acquisition,
      purchasedOn: acquisition.purchasedOn ? { ...acquisition.purchasedOn } : null,
    }));
    const previousFocus = document.activeElement;
    const host = document.createElement('div');
    host.id = PURCHASE_MODAL_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>${SETTINGS_STYLES}</style>
      <div class="backdrop">
        <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="melon-archive-purchase-title">
          <header class="header">
            <h2 id="melon-archive-purchase-title">⚙️ 修改购入记录</h2>
            <button class="close" type="button" data-action="close" aria-label="关闭">×</button>
          </header>
          <form>
            <div class="body">
              <p class="summary" data-role="title"></p>
              <fieldset>
                <legend>购入批次</legend>
                <ul class="record-list" data-role="record-list"></ul>
                <div class="inline-actions"><button type="button" data-action="add-batch">＋添加购入批次</button></div>
                <p class="hint">购入日固定为日精度并可留空；持有数量由所有批次数量合计得出。删除批次后需点击保存才会生效。</p>
              </fieldset>
              <fieldset>
                <legend>个人整理</legend>
                <label class="field"><span>用户备注</span><textarea name="note"></textarea></label>
                <label class="field"><span>自定义标签</span><input name="userTags" type="text" placeholder="使用逗号分隔"></label>
              </fieldset>
              <p class="status" data-role="status"></p>
            </div>
            <footer class="actions">
              <button type="button" data-action="close">取消</button>
              <button class="save" type="submit">保存修改</button>
            </footer>
          </form>
        </section>
      </div>
    `;

    const form = shadow.querySelector('form');
    const backdrop = shadow.querySelector('.backdrop');
    const recordList = shadow.querySelector('[data-role="record-list"]');
    const status = shadow.querySelector('[data-role="status"]');
    shadow.querySelector('[data-role="title"]').textContent = displayTitle;
    form.elements.note.value = currentRecord?.note ?? '';
    form.elements.userTags.value = (currentRecord?.userTags ?? []).join('、');

    const close = () => {
      host.remove();
      previousFocus?.focus?.();
    };
    const renderAcquisitions = () => {
      recordList.replaceChildren();
      for (const acquisition of draftAcquisitions) {
        const item = document.createElement('li');
        item.className = 'record-row';
        item.dataset.acquisitionId = acquisition.id;
        const dateLabel = document.createElement('label');
        dateLabel.className = 'field';
        dateLabel.innerHTML = '<span>购入日</span>';
        const dateInput = document.createElement('input');
        dateInput.type = 'date';
        dateInput.name = `purchaseDate-${acquisition.id}`;
        dateInput.value = acquisition.purchasedOn?.precision === 'day' ? acquisition.purchasedOn.value : '';
        dateInput.addEventListener('input', () => {
          item.dataset.dateTouched = 'true';
          item.querySelector('.default-date')?.remove();
        });
        dateLabel.append(dateInput);
        const quantityLabel = document.createElement('label');
        quantityLabel.className = 'field';
        quantityLabel.innerHTML = '<span>数量</span>';
        const quantityInput = document.createElement('input');
        quantityInput.type = 'number';
        quantityInput.name = `quantity-${acquisition.id}`;
        quantityInput.min = '1';
        quantityInput.max = '999';
        quantityInput.step = '1';
        quantityInput.required = true;
        quantityInput.value = String(acquisition.quantity);
        quantityLabel.append(quantityInput);
        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.className = 'danger';
        removeButton.textContent = '删除';
        removeButton.addEventListener('click', () => {
          draftAcquisitions.splice(
            draftAcquisitions.findIndex((candidate) => candidate.id === acquisition.id),
            1
          );
          renderAcquisitions();
        });
        item.append(dateLabel, quantityLabel, removeButton);
        if (acquisition.purchaseDateIsDefault) {
          const hint = document.createElement('p');
          hint.className = 'default-date';
          hint.textContent = '此日期由商品発行日自动填写；手动修改后将不再标记为默认值。';
          item.append(hint);
        } else if (acquisition.purchasedOn && acquisition.purchasedOn.precision !== 'day') {
          const hint = document.createElement('p');
          hint.className = 'default-date';
          hint.textContent = `旧记录日期为${acquisition.purchasedOn.value}；未修改时保留原值，修改时请选择完整日期。`;
          item.append(hint);
        }
        recordList.append(item);
      }
      if (draftAcquisitions.length === 0) {
        const empty = document.createElement('li');
        empty.className = 'hint';
        empty.textContent = '没有购入批次；保存后该商品将不再显示为已购入。';
        recordList.append(empty);
      }
    };
    renderAcquisitions();

    shadow.querySelector('[data-action="add-batch"]').addEventListener('click', () => {
      draftAcquisitions.push(createAcquisition());
      renderAcquisitions();
      recordList.lastElementChild?.querySelector('input')?.focus();
    });

    for (const button of shadow.querySelectorAll('[data-action="close"]')) {
      button.addEventListener('click', close);
    }
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) close();
    });
    host.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') close();
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      for (const button of form.querySelectorAll('button')) button.disabled = true;
      status.textContent = '正在保存购入记录…';
      try {
        const acquisitions = draftAcquisitions.map((draft) => {
          const row = recordList.querySelector(`[data-acquisition-id="${CSS.escape(draft.id)}"]`);
          const dateInput = row.querySelector(`input[name="purchaseDate-${CSS.escape(draft.id)}"]`);
          const quantityInput = row.querySelector(`input[name="quantity-${CSS.escape(draft.id)}"]`);
          const original = originalAcquisitions.get(draft.id);
          const acquisition = createAcquisition({
            id: draft.id,
            purchaseDate: dateInput.value,
            quantity: Number(quantityInput.value),
            purchaseDateIsDefault: Boolean(
              original?.purchaseDateIsDefault && row.dataset.dateTouched !== 'true'
            ),
            recordedAt: draft.recordedAt,
          });
          if (
            original?.purchasedOn?.precision !== 'day' &&
            original?.purchasedOn &&
            row.dataset.dateTouched !== 'true'
          ) {
            acquisition.purchasedOn = { ...original.purchasedOn };
            acquisition.purchaseDateIsDefault = false;
          }
          return acquisition;
        });
        currentRecord = {
          ...currentRecord,
          acquisitions,
          note: form.elements.note.value.trim(),
          userTags: parseUserTags(form.elements.userTags.value),
          updatedAt: new Date().toISOString(),
        };
        await databasePut('products', currentRecord);
        announceArchiveChange(currentRecord.key);
        close();
        try {
          await onSaved(currentRecord);
        } catch (refreshError) {
          console.warn(`[${SCRIPT_LABEL}] Purchase editor refresh failed.`, refreshError);
        }
        notify('购入记录已更新。');
      } catch (error) {
        console.error(`[${SCRIPT_LABEL}] Purchase record update failed.`, error);
        status.textContent = error instanceof Error ? error.message : String(error);
        for (const button of form.querySelectorAll('button')) button.disabled = false;
      }
    });

    document.documentElement.append(host);
    recordList.querySelector('input')?.focus();
    return true;
  }

  async function exportArchiveMetadata() {
    const products = await databaseGetAll('products');
    const backup = {
      application: SCRIPT_LABEL,
      schemaVersion: ARCHIVE_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      includesImageData: false,
      products,
    };
    const date = new Date().toISOString().slice(0, 10);
    saveBlob(
      new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }),
      `melon-archive-records-${date}.json`
    );
    return products.length;
  }

  async function importArchiveMetadata(file) {
    const backup = JSON.parse(await file.text());
    if (
      !backup ||
      backup.application !== SCRIPT_LABEL ||
      backup.schemaVersion !== ARCHIVE_SCHEMA_VERSION ||
      !Array.isArray(backup.products)
    ) {
      throw new Error('这不是受支持的Melon Archive备份文件。');
    }
    let imported = 0;
    for (const incoming of backup.products) {
      if (!incoming?.key || !incoming.productId || !Array.isArray(incoming.acquisitions)) continue;
      const local = await databaseGet('products', incoming.key);
      await databasePut('products', mergeProductRecords(local, incoming));
      imported += 1;
    }
    return imported;
  }

  async function summarizeArchive() {
    const products = await databaseGetAll('products');
    const images = await databaseGetAll('images');
    return {
      productCount: products.filter((product) => getOwnedQuantity(product) > 0).length,
      ownedQuantity: products.reduce((sum, product) => sum + getOwnedQuantity(product), 0),
      imageCount: images.length,
      imageBytes: images.reduce((sum, image) => sum + (Number(image.byteSize) || 0), 0),
    };
  }

  function formatArchiveCurrency(value) {
    const amount = Math.max(0, Number(value) || 0);
    return `¥${Math.round(amount).toLocaleString('ja-JP')}`;
  }

  function formatArchiveDateTime(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '未记录' : date.toLocaleString('zh-CN');
  }

  function getArchiveCover(productRecord) {
    return [...(productRecord?.images ?? [])].sort((left, right) => {
      const leftRank = left.role === 'cover' ? 0 : 1;
      const rightRank = right.role === 'cover' ? 0 : 1;
      return leftRank - rightRank || (Number(left.order) || 0) - (Number(right.order) || 0);
    })[0] ?? null;
  }

  async function resolveArchiveImageUrl(image, objectUrls) {
    if (!image) return null;
    if (image.storageBackend === 'browser' && image.storageStatus === 'stored' && image.hash) {
      const storedImage = await databaseGet('images', image.hash);
      if (storedImage?.blob instanceof Blob) {
        const objectUrl = URL.createObjectURL(storedImage.blob);
        objectUrls.add(objectUrl);
        return objectUrl;
      }
    }
    if (image.storageBackend === 'directory' && image.storageStatus === 'stored' && image.localPath) {
      try {
        const directoryHandle = await getArchiveDirectoryHandle();
        const permission = await directoryHandle?.queryPermission?.({ mode: 'read' });
        const [directoryName, filename] = String(image.localPath).split('/');
        if (permission === 'granted' && directoryName && filename) {
          const imageDirectory = await directoryHandle.getDirectoryHandle(directoryName);
          const fileHandle = await imageDirectory.getFileHandle(filename);
          const objectUrl = URL.createObjectURL(await fileHandle.getFile());
          objectUrls.add(objectUrl);
          return objectUrl;
        }
      } catch {
        // 本地目录当前不可读时回退到页面原图地址。
      }
    }
    return image.sourceUrl ?? null;
  }

  function revokeObjectUrls(objectUrls) {
    for (const objectUrl of objectUrls) URL.revokeObjectURL(objectUrl);
    objectUrls.clear();
  }

  function appendDetailRow(list, label, value) {
    const term = document.createElement('dt');
    term.textContent = label;
    const description = document.createElement('dd');
    description.textContent = value || '未记录';
    list.append(term, description);
  }

  function createDetailSection(title) {
    const section = document.createElement('section');
    section.className = 'detail-section';
    const heading = document.createElement('h4');
    heading.textContent = title;
    section.append(heading);
    return section;
  }

  function createTagList(tags) {
    const list = document.createElement('ul');
    list.className = 'tag-list';
    for (const tag of uniqueNonEmpty(tags ?? [])) {
      const item = document.createElement('li');
      item.textContent = tag;
      list.append(item);
    }
    if (!list.childElementCount) {
      const item = document.createElement('li');
      item.textContent = '无';
      list.append(item);
    }
    return list;
  }

  async function openArchiveBrowser() {
    if (document.getElementById(ARCHIVE_BROWSER_ID)) return false;

    const previousFocus = document.activeElement;
    const host = document.createElement('div');
    host.id = ARCHIVE_BROWSER_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>${ARCHIVE_BROWSER_STYLES}</style>
      <div class="backdrop">
        <section class="dialog archive-dialog" role="dialog" aria-modal="true" aria-labelledby="melon-archive-browser-title">
          <header class="header">
            <h2 id="melon-archive-browser-title">🗃️ Melon Archive 购入记录</h2>
            <div class="archive-header-actions">
              <button type="button" data-action="export">⬇️导出JSON</button>
              <button type="button" data-action="import">⬆️合并导入</button>
              <input type="file" accept="application/json,.json" data-role="import-file" hidden>
              <button class="close" type="button" data-action="close" aria-label="关闭记录库">×</button>
            </div>
          </header>
          <div class="archive-controls">
            <div class="archive-stats">
              <div class="stat-card"><span>商品种类</span><strong data-stat="products">—</strong></div>
              <div class="stat-card"><span>持有总数</span><strong data-stat="quantity">—</strong></div>
              <div class="stat-card"><span>页面标价合计</span><strong data-stat="value">—</strong></div>
              <div class="stat-card"><span>关联浏览器图片</span><strong data-stat="images">—</strong></div>
            </div>
            <div class="archive-filters">
              <label><span>搜索</span><input type="search" data-filter="query" placeholder="标题、社团、作者、Tag或备注"></label>
              <label><span>展会</span><select data-filter="event"><option value="">全部展会</option></select></label>
              <label><span>分类／类型</span><select data-filter="category"><option value="">全部分类</option></select></label>
              <label><span>购入日起</span><input type="date" data-filter="dateFrom"></label>
              <label><span>购入日止</span><input type="date" data-filter="dateTo"></label>
              <label><span>排序</span><select data-filter="sort">
                <option value="purchase-desc">最近购入</option>
                <option value="recorded-desc">最近入库</option>
                <option value="publication-desc">発行日</option>
                <option value="title-asc">标题</option>
                <option value="price-desc">价格</option>
                <option value="quantity-desc">持有数量</option>
              </select></label>
              <label><span>备注</span><select data-filter="note">
                <option value="all">全部</option><option value="yes">有备注</option><option value="no">无备注</option>
              </select></label>
              <label><span>图片</span><select data-filter="image">
                <option value="all">全部</option><option value="stored">已保存图片</option><option value="missing">未保存图片</option>
              </select></label>
            </div>
            <div class="archive-actions">
              <button type="button" data-action="reset-filters">清除筛选</button>
              <p class="status" data-role="archive-message"></p>
            </div>
          </div>
          <div class="archive-workspace">
            <section class="archive-list-pane" aria-label="购入记录列表">
              <p class="archive-list-status" data-role="list-status">正在读取购入记录…</p>
              <ul class="archive-records" data-role="records"></ul>
              <nav class="archive-pagination" aria-label="记录分页">
                <button type="button" data-action="previous-page">上一页</button>
                <span data-role="page-status">第1页</span>
                <button type="button" data-action="next-page">下一页</button>
              </nav>
            </section>
            <aside class="archive-detail-pane" data-role="detail" aria-label="商品详情">
              <div class="detail-empty">选择一条记录查看完整资料</div>
            </aside>
          </div>
        </section>
      </div>
    `;

    const backdrop = shadow.querySelector('.backdrop');
    const recordsElement = shadow.querySelector('[data-role="records"]');
    const detailElement = shadow.querySelector('[data-role="detail"]');
    const listStatus = shadow.querySelector('[data-role="list-status"]');
    const pageStatus = shadow.querySelector('[data-role="page-status"]');
    const archiveMessage = shadow.querySelector('[data-role="archive-message"]');
    const importFile = shadow.querySelector('[data-role="import-file"]');
    const previousPageButton = shadow.querySelector('[data-action="previous-page"]');
    const nextPageButton = shadow.querySelector('[data-action="next-page"]');
    const listObjectUrls = new Set();
    const detailObjectUrls = new Set();
    let allProducts = [];
    let visibleProducts = [];
    let currentPage = 1;
    let selectedKey = null;
    let renderGeneration = 0;
    let searchTimer = 0;

    const close = () => {
      window.clearTimeout(searchTimer);
      revokeObjectUrls(listObjectUrls);
      revokeObjectUrls(detailObjectUrls);
      host.remove();
      previousFocus?.focus?.();
    };

    const readFilters = () => ({
      query: shadow.querySelector('[data-filter="query"]').value,
      event: shadow.querySelector('[data-filter="event"]').value,
      category: shadow.querySelector('[data-filter="category"]').value,
      dateFrom: shadow.querySelector('[data-filter="dateFrom"]').value,
      dateTo: shadow.querySelector('[data-filter="dateTo"]').value,
      note: shadow.querySelector('[data-filter="note"]').value,
      image: shadow.querySelector('[data-filter="image"]').value,
    });

    const findProduct = (key) => allProducts.find((product) => product.key === key) ?? null;

    const updateFilterOptions = () => {
      const eventSelect = shadow.querySelector('[data-filter="event"]');
      const categorySelect = shadow.querySelector('[data-filter="category"]');
      const currentEvent = eventSelect.value;
      const currentCategory = categorySelect.value;
      const events = uniqueNonEmpty(allProducts.map((product) => product?.titleParts?.event)).sort();
      const categories = uniqueNonEmpty(allProducts.flatMap(getArchiveCategories)).sort();
      eventSelect.replaceChildren(new Option('全部展会', ''));
      categorySelect.replaceChildren(new Option('全部分类', ''));
      for (const value of events) eventSelect.add(new Option(value, value));
      for (const value of categories) categorySelect.add(new Option(value, value));
      eventSelect.value = events.includes(currentEvent) ? currentEvent : '';
      categorySelect.value = categories.includes(currentCategory) ? currentCategory : '';
    };

    const loadImageInto = async (container, productRecord, image, generation, objectUrls) => {
      try {
        const url = await resolveArchiveImageUrl(image, objectUrls);
        if (!url || generation !== renderGeneration || !container.isConnected) return;
        const imageElement = document.createElement('img');
        imageElement.alt = `${productRecord.composedTitle || productRecord.originalTitle || '商品'} 封面`;
        imageElement.loading = 'lazy';
        imageElement.src = url;
        imageElement.addEventListener('error', () => {
          imageElement.remove();
          container.textContent = '图片不可用';
        }, { once: true });
        container.replaceChildren(imageElement);
      } catch {
        if (generation === renderGeneration && container.isConnected) container.textContent = '图片不可用';
      }
    };

    const deleteRecord = async (productRecord) => {
      const title = productRecord.composedTitle || productRecord.originalTitle || productRecord.productId;
      if (!window.confirm(`确定删除“${title}”的全部购入记录？\n\n共享图片Blob和本地目录文件不会立即删除。`)) return;
      try {
        await databaseDelete('products', productRecord.key);
        announceArchiveChange(productRecord.key);
        archiveMessage.textContent = '记录已删除；共享图片Blob和本地目录文件保持不变。';
        selectedKey = null;
        await loadProducts();
      } catch (error) {
        archiveMessage.textContent = `删除失败：${error instanceof Error ? error.message : String(error)}`;
      }
    };

    const renderDetail = async (productRecord) => {
      selectedKey = productRecord?.key ?? null;
      revokeObjectUrls(detailObjectUrls);
      detailElement.replaceChildren();
      detailElement.classList.toggle('is-open', Boolean(productRecord));
      for (const element of recordsElement.querySelectorAll('.archive-record')) {
        element.classList.toggle('is-selected', element.dataset.key === selectedKey);
      }
      if (!productRecord) {
        const empty = document.createElement('div');
        empty.className = 'detail-empty';
        empty.textContent = '选择一条记录查看完整资料';
        detailElement.append(empty);
        return;
      }

      const generation = renderGeneration;
      const content = document.createElement('div');
      content.className = 'detail-content';
      const heading = document.createElement('div');
      heading.className = 'detail-heading';
      const cover = document.createElement('div');
      cover.className = 'detail-cover';
      cover.textContent = '无封面';
      const headingText = document.createElement('div');
      const title = document.createElement('h3');
      title.textContent = productRecord.composedTitle || productRecord.originalTitle || '未命名商品';
      const actions = document.createElement('div');
      actions.className = 'detail-actions';
      const openButton = document.createElement('button');
      openButton.type = 'button';
      openButton.textContent = '🔗打开商品页';
      openButton.disabled = !productRecord.canonicalUrl;
      openButton.addEventListener('click', () => window.open(productRecord.canonicalUrl, '_blank', 'noopener'));
      const editButton = document.createElement('button');
      editButton.type = 'button';
      editButton.textContent = '⚙️编辑记录';
      editButton.addEventListener('click', () => {
        void openPurchaseEditor(productRecord.key, title.textContent, async (updatedRecord) => {
          await loadProducts(updatedRecord.key);
        }).catch((error) => {
          archiveMessage.textContent = `编辑器无法打开：${error instanceof Error ? error.message : String(error)}`;
        });
      });
      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.className = 'danger';
      deleteButton.textContent = '删除记录';
      deleteButton.addEventListener('click', () => void deleteRecord(productRecord));
      const closeDetailButton = document.createElement('button');
      closeDetailButton.type = 'button';
      closeDetailButton.textContent = '关闭详情';
      closeDetailButton.addEventListener('click', () => void renderDetail(null));
      actions.append(openButton, editButton, deleteButton, closeDetailButton);
      headingText.append(title, actions);
      heading.append(cover, headingText);
      content.append(heading);
      void loadImageInto(cover, productRecord, getArchiveCover(productRecord), generation, detailObjectUrls);

      const overview = createDetailSection('商品与购入信息');
      const overviewGrid = document.createElement('dl');
      overviewGrid.className = 'detail-grid';
      appendDetailRow(overviewGrid, '商品ID', productRecord.productId);
      appendDetailRow(overviewGrid, '原始标题', productRecord.originalTitle);
      appendDetailRow(overviewGrid, '展会', productRecord.titleParts?.event);
      appendDetailRow(overviewGrid, '社团', productRecord.titleParts?.circle);
      appendDetailRow(overviewGrid, '作者', productRecord.titleParts?.author);
      appendDetailRow(overviewGrid, '分类', getArchiveCategories(productRecord).join('／'));
      appendDetailRow(overviewGrid, '発行日', productRecord.details?.publicationDate);
      appendDetailRow(overviewGrid, '発売日', productRecord.details?.releaseDate);
      appendDetailRow(overviewGrid, '页面标价', productRecord.details?.listedPrice ? formatArchiveCurrency(productRecord.details.listedPrice) : '未记录');
      appendDetailRow(overviewGrid, '版型／媒体', productRecord.details?.format);
      appendDetailRow(overviewGrid, '页数', productRecord.details?.pageCount ? String(productRecord.details.pageCount) : '未记录');
      appendDetailRow(overviewGrid, '对象年龄', productRecord.details?.audience);
      appendDetailRow(overviewGrid, '持有数量', String(getOwnedQuantity(productRecord)));
      appendDetailRow(overviewGrid, '首次入库', formatArchiveDateTime(productRecord.recordedAt));
      appendDetailRow(overviewGrid, '最后更新', formatArchiveDateTime(productRecord.updatedAt));
      overview.append(overviewGrid);
      content.append(overview);

      if (Object.keys(productRecord.details?.rawFields ?? {}).length) {
        const rawFieldsSection = createDetailSection('页面详情字段');
        const rawFieldsGrid = document.createElement('dl');
        rawFieldsGrid.className = 'detail-grid';
        for (const [label, value] of Object.entries(productRecord.details.rawFields)) {
          appendDetailRow(rawFieldsGrid, label, value);
        }
        rawFieldsSection.append(rawFieldsGrid);
        content.append(rawFieldsSection);
      }

      const acquisitionsSection = createDetailSection('购入批次');
      const acquisitionsGrid = document.createElement('dl');
      acquisitionsGrid.className = 'detail-grid';
      for (const [index, acquisition] of (productRecord.acquisitions ?? []).entries()) {
        const purchaseDate = acquisition.purchasedOn?.value || '未记录';
        const defaultLabel = acquisition.purchaseDateIsDefault ? '（発行日默认值）' : '';
        appendDetailRow(
          acquisitionsGrid,
          `批次${index + 1}`,
          `${purchaseDate}${defaultLabel}／数量${acquisition.quantity}／入库${formatArchiveDateTime(acquisition.recordedAt)}`
        );
      }
      acquisitionsSection.append(acquisitionsGrid);
      content.append(acquisitionsSection);

      const personalSection = createDetailSection('个人整理');
      const note = document.createElement('p');
      note.className = 'detail-text';
      note.textContent = productRecord.note || '无备注';
      personalSection.append(note, createTagList(productRecord.userTags));
      content.append(personalSection);

      const tagsSection = createDetailSection('官方Tag');
      tagsSection.append(createTagList(productRecord.officialTags));
      content.append(tagsSection);

      const descriptions = [
        ['特典信息', productRecord.descriptions?.bonusInformation],
        ['社团评论／作品详情', productRecord.descriptions?.circleComment],
        ['工作人员推荐', productRecord.descriptions?.staffRecommendation],
      ].filter(([, value]) => Boolean(value));
      if (descriptions.length) {
        const descriptionSection = createDetailSection('页面说明');
        for (const [label, value] of descriptions) {
          const subheading = document.createElement('h4');
          subheading.textContent = label;
          const paragraph = document.createElement('p');
          paragraph.className = 'detail-text';
          paragraph.textContent = value;
          descriptionSection.append(subheading, paragraph);
        }
        content.append(descriptionSection);
      }

      if ((productRecord.images ?? []).length) {
        const imageSection = createDetailSection('归档图片');
        const gallery = document.createElement('div');
        gallery.className = 'detail-gallery';
        for (const image of productRecord.images) {
          const imageContainer = document.createElement('div');
          imageContainer.className = 'detail-image';
          imageContainer.textContent = `${image.role || '图片'}：${image.storageStatus || '未知状态'}`;
          gallery.append(imageContainer);
          void loadImageInto(imageContainer, productRecord, image, generation, detailObjectUrls);
        }
        imageSection.append(gallery);
        content.append(imageSection);
      }
      detailElement.append(content);
    };

    const renderRecords = () => {
      renderGeneration += 1;
      const generation = renderGeneration;
      revokeObjectUrls(listObjectUrls);
      recordsElement.replaceChildren();
      const totalPages = Math.max(1, Math.ceil(visibleProducts.length / ARCHIVE_PAGE_SIZE));
      currentPage = Math.min(Math.max(1, currentPage), totalPages);
      const start = (currentPage - 1) * ARCHIVE_PAGE_SIZE;
      const pageProducts = visibleProducts.slice(start, start + ARCHIVE_PAGE_SIZE);
      listStatus.textContent = `显示${visibleProducts.length}条记录中的${pageProducts.length}条（每页${ARCHIVE_PAGE_SIZE}条）`;
      pageStatus.textContent = `第${currentPage}／${totalPages}页`;
      previousPageButton.disabled = currentPage <= 1;
      nextPageButton.disabled = currentPage >= totalPages;
      if (!pageProducts.length) {
        const empty = document.createElement('li');
        empty.className = 'empty-results';
        empty.textContent = '没有符合条件的购入记录。';
        recordsElement.append(empty);
        void renderDetail(null);
        return;
      }

      for (const productRecord of pageProducts) {
        const item = document.createElement('li');
        item.className = 'archive-record';
        item.dataset.key = productRecord.key;
        item.tabIndex = 0;
        item.setAttribute('role', 'button');
        item.setAttribute('aria-label', `查看${productRecord.composedTitle || productRecord.originalTitle || '商品'}详情`);
        const cover = document.createElement('div');
        cover.className = 'record-cover';
        cover.textContent = '无封面';
        const recordContent = document.createElement('div');
        recordContent.className = 'record-content';
        const title = document.createElement('p');
        title.className = 'record-title';
        title.textContent = productRecord.composedTitle || productRecord.originalTitle || '未命名商品';
        const metadata = document.createElement('p');
        metadata.className = 'record-meta';
        metadata.textContent = uniqueNonEmpty([
          productRecord.titleParts?.event,
          productRecord.titleParts?.circle,
          productRecord.titleParts?.author,
          productRecord.titleParts?.genre,
        ]).join('／') || '无分类信息';
        const purchase = document.createElement('p');
        purchase.className = 'record-purchase';
        const latestPurchaseDate = getLatestPurchaseDate(productRecord) || '购入日未记录';
        const listedPrice = productRecord.details?.listedPrice
          ? formatArchiveCurrency(productRecord.details.listedPrice)
          : '价格未记录';
        purchase.textContent = `${latestPurchaseDate}／持有${getOwnedQuantity(productRecord)}／${listedPrice}`;
        recordContent.append(title, metadata, purchase);
        const actions = document.createElement('div');
        actions.className = 'record-actions';
        const openButton = document.createElement('button');
        openButton.type = 'button';
        openButton.textContent = '打开';
        openButton.disabled = !productRecord.canonicalUrl;
        openButton.addEventListener('click', (event) => {
          event.stopPropagation();
          window.open(productRecord.canonicalUrl, '_blank', 'noopener');
        });
        const editButton = document.createElement('button');
        editButton.type = 'button';
        editButton.textContent = '编辑';
        editButton.addEventListener('click', (event) => {
          event.stopPropagation();
          void openPurchaseEditor(productRecord.key, title.textContent, async (updatedRecord) => {
            await loadProducts(updatedRecord.key);
          }).catch((error) => {
            archiveMessage.textContent = `编辑器无法打开：${error instanceof Error ? error.message : String(error)}`;
          });
        });
        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.className = 'danger';
        deleteButton.textContent = '删除';
        deleteButton.addEventListener('click', (event) => {
          event.stopPropagation();
          void deleteRecord(productRecord);
        });
        actions.append(openButton, editButton, deleteButton);
        item.append(cover, recordContent, actions);
        item.addEventListener('click', () => void renderDetail(productRecord));
        item.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          void renderDetail(productRecord);
        });
        item.classList.toggle('is-selected', productRecord.key === selectedKey);
        recordsElement.append(item);
        void loadImageInto(cover, productRecord, getArchiveCover(productRecord), generation, listObjectUrls);
      }
    };

    const applyFilters = ({ keepPage = false } = {}) => {
      if (!keepPage) currentPage = 1;
      const sortKey = shadow.querySelector('[data-filter="sort"]').value;
      visibleProducts = sortArchiveProducts(filterArchiveProducts(allProducts, readFilters()), sortKey);
      renderRecords();
    };

    const updateStats = () => {
      const summary = summarizePurchaseProducts(allProducts);
      shadow.querySelector('[data-stat="products"]').textContent = summary.productCount.toLocaleString('zh-CN');
      shadow.querySelector('[data-stat="quantity"]').textContent = summary.ownedQuantity.toLocaleString('zh-CN');
      shadow.querySelector('[data-stat="value"]').textContent = formatArchiveCurrency(summary.listedValue);
      shadow.querySelector('[data-stat="images"]').textContent = `${summary.imageCount.toLocaleString('zh-CN')}张／${formatBytes(summary.imageBytes)}`;
    };

    async function loadProducts(preferredKey = null) {
      allProducts = (await databaseGetAll('products')).filter((product) => getOwnedQuantity(product) > 0);
      updateFilterOptions();
      updateStats();
      applyFilters({ keepPage: true });
      const productRecord = preferredKey ? findProduct(preferredKey) : findProduct(selectedKey);
      await renderDetail(productRecord);
    }

    for (const button of shadow.querySelectorAll('[data-action="close"]')) {
      button.addEventListener('click', close);
    }
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) close();
    });
    host.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !document.getElementById(PURCHASE_MODAL_ID)) close();
    });
    shadow.querySelector('[data-filter="query"]').addEventListener('input', () => {
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => applyFilters(), 180);
    });
    for (const control of shadow.querySelectorAll('[data-filter]:not([data-filter="query"])')) {
      control.addEventListener('change', () => applyFilters());
    }
    shadow.querySelector('[data-action="reset-filters"]').addEventListener('click', () => {
      for (const control of shadow.querySelectorAll('[data-filter]')) {
        if (control.dataset.filter === 'sort') control.value = 'purchase-desc';
        else if (control.tagName === 'SELECT') control.selectedIndex = 0;
        else control.value = '';
      }
      applyFilters();
    });
    previousPageButton.addEventListener('click', () => {
      currentPage -= 1;
      renderRecords();
    });
    nextPageButton.addEventListener('click', () => {
      currentPage += 1;
      renderRecords();
    });
    shadow.querySelector('[data-action="export"]').addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      archiveMessage.textContent = '正在导出记录…';
      try {
        const count = await exportArchiveMetadata();
        archiveMessage.textContent = `已导出${count}条商品记录。`;
      } catch (error) {
        archiveMessage.textContent = `导出失败：${error instanceof Error ? error.message : String(error)}`;
      } finally {
        button.disabled = false;
      }
    });
    shadow.querySelector('[data-action="import"]').addEventListener('click', () => {
      importFile.value = '';
      importFile.click();
    });
    importFile.addEventListener('change', async () => {
      const file = importFile.files?.[0];
      if (!file) return;
      archiveMessage.textContent = '正在合并导入记录…';
      try {
        const count = await importArchiveMetadata(file);
        announceArchiveChange();
        archiveMessage.textContent = `已合并导入${count}条商品记录。`;
        await loadProducts();
      } catch (error) {
        archiveMessage.textContent = `导入失败：${error instanceof Error ? error.message : String(error)}`;
      }
    });

    document.documentElement.append(host);
    try {
      await loadProducts();
      shadow.querySelector('[data-filter="query"]').focus();
    } catch (error) {
      listStatus.textContent = `记录库读取失败：${error instanceof Error ? error.message : String(error)}`;
    }
    return true;
  }

  function formatBytes(value) {
    const bytes = Math.max(0, Number(value) || 0);
    if (bytes < 1024) return `${bytes} B`;
    const units = ['KiB', 'MiB', 'GiB', 'TiB'];
    let amount = bytes;
    let unit = units[0];
    for (const nextUnit of units) {
      amount /= 1024;
      unit = nextUnit;
      if (amount < 1024) break;
    }
    return `${amount.toFixed(amount >= 100 ? 0 : amount >= 10 ? 1 : 2)} ${unit}`;
  }

  /**
   * @param {string} label
   * @param {string} [modifier]
   * @returns {HTMLButtonElement}
   */
  function createButton(label, modifier = '') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `melon-archive-button${modifier ? ` melon-archive-button--${modifier}` : ''}`;
    button.textContent = label;
    button.title = label;
    return button;
  }

  /**
   * 复制单个规范化字段。
   * @param {string} value
   * @param {string} label
   * @param {HTMLButtonElement} button
   */
  function copyField(value, label, button) {
    if (!value) return;
    GM_setClipboard(value, 'text');
    setButtonDone(button, `✅ ${label}已复制`);
    const previousTimer = Number(button.dataset.resetTimer);
    if (previousTimer) window.clearTimeout(previousTimer);
    button.dataset.resetTimer = String(
      window.setTimeout(() => {
        button.textContent = button.dataset.defaultText ?? button.textContent;
        button.classList.remove('is-done');
        delete button.dataset.resetTimer;
      }, 1_200)
    );
  }

  /**
   * 生成并复制当前商品标题。
   * @param {() => string} getTitle
   * @param {HTMLButtonElement} button
   * @returns {string|null}
   */
  function copyTitle(getTitle, button) {
    const title = getTitle();
    if (!title) {
      button.textContent = '❌ 未找到标题';
      notify('未能从页面提取商品标题，页面结构可能已经变化。');
      return null;
    }

    GM_setClipboard(title, 'text');
    setButtonDone(button, '✅ 已复制');
    return title;
  }

  /**
   * 下载封面；仅在用户显式启用设置时同时复制标题。
   * @param {typeof SITE_DEFINITION} site
   * @param {() => string} getTitle
   * @param {HTMLButtonElement} button
   * @param {boolean} copyTitleOnDownload
   */
  async function downloadCover(site, getTitle, button, copyTitleOnDownload) {
    const title = getTitle();
    if (!title) {
      button.textContent = '❌ 未找到标题';
      notify('未能从页面提取商品标题，页面结构可能已经变化。');
      return;
    }
    if (copyTitleOnDownload) GM_setClipboard(title, 'text');

    const coverUrl = findCoverUrl(site);
    if (!coverUrl) {
      button.textContent = '❌ 未找到封面';
      notify('未找到封面图片，图片可能尚未加载或页面结构已经变化。');
      return;
    }

    button.disabled = true;
    button.classList.add('is-busy');
    button.textContent = '⏳ 下载中…';

    try {
      const blob = await downloadBlob(coverUrl);
      const extension = inferImageExtension(blob.type, coverUrl);
      saveBlob(blob, `${sanitizeFilename(title)}.${extension}`);
      setButtonDone(button, '✅ 已下载');
    } catch (error) {
      console.error(`[${SCRIPT_LABEL}] Cover download failed.`, error);
      button.disabled = false;
      button.classList.remove('is-busy');
      button.textContent = '❌ 下载失败';
      notify(`封面下载失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * @param {HTMLFormElement} form
   * @param {typeof DEFAULT_SETTINGS} settings
   */
  function writeSettingsForm(form, settings) {
    for (const input of form.querySelectorAll('[data-setting]')) {
      if (input.type === 'checkbox') input.checked = Boolean(settings[input.dataset.setting]);
      else input.value = settings[input.dataset.setting];
    }
  }

  /**
   * @param {HTMLFormElement} form
   * @returns {typeof DEFAULT_SETTINGS}
   */
  function readSettingsForm(form) {
    const settings = { schemaVersion: SETTINGS_SCHEMA_VERSION };
    for (const input of form.querySelectorAll('[data-setting]')) {
      settings[input.dataset.setting] = input.type === 'checkbox' ? input.checked : input.value;
    }
    return normalizeSettings(settings);
  }

  /**
   * 在Shadow DOM中显示设置窗口，避免与商店页面样式相互影响。
   * @returns {boolean}
   */
  function openSettingsDialog() {
    if (document.getElementById(SETTINGS_MODAL_ID)) return false;

    const previousFocus = document.activeElement;
    const host = document.createElement('div');
    host.id = SETTINGS_MODAL_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>${SETTINGS_STYLES}</style>
      <div class="backdrop">
        <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="melon-archive-settings-title">
          <header class="header">
            <h2 id="melon-archive-settings-title">⚙️ Melon Archive 设置</h2>
            <button class="close" type="button" data-action="close" aria-label="关闭设置">×</button>
          </header>
          <form>
            <div class="body">
              <fieldset>
                <legend>页面功能</legend>
                <label class="option"><input type="checkbox" data-setting="includeBracketedContent">默认表示【】内容</label>
                <label class="option"><input type="checkbox" data-setting="enablePriceCopy">启用价格点击复制</label>
                <label class="option"><input type="checkbox" data-setting="showIssueDate">显示発行日</label>
                <label class="option"><input type="checkbox" data-setting="moveFavoriteActions">移动收藏与愿望单按钮</label>
                <label class="option"><input type="checkbox" data-setting="showFieldButtons">显示五个字段复制按钮</label>
                <label class="option"><input type="checkbox" data-setting="enablePurchaseRecords">启用私人购买记录</label>
                <label class="option"><input type="checkbox" data-setting="copyTitleOnDownload">下载封面时同时复制标题</label>
              </fieldset>
              <fieldset>
                <legend>拼接标题格式</legend>
                <label class="option"><input type="checkbox" data-setting="includeEvent">包含展会</label>
                <label class="option"><input type="checkbox" data-setting="includeCircle">包含社团</label>
                <label class="option"><input type="checkbox" data-setting="includeAuthor">包含作者</label>
                <label class="option"><input type="checkbox" data-setting="includeGenre">包含分类</label>
                <p class="hint">商品标题始终保留。设置保存后将刷新当前页面。</p>
              </fieldset>
              <fieldset>
                <legend>购买记录图片</legend>
                <label class="field"><span>图片保存后端</span><select data-setting="imageBackend">
                  <option value="browser">浏览器数据库</option>
                  <option value="directory">用户指定的本地目录</option>
                </select></label>
                <label class="field"><span>保存范围</span><select data-setting="imageScope">
                  <option value="thumbnail">仅保存压缩封面缩略图（推荐）</option>
                  <option value="cover">保存完整封面</option>
                  <option value="all">保存封面、预览图和特典图</option>
                </select></label>
                <div class="inline-actions">
                  <button type="button" data-action="directory">📁选择本地归档目录</button>
                  <button type="button" data-action="persist">🛡️申请浏览器持久存储</button>
                </div>
                <p class="hint">本地目录功能需要Chrome或Edge。请只授权专用目录；图片按SHA-256去重。</p>
                <p class="status" data-role="directory-status"></p>
              </fieldset>
              <fieldset>
                <legend>数据库与备份</legend>
                <p class="status" data-role="archive-status">正在读取数据库状态…</p>
                <div class="inline-actions">
                  <button type="button" data-action="export">⬇️导出记录JSON</button>
                  <button type="button" data-action="import">⬆️合并导入JSON</button>
                  <input type="file" accept="application/json,.json" data-role="import-file" hidden>
                </div>
                <p class="hint">JSON包含商品资料和购买记录，不包含浏览器数据库中的图片Blob。本地目录中的图片文件不会被修改。</p>
              </fieldset>
            </div>
            <footer class="actions">
              <button type="button" data-action="reset">恢复默认</button>
              <button type="button" data-action="close">取消</button>
              <button class="save" type="submit">保存并刷新</button>
            </footer>
          </form>
        </section>
      </div>
    `;

    const form = shadow.querySelector('form');
    const backdrop = shadow.querySelector('.backdrop');
    const archiveStatus = shadow.querySelector('[data-role="archive-status"]');
    const directoryStatus = shadow.querySelector('[data-role="directory-status"]');
    const importFile = shadow.querySelector('[data-role="import-file"]');
    writeSettingsForm(form, loadSettings());

    const refreshArchiveStatus = async () => {
      try {
        const summary = await summarizeArchive();
        archiveStatus.textContent = `已购买商品${summary.productCount}件，持有数量${summary.ownedQuantity}，浏览器图片${summary.imageCount}张（${formatBytes(summary.imageBytes)}）。`;
        const handle = await getArchiveDirectoryHandle();
        directoryStatus.textContent = handle
          ? `已选择目录：${handle.name}（写入时可能需要重新授权）`
          : '尚未选择本地归档目录。';
      } catch (error) {
        archiveStatus.textContent = `数据库状态读取失败：${
          error instanceof Error ? error.message : String(error)
        }`;
      }
    };
    void refreshArchiveStatus();

    const close = () => {
      host.remove();
      previousFocus?.focus?.();
    };

    for (const button of shadow.querySelectorAll('[data-action="close"]')) {
      button.addEventListener('click', close);
    }
    shadow.querySelector('[data-action="reset"]').addEventListener('click', () => {
      writeSettingsForm(form, DEFAULT_SETTINGS);
    });
    shadow.querySelector('[data-action="directory"]').addEventListener('click', async () => {
      directoryStatus.textContent = '正在选择目录…';
      try {
        const handle = await selectArchiveDirectory();
        directoryStatus.textContent = `已选择目录：${handle.name}`;
        form.querySelector('[data-setting="imageBackend"]').value = 'directory';
      } catch (error) {
        if (error?.name === 'AbortError') directoryStatus.textContent = '已取消选择目录。';
        else directoryStatus.textContent = error instanceof Error ? error.message : String(error);
      }
    });
    shadow.querySelector('[data-action="persist"]').addEventListener('click', async () => {
      if (!navigator.storage?.persist) {
        directoryStatus.textContent = '当前浏览器不支持持久存储申请。';
        return;
      }
      try {
        const persisted = await navigator.storage.persist();
        directoryStatus.textContent = persisted
          ? '浏览器已允许持久保存站点数据库；用户主动清除数据时仍会删除。'
          : '浏览器未批准持久存储申请，请继续定期导出备份。';
      } catch (error) {
        directoryStatus.textContent = `持久存储申请失败：${
          error instanceof Error ? error.message : String(error)
        }`;
      }
    });
    shadow.querySelector('[data-action="export"]').addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const count = await exportArchiveMetadata();
        archiveStatus.textContent = `已导出${count}条商品记录。`;
      } catch (error) {
        archiveStatus.textContent = `导出失败：${error instanceof Error ? error.message : String(error)}`;
      } finally {
        button.disabled = false;
      }
    });
    shadow.querySelector('[data-action="import"]').addEventListener('click', () => {
      importFile.value = '';
      importFile.click();
    });
    importFile.addEventListener('change', async () => {
      const file = importFile.files?.[0];
      if (!file) return;
      archiveStatus.textContent = '正在合并导入记录…';
      try {
        const count = await importArchiveMetadata(file);
        announceArchiveChange();
        archiveStatus.textContent = `已合并导入${count}条商品记录。`;
        await refreshArchiveStatus();
      } catch (error) {
        archiveStatus.textContent = `导入失败：${error instanceof Error ? error.message : String(error)}`;
      }
    });
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) close();
    });
    host.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') close();
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      saveSettings(readSettingsForm(form));
      window.location.reload();
    });

    document.documentElement.append(host);
    shadow.querySelector('input[data-setting]')?.focus();
    return true;
  }

  function registerMenus() {
    GM_registerMenuCommand('⚙️ Melon Archive 设置', openSettingsDialog);
    GM_registerMenuCommand('🗃️ 查看购入记录', () => {
      void openArchiveBrowser().catch((error) => {
        console.error(`[${SCRIPT_LABEL}] Archive browser failed.`, error);
        notify(`购入记录库无法打开：${error instanceof Error ? error.message : String(error)}`);
      });
    });
  }

  /**
   * @param {typeof SITE_DEFINITION} site
   * @param {typeof DEFAULT_SETTINGS} settings
   */
  async function injectUi(site, settings) {
    if (document.getElementById(UI_ID)) return;

    try {
      const anchor = await waitForElement(site.anchorSelector);
      if (document.getElementById(UI_ID)) return;

      const container = document.createElement('div');
      container.id = UI_ID;
      container.setAttribute('role', 'group');
      container.setAttribute('aria-label', '同人志归档操作');
      container.style.setProperty('--melon-archive-copy-color', site.copyButtonColor);
      container.style.setProperty('--melon-archive-download-color', site.downloadButtonColor);
      container.style.setProperty('--melon-archive-purchase-color', site.purchaseButtonColor);
      container.style.setProperty('--melon-archive-action-text', site.actionTextColor);

      const buttonGroup = document.createElement('div');
      buttonGroup.className = 'melon-archive-buttons';
      const copyButton = createButton('📋复制信息', 'copy');
      const downloadButton = createButton('📥下载封面', 'download');
      const purchaseButton = createButton('🛍️标记已购入', 'purchase');
      const purchaseEditButton = createButton('⚙️', 'purchase-edit');
      purchaseEditButton.hidden = true;
      purchaseEditButton.setAttribute('aria-label', '修改购入记录');
      const product = extractProduct(site);
      if (GM_getValue(SHOW_EVENTS_KEY, true) && product.rawTitle && Object.keys(product.info).length) {
        const productId = new URL(window.location.href).searchParams.get('product_id');
        void rememberEvent(productId, product.info);
      }
      const isDoujinProduct = extractHeaderClassifications().headerLabels.some((label) =>
        label.includes('同人')
      );
      if (settings.showIssueDate) insertIssueDate(site, product.info);
      if (settings.enablePriceCopy) enablePriceCopy(site);
      let includeBracketedContent = settings.includeBracketedContent;

      const getCurrentOptions = () => ({
        includeBracketedContent,
        includeEvent: settings.includeEvent,
        includeCircle: settings.includeCircle,
        includeAuthor: settings.includeAuthor,
        includeGenre: settings.includeGenre,
      });
      const getCurrentParts = () =>
        buildTitleParts(product, { includeBracketedContent });
      const getCurrentTitle = () => buildTitle(product, getCurrentOptions());
      const updatePageTitle = () => {
        const title = getCurrentTitle();
        if (title) anchor.textContent = title;
      };

      copyButton.addEventListener('click', () => copyTitle(getCurrentTitle, copyButton));
      downloadButton.addEventListener('click', () =>
        void downloadCover(site, getCurrentTitle, downloadButton, settings.copyTitleOnDownload)
      );
      purchaseButton.addEventListener('click', () => {
        void (async () => {
          const storedRecord = await databaseGet('products', getProductIdentity().key);
          if (getOwnedQuantity(storedRecord) > 0) {
            notify('该商品已购入，请使用右侧齿轮修改记录。');
            return;
          }
          purchaseButton.disabled = true;
          purchaseButton.classList.add('is-busy');
          purchaseButton.textContent = '⏳正在入库…';
          let savedRecord = await quickAddPurchase(
            site,
            product,
            getCurrentTitle(),
            storedRecord
          );
          updatePurchaseControls(purchaseButton, purchaseEditButton, savedRecord);
          purchaseButton.textContent = '⏳归档图片…';
          try {
            savedRecord = await archiveProductImages(savedRecord, settings);
            await databasePut('products', savedRecord);
          } catch (archiveError) {
            console.warn(`[${SCRIPT_LABEL}] Purchase saved without image archive.`, archiveError);
            notify(
              `购入记录已保存，但图片归档失败：${
                archiveError instanceof Error ? archiveError.message : String(archiveError)
              }`
            );
          } finally {
            purchaseButton.disabled = false;
            purchaseButton.classList.remove('is-busy');
            updatePurchaseControls(purchaseButton, purchaseEditButton, savedRecord);
          }
        })().catch((error) => {
          console.error(`[${SCRIPT_LABEL}] Purchase quick add failed.`, error);
          purchaseButton.disabled = false;
          purchaseButton.classList.remove('is-busy');
          updatePurchaseControls(purchaseButton, purchaseEditButton, null);
          notify(`购入记录保存失败：${error instanceof Error ? error.message : String(error)}`);
        });
      });
      purchaseEditButton.addEventListener('click', () => {
        void openPurchaseEditor(
          getProductIdentity().key,
          getCurrentTitle(),
          (updatedRecord) => updatePurchaseControls(purchaseButton, purchaseEditButton, updatedRecord)
        ).catch(
          (error) => {
            console.error(`[${SCRIPT_LABEL}] Purchase editor failed.`, error);
            notify(`购入记录无法打开：${error instanceof Error ? error.message : String(error)}`);
          }
        );
      });

      const fieldPanelTarget = document.querySelector(site.fieldPanelSelector);
      const fieldPanel = document.createElement('div');
      fieldPanel.id = FIELD_PANEL_ID;
      fieldPanel.setAttribute('role', 'group');
      fieldPanel.setAttribute('aria-label', '单项信息复制');
      fieldPanel.style.setProperty('--melon-archive-field-color', site.fieldButtonColor);
      fieldPanel.style.setProperty('--melon-archive-field-text', site.fieldButtonTextColor);
      fieldPanel.style.setProperty(
        '--melon-archive-field-unavailable-color',
        site.unavailableFieldButtonColor
      );
      fieldPanel.style.setProperty(
        '--melon-archive-field-unavailable-text',
        site.unavailableFieldButtonTextColor
      );

      const fieldButtons = FIELD_COPY_BUTTONS.map(({ key, label }) => {
        const button = createButton('', 'field');
        button.addEventListener('click', () => copyField(getCurrentParts()[key], label, button));
        return { key, label, button };
      });

      const updateFieldButtons = () => {
        const parts = getCurrentParts();
        for (const { key, label, button } of fieldButtons) {
          const value = parts[key];
          const isAvailable = Boolean(value);
          const text = isAvailable
            ? formatFieldButtonText(label, value)
            : formatUnavailableFieldButtonText(label);
          button.disabled = !isAvailable;
          button.classList.toggle('is-unavailable', !isAvailable);
          button.textContent = text;
          button.title = text;
          button.dataset.defaultText = text;
        }
      };

      buttonGroup.append(copyButton, downloadButton);
      if (settings.enablePurchaseRecords && isDoujinProduct) {
        buttonGroup.append(purchaseButton, purchaseEditButton);
        window.addEventListener(ARCHIVE_CHANGED_EVENT, (event) => {
          const changedKey = event.detail?.productKey;
          const currentKey = getProductIdentity().key;
          if (changedKey && changedKey !== currentKey) return;
          void databaseGet('products', currentKey)
            .then((storedProduct) =>
              updatePurchaseControls(purchaseButton, purchaseEditButton, storedProduct)
            )
            .catch((error) =>
              console.warn(`[${SCRIPT_LABEL}] Purchase controls refresh failed.`, error)
            );
        });
        try {
          const storedProduct = await databaseGet('products', getProductIdentity().key);
          updatePurchaseControls(purchaseButton, purchaseEditButton, storedProduct);
        } catch (error) {
          console.warn(`[${SCRIPT_LABEL}] Purchase database is unavailable.`, error);
          purchaseButton.disabled = true;
          purchaseButton.textContent = '❌记录不可用';
        }
      }

      if (hasBracketedContent(product.rawTitle)) {
        const optionLabel = document.createElement('label');
        optionLabel.className = 'melon-archive-option';
        const includeBracketedCheckbox = document.createElement('input');
        includeBracketedCheckbox.type = 'checkbox';
        includeBracketedCheckbox.checked = settings.includeBracketedContent;
        const optionText = document.createElement('span');
        optionText.textContent = '表示【】内容';
        optionLabel.append(includeBracketedCheckbox, optionText);

        includeBracketedCheckbox.addEventListener('change', () => {
          includeBracketedContent = includeBracketedCheckbox.checked;
          updatePageTitle();
          updateFieldButtons();
        });
        buttonGroup.append(optionLabel);
      }

      container.append(buttonGroup);
      anchor.after(container);
      try {
        installLocalCart(product, buttonGroup);
      } catch (error) {
        console.warn('[Melon Archive] 临时购物车不可用', error);
      }
      if (settings.showFieldButtons) {
        updateFieldButtons();
        const fieldButtonElements = fieldButtons.map(({ button }) => button);
        fieldPanel.append(...fieldButtonElements);
        if (fieldPanelTarget) {
          fieldPanelTarget.classList.add('melon-archive-has-fields');
          fieldPanelTarget.prepend(fieldPanel);
        } else {
          fieldPanel.classList.add('melon-archive-fields--fallback');
          container.append(fieldPanel);
        }
      }
      updatePageTitle();
      if (settings.moveFavoriteActions) moveFavoriteActions(site);
    } catch (error) {
      console.error(`[${SCRIPT_LABEL}] UI injection failed.`, error);
      notify(`按钮注入失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const CART_PREFIX = 'localCart.v1.';
  const CART_BACKUP = 'localCartBeforeClear';
  const CART_GROUPS = { reserve: '预约', stock: '现货', sold: '缺货', unknown: '待确认' };

  function cartStatus(stock, action, notes = '') {
    const text = normalizeSpaces(stock + ' ' + action).normalize('NFKC');
    if (/予約(?:受付)?終了|受付終了|在庫(?:なし|無し|切れ|×)|品切|売り切れ|完売|販売終了|入荷通知|再販希望|再入荷希望|売切|通販終了|取扱終了/u.test(text)) return 'sold';
    if (/好評受付中|予約受付中|予約可能|予約する|予約商品|予約中|予約カート|予約販売|予約可|予約品|^予約(?: |$)/u.test(text) ||
        /予約受付中|予約商品|予約販売/u.test(notes)) return 'reserve';
    if (/在庫(?:あり|有|僅|わずか|少|○|△)|残りわずか|カートに入れる/u.test(text)) return 'stock';
    return 'unknown';
  }

  function isCartNotice(source) {
    if (!source) return false;
    try {
      const url = new URL(source);
      return url.pathname.endsWith('/resize_image.php') && url.searchParams.getAll('c').includes('1');
    } catch {
      return false;
    }
  }

  function needsCartPresentation(item) {
    return item.byline === undefined || isCartNotice(item.cover);
  }

  function cartPresentation(page, url, product) {
    const byline = buildTitle({ info: product.info }, { includeGenre: false });
    const image = page.querySelector(SITE_DEFINITION.cartCover);
    const sources = [
      image?.currentSrc, image?.getAttribute('src'),
      image?.getAttribute('data-src'), image?.getAttribute('data-lazy'), image?.getAttribute('data-original'),
      image?.closest?.('a[data-size], a[href*="resize_image.php"]')?.getAttribute('href'),
      page.querySelector('meta[property="og:image"]')?.getAttribute('content'),
    ];
    for (const source of sources) {
      if (!source) continue;
      try {
        const cover = new URL(source, url);
        if (cover.protocol !== 'https:' || NOW_PRINTING_PATTERN.test(cover.href) || isCartNotice(cover.href)) continue;
        return { byline, cover: cover.href };
      } catch { /* Try the next image. */ }
    }
    return { byline, cover: null };
  }

  function readCartItem(page, url, title, product) {
    const site = SITE_DEFINITION;
    const stock = page.querySelector(site.cartStock)?.textContent ?? '';
    const form = page.querySelector(site.cartForm);
    const action = form?.querySelector(site.cartSubmit)?.value || '';
    const reserve = form?.querySelector(site.cartReserve) ? '予約商品' : '';
    const notes = [...page.querySelectorAll(site.cartNotes)].map((el) => el.textContent).join(' ');
    const price = normalizeSpaces(page.querySelector(site.priceSelector)?.textContent).replace(/[,￥¥円\s]/gu, '');
    return {
      id: url.searchParams.get('product_id'), path: url.pathname, title,
      ...(product ? cartPresentation(page, url, product) : {}),
      price: /^\d+$/u.test(price) ? Number(price) : null,
      status: cartStatus(stock, action + ' ' + (form?.textContent ?? ''), reserve + notes),
    };
  }

  function cartUrl(item) {
    if (!SITE_DEFINITION.paths.includes(item.path) || !/^\d+$/u.test(item.id)) throw new Error('无效商品');
    return new URL(item.path + '?product_id=' + item.id, window.location.origin);
  }

  function cartTotal(items) {
    const total = items.reduce((sum, item) => sum + (item.price ?? 0), 0);
    const unknown = items.filter((item) => item.price == null).length;
    if (unknown === items.length && unknown) return '价格待确认';
    return formatArchiveCurrency(total) + (unknown ? ' + ' + unknown + '件待确认' : '');
  }

  function cartItems() {
    return GM_listValues().filter((key) => key.startsWith(CART_PREFIX))
      .map((key) => GM_getValue(key)).filter(Boolean).sort((a, b) => b.added - a.added);
  }

  function storeCartItem(item) {
    GM_setValue(CART_PREFIX + item.id, item);
  }

  function updateCartItem(item, fresh) {
    const saved = GM_getValue(CART_PREFIX + item.id);
    if (!saved || saved.added !== item.added) return;
    storeCartItem({ ...saved, ...fresh, cover: fresh.cover || saved.cover || null,
      byline: fresh.byline || saved.byline || '', price: fresh.price ?? saved.price,
      status: fresh.status === 'unknown' ? saved.status : fresh.status });
  }

  function galleryIsOpen(hash, page) {
    const params = new URLSearchParams(hash.replace(/^#/u, ''));
    return (params.has('gid') && /^\d+$/u.test(params.get('pid'))) ||
      Boolean(page.querySelector(SITE_DEFINITION.galleryOpen));
  }

  function nativeCartCount(page) {
    const raw = page.querySelector(SITE_DEFINITION.cartCount)?.textContent.trim();
    if (raw === '') return 0;
    return /^\d+$/u.test(raw) ? Number(raw) : null;
  }

  function nativeCardButton(page, item, classId) {
    if (!/^[1-9]\d*$/u.test(classId) || !['stock', 'reserve'].includes(item.status)) return null;
    const reserve = item.status === 'reserve';
    return [...page.querySelectorAll(SITE_DEFINITION.cardAction)].find((link) => {
      const quantity = link.getAttribute('data-quantity');
      return link.getAttribute('data-product_id') === item.id &&
        link.getAttribute('data-product_class_id') === classId &&
        (quantity == null || quantity === '1') &&
        link.classList.contains(reserve ? 'reserve' : 'cart') &&
        link.textContent.trim() === (reserve ? '予約' : 'カート') &&
        getSiteDefinition(link.href) && new URL(link.href).searchParams.get('product_id') === item.id;
    }) ?? null;
  }

  function nativeCartButton(form, url) {
    if (!form || form.method.toLowerCase() !== 'post' || form.target && form.target !== '_self') return null;
    const action = new URL(form.getAttribute('action') || url.href, url);
    if (action.origin !== url.origin || !SITE_DEFINITION.paths.includes(action.pathname) ||
        (action.searchParams.has('product_id') && action.searchParams.get('product_id') !== url.searchParams.get('product_id'))) return null;
    const button = form.querySelector(SITE_DEFINITION.cartSubmit);
    if (!button || button.form !== form || button.disabled || button.closest('#oneclick-item-cart') ||
        button.hasAttribute('formaction') || button.hasAttribute('formtarget') ||
        !/^(?:カートに入れる|カート|予約する|予約|予約カートに入れる|予約受付中|予約注文する)$/u.test(button.value.replace(/^[^ぁ-んァ-ヶ一-龠]+/u, '').trim())) return null;
    return button;
  }

  // Run the shop's own handlers in a fresh same-origin document, once per item.
  // Do not replay tokens, submit the form directly or retry an ambiguous result.
  function sendToNativeCart(item) {
    const url = cartUrl(item);
    return new Promise((resolve, reject) => {
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;left:-2000px;top:0;width:1280px;height:800px;pointer-events:none';
      frame.setAttribute('sandbox', 'allow-same-origin allow-forms allow-scripts');
      frame.tabIndex = -1;
      frame.setAttribute('aria-hidden', 'true');
      frame.title = '加入正式购物车';
      let viaCard = false;
      let verifying = false;
      let settled = false;
      let checks = 0;
      let nextCheck;
      let previousCount;
      let clicked = false;
      let poll;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(poll);
        frame.onload = null;
        frame.remove();
        if (error) reject(new Error(error));
        else resolve();
      };
      let timer = setTimeout(() => finish('商品页加载超时'), 20000);
      const confirmed = (page) => {
        if (previousCount == null || nativeCartCount(page) !== previousCount + 1) return false;
        const body = page.querySelector(SITE_DEFINITION.clipboardBody);
        if (!body || body.querySelector('.error, .alert-danger')) return false;
        return [...body.querySelectorAll('a[href*="product_id="]')].some((link) => {
          if (link.closest('.top-recent, .rt-recommend, .item-list, .to_cart')) return false;
          const product = new URL(link.getAttribute('href'), url);
          return getSiteDefinition(product) && product.searchParams.get('product_id') === item.id;
        });
      };
      // A successful AJAX action need not navigate or update the visible badge.
      // Check the cart read-only; never click a second time after an uncertain result.
      const verify = async () => {
        if (settled || previousCount == null || verifying || checks >= 3 || Date.now() < nextCheck) return;
        verifying = true;
        checks++;
        try {
          const response = await fetch('/clipboard/', {
            mode: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(3500),
          });
          if (!response.ok || !/^\/clipboard\/(?:index\.php)?$/u.test(new URL(response.url).pathname)) return;
          const template = document.createElement('template');
          template.innerHTML = await response.text();
          if (confirmed(template.content)) finish();
        } catch { /* Continue observing native feedback until the timeout. */ }
        finally {
          verifying = false;
          nextCheck = Date.now() + 2400;
        }
      };
      const check = () => {
        if (settled) return;
        void verify();
        const page = viaCard ? document : frame.contentDocument;
        if (!page) return;
        const here = new URL(page.URL);
        if (here.origin !== url.origin) return;
        if (!viaCard && /^\/clipboard\/(?:index\.php)?$/u.test(here.pathname)) {
          if (confirmed(page)) finish();
          return;
        }
        if (!viaCard && here.searchParams.get('product_id') !== item.id) return;
        const increased = previousCount != null && nativeCartCount(page) === previousCount + 1;
        if (increased && !page.querySelector('.alert-danger')) return finish();
        if (viaCard) return;
        const notice = [...page.querySelectorAll('[role="alert"], [role="dialog"], .modal, .lity-content, .swal2-popup')]
          .some((node) => node.getClientRects().length && /カートに(?:商品を)?(?:追加しました|入れました|入りました)/u.test(node.innerText));
        if (notice) finish();
      };
      frame.onload = () => {
        if (clicked) return check();
        const page = frame.contentDocument;
        if (!page || page.URL === 'about:blank') return;
        const here = new URL(page.URL);
        const canonical = page.querySelector('link[rel="canonical"]')?.href;
        if (here.origin !== url.origin || !getSiteDefinition(here) || here.searchParams.get('product_id') !== item.id ||
            (canonical && new URL(canonical).searchParams.get('product_id') !== item.id)) return finish('商品页面不匹配');
        const form = page.querySelector(SITE_DEFINITION.cartForm);
        const button = nativeCartButton(form, here);
        const fresh = readCartItem(page, here, item.title, extractProduct(SITE_DEFINITION, page));
        updateCartItem(item, fresh);
        const classId = form?.querySelector('[name="product_class_id"]')?.value;
        previousCount = nativeCartCount(page);
        const card = previousCount != null && nativeCartCount(document) === previousCount
          ? nativeCardButton(document, item, classId) : null;
        if (!form || (!card && !button?.getClientRects().length) || !['stock', 'reserve'].includes(fresh.status)) {
          return finish('无法使用普通加购按钮，请打开商品页核对');
        }
        if (fresh.price == null || fresh.price !== item.price || fresh.status !== item.status) {
          return finish('价格或库存状态已变更，请重新确认');
        }
        const quantity = form.querySelector('[name="quantity"]');
        if (quantity) quantity.value = '1';
        if ((!card && (!quantity || quantity.value !== '1' || quantity.disabled)) ||
            form.querySelector('select:not([name="quantity"]), input[type="radio"], input[type="checkbox"]')) {
          return finish('请在商品页手动选择规格或数量');
        }
        viaCard = Boolean(card);
        clicked = true;
        clearTimeout(timer);
        timer = setTimeout(() => finish('提交结果不明，请核对正式购物车'), 15000);
        nextCheck = Date.now() + 1500;
        poll = setInterval(check, 300);
        if (viaCard) {
          // Let the site's delegated handlers run, but suppress the detail-link navigation.
          const preventNavigation = (event) => {
            if (card.contains(event.target)) event.preventDefault();
          };
          window.addEventListener('click', preventNavigation);
          try { card.click(); } finally { window.removeEventListener('click', preventNavigation); }
        } else button.click();
      };
      frame.src = url.href;
      document.body.append(frame);
    });
  }

  function installClipboardCart() {
    const site = SITE_DEFINITION;
    const body = document.querySelector(site.clipboardBody);
    if (!body || document.getElementById('melon-archive-local-cart')) return;
    const marker = body.querySelector(site.clipboardRecommendations) ||
      [...body.querySelectorAll(site.clipboardHeading)].find((node) =>
        normalizeSpaces(node.textContent) === '他の人はこんな商品も買っています');
    const recommendation = marker?.closest(site.clipboardSection) ?? body.querySelector(site.clipboardSection);
    installLocalCart(null, null, { body, recommendation });
  }

  function installLocalCart(product, group, embedded = null) {
    const current = () => readCartItem(document, new URL(window.location.href), product.rawTitle, product);
    const id = embedded ? null : current().id;
    const host = document.createElement(embedded ? 'section' : 'aside');
    host.id = 'melon-archive-local-cart';
    if (embedded) host.setAttribute('data-inline', '');
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `
      <style>
        :host { all:initial; display:block; width:min(252px,100%); margin:6px 0 0 auto;
          color:#233932; font:13px/1.5 system-ui,sans-serif; }
        :host([data-docked]) { position:fixed; top:var(--cart-top); right:10px; z-index:10001;
          width:var(--cart-width); margin:0; }
        .compact { background:white; border:1px solid #ccded6; border-radius:12px;
          box-shadow:0 6px 26px #183e3021; overflow:hidden; }
        details[open] { max-height:72dvh; overflow:auto; }
        :host([data-preview]) { display:none !important; }
        :host([data-docked]) details[open] { box-sizing:border-box; height:calc(100dvh - var(--cart-top) - 28px - 60px);
          max-height:none; display:flex; flex-direction:column; }
        :host([data-docked]) details[open]::details-content { display:contents; }
        :host([data-docked]) details[open] section { display:flex; flex-direction:column; flex:1; min-height:0; }
        :host([data-docked]) details[open] main { flex:1; min-height:60px; max-height:none; }
        .action { box-sizing:border-box; padding:9px 0; display:flex; justify-content:center; flex:none; }
        #add { width:200px; max-width:100%; height:40px; border-radius:7px; padding:0;
          font-weight:700; background:var(--cart-color); color:#213631; white-space:nowrap; }
        #add:disabled { opacity:1; box-shadow:inset 0 0 0 1px #0002; }
        #add:hover:enabled { text-decoration:none; filter:brightness(.95); }
        .compact .row { grid-template-columns:minmax(0,1fr) auto; }
        .compact .row span { grid-column:1; }
        .compact footer { display:none; }
        summary { cursor:pointer; font-weight:700; padding:9px 10px; background:#edf8f2;
          position:sticky; top:0; color:#15563d; z-index:1; }
        main { padding:0 9px; max-height:40vh; overflow:auto; }
        h4, .sum, nav { display:flex; align-items:center; gap:7px; }
        h4 { margin:10px 0 3px; color:#17654b; }
        h4.reserve { color:#965700; } h4.sold, h4.unknown { color:#626963; }
        b { margin-left:auto; font-variant-numeric:tabular-nums; }
        .row { display:grid; grid-template-columns:auto minmax(0,1fr) auto; gap:2px 6px;
          align-items:baseline; border-bottom:1px solid #edf0ee; padding:7px 0; }
        .row button { padding:0 3px; font-size:16px; line-height:1; }
        .row span { grid-column:2; text-align:right; font-weight:600; font-variant-numeric:tabular-nums; }
        a { color:#205d4b; text-decoration:none; }
        a:hover { text-decoration:underline; }
        .row a { min-width:0; line-height:1.45; }
        .row a div { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .byline { font-size:12px; color:#64766e; }
        .book { font-weight:600; }
        #expand { float:right; font-size:16px; padding:0 2px; line-height:1.2; }
        dialog { box-sizing:border-box; width:min(1160px,94vw); max-width:96vw; height:88dvh;
          max-height:94dvh; margin:auto; padding:0; border:none; border-radius:16px;
          background:#f5f8f6; color:inherit; font:inherit; }
        dialog::backdrop { background:#0b211d88; }
        dialog[open], dialog section { display:flex; flex-direction:column; min-height:0; }
        dialog section { flex:1; }
        header { display:flex; justify-content:space-between; align-items:center; padding:12px 20px;
          font-size:17px; font-weight:700; background:white; border-bottom:1px solid #dae6de; }
        .gallery main { flex:1; min-height:0; max-height:none; padding:0 18px 18px;
          display:grid; grid-template-columns:repeat(auto-fill,minmax(min(185px,100%),1fr));
          gap:12px; align-content:start; }
        .gallery h4 { grid-column:1/-1; font-size:15px; flex-wrap:wrap; }
        .gallery h4 b { margin-left:3px; padding-left:10px; border-left:1px solid #ccded6; }
        .gallery .row { min-width:0; background:white; border:1px solid #dae6de; border-radius:10px;
          padding:10px; align-items:center; gap:8px; }
        .gallery .row a { grid-column:1/-1; grid-row:1; }
        .gallery .row span { grid-row:2; text-align:center; }
        .gallery .row button { grid-column:3; grid-row:2; font-size:20px; }
        .gallery .row input { grid-column:1; grid-row:2; width:16px; height:16px; }
        .cover { display:grid; grid-template-rows:minmax(0,1fr); grid-template-columns:minmax(0,1fr); place-items:center; aspect-ratio:3/4; margin-bottom:8px;
          background:#eef2ef; border-radius:6px; color:#667670; }
        .cover img { width:100%; height:100%; min-height:0; object-fit:contain; }
        .gallery footer { background:white; display:flex; align-items:center; gap:10px 18px;
          flex-wrap:wrap; padding:12px 18px; max-height:28dvh; overflow:auto; }
        .gallery footer nav { gap:12px; margin:0; }
        .gallery footer #send { width:auto; padding:9px 16px; margin:0 0 0 auto; }
        .gallery footer output:empty { display:none; }
        input { margin:0; accent-color:#197453; }
        button { font:inherit; border:none; background:none; cursor:pointer; color:#285f50; padding:3px; }
        button:disabled { opacity:.5; cursor:default; }
        button:hover:enabled { text-decoration:underline; }
        footer { padding:8px 9px; border-top:1px solid #dae6de; }
        .sum { font-size:14px; font-weight:bold; }
        nav { flex-wrap:wrap; gap:4px; justify-content:space-between; margin-top:6px; font-size:12px; }
        .danger { color:#9f473b; }
        #send { box-sizing:border-box; width:100%; margin-top:7px; padding:8px; border-radius:6px; background:#17654b; color:white; }
        output { display:block; color:#845021; overflow-wrap:anywhere; }
        :host([data-inline]) { display:block; width:100%; margin:28px 0; text-align:left; clear:both; }
        article.gallery { background:#f5f8f6; border:1px solid #dae6de; border-radius:12px; overflow:hidden; }
        article.gallery main { overflow:visible; padding-top:12px; }
        article.gallery footer { max-height:none; overflow:visible; }
      </style>
      <div class="compact"><details><summary><button id="expand" title="放大购物车" aria-label="放大购物车">⤢</button><span></span></summary>
      <section><main></main>
      <footer><div class="sum">合计<b></b></div>
        <nav><label><input type="checkbox" id="all"> 全选可购</label>
        <button id="refresh">刷新库存</button><a href="/clipboard/" target="_blank" rel="noopener">正式购物车 ↗</a></nav>
        <button id="send"></button><output role="status"></output>
        <nav><button id="restore">恢复上次清空</button><button class="danger" id="clear">清空临时购物车</button></nav>
      </footer></section></details></div>
      <dialog class="gallery" aria-label="临时购物车"><header>临时购物车<button id="close">缩小 ↙</button></header></dialog>`;
    const $ = (selector) => root.querySelector(selector);
    const add = document.createElement('button');
    add.type = 'button';
    add.id = 'add';
    const action = document.createElement('div');
    action.className = 'action';
    action.append(add);
    const compact = $('.compact');
    const selected = new Set();
    const panel = $('details');
    const dialog = $('dialog');
    const section = $('section');
    const status = $('output');
    if (embedded) {
      const gallery = document.createElement('article');
      gallery.className = 'gallery';
      const heading = document.createElement('header');
      heading.textContent = '🛒 临时购物车';
      gallery.append(heading, section);
      compact.remove();
      dialog.remove();
      root.append(gallery);
      const reload = $('nav a');
      reload.textContent = '刷新本页 ↻';
      reload.target = '_self';
      reload.href = window.location.href;
    } else {
      compact.append(action);
    }
    let busy = false;
    let items = [];
    const selectable = (item) => ['stock', 'reserve'].includes(item.status) && item.price != null;
    const checked = () => items.filter((item) => selectable(item) && selected.has(item.id));
    const attempted = new Set();
    let loading = false;
    async function fillLegacyItems() {
      if (loading) return;
      loading = true;
      try {
        while ((embedded || dialog.open || panel.open) && !busy && !document.hidden) {
          const item = items.find((entry) => needsCartPresentation(entry) && !attempted.has(entry.id));
          if (!item) break;
          attempted.add(item.id);
          try {
            const url = cartUrl(item);
            const detail = await fetchDetailPage(url, AbortSignal.timeout(15000));
            const extra = cartPresentation(detail.page, url, detail.product);
            const saved = GM_getValue(CART_PREFIX + item.id);
            if (saved && saved.added === item.added && needsCartPresentation(saved)) {
              extra.byline ||= saved.byline || '';
              extra.cover ||= saved.cover || null;
              storeCartItem({ ...saved, ...extra });
              const visible = items.find((entry) => entry.id === item.id && entry.added === item.added);
              const link = $('main a[data-id="' + item.id + '"]');
              if (visible && link) fillLink(link, Object.assign(visible, extra));
            }
          } catch { /* Keep the original item available; retry on the next visit. */ }
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      } finally {
        loading = false;
      }
    }
    panel.addEventListener('toggle', fillLegacyItems);
    document.addEventListener('visibilitychange', fillLegacyItems);
    function fillLink(link, item) {
      link.replaceChildren();
      link.title = [item.byline, item.title].filter(Boolean).join('\n');
      if (embedded || dialog.open) {
        const cover = document.createElement('div');
        cover.className = 'cover';
        if (item.cover && !isCartNotice(item.cover)) {
          const image = document.createElement('img');
          image.loading = 'lazy';
          image.alt = item.title;
          image.onerror = () => { cover.textContent = '封面加载失败'; };
          image.src = item.cover;
          cover.append(image);
        } else cover.textContent = '暂无封面';
        link.append(cover);
      }
      const byline = document.createElement('div');
      byline.className = 'byline';
      byline.textContent = item.byline || '—';
      const book = document.createElement('div');
      book.className = 'book';
      book.textContent = item.title;
      link.append(byline, book);
    }
    function selection() {
      const chosen = checked();
      const count = items.filter(selectable).length;
      $('#all').disabled = busy || !count;
      $('#all').checked = count > 0 && chosen.length === count;
      $('#all').indeterminate = chosen.length > 0 && chosen.length < count;
      $('#send').disabled = busy || !chosen.length;
      $('#send').textContent = '加入正式购物车' + (chosen.length ? ' · ' + chosen.length + '件 ' + cartTotal(chosen) : '');
    }
    function render() {
      items = cartItems();
      for (const key of selected) {
        if (!items.some((item) => item.id === key && selectable(item))) selected.delete(key);
      }
      if (!embedded) {
        const saved = items.find((item) => item.id === id);
        const state = saved?.status ?? current().status;
        add.style.setProperty('--cart-color', SITE_DEFINITION.cartColors[state]);
        add.disabled = busy || Boolean(saved);
        add.textContent = (saved ? '✓ 已在临时购物车' : '🛒 加入临时购物车') + ' · ' + CART_GROUPS[state];
        add.title = add.textContent;
        $('summary span').textContent = '临时购物车 · ' + items.length + ' 件　' + cartTotal(items);
      }
      const list = $('main');
      const scroll = list.scrollTop;
      list.replaceChildren();
      if (!items.length) list.textContent = '尚未添加商品';
      for (const [key, label] of Object.entries(CART_GROUPS)) {
        const members = items.filter((item) => item.status === key);
        if (!members.length) continue;
        const heading = document.createElement('h4');
        heading.className = key;
        const subtotal = document.createElement('b');
        subtotal.textContent = cartTotal(members);
        heading.append(label + ' · ' + members.length, subtotal);
        list.append(heading);
        for (const item of members) {
          const row = document.createElement('div');
          row.className = 'row';
          if (embedded || dialog.open) {
            const box = document.createElement('input');
            box.type = 'checkbox';
            box.setAttribute('aria-label', '选择 ' + item.title);
            box.checked = selected.has(item.id);
            box.disabled = busy || !selectable(item);
            box.onchange = () => {
              if (box.checked) selected.add(item.id);
              else selected.delete(item.id);
              selection();
            };
            row.append(box);
          }
          const link = document.createElement('a');
          link.dataset.id = item.id;
          fillLink(link, item);
          link.target = '_blank';
          link.rel = 'noopener';
          link.href = cartUrl(item).href;
          const remove = document.createElement('button');
          remove.textContent = '×';
          remove.title = '移除 ' + item.title;
          remove.setAttribute('aria-label', remove.title);
          remove.disabled = busy;
          remove.onclick = () => {
            GM_deleteValue(CART_PREFIX + item.id);
            render();
          };
          const price = document.createElement('span');
          price.textContent = item.price == null ? '待确认' : formatArchiveCurrency(item.price);
          row.append(link, remove, price);
          list.append(row);
        }
      }
      list.scrollTop = scroll;
      if (embedded || dialog.open) {
        $('.sum b').textContent = cartTotal(items);
        $('#clear').disabled = $('#refresh').disabled = busy || !items.length;
        $('#restore').disabled = busy || !GM_getValue(CART_BACKUP, []).length;
        selection();
      }
      void fillLegacyItems();
    }
    if (!embedded) {
      let compactScroll = 0;
      $('#expand').onclick = (event) => {
        event.preventDefault();
        compactScroll = $('main').scrollTop;
        dialog.append(section, action);
        dialog.showModal();
        render();
        $('main').scrollTop = 0;
      };
      $('#close').onclick = () => dialog.close();
      dialog.onclose = () => {
        panel.append(section);
        compact.append(action);
        render();
        $('main').scrollTop = compactScroll;
        $('#expand').focus({ preventScroll: true });
      };
      add.onclick = () => {
        const item = current();
        if (!GM_getValue(CART_PREFIX + id)) storeCartItem({ ...item, added: Date.now() });
        render();
      };
    }
    function bindCartManagement() {
      $('#all').onchange = () => {
        selected.clear();
        if ($('#all').checked) items.filter(selectable).forEach((item) => selected.add(item.id));
        render();
      };
      $('#clear').onclick = (event) => {
        if (!event.isTrusted || busy) return;
        const snapshot = cartItems();
        if (!snapshot.length || !window.confirm('确认清空临时购物车中的 ' + snapshot.length + ' 件商品？网站正式购物车不受影响。')) return;
        GM_setValue(CART_BACKUP, snapshot);
        for (const item of snapshot) GM_deleteValue(CART_PREFIX + item.id);
        status.textContent = '已清空，可恢复上一次清空的商品。';
        render();
      };
      $('#restore').onclick = () => {
        for (const item of GM_getValue(CART_BACKUP, [])) {
          if (!GM_getValue(CART_PREFIX + item.id)) storeCartItem(item);
        }
        GM_deleteValue(CART_BACKUP);
        status.textContent = '已恢复，未覆盖现有商品。';
        render();
      };
      $('#refresh').onclick = async () => {
        busy = true;
        selected.clear();
        render();
        let failed = 0;
        try {
          for (const [index, item] of items.entries()) {
            status.textContent = '刷新中 ' + (index + 1) + '/' + items.length;
            if (index) await new Promise((done) => setTimeout(done, 500));
            try {
              const url = cartUrl(item);
              const { page, product: detail } = await fetchDetailPage(url, AbortSignal.timeout(15000));
              const fresh = readCartItem(page, url, detail.rawTitle, detail);
              if (fresh.status === 'unknown' || fresh.price == null) failed++;
              updateCartItem(item, fresh);
            } catch {
              failed++;
            }
          }
          status.textContent = failed ? failed + ' 件未完整刷新，缺失信息保留原值。' : '价格和库存已刷新。';
        } finally {
          busy = false;
          render();
        }
      };
      $('#send').onclick = async (event) => {
        const batch = checked();
        if (!event.isTrusted || busy || !batch.length) return;
        if (!window.confirm('将勾选的 ' + batch.length + ' 件商品各 1 件加入网站正式购物车？合计 ' + cartTotal(batch) + '。')) return;
        busy = true;
        render();
        let done = 0;
        try {
          for (const item of batch) {
            status.textContent = '正在加入 ' + (done + 1) + '/' + batch.length + '：' + item.title;
            selected.delete(item.id);
            await sendToNativeCart(item);
            done++;
            if (done < batch.length) await new Promise((resolve) => setTimeout(resolve, 600));
          }
          status.textContent = '已处理 ' + done + (embedded
            ? ' 件，请刷新本页核对正式购物车。' : ' 件，请在正式购物车核对数量。');
        } catch (error) {
          status.textContent = '已确认 ' + done + ' 件，停止于「' + batch[done].title + '」：' + error.message;
        } finally {
          busy = false;
          render();
        }
      };
    }
    window.addEventListener('focus', () => { if (!busy) render(); });
    bindCartManagement();
    if (embedded) {
      if (embedded.recommendation) embedded.recommendation.before(host);
      else embedded.body.append(host);
      render();
      return;
    }
    const saved = GM_getValue(CART_PREFIX + id);
    if (saved) updateCartItem(saved, current());
    render();
    group.after(host);
    const content = document.querySelector(SITE_DEFINITION.cartContent) ?? group.parentElement;
    const headers = [...document.querySelectorAll(SITE_DEFINITION.cartHeader)];
    let bottom = 0;
    function positionCart() {
      // Preserve the header clearance when scrolling collapses the storefront navigation.
      if (!bottom || window.scrollY === 0) {
        bottom = Math.max(0, ...headers.map((node) => {
          const rect = node.getBoundingClientRect();
          return Math.max(rect.height, rect.bottom);
        }));
        host.style.setProperty('--cart-top', Math.ceil(bottom) + 10 + 'px');
      }
      const space = Math.floor(document.documentElement.clientWidth - content.getBoundingClientRect().right - 22);
      host.toggleAttribute('data-docked', space >= 220 && bottom < window.innerHeight - 140);
      host.style.setProperty('--cart-width', Math.min(252, Math.max(220, space)) + 'px');
    }
    function syncPreview() {
      const active = galleryIsOpen(window.location.hash, document);
      host.toggleAttribute('data-preview', active);
      if (active && dialog.open) dialog.close();
    }
    window.addEventListener('hashchange', syncPreview);
    window.addEventListener('pageshow', syncPreview);
    const previewObserver = new MutationObserver(syncPreview);
    for (const gallery of document.querySelectorAll(SITE_DEFINITION.previewRoot)) {
      previewObserver.observe(gallery, { attributes: true, attributeFilter: ['class', 'aria-hidden'] });
    }
    syncPreview();
    positionCart();
    panel.open = false;
    window.addEventListener('resize', positionCart);
    const observer = new ResizeObserver(positionCart);
    for (const node of headers) observer.observe(node);
  }

  function isCirclePage(url) {
    return SITE_DEFINITION.hostnames.includes(url.hostname) &&
      url.pathname === SITE_DEFINITION.circlePath &&
      /^\d+$/u.test(url.searchParams.get('circle_id') ?? '');
  }

  function isFilterPage(url) {
    return isCirclePage(url) || (SITE_DEFINITION.hostnames.includes(url.hostname) &&
      url.pathname === SITE_DEFINITION.searchPath);
  }

  function isSoldOutCard(card) {
    if (card.querySelector(SITE_DEFINITION.resaleRequest)) return true;
    return [...card.querySelectorAll(SITE_DEFINITION.soldState)].some((node) =>
      /売り?切れ|完売|在庫(?:なし|無し|切れ)|品切れ|再販希望|販売終了|予約受付終了/u.test(normalizeSpaces(node.textContent)));
  }

  function circleEdition(title) {
    // Only remove known edition descriptors. Volume numbers and subtitles are significant.
    const original = normalizeSpaces(title);
    const base = normalizeSpaces(original.replace(
      /【(?:メロン(?:ブックス)?(?:専売セット|限定セット|限定特典付(?:き)?)|通常版|特装版|限定版|[ABＡＢ][0-9０-９]+(?:[WＷ]?スエード)?タペストリー)】/gu, ''
    ));
    return { base, variant: base !== original };
  }

  function circleVersionGroups(entries) {
    const groups = new Map();
    for (const entry of entries) {
      const { base, variant } = circleEdition(entry.title);
      if (!base || !entry.owner || !entry.category) continue;
      const key = JSON.stringify([entry.owner, entry.category, base]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ ...entry, variant });
    }
    for (const [key, group] of groups) {
      if (group.length < 2 || !group.some((item) => item.variant)) {
        groups.delete(key);
        continue;
      }
      group.sort((a, b) => Number(b.available) - Number(a.available) ||
        Number(a.variant) - Number(b.variant) || a.price - b.price || a.index - b.index);
    }
    return groups;
  }

  function readCircleBook(card, title, index) {
    const book = card.querySelector(SITE_DEFINITION.circleBook);
    if (!book?.textContent.includes('同人誌')) return null;
    const owner = card.querySelector(SITE_DEFINITION.circleOwner);
    if (!owner) return null;
    const price = extractNumericPrice(card.querySelector(SITE_DEFINITION.circlePrice)?.textContent);
    return {
      card, index, title: title.textContent,
      owner: new URL(owner.href).searchParams.get('circle_id'),
      category: new URL(book.href).searchParams.get('category_id'),
      available: Boolean(card.querySelector(SITE_DEFINITION.circleCart)),
      price: price ? Number(price) : Infinity,
    };
  }

  function rememberEvent(productId, info) {
    const eventFull = pickField(info, 'イベント', '初出イベント');
    const publicationDate = normalizeIsoDate(pickField(info, '発行日'));
    const entry = { productId, eventFull, publicationDate, checkedAt: Date.now() };
    return databasePut('events', entry).catch(() => {}).then(() => entry);
  }

  function cachedEvent(product, cache, now = Date.now()) {
    const eventFull = product?.titleParts?.eventFull || product?.titleParts?.event || cache?.eventFull || '';
    const publicationDate = product?.details?.publicationDate || cache?.publicationDate || null;
    // A missing key identifies pre-2.6 entries; null means we checked the date.
    const fresh = cache && now - cache.checkedAt < NO_EVENT_TTL;
    const complete = Boolean((eventFull && publicationDate) || (fresh && cache.publicationDate !== undefined));
    return { eventFull, publicationDate, complete };
  }

  function circleEventLabel({ eventFull, publicationDate } = {}) {
    const date = normalizeIsoDate(publicationDate)?.replaceAll('-', '/');
    return [normalizeEventName(eventFull || ''), date].filter(Boolean).join(' · ');
  }

  async function fetchDetailPage(url, signal) {
    const response = await fetch(url, { mode: 'same-origin', signal });
    if (!response.ok || !getSiteDefinition(response.url) ||
        new URL(response.url).searchParams.get('product_id') !== url.searchParams.get('product_id')) {
      throw new Error('无法读取商品详情');
    }
    // Template content stays inert, including sample images and scripts.
    const template = document.createElement('template');
    template.innerHTML = await response.text();
    const page = template.content;
    const product = extractProduct(SITE_DEFINITION, page);
    const id = url.searchParams.get('product_id');
    const canonical = page.querySelector('link[rel="canonical"]')?.getAttribute('href');
    if (!product.rawTitle || !Object.keys(product.info).length ||
        (canonical && new URL(canonical, url).searchParams.get('product_id') !== id)) {
      throw new Error('商品详情不完整');
    }
    return { page, product };
  }

  async function fetchCircleEvent(url, signal) {
    const { product } = await fetchDetailPage(url, signal);
    return rememberEvent(url.searchParams.get('product_id'), product.info);
  }

  function showCircleEvent(card, data) {
    const old = card.querySelector('.melon-archive-event');
    const link = card.querySelector(SITE_DEFINITION.circleTitle)?.closest('a');
    const short = circleEventLabel(data);
    const tooltip = [data?.eventFull, data?.publicationDate && '発行日：' + data.publicationDate].filter(Boolean).join(' · ');
    if (!short || !link) {
      old?.remove();
      card.querySelector('.melon-archive-spacer')?.classList.remove('melon-archive-spacer');
      return;
    }
    if (old?.title === tooltip && old.nextElementSibling === link) return;
    old?.remove();
    const previous = link.previousElementSibling;
    if (previous?.tagName === 'P' && previous.style.opacity === '0') {
      previous.classList.add('melon-archive-spacer');
    }
    const label = document.createElement('div');
    label.className = 'melon-archive-event';
    label.title = tooltip;
    label.textContent = short;
    link.before(label);
  }

  function createCircleEvents(toggle) {
    const tracked = new Map();
    const results = new Map();
    const pending = new Map();
    const queued = new Set();
    let nextStart = 0;
    const visible = (id) => [...tracked.values()].some((item) => item.near && item.id === id);
    const pump = () => {
      if (!toggle.checked || pending.size >= 2 || document.hidden) return;
      const item = [...tracked.values()].find(({ near, id }) =>
        near && queued.has(id) && !pending.has(id));
      if (!item) return;
      const { id, url } = item;
      const controller = new AbortController();
      pending.set(id, controller);
      const resolve = async () => {
        while (Date.now() < nextStart) {
          await new Promise((done) => setTimeout(done, nextStart - Date.now()));
        }
        if (!visible(id) || controller.signal.aborted || document.hidden) return;
        nextStart = Date.now() + 500;
        const timeout = setTimeout(() => controller.abort('timeout'), 15000);
        try {
          const fetched = await fetchCircleEvent(url, controller.signal);
          const saved = results.get(id);
          queued.delete(id);
          render(id, {
            eventFull: saved.eventFull || fetched.eventFull,
            publicationDate: saved.publicationDate || fetched.publicationDate,
          });
        } finally {
          clearTimeout(timeout);
        }
      };
      resolve().catch(() => {
        // Suppress repeated failures only for this page, never as a 30-day negative result.
        if (!controller.signal.aborted || controller.signal.reason === 'timeout') queued.delete(id);
      }).finally(() => {
        pending.delete(id);
        pump();
      });
      pump();
    };
    function render(id, data) {
      results.set(id, data);
      for (const [card, entry] of tracked) {
        if (entry.id === id) showCircleEvent(card, data);
      }
    }
    async function readLocal(id) {
      results.set(id, null);
      const product = await databaseGet('products', 'melonbooks:' + id).catch(() => null);
      let data = cachedEvent(product, null);
      if (!data.complete) {
        data = cachedEvent(product, await databaseGet('events', id).catch(() => null));
      }
      render(id, data);
      if (!data.complete) queued.add(id);
      pump();
    }
    const observer = new IntersectionObserver((changes) => {
      for (const change of changes) {
        const item = tracked.get(change.target);
        if (!item) continue;
        item.near = change.isIntersecting;
        if (item.near && !results.has(item.id)) void readLocal(item.id);
      }
      pump();
    }, { rootMargin: '300px 0px' });
    document.addEventListener('visibilitychange', pump);
    toggle.addEventListener('change', () => GM_setValue(SHOW_EVENTS_KEY, toggle.checked));
    return (cards) => {
      for (const [card, item] of tracked) {
        if (!cards.has(card) || cards.get(card).id !== item.id) {
          observer.unobserve(card);
          tracked.delete(card);
          showCircleEvent(card);
        }
      }
      for (const [card, item] of cards) {
        if (!tracked.has(card)) {
          tracked.set(card, item);
          observer.observe(card);
        }
        if (results.get(item.id)) showCircleEvent(card, results.get(item.id));
      }
      for (const [id, controller] of pending) {
        if (![...tracked.values()].some((item) => item.id === id)) controller.abort();
      }
      pump();
    };
  }

  function installCircleFilters() {
    const id = 'melon-archive-circle-filters';
    if (document.getElementById(id)) return;
    const host = document.createElement('aside');
    host.id = id;
    host.setAttribute('aria-label', '商品快速筛选');
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { all: initial; position: fixed; right: 10px; top: 50%; transform: translateY(-50%);
          z-index: 10000; color: #263633; font: 13px/1.5 system-ui, sans-serif; }
        details { background: white; border: 1px solid #d4dfdb; border-radius: 8px;
          box-shadow: 0 3px 12px #0002; padding: 8px 11px; }
        summary { cursor: pointer; color: #17654b; font-weight: 600; }
        label { display: flex; align-items: center; gap: 6px; margin-top: 7px; cursor: pointer; }
        label span { margin-left: auto; color: #17654b; font-weight: 600; }
        label span:empty { display: none; }
        input { margin: 0; accent-color: #16835f; }
        @media (max-width: 600px) { :host { right: 4px; font-size: 12px; } }
      </style>
      <details open>
        <summary>快速筛选</summary>
        <label><input type="checkbox" checked>隐藏電子書籍<span></span></label>
        <label><input type="checkbox" checked>隐藏まとめ買い<span></span></label>
        <label><input type="checkbox" checked>折叠同作品的其他版本<span></span></label>
        <label><input type="checkbox">隐藏缺货商品<span></span></label>
        <label style="border-top:1px solid #d4dfdb;padding-top:7px"><input type="checkbox">显示展会和発行日</label>
      </details>`;
    const [ebooks, bundles, fold, sold, events] = root.querySelectorAll('input');
    const counters = root.querySelectorAll('label span');
    events.checked = GM_getValue(SHOW_EVENTS_KEY, true);
    const updateEvents = createCircleEvents(events);
    const site = SITE_DEFINITION;
    const listSelector = window.location.pathname === site.searchPath ? site.searchList : site.circleList;
    GM_addStyle(`
      ${listSelector} > li.melon-archive-filtered { display: none !important; }
      ${listSelector} > li.melon-archive-ordered { order: var(--ma-order); }
      #contents .item-meta .melon-archive-spacer { display: none !important; }
      #contents .item-meta .melon-archive-event { width: fit-content; max-width: 100%; margin: 0 auto 0 0; text-align: left; align-self: flex-start;
        padding: 0 6px; box-sizing: border-box; background: #e1f5e9; color: #17654b; border-radius: 4px;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 600 13px/1.4 system-ui,sans-serif; }
      #contents .melon-archive-versions { display: block; margin: 5px auto; padding: 4px 8px;
        border: 1px solid #badbcf; background: #f1faf6; border-radius: 5px; cursor: pointer;
        color: #17654b; font: 600 12px/1.4 system-ui, sans-serif; }
    `);
    const expanded = new Set();
    const refresh = () => {
      const eventCards = new Map();
      const counts = [0, 0, 0, 0];
      for (const list of document.querySelectorAll(listSelector)) {
        if (list.closest('.top-recent, .rt-recommend')) continue;
        const entries = [];
        const hidden = new Set();
        const order = new Map();
        const controls = new Map();
        const cards = Array.from(list.children);
        for (const [index, card] of cards.entries()) {
          const title = card.querySelector(SITE_DEFINITION.circleTitle);
          if (!title) continue;
          const ebook = card.querySelector(SITE_DEFINITION.circleCategory);
          const hideEbook = ebooks.checked && ebook;
          const hideBundle = bundles.checked && title.textContent.includes('まとめ買い');
          const hideSold = sold.checked && isSoldOutCard(card);
          if (hideSold) counts[3]++;
          if (hideEbook) counts[0]++;
          if (hideBundle) counts[1]++;
          if (hideEbook || hideBundle || hideSold) {
            hidden.add(card);
          } else if (fold.checked && !ebook) {
            const entry = readCircleBook(card, title, index);
            if (entry) entries.push(entry);
          }
        }
        for (const [key, group] of circleVersionGroups(entries)) {
          const [primary, ...others] = group;
          const open = expanded.has(key);
          controls.set(primary.card, { key, open, count: others.length });
          if (!open) {
            counts[2] += others.length;
            for (const other of others) hidden.add(other.card);
          }
          // Negative flex order keeps the placeholders last without moving storefront nodes.
          const first = Math.min(...group.map((item) => item.index));
          const start = (first - cards.length) * cards.length;
          group.forEach(({ card }, offset) => order.set(card, start + offset));
        }
        for (const [index, card] of cards.entries()) {
          card.classList.toggle('melon-archive-filtered', hidden.has(card));
          if (events.checked && !hidden.has(card) &&
              card.querySelector(SITE_DEFINITION.circleEventCategory)?.textContent.includes('同人誌')) {
            const link = card.querySelector(SITE_DEFINITION.circleTitle)?.closest('a');
            if (link && getSiteDefinition(link.href)) {
              const url = new URL(link.href);
              if (url.origin === window.location.origin) {
                const id = url.searchParams.get('product_id');
                url.search = '?product_id=' + id;
                eventCards.set(card, { id, url, near: false });
              }
            }
          }
          const ordered = order.size > 0 && Boolean(card.querySelector(SITE_DEFINITION.circleTitle));
          card.classList.toggle('melon-archive-ordered', ordered);
          if (ordered) card.style.setProperty('--ma-order', order.get(card) ?? (index - cards.length) * cards.length);
          else card.style.removeProperty('--ma-order');
          let button = card.querySelector('.melon-archive-versions');
          const control = controls.get(card);
          if (!control) {
            button?.remove();
            continue;
          }
          if (!button) {
            button = document.createElement('button');
            button.type = 'button';
            button.className = 'melon-archive-versions';
            const title = card.querySelector(SITE_DEFINITION.circleTitle);
            (title.closest('a') ?? title).after(button);
          }
          const { key, open, count } = control;
          button.setAttribute('aria-expanded', String(open));
          const label = open ? '▾ 收起其他版本' : `▸ 其他版本（${count}）`;
          if (button.textContent !== label) button.textContent = label;
          button.onclick = (event) => {
            event.stopPropagation();
            if (open) expanded.delete(key);
            else expanded.add(key);
            refresh();
          };
        }
      }
      counters.forEach((counter, index) => {
        counter.textContent = counts[index] ? String(counts[index]) : '';
      });
      updateEvents(eventCards);
    };
    fold.addEventListener('change', () => expanded.clear());
    root.addEventListener('change', refresh);
    document.body.append(host);
    refresh();
    const observer = new MutationObserver(refresh);
    observer.observe(document.getElementById('contents') ?? document.body, {
      childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['href'],
    });
  }

  function main() {
    if (/^\/clipboard\/(?:index\.php)?$/u.test(window.location.pathname)) {
      installClipboardCart();
      return;
    }
    if (isFilterPage(new URL(window.location.href))) {
      installCircleFilters();
      return;
    }
    registerMenus();
    const site = getSiteDefinition(window.location.href);
    if (!site) return;
    const settings = loadSettings();
    GM_addStyle(STYLES);
    void injectUi(site, settings);
  }

  // 仅供Node内置测试运行；用户脚本环境不会进入此分支。
  if (typeof module === 'object' && module.exports) {
    module.exports = {
      buildTitle,
      buildTitleParts,
      classifyHeaderLabels,
      createAcquisition,
      enablePriceCopy,
      extractNumericPrice,
      filterArchiveProducts,
      formatArchiveCurrency,
      formatBytes,
      formatFieldButtonText,
      formatJapaneseDate,
      formatUnavailableFieldButtonText,
      getOwnedQuantity,
      getLatestPurchaseDate,
      getSiteDefinition,
      hasBracketedContent,
      inferImageExtension,
      isCirclePage,
      isFilterPage,
      isSoldOutCard,
      circleVersionGroups,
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
    };
  } else {
    main();
  }
})();
